import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ChevronDown, CircleMinus, CirclePlus, Code2, Copy, FileDown, Frame, Link2, Network, Plus,
  Redo2, RefreshCw, Search, Undo2, X, type LucideIcon,
} from 'lucide-react'
import {
  workspaceGetCurrent, workspaceReadFile, workspaceWriteFile, createKnowledgePage,
  getKnowledgeCategories, getKnowledgePageById, knowledgeFindByRel,
} from '../../lib/ipc'
import { showToast } from '../../lib/toast'
import { MonacoPane } from './MonacoPane'
import {
  layoutTree, parseMindmap, countNodes, treeToMarkdown, serializeMindmap,
  assignIds, findNode, isDescendant, addChildNode, removeNode, moveNode,
  type MindMapDoc, type MindMapNode,
} from '../../lib/mindmap'
import {
  centerDelta, driftDelta, ensureVisibleDelta,
  type CameraView, type ScreenRect,
} from '../../lib/mindmapCamera'
import {
  resolveMindMapLink,
  type MindMapLinkDeps, type MindMapLinkPick,
} from '../../lib/mindmapLink'
import { MindMapContextMenu } from './mindmap/MindMapContextMenu'
import { MindMapLinkPicker } from './mindmap/MindMapLinkPicker'
import type { KnowledgeCategory } from '../../types/index'

/**
 * 思维导图渲染 + 编辑（共享组件）—— AI 教学查看器 + 笔记区 PageEditor 两处复用。
 * 数据源 = 仓库内 `.json` 导图（判别字段 `kind:"mindmap"`）。
 * **不走 kbview**（协议只放行 .html），用 workspaceReadFile 读 JSON、React 直接渲染交互树。
 *
 * 交互（v3.65.0，docs/mindmap-interaction-plan.md）：
 *  - 只读：缩放 / 拖拽平移 / 点链接节点跳页 / 导出为笔记 / 查看编辑 JSON 源码
 *  - 编辑：双击或 F2 改名 · 悬停 +/− 增删 · 右键菜单（链接）· 拖拽重挂（三区 + 幽灵）
 *  - 相机：首次 fit、窗口内记忆、折叠锚点补偿、新建/拖拽只保证可见、搜索居中
 */

const NODE_W = 176
const NODE_H = 40
const GAP_X = 64
const GAP_Y = 22
const PAD = 48

// ---------------- 相机 / 拖拽常量 ----------------
const CAM = {
  MIN_S: 0.35,
  MAX_S: 2.4,
  FIT_MARGIN: 28,
  ANIM_MS: 200,
  MOVE_ANIM_MS: 140,
  /** 新建 / 拖拽落点：最少露出 50px，只做最小平移，不居中 */
  VISIBLE_PAD: 50,
} as const

const DRAG_THRESHOLD = 5
const EDGE_PAN = 40
/** 每帧 6 屏幕 px（相机 translate 在 scale 外层，屏幕位移不乘缩放） */
const EDGE_STEP = 6
/** 折叠目标中部悬停自动展开 */
const DWELL_MS = 500
/** 单击动作延迟：给双击改名让路（方案 §5.4） */
const CLICK_DELAY = 220
const GHOST_SHADOW = '0 18px 36px rgba(0,0,0,.28), 0 2px 8px rgba(0,0,0,.16)'

type DropMode = 'child' | 'before' | 'after'
interface DropState { id: string; mode: DropMode; valid: boolean }
interface InsertLine { left: number; top: number; width: number; danger: boolean }
interface PendingAnchor { id: string; before: ScreenRect }
interface DragRuntime {
  id: string
  pointerId: number
  sx: number
  sy: number
  lastX: number
  lastY: number
  dragging: boolean
  grabDX: number
  grabDY: number
  ghostEl: HTMLDivElement | null
  ghostClone: HTMLElement | null
  drop: DropState | null
  dwellTarget: string | null
  dwellTimer: ReturnType<typeof setTimeout> | null
  raf: number | null
  scrollDx: number
  scrollDy: number
}

/** 相机记忆：key = 仓库相对路径；只在窗口内有效，不写 JSON、不跨会话（方案 §6.2） */
const viewMemory = new Map<string, CameraView>()

const LINK_DEPS: MindMapLinkDeps = {
  getPageById: (id) => getKnowledgePageById(id),
  findByRel: (rel) => knowledgeFindByRel(rel),
}

const toScreenRect = (r: DOMRect): ScreenRect => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom })

const hasLink = (n: MindMapNode): boolean => !!(n.ref || n.refId)

const linkTitle = (n: MindMapNode): string => n.refTitle || n.ref || ''

/** 深度优先找第一个文字命中（搜索定位；大小写不敏感） */
function findFirstNodeByText(root: MindMapNode, needle: string): MindMapNode | null {
  if (root.text.toLowerCase().includes(needle)) return root
  for (const c of root.children ?? []) {
    const hit = findFirstNodeByText(c, needle)
    if (hit) return hit
  }
  return null
}

/** 展开命中节点的全部祖先（折叠态是运行时状态，不写盘、不入撤销栈） */
function expandAncestors(root: MindMapNode, id: string): boolean {
  let changed = false
  const walk = (n: MindMapNode): boolean => {
    if (n._id === id) return true
    for (const c of n.children ?? []) {
      if (walk(c)) {
        if (n.collapsed) { n.collapsed = false; changed = true }
        return true
      }
    }
    return false
  }
  walk(root)
  return changed
}

/** 工具条按钮：24px 高，图标 + 文字。窄态（容器 <720）由 CSS 隐去 `.kb-mm-tool-label`。 */
function ToolBtn({ tool, icon: Icon, label, tip, onClick, disabled, accent }: {
  tool: string
  icon: LucideIcon
  label: string
  tip: string
  onClick: () => void
  disabled?: boolean
  accent?: boolean
}) {
  return (
    <button
      type="button"
      data-mm-tool={tool}
      data-tip={tip}
      aria-label={tip}
      onClick={onClick}
      disabled={disabled}
      className={`kb-press flex h-6 shrink-0 items-center gap-1 rounded-md px-1.5 transition-colors ${
        accent
          ? 'bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]'
          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-30'
      }`}
    >
      <Icon size={12} />
      {label && <span className="kb-mm-tool-label whitespace-nowrap">{label}</span>}
    </button>
  )
}

interface Props {
  relPath: string
  /** 工具条显示「导出为笔记」（AI 教学查看器用；笔记区不显示） */
  showExport?: boolean
  /** 自带工具条「查看/编辑 JSON 源码」切换按钮（未受控时用） */
  showSource?: boolean
  /** 受控源码视图：提供时由宿主控制，组件不再自带切换按钮 */
  view?: 'map' | 'source'
  onViewChange?: (v: 'map' | 'source') => void
  /** 链接节点点击回调；缺省派发 kb-open-note。★ 只传解析后的仓库相对路径，签名不变 */
  onRef?: (rel: string) => void
  /** 外部（AI 工具 / 编辑器）改写文件后的重读计数：变了就重载磁盘内容 */
  reloadSeq?: number
}

export function MindMapView({ relPath, showExport, showSource, view, onViewChange, onRef, reloadSeq = 0 }: Props) {
  const [doc, setDoc] = useState<MindMapDoc | null>(null)
  const [srcDraft, setSrcDraft] = useState('')
  const [loadErr, setLoadErr] = useState('')
  const [foldVersion, setFoldVersion] = useState(0)
  const [internalView, setInternalView] = useState<'map' | 'source'>('map')
  const [exportOpen, setExportOpen] = useState(false)
  const [expTitle, setExpTitle] = useState('')
  const [expCat, setExpCat] = useState('')
  const [cats, setCats] = useState<KnowledgeCategory[]>([])
  const [preview, setPreview] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingText, setEditingText] = useState('')
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'dirty'>('saved')
  const [, setHistVersion] = useState(0)

  // 拖拽 / 操作态
  const [dragId, setDragId] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<DropState | null>(null)
  const [insertLine, setInsertLine] = useState<InsertLine | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [ctxMenu, setCtxMenu] = useState<{ id: string; x: number; y: number } | null>(null)
  const [linkPicker, setLinkPicker] = useState<{ id: string; x: number; y: number } | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchText, setSearchText] = useState('')

  const activeView = view ?? internalView
  const rootIdRef = useRef<string | null>(null)
  const mtimeRef = useRef<number | undefined>(undefined)
  const docRef = useRef<MindMapDoc | null>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<CameraView>({ x: 0, y: 0, s: 1 })
  const panRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null)
  const nodeElsRef = useRef<Map<string, HTMLDivElement>>(new Map())
  const ghostLayerRef = useRef<HTMLDivElement>(null)
  const previewRef = useRef<SVGPathElement>(null)
  const dragRef = useRef<DragRuntime | null>(null)
  const dragEndedAtRef = useRef(0)
  const undoRef = useRef<string[]>([])
  const redoRef = useRef<string[]>([])
  /** 相机动画句柄（rAF）；滚轮 / pointerdown / 新折叠 / fit 立即接管 */
  const camAnimRef = useRef<number | null>(null)
  /** 折叠 / 展开前被点节点的屏幕矩形，布局更新后按 driftDelta 补回相机 */
  const pendingAnchorRef = useRef<PendingAnchor | null>(null)
  /** 新建 / 拖拽 drop 后要保证可见的节点 id */
  const pendingVisibleRef = useRef<string | null>(null)
  /** 搜索命中后要居中的节点 id */
  const pendingFocusRef = useRef<string | null>(null)
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** 画布上次尺寸（ResizeObserver 按差值一半平移，保持内容中心） */
  const sizeRef = useRef<{ w: number; h: number } | null>(null)
  /** 该 relPath 是否已做过「恢复记忆 / 首次 fit」，避免重载 / 切视图再 fit */
  const initedRelRef = useRef<string | null>(null)
  /** 已成功载入磁盘内容的 relPath —— 防止 relPath 切换时用旧 layout 初始化新文档的相机 */
  const loadedRelRef = useRef<string | null>(null)
  const relPathRef = useRef(relPath)
  const selectedIdRef = useRef<string | null>(null)
  const ctxMenuOpenRef = useRef(false)
  const linkPickerOpenRef = useRef(false)
  const layoutRef = useRef<ReturnType<typeof layoutTree> | null>(null)

  relPathRef.current = relPath
  selectedIdRef.current = selectedId
  ctxMenuOpenRef.current = !!ctxMenu
  linkPickerOpenRef.current = !!linkPicker

  useEffect(() => { docRef.current = doc }, [doc])

  // ---------------- 载入 ----------------
  const load = useCallback(async () => {
    setLoadErr('')
    const cur = await workspaceGetCurrent().catch(() => null)
    const rid = (cur as { rootId?: string } | null)?.rootId ?? null
    rootIdRef.current = rid
    if (!rid) { setLoadErr('尚未打开仓库'); return }
    const r = await workspaceReadFile(rid, relPath).catch(() => null)
    if (!r || typeof r.content !== 'string') { setLoadErr('读取失败'); return }
    const d = parseMindmap(r.content)
    if (!d) { setLoadErr('不是思维导图（缺少 kind:"mindmap" 或 root）'); setDoc(null); loadedRelRef.current = null; return }
    assignIds(d.root)
    mtimeRef.current = (r as { mtimeMs?: number }).mtimeMs
    loadedRelRef.current = relPath
    setSrcDraft(r.content)
    setDoc(d)
    setExpTitle(d.title || d.root.text)
    undoRef.current = []; redoRef.current = []
    setSaveState('saved')
    setEditingId(null)
  }, [relPath])

  // reloadSeq 变化 = 宿主知道磁盘上的导图被改过（AI 原地改写 / 外部编辑器保存）→ 重读一次。
  // ★ 不重置相机：同一 relPath 的 viewMemory / viewRef 原样沿用（方案 §6.2）。
  useEffect(() => { void load() }, [load, reloadSeq])

  const layout = useMemo(
    () => (doc ? layoutTree(doc.root, { nodeW: NODE_W, nodeH: NODE_H, gapX: GAP_X, gapY: GAP_Y, pad: PAD }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [doc, foldVersion],
  )
  layoutRef.current = layout

  // ---------------- 保存（防抖） ----------------
  const doSave = useCallback(async () => {
    const rid = rootIdRef.current
    const d = docRef.current
    if (!rid || !d) return
    setSaveState('saving')
    const res = await workspaceWriteFile(rid, relPath, serializeMindmap(d), mtimeRef.current).catch(() => null)
    if (!res || res.ok === false) { setSaveState('dirty'); showToast({ type: 'error', message: '思维导图保存失败' }); return }
    if (typeof (res as { mtimeMs?: number }).mtimeMs === 'number') mtimeRef.current = (res as { mtimeMs?: number }).mtimeMs
    setSaveState('saved')
  }, [relPath])

  const scheduleSave = useCallback(() => {
    setSaveState('dirty')
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(() => { void doSave() }, 600)
  }, [doSave])

  useEffect(() => () => { if (saveTimerRef.current) clearTimeout(saveTimerRef.current) }, [])

  /** 编辑提交：入撤销栈 → 原地改 → 触发重排 + 防抖保存。 */
  const mutate = useCallback((fn: (root: MindMapNode) => boolean | void) => {
    const d = docRef.current
    if (!d) return
    const before = serializeMindmap(d)   // ★ 必须先快照（fn 是原地改）
    const ok = fn(d.root)
    if (ok === false) return
    undoRef.current.push(before)
    if (undoRef.current.length > 100) undoRef.current.shift()
    redoRef.current = []
    setHistVersion(v => v + 1)
    setFoldVersion(v => v + 1)
    scheduleSave()
  }, [scheduleSave])

  const applySnapshot = useCallback((json: string) => {
    const d = parseMindmap(json)
    if (!d) return
    assignIds(d.root)
    setDoc(d)
    setFoldVersion(v => v + 1)
    scheduleSave()
  }, [scheduleSave])

  const undo = useCallback(() => {
    const d = docRef.current
    if (!d || !undoRef.current.length) return
    redoRef.current.push(serializeMindmap(d))
    applySnapshot(undoRef.current.pop() as string)
    setHistVersion(v => v + 1)
  }, [applySnapshot])

  const redo = useCallback(() => {
    const d = docRef.current
    if (!d || !redoRef.current.length) return
    undoRef.current.push(serializeMindmap(d))
    applySnapshot(redoRef.current.pop() as string)
    setHistVersion(v => v + 1)
  }, [applySnapshot])

  // Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z（仅导图视图可见时）
  useEffect(() => {
    if (activeView !== 'map') return
    const onKey = (e: KeyboardEvent): void => {
      const c = canvasRef.current
      if (!c || c.offsetParent === null) return
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      if (!(e.ctrlKey || e.metaKey)) return
      const k = e.key.toLowerCase()
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo() }
      else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [activeView, undo, redo])

  const clearClickTimer = useCallback(() => {
    if (clickTimerRef.current) { clearTimeout(clickTimerRef.current); clickTimerRef.current = null }
  }, [])
  useEffect(() => () => clearClickTimer(), [clearClickTimer])

  // ---------------- 相机基础 ----------------
  const applyView = useCallback(() => {
    const s = stageRef.current
    if (!s) return
    const v = viewRef.current
    s.style.transform = `translate(${v.x}px,${v.y}px) scale(${v.s})`
    // 相机记忆随每次落位更新（窗口内记忆；不跨会话、不写 JSON）
    viewMemory.set(relPathRef.current, { ...v })
  }, [])

  const stopCamAnim = useCallback(() => {
    if (camAnimRef.current !== null) { cancelAnimationFrame(camAnimRef.current); camAnimRef.current = null }
  }, [])

  /**
   * 相机动画：rAF 手写补间（不用 CSS transition —— wheel / 拖拽 / fit 要能随时接管）。
   * 锚点插值 + scale 对数插值，避免「缩放游泳」；纯平移传边缘锚点即可。
   */
  function startCamAnim(to: CameraView, anchor: { x: number; y: number }, duration: number = CAM.ANIM_MS): void {
    stopCamAnim()
    const from = viewRef.current
    if (Math.abs(from.s - to.s) < 1e-4 && Math.abs(from.x - to.x) < 0.5 && Math.abs(from.y - to.y) < 0.5) return
    if (duration <= 0 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      viewRef.current = to
      applyView()
      return
    }
    const s0 = from.s, s1 = to.s
    const a0 = { x: from.x + anchor.x * s0, y: from.y + anchor.y * s0 }
    const a1 = { x: to.x + anchor.x * s1, y: to.y + anchor.y * s1 }
    const t0 = performance.now()
    const step = (now: number): void => {
      const p = Math.min(1, (now - t0) / duration)
      const e = 1 - Math.pow(1 - p, 3)
      const s = s0 * Math.pow(s1 / s0, e)
      const sx = a0.x + (a1.x - a0.x) * e
      const sy = a0.y + (a1.y - a0.y) * e
      viewRef.current = { s, x: sx - anchor.x * s, y: sy - anchor.y * s }
      applyView()
      camAnimRef.current = p < 1 ? requestAnimationFrame(step) : null
    }
    camAnimRef.current = requestAnimationFrame(step)
  }

  /** 显式「适应画布」（工具条按钮 / 首次打开无记忆时）。 */
  function fit(): void {
    stopCamAnim()
    const canvas = canvasRef.current
    const lay = layoutRef.current
    if (!canvas || !lay) return
    const { nodes, nodeW, nodeH } = lay
    if (!nodes.length) return
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
    for (const n of nodes) {
      minX = Math.min(minX, n.x); minY = Math.min(minY, n.y)
      maxX = Math.max(maxX, n.x + nodeW); maxY = Math.max(maxY, n.y + nodeH)
    }
    const cw = canvas.clientWidth, ch = canvas.clientHeight
    if (cw < 2 || ch < 2) return // 容器尚无尺寸（隐藏 / 过渡中）→ 跳过；ResizeObserver 会再触发
    const w = (maxX - minX) + CAM.FIT_MARGIN * 2
    const h = (maxY - minY) + CAM.FIT_MARGIN * 2
    const s = Math.min(cw / w, ch / h, 1.15)
    viewRef.current = {
      s,
      x: (cw - w * s) / 2 - (minX - CAM.FIT_MARGIN) * s,
      y: (ch - h * s) / 2 - (minY - CAM.FIT_MARGIN) * s,
    }
    applyView()
  }

  /** 首个有效布局：有记忆恢复；没有就 fit 一次。doc 重载 / activeView 切换都不再 fit。 */
  function initCamera(): boolean {
    const canvas = canvasRef.current
    if (!canvas || canvas.clientWidth < 2 || canvas.clientHeight < 2) return false
    if (!layoutRef.current) return false
    if (loadedRelRef.current !== relPathRef.current) return false
    if (initedRelRef.current === relPathRef.current) return false
    initedRelRef.current = relPathRef.current
    const mem = viewMemory.get(relPathRef.current)
    if (mem) { viewRef.current = { ...mem }; applyView() }
    else fit()
    return true
  }

  function ensureVisibleNow(el: HTMLElement, canvasRect: ScreenRect, animate: boolean): void {
    const delta = ensureVisibleDelta(viewRef.current, toScreenRect(el.getBoundingClientRect()), canvasRect, CAM.VISIBLE_PAD)
    if (!delta) return
    const to = { ...viewRef.current, x: viewRef.current.x + delta.dx, y: viewRef.current.y + delta.dy }
    if (animate) startCamAnim(to, { x: 0, y: 0 }, CAM.MOVE_ANIM_MS)
    else { viewRef.current = to; applyView() }
  }

  /** 搜索 / AI 定位：节点中心到画布中心，保持缩放，140ms。 */
  function focusNow(el: HTMLElement, canvasRect: ScreenRect): void {
    const { dx, dy } = centerDelta(viewRef.current, toScreenRect(el.getBoundingClientRect()), canvasRect)
    startCamAnim(
      { s: viewRef.current.s, x: viewRef.current.x + dx, y: viewRef.current.y + dy },
      { x: 0, y: 0 },
      CAM.MOVE_ANIM_MS,
    )
  }

  // 首个布局：恢复记忆 / 首次 fit（画布可见时）。[doc] 变化不再直接 fit。
  useLayoutEffect(() => {
    if (activeView !== 'map') return
    initCamera()
  }, [layout, activeView, relPath]) // eslint-disable-line react-hooks/exhaustive-deps

  // map 分支的画布 DOM 在 source ⇄ map 时重建：重挂后立即把记忆中的相机写回 stage。
  useLayoutEffect(() => {
    if (activeView !== 'map') return
    const mem = viewMemory.get(relPath)
    if (!mem) return
    viewRef.current = { ...mem }
    applyView()
  }, [activeView, relPath, applyView])

  // 布局更新后的相机补偿（全部在绘制前完成，不会闪跳）：
  // ① 折叠 / 展开：被点节点屏幕位置保持（瞬时、不改缩放）
  // ② 新建 / 拖拽 drop：只保证可见（出界才最小平移）
  // ③ 搜索：命中节点居中（保持缩放）
  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const cw = canvas.clientWidth, ch = canvas.clientHeight
    if (cw < 2 || ch < 2) return
    const cr = canvas.getBoundingClientRect()

    const anchor = pendingAnchorRef.current
    pendingAnchorRef.current = null
    if (anchor) {
      const el = nodeElsRef.current.get(anchor.id)
      if (el) {
        const { dx, dy } = driftDelta(anchor.before, toScreenRect(el.getBoundingClientRect()))
        if (dx || dy) {
          viewRef.current = { ...viewRef.current, x: viewRef.current.x + dx, y: viewRef.current.y + dy }
          applyView()
        }
      }
    }

    const visId = pendingVisibleRef.current
    pendingVisibleRef.current = null
    if (visId) {
      const el = nodeElsRef.current.get(visId)
      if (el) ensureVisibleNow(el, cr, true)
    }

    const focusId = pendingFocusRef.current
    pendingFocusRef.current = null
    if (focusId) {
      const el = nodeElsRef.current.get(focusId)
      if (el) focusNow(el, cr)
    }
  }, [layout, applyView])

  // 容器尺寸变化：按尺寸差一半平移保持内容中心；不 fit（首次可见时才补一次 init）。
  useEffect(() => {
    const c = canvasRef.current
    if (!c || typeof ResizeObserver === 'undefined') return
    sizeRef.current = null
    const ro = new ResizeObserver(() => {
      const w = c.clientWidth, h = c.clientHeight
      if (w < 2 || h < 2) return // display:none / 页签隐藏：不记尺寸、不平移
      const last = sizeRef.current
      if (!last) {
        sizeRef.current = { w, h }
        if (initedRelRef.current !== relPathRef.current) initCamera()
        return
      }
      if (initedRelRef.current !== relPathRef.current) {
        initCamera()
        sizeRef.current = { w, h }
        return
      }
      const dw = w - last.w, dh = h - last.h
      sizeRef.current = { w, h }
      if (!dw && !dh) return
      stopCamAnim()
      viewRef.current = { ...viewRef.current, x: viewRef.current.x + dw / 2, y: viewRef.current.y + dh / 2 }
      applyView()
    })
    ro.observe(c)
    return () => ro.disconnect()
  }, [activeView, relPath, applyView, stopCamAnim]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => stopCamAnim(), [stopCamAnim])

  // ---------------- 缩放 / 平移 ----------------
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const onWheel = (e: WheelEvent): void => {
      e.preventDefault()
      stopCamAnim() // 相机动画中滚轮 = 立即接管
      const r = canvas.getBoundingClientRect()
      const mx = e.clientX - r.left, my = e.clientY - r.top
      const v = viewRef.current
      const ns = Math.min(CAM.MAX_S, Math.max(CAM.MIN_S, v.s * (e.deltaY < 0 ? 1.1 : 1 / 1.1)))
      viewRef.current = { s: ns, x: mx - (mx - v.x) * (ns / v.s), y: my - (my - v.y) * (ns / v.s) }
      applyView()
    }
    canvas.addEventListener('wheel', onWheel, { passive: false })
    return () => canvas.removeEventListener('wheel', onWheel)
  }, [applyView, activeView, stopCamAnim])

  const zoomBy = useCallback((f: number) => {
    const c = canvasRef.current
    if (!c) return
    stopCamAnim()
    const v = viewRef.current
    const ns = Math.min(CAM.MAX_S, Math.max(CAM.MIN_S, v.s * f))
    viewRef.current = {
      s: ns,
      x: c.clientWidth / 2 - (c.clientWidth / 2 - v.x) * (ns / v.s),
      y: c.clientHeight / 2 - (c.clientHeight / 2 - v.y) * (ns / v.s),
    }
    applyView()
  }, [applyView, stopCamAnim])

  const onCanvasPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    const t = e.target as HTMLElement
    if (t.closest('.mm-node') || t.closest('.mm-zoombar')) return
    stopCamAnim() // 开始拖拽平移 = 立即接管相机
    panRef.current = { sx: e.clientX, sy: e.clientY, ox: viewRef.current.x, oy: viewRef.current.y }
    canvasRef.current?.classList.add('cursor-grabbing')
    e.currentTarget.setPointerCapture(e.pointerId)
  }, [stopCamAnim])
  const onCanvasPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const d = panRef.current
    if (!d) return
    viewRef.current = { ...viewRef.current, x: d.ox + (e.clientX - d.sx), y: d.oy + (e.clientY - d.sy) }
    applyView()
  }, [applyView])
  const onCanvasPointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!panRef.current) return
    panRef.current = null
    canvasRef.current?.classList.remove('cursor-grabbing')
    try { e.currentTarget.releasePointerCapture(e.pointerId) } catch { /* noop */ }
  }, [])

  // ---------------- 折叠 / 展开 ----------------
  const toggleFold = useCallback((n: MindMapNode) => {
    const id = n._id as string
    stopCamAnim()
    pendingVisibleRef.current = null
    pendingFocusRef.current = null
    const el = nodeElsRef.current.get(id)
    if (el) pendingAnchorRef.current = { id, before: toScreenRect(el.getBoundingClientRect()) }
    n.collapsed = !n.collapsed
    setFoldVersion(v => v + 1)
    setSelectedId(id)
  }, [stopCamAnim])

  const setAll = useCallback((node: MindMapNode, collapsed: boolean) => {
    if (node.children?.length) { node.collapsed = collapsed; node.children.forEach(c => setAll(c, collapsed)) }
  }, [])
  /** 全部折叠：相机保持（方案 §6.2 默认「保持」）。 */
  const foldAll = useCallback(() => {
    const d = docRef.current
    if (!d) return
    stopCamAnim()
    d.root.children?.forEach(c => setAll(c, true))
    setFoldVersion(v => v + 1)
  }, [setAll, stopCamAnim])
  /** 全部展开：相机保持。 */
  const expandAll = useCallback(() => {
    const d = docRef.current
    if (!d) return
    stopCamAnim()
    setAll(d.root, false)
    d.root.collapsed = false
    setFoldVersion(v => v + 1)
  }, [setAll, stopCamAnim])

  // ---------------- 编辑：改字 / 增删 ----------------
  const beginEdit = useCallback((n: MindMapNode) => {
    clearClickTimer()
    setCtxMenu(null)
    setEditingId(n._id ?? null)
    setEditingText(n.text)
    setSelectedId(n._id ?? null)
  }, [clearClickTimer])

  const commitEdit = useCallback(() => {
    const id = editingId
    const t = editingText.trim()
    setEditingId(null)
    if (!id || !t) return
    mutate(root => { const n = findNode(root, id); if (!n || n.text === t) return false; n.text = t })
  }, [editingId, editingText, mutate])

  const addChild = useCallback((n: MindMapNode) => {
    const parentId = n._id as string
    const el = nodeElsRef.current.get(parentId)
    const wasCollapsed = !!n.collapsed
    let newId = ''
    stopCamAnim()
    pendingFocusRef.current = null
    if (el && wasCollapsed) pendingAnchorRef.current = { id: parentId, before: toScreenRect(el.getBoundingClientRect()) }
    mutate(root => {
      const node = findNode(root, parentId)
      if (!node) return false
      node.collapsed = false
      const created = addChildNode(node)
      newId = created._id as string
    })
    if (!newId) return
    pendingVisibleRef.current = newId
    setEditingId(newId)
    setEditingText('新节点')
    setSelectedId(newId)
    setCtxMenu(null)
  }, [mutate, stopCamAnim])

  const delNode = useCallback((n: MindMapNode) => {
    const d = docRef.current
    const id = n._id as string
    if (!d || id === d.root._id) return
    mutate(root => removeNode(root, id))
    if (editingId === id) setEditingId(null)
    if (selectedIdRef.current === id) setSelectedId(null)
    setCtxMenu(null)
  }, [editingId, mutate])

  // ---------------- 链接 ----------------
  const openLinkedNode = useCallback(async (n: MindMapNode) => {
    const resolved = await resolveMindMapLink(
      { ref: n.ref ?? null, refId: n.refId ?? null, refTitle: n.refTitle ?? null },
      LINK_DEPS,
    ).catch(() => null)
    if (!resolved?.path) {
      showToast({ type: 'info', message: '找不到链接指向的页面' })
      return
    }
    if (onRef) onRef(resolved.path)
    else window.dispatchEvent(new CustomEvent('kb-open-note', { detail: { relPath: resolved.path, from: 'knowledge' } }))
  }, [onRef])

  const removeLink = useCallback((n: MindMapNode) => {
    mutate(root => {
      const node = findNode(root, n._id as string)
      if (!node || (!node.ref && !node.refId)) return false
      delete node.ref
      delete node.refId
      delete node.refTitle
    })
    setCtxMenu(null)
  }, [mutate])

  const applyLink = useCallback((nodeId: string, pick: MindMapLinkPick) => {
    mutate(root => {
      const node = findNode(root, nodeId)
      if (!node) return false
      if (node.ref === pick.path && node.refId === pick.id && node.refTitle === pick.title) return false
      node.ref = pick.path
      node.refId = pick.id
      node.refTitle = pick.title
    })
  }, [mutate])

  const openLinkPicker = useCallback((n: MindMapNode, x?: number, y?: number) => {
    const id = n._id as string
    const el = nodeElsRef.current.get(id)
    const r = el?.getBoundingClientRect()
    setCtxMenu(null)
    setLinkPicker({
      id,
      x: x ?? (r ? r.right - 12 : window.innerWidth / 2 - 190),
      y: y ?? (r ? r.top : window.innerHeight / 2 - 220),
    })
  }, [])

  // ---------------- 单击 / 双击 ----------------
  const onNodeClick = useCallback((n: MindMapNode) => {
    if (editingId === n._id) return
    if (performance.now() < dragEndedAtRef.current + 350) return
    const id = n._id as string
    setSelectedId(id)
    clearClickTimer()
    // 单击动作延迟 220ms：双击改名会先清掉它，避免链接节点误跳 / 折叠节点误跳
    clickTimerRef.current = setTimeout(() => {
      clickTimerRef.current = null
      const fresh = docRef.current ? findNode(docRef.current.root, id) : null
      if (!fresh) return
      if (hasLink(fresh)) void openLinkedNode(fresh)
      else if (fresh.children?.length) toggleFold(fresh)
    }, CLICK_DELAY)
  }, [clearClickTimer, editingId, openLinkedNode, toggleFold])

  const onNodeDoubleClick = useCallback((n: MindMapNode) => {
    clearClickTimer()
    beginEdit(n)
  }, [beginEdit, clearClickTimer])

  const onNodeContextMenu = useCallback((e: React.MouseEvent<HTMLDivElement>, n: MindMapNode) => {
    if (editingId === n._id) return // 改名输入框内保留原生右键（粘贴等）
    e.preventDefault()
    e.stopPropagation()
    if (dragRef.current) return
    const id = n._id as string
    setSelectedId(id)
    setCtxMenu({ id, x: e.clientX, y: e.clientY })
  }, [editingId])

  // ---------------- 搜索 ----------------
  const runSearch = useCallback(() => {
    const q = searchText.trim().toLowerCase()
    if (!q) return
    const d = docRef.current
    if (!d) return
    const hit = findFirstNodeByText(d.root, q)
    if (!hit) return // 无结果：不弹空态说明，输入框保留（方案 §5.5）
    const id = hit._id as string
    setSelectedId(id)
    const changed = expandAncestors(d.root, id)
    if (changed) {
      pendingFocusRef.current = id
      setFoldVersion(v => v + 1)
      return
    }
    const canvas = canvasRef.current
    const el = nodeElsRef.current.get(id)
    if (canvas && el) focusNow(el, canvas.getBoundingClientRect())
  }, [searchText])

  const toggleSearch = useCallback(() => {
    if (searchOpen) { setSearchOpen(false); setSearchText('') }
    else setSearchOpen(true)
  }, [searchOpen])

  // ---------------- 拖拽重挂 ----------------
  function cancelDwell(d: DragRuntime): void {
    if (d.dwellTimer) { clearTimeout(d.dwellTimer); d.dwellTimer = null }
    d.dwellTarget = null
  }

  function setGhostInvalid(invalid: boolean): void {
    const d = dragRef.current
    if (!d?.ghostClone) return
    d.ghostClone.style.boxShadow = invalid
      ? '0 0 0 1px var(--danger), 0 18px 36px rgba(0,0,0,.3)'
      : GHOST_SHADOW
    d.ghostClone.style.borderColor = invalid ? 'var(--danger)' : ''
    d.ghostClone.style.color = invalid ? 'var(--danger)' : ''
  }

  function hidePreview(): void {
    const p = previewRef.current
    if (!p) return
    p.style.opacity = '0'
    p.setAttribute('d', '')
  }

  function moveGhost(clientX: number, clientY: number): void {
    const d = dragRef.current
    const canvas = canvasRef.current
    if (!d?.ghostEl || !canvas) return
    const cr = canvas.getBoundingClientRect()
    const s = viewRef.current.s
    const left = clientX - cr.left - d.grabDX
    const top = clientY - cr.top - d.grabDY
    d.ghostEl.style.transformOrigin = `${d.grabDX}px ${d.grabDY}px`
    d.ghostEl.style.transform = `translate(${left}px, ${top}px) scale(${s * 1.02})`
  }

  function showPreview(target: DOMRect, canvas: DOMRect): void {
    const d = dragRef.current
    const p = previewRef.current
    if (!d || !p) return
    const s = viewRef.current.s
    const ghostLeft = d.lastX - canvas.left - d.grabDX
    const ghostTop = d.lastY - canvas.top - d.grabDY
    const gx = ghostLeft + (NODE_W * s) / 2
    const gy = ghostTop + (NODE_H * s) / 2
    const tx = target.left - canvas.left + target.width / 2
    const ty = target.top - canvas.top + target.height / 2
    p.setAttribute('d', `M${gx} ${gy} L${tx} ${ty}`)
    p.style.opacity = '0.9'
  }

  function syncDwell(target: DropState | null): void {
    const d = dragRef.current
    if (!d) return
    if (!target || !target.valid || target.mode !== 'child') { cancelDwell(d); return }
    const docNow = docRef.current
    const node = docNow ? findNode(docNow.root, target.id) : null
    if (!node || !node.collapsed || !node.children?.length) { cancelDwell(d); return }
    if (d.dwellTarget === target.id) return
    cancelDwell(d)
    d.dwellTarget = target.id
    d.dwellTimer = setTimeout(() => {
      const cur = dragRef.current
      if (!cur || !cur.drop || cur.drop.id !== target.id || cur.drop.mode !== 'child' || !cur.drop.valid) return
      const fresh = docRef.current ? findNode(docRef.current.root, target.id) : null
      if (!fresh || !fresh.collapsed || !fresh.children?.length) return
      cur.dwellTimer = null
      cur.dwellTarget = null
      toggleFold(fresh) // 锚点补偿由 useLayoutEffect 消费
      // 布局落定后再按指针位置重算落点（双 rAF：保证 React 提交与布局完成）
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const dd = dragRef.current
        if (dd?.dragging) updateDropState(dd.lastX, dd.lastY)
      }))
    }, DWELL_MS)
  }

  function updateDropState(clientX: number, clientY: number): void {
    const d = dragRef.current
    const canvas = canvasRef.current
    const docNow = docRef.current
    if (!d || !d.dragging || !canvas || !docNow) return
    d.lastX = clientX
    d.lastY = clientY
    const cr = canvas.getBoundingClientRect()

    // 边缘自动滚屏方向（rAF 循环读取；离开画布即停）
    const inside = clientX >= cr.left && clientX <= cr.right && clientY >= cr.top && clientY <= cr.bottom
    d.scrollDx = inside && clientX < cr.left + EDGE_PAN ? EDGE_STEP
      : inside && clientX > cr.right - EDGE_PAN ? -EDGE_STEP : 0
    d.scrollDy = inside && clientY < cr.top + EDGE_PAN ? EDGE_STEP
      : inside && clientY > cr.bottom - EDGE_PAN ? -EDGE_STEP : 0

    // 找指针下的节点（含非法目标：自身 / 子孙 / 根前后），取距离最近者
    let best: { id: string; mode: DropMode; valid: boolean; rect: DOMRect; dist: number } | null = null
    nodeElsRef.current.forEach((el, id) => {
      const r = el.getBoundingClientRect()
      if (clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) return
      const relY = (clientY - r.top) / Math.max(1, r.height)
      let mode: DropMode = 'child'
      if (relY < 0.28) mode = 'before'
      else if (relY > 0.72) mode = 'after'
      const invalid = id === d.id
        || isDescendant(docNow.root, d.id, id)
        || (mode !== 'child' && id === docNow.root._id)
      const dist = Math.hypot(clientX - (r.left + r.width / 2), clientY - (r.top + r.height / 2))
      if (!best || dist < best.dist) best = { id, mode, valid: !invalid, rect: r, dist }
    })

    const next: DropState | null = best
      ? { id: (best as { id: string }).id, mode: (best as { mode: DropMode }).mode, valid: (best as { valid: boolean }).valid }
      : null
    d.drop = next

    setDropTarget(prev => (
      prev?.id === next?.id && prev?.mode === next?.mode && prev?.valid === next?.valid
        ? prev
        : next
    ))

    // 幽灵非法 → 红
    setGhostInvalid(!!next && !next.valid)

    // 中部：虚线预览连接；上/下：3px 插入线
    const hit = best as { id: string; mode: DropMode; valid: boolean; rect: DOMRect } | null
    if (hit && next?.valid && hit.mode === 'child') {
      showPreview(hit.rect, cr)
      setInsertLine(null)
    } else {
      hidePreview()
      if (hit && hit.mode !== 'child') {
        const danger = !hit.valid
        setInsertLine(prev => {
          const line: InsertLine = {
            left: hit.rect.left - cr.left,
            top: (hit.mode === 'before' ? hit.rect.top - 6 : hit.rect.bottom + 3) - cr.top,
            width: hit.rect.width,
            danger,
          }
          if (prev && prev.left === line.left && prev.top === line.top && prev.width === line.width && prev.danger === line.danger) return prev
          return line
        })
      } else {
        setInsertLine(null)
      }
    }

    syncDwell(next)
  }

  function startDragLoop(): void {
    const d = dragRef.current
    if (!d) return
    const loop = (): void => {
      const cur = dragRef.current
      if (!cur?.dragging) { if (cur) cur.raf = null; return }
      if (cur.scrollDx || cur.scrollDy) {
        viewRef.current = {
          ...viewRef.current,
          x: viewRef.current.x + cur.scrollDx,
          y: viewRef.current.y + cur.scrollDy,
        }
        applyView()
        updateDropState(cur.lastX, cur.lastY)
      }
      cur.raf = requestAnimationFrame(loop)
    }
    d.raf = requestAnimationFrame(loop)
  }

  function buildGhost(sourceEl: HTMLDivElement): { wrapper: HTMLDivElement; clone: HTMLElement } {
    const clone = sourceEl.cloneNode(true) as HTMLElement
    clone.removeAttribute('data-mmid')
    clone.classList.remove('kb-item-in')
    clone.classList.add('pointer-events-none')
    clone.style.left = '0px'
    clone.style.top = '0px'
    clone.style.cursor = 'grabbing'
    clone.style.boxShadow = GHOST_SHADOW
    clone.querySelectorAll('.mm-node-act').forEach(el => el.remove())
    clone.querySelectorAll('input').forEach(el => el.remove())
    const wrapper = document.createElement('div')
    wrapper.dataset.mmGhost = '1'
    wrapper.className = 'pointer-events-none absolute left-0 top-0 z-50'
    wrapper.appendChild(clone)
    return { wrapper, clone }
  }

  function beginDrag(): void {
    const d = dragRef.current
    if (!d || d.dragging) return
    const el = nodeElsRef.current.get(d.id)
    if (!el) { dragRef.current = null; return }
    const r = el.getBoundingClientRect()
    d.dragging = true
    d.grabDX = Math.max(0, Math.min(d.lastX - r.left, r.width))
    d.grabDY = Math.max(0, Math.min(d.lastY - r.top, r.height))
    setDragId(d.id)
    setSelectedId(d.id)
    stopCamAnim()
    clearClickTimer()
    const { wrapper, clone } = buildGhost(el)
    d.ghostEl = wrapper
    d.ghostClone = clone
    ghostLayerRef.current?.appendChild(wrapper)
    moveGhost(d.lastX, d.lastY)
    updateDropState(d.lastX, d.lastY)
    startDragLoop()
  }

  function cleanupDragState(): void {
    const d = dragRef.current
    if (d) {
      cancelDwell(d)
      if (d.raf !== null) cancelAnimationFrame(d.raf)
      d.ghostEl?.remove()
    }
    dragRef.current = null
    setDragId(null)
    setDropTarget(null)
    setInsertLine(null)
    hidePreview()
  }

  function finishDrag(commit: boolean): void {
    const d = dragRef.current
    if (!d) return
    const drop = d.drop
    const id = d.id
    cleanupDragState()
    dragEndedAtRef.current = performance.now()
    if (!commit || !drop || !drop.valid) return
    let moved = false
    mutate(root => {
      moved = moveNode(root, id, drop.id, drop.mode)
      if (moved && drop.mode === 'child') {
        const target = findNode(root, drop.id)
        if (target) target.collapsed = false // 拖进折叠目标：展开，保证落点可见
      }
    })
    if (!moved) return
    pendingVisibleRef.current = id // 布局更新后只做最小平移
    setSelectedId(id)
  }

  function cancelDrag(): void {
    if (!dragRef.current) return
    cleanupDragState()
    dragEndedAtRef.current = performance.now()
  }

  function onNodePointerDown(e: React.PointerEvent<HTMLDivElement>, n: MindMapNode): void {
    if (e.button !== 0) return
    if (editingId === n._id) return
    const t = e.target as HTMLElement
    if (t.closest('.mm-node-act') || t.closest('[data-mm-toggle]') || t.closest('input')) return
    stopCamAnim()
    const id = n._id as string
    setSelectedId(id)
    const d = docRef.current
    if (!d || id === d.root._id) return // 根节点不参与拖拽（moveNode 也会拒绝）
    dragRef.current = {
      id,
      pointerId: e.pointerId,
      sx: e.clientX,
      sy: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      dragging: false,
      grabDX: 0,
      grabDY: 0,
      ghostEl: null,
      ghostClone: null,
      drop: null,
      dwellTarget: null,
      dwellTimer: null,
      raf: null,
      scrollDx: 0,
      scrollDy: 0,
    }
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* noop */ }
  }

  function onNodePointerMove(e: React.PointerEvent<HTMLDivElement>): void {
    const d = dragRef.current
    if (!d || e.pointerId !== d.pointerId) return
    d.lastX = e.clientX
    d.lastY = e.clientY
    if (!d.dragging) {
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) <= DRAG_THRESHOLD) return
      beginDrag()
      return
    }
    moveGhost(e.clientX, e.clientY)
    updateDropState(e.clientX, e.clientY)
  }

  function onNodePointerUp(e: React.PointerEvent<HTMLDivElement>): void {
    const d = dragRef.current
    if (!d) return
    if (d.dragging) finishDrag(true)
    else dragRef.current = null
    try { e.currentTarget.releasePointerCapture(e.pointerId) } catch { /* noop */ }
  }

  function onNodePointerCancel(e: React.PointerEvent<HTMLDivElement>): void {
    cancelDrag()
    try { e.currentTarget.releasePointerCapture(e.pointerId) } catch { /* noop */ }
  }

  function onNodeLostPointerCapture(): void {
    if (dragRef.current) cancelDrag()
  }

  // 窗口失焦 = 拖拽环境不可信：按取消处理（方案 §5.1）
  useEffect(() => {
    const onBlur = (): void => { if (dragRef.current) cancelDrag() }
    window.addEventListener('blur', onBlur)
    return () => window.removeEventListener('blur', onBlur)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // 切到源码视图：画布 DOM 移除，拖拽 / 单击计时器必须清理
  useEffect(() => {
    if (activeView !== 'map') {
      if (dragRef.current) cancelDrag()
      clearClickTimer()
      setCtxMenu(null)
      setLinkPicker(null)
    }
  }, [activeView]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => {
    clearClickTimer()
    stopCamAnim()
    const d = dragRef.current
    if (d) {
      cancelDwell(d)
      if (d.raf !== null) cancelAnimationFrame(d.raf)
      d.ghostEl?.remove()
    }
  }, [clearClickTimer, stopCamAnim])

  // 键盘（F2 / Tab / Ctrl+K / Del，作用于最后选中的节点；菜单/选择器打开或输入框聚焦时不抢）
  useEffect(() => {
    if (activeView !== 'map') return
    const onKey = (e: KeyboardEvent): void => {
      const c = canvasRef.current
      if (!c || c.offsetParent === null) return
      if (ctxMenuOpenRef.current || linkPickerOpenRef.current) return
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      const id = selectedIdRef.current
      const d = docRef.current
      if (!id || !d) return
      const node = findNode(d.root, id)
      if (!node) return
      if (e.key === 'F2') { e.preventDefault(); beginEdit(node) }
      else if (e.key === 'Tab') { e.preventDefault(); addChild(node) }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openLinkPicker(node) }
      else if (e.key === 'Delete') { e.preventDefault(); delNode(node) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [activeView, addChild, beginEdit, delNode, openLinkPicker])

  // ---------------- 导出 ----------------
  const openExport = useCallback(async () => {
    setExportOpen(true); setPreview(false)
    if (!cats.length) { const c = await getKnowledgeCategories().catch(() => []); setCats(c) }
  }, [cats.length])
  const doExport = useCallback(async () => {
    if (!doc) return
    const title = expTitle.trim() || doc.title || doc.root.text
    const md = treeToMarkdown({ ...doc, title })
    const r = await createKnowledgePage({ title, contentMd: md, categoryId: expCat || null }).catch(() => null)
    if (!r) { showToast({ type: 'error', message: '导出失败' }); return }
    setExportOpen(false)
    showToast({ type: 'info', message: `已导出为知识库笔记：${title}` })
    if (r.path) window.dispatchEvent(new CustomEvent('kb-open-note', { detail: { relPath: r.path, from: 'aiTeaching' } }))
  }, [doc, expTitle, expCat])

  const setViewSafe = useCallback((v: 'map' | 'source') => {
    if (view !== undefined) onViewChange?.(v)
    else setInternalView(v)
  }, [view, onViewChange])

  /** 复制仓库相对路径（工具条自带，替代 FilePane 动作行的那一枚）。 */
  const copyPath = useCallback(() => {
    if (!relPath) return
    void navigator.clipboard
      .writeText(relPath)
      .then(() => showToast({ type: 'info', message: '已复制路径' }))
      .catch(() => { /* 剪贴板不可用时静默：辅助动作，不该打断阅读 */ })
  }, [relPath])

  const saveSource = useCallback(async () => {
    const rid = rootIdRef.current
    if (!rid) { showToast({ type: 'error', message: '尚未打开仓库' }); return }
    if (!parseMindmap(srcDraft)) { showToast({ type: 'error', message: '不是合法思维导图 JSON（需保留 kind:"mindmap" 与 root）' }); return }
    const res = await workspaceWriteFile(rid, relPath, srcDraft, mtimeRef.current).catch(() => null)
    if (!res || res.ok === false) { showToast({ type: 'error', message: '保存失败' }); return }
    showToast({ type: 'info', message: '已保存，重新渲染' })
    await load()
    setViewSafe('map')
  }, [srcDraft, relPath, load, setViewSafe])

  const srcPreview = useMemo(() => (doc ? treeToMarkdown({ ...doc, title: expTitle.trim() || doc.title }) : ''), [doc, expTitle])
  const canUndo = undoRef.current.length > 0
  const canRedo = redoRef.current.length > 0
  const ctxNode = ctxMenu && doc ? findNode(doc.root, ctxMenu.id) : null

  return (
    <div className="kb-mm-root h-full w-full flex flex-col min-h-0">
      {/* 工具条：单行 34px。容器查询（.kb-mm-root，见 styles/index.css）——
          宽态（≥720）图标 + 文字；窄态只留图标（data-tip / aria-label 保留全文）；
          <420 时「· N 节点」让位给标题。 */}
      <div className="kb-mm-toolbar shrink-0 h-[34px] flex items-center gap-1.5 px-2.5 border-b border-[var(--border-color)] text-[12px] select-none">
        <Network size={13} className="shrink-0 text-[var(--text-muted)]" />
        {searchOpen ? (
          <span className="min-w-0 flex-1 flex items-center">
            <span className="kb-field flex h-6 min-w-0 max-w-[300px] flex-1 items-center gap-1.5 rounded-md px-2">
              <Search size={12} className="shrink-0 text-[var(--text-muted)]" />
              <input
                autoFocus
                data-mm-search
                value={searchText}
                onChange={e => setSearchText(e.target.value)}
                onKeyDown={e => {
                  e.stopPropagation() // 防止 PageEditor 的 window Escape 关页签 / 全局快捷键抢键
                  if (e.key === 'Enter') { e.preventDefault(); runSearch() }
                  else if (e.key === 'Escape') { e.preventDefault(); setSearchOpen(false); setSearchText('') }
                }}
                placeholder="搜索节点"
                aria-label="搜索节点"
                className="kb-field-control min-w-0 flex-1 text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
            </span>
          </span>
        ) : (
          <span className="min-w-0 flex-1 flex items-center gap-1 text-[var(--text-primary)]">
            <span
              className="min-w-0 truncate font-medium"
              data-tip={doc?.title || '思维导图'}
              aria-label={doc?.title || '思维导图'}
            >
              {doc?.title || '思维导图'}
            </span>
            <span className="kb-mm-tool-count shrink-0 font-normal text-[var(--text-muted)]">
              · {doc ? countNodes(doc.root) : 0} 节点
            </span>
          </span>
        )}
        {activeView === 'map' && doc && saveState !== 'saved' && (
          <span className="shrink-0 text-[10.5px] text-[var(--text-muted)]">{saveState === 'saving' ? '保存中…' : '未保存'}</span>
        )}
        <div className="shrink-0 flex items-center gap-0.5">
          {activeView === 'map' && doc && (
            <>
              <ToolBtn tool="undo" icon={Undo2} label="撤销" tip="撤销 (Ctrl+Z)" onClick={undo} disabled={!canUndo} />
              <ToolBtn tool="redo" icon={Redo2} label="重做" tip="重做 (Ctrl+Y)" onClick={redo} disabled={!canRedo} />
              <span className="mx-0.5 h-4 w-px shrink-0 bg-[var(--border-color)]" />
              <ToolBtn tool="fit" icon={Frame} label="适应画布" tip="适应画布（复位）" onClick={fit} />
              <ToolBtn tool="expand-all" icon={CirclePlus} label="全部展开" tip="展开全部节点" onClick={expandAll} />
              <ToolBtn tool="fold-all" icon={CircleMinus} label="全部折叠" tip="折叠到一级" onClick={foldAll} />
              <ToolBtn tool="search" icon={Search} label="" tip={searchOpen ? '关闭搜索' : '搜索节点'} onClick={toggleSearch} />
              <span className="mx-0.5 h-4 w-px shrink-0 bg-[var(--border-color)]" />
              {showExport && (
                <ToolBtn tool="export" icon={FileDown} label="导出为笔记" tip="导出为知识库笔记" onClick={() => void openExport()} accent />
              )}
            </>
          )}
          {showSource && view === undefined && (
            <ToolBtn
              tool="source"
              icon={Code2}
              label={activeView === 'source' ? '返回导图' : '查看源码'}
              tip={activeView === 'source' ? '返回导图' : '查看 / 编辑 JSON 源码'}
              onClick={() => setInternalView(activeView === 'source' ? 'map' : 'source')}
            />
          )}
          {activeView === 'map' && doc && (
            <span className="mx-0.5 h-4 w-px shrink-0 bg-[var(--border-color)]" />
          )}
          <ToolBtn tool="reload" icon={RefreshCw} label="重读" tip="重读磁盘文件" onClick={() => void load()} />
          <ToolBtn tool="copy" icon={Copy} label="复制路径" tip="复制仓库相对路径" onClick={copyPath} />
        </div>
      </div>

      {/* 内容区 */}
      {loadErr ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-2 px-6 text-center text-[12px] text-[var(--text-muted)]">
          <div>{loadErr}</div>
          <button type="button" onClick={() => void load()} className="text-[var(--accent)] hover:underline">重试</button>
        </div>
      ) : activeView === 'source' ? (
        <div key="mm-source" className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0">
            <MonacoPane
              doc={{ relPath, modelPath: `mindmap://${relPath}`, content: srcDraft, language: 'json', binary: false, editable: true, truncated: false, size: srcDraft.length }}
              onChange={(_rel, v) => setSrcDraft(v)}
              dimEnabled={false}
              editorOptions={{ minimap: { enabled: false }, wordWrap: 'on', lineNumbers: 'on', scrollBeyondLastLine: false }}
            />
          </div>
          <div className="shrink-0 flex items-center gap-2 px-3 py-2 border-t border-[var(--border-color)] text-[11px] text-[var(--text-muted)]">
            <span className="min-w-0 flex-1 truncate">编辑后点「保存并重新渲染」。保留 <code className="px-1 rounded bg-[var(--bg-secondary)]">kind:"mindmap"</code>，否则下次打开不再识别为导图。</span>
            <div className="shrink-0 flex items-center gap-1.5">
              <button type="button" onClick={() => setViewSafe('map')}
                className="px-2 py-0.5 rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] transition-colors">取消</button>
              <button type="button" onClick={() => void saveSource()}
                className="px-2 py-0.5 rounded-md bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] transition-colors">保存并重新渲染</button>
            </div>
          </div>
        </div>
      ) : (
        <div
          key="mm-map"
          ref={canvasRef}
          tabIndex={0}
          className="mm-canvas relative flex-1 min-h-0 overflow-hidden cursor-grab outline-none"
          style={{ background: 'radial-gradient(circle at 1px 1px, var(--border-color) 1px, transparent 0) 0 0/18px 18px' }}
          onPointerDown={onCanvasPointerDown}
          onPointerMove={onCanvasPointerMove}
          onPointerUp={onCanvasPointerUp}
          onPointerCancel={onCanvasPointerUp}
          onContextMenu={e => e.preventDefault()}
        >
          <div ref={stageRef} className="absolute left-0 top-0 origin-top-left will-change-transform">
            <svg className="absolute left-0 top-0 overflow-visible pointer-events-none" width={layout?.width ?? 0} height={layout?.height ?? 0}>
              {layout?.edges.map((e, i) => {
                const x1 = e.from.x + NODE_W, y1 = e.from.y + NODE_H / 2
                const x2 = e.to.x, y2 = e.to.y + NODE_H / 2
                const dx = Math.max(24, (x2 - x1) * 0.5)
                return (
                  <path key={i} d={`M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`}
                    fill="none" strokeWidth={1.6}
                    stroke={hasLink(e.to.node) ? 'var(--accent)' : 'var(--border-color)'}
                    strokeOpacity={hasLink(e.to.node) ? 0.5 : 1} />
                )
              })}
            </svg>
            {layout?.nodes.map((ln) => {
              const n = ln.node
              const id = n._id as string
              const isRoot = ln.depth === 0
              const linked = hasLink(n)
              const isDrop = dropTarget?.id === id
              const dropChild = isDrop && !!dropTarget?.valid && dropTarget.mode === 'child'
              const dropBad = isDrop && !dropTarget?.valid
              const cls = isRoot
                ? 'bg-[var(--accent)]/10 border-[var(--accent)] text-[var(--accent)] font-semibold'
                : linked
                  ? 'bg-[var(--bg-primary)] border-dashed border-[var(--accent)] text-[var(--accent)]'
                  : 'bg-[var(--bg-primary)] border-[var(--border-color)] text-[var(--text-primary)]'
              const clickable = ln.hasChildren || linked
              const dropCls = dropBad
                ? ' ring-2 ring-[var(--danger)]'
                : dropChild ? ' ring-2 ring-[var(--accent)]' : ''
              const hiddenCount = n.children?.reduce((sum, c) => sum + countNodes(c), 0) ?? 0
              return (
                <div
                  key={id}
                  ref={(el) => { if (el) nodeElsRef.current.set(id, el); else nodeElsRef.current.delete(id) }}
                  data-mmid={id}
                  className={`mm-node group kb-item-in absolute flex items-center gap-[7px] px-2.5 rounded-[10px] border shadow-sm text-[12.5px] select-none transition-colors ${cls}${clickable ? ' cursor-pointer hover:border-[var(--accent)]' : ''}${dropCls}${dragId === id ? ' opacity-[0.35]' : ''}`}
                  style={{ left: ln.x, top: ln.y, width: NODE_W, height: NODE_H }}
                  onPointerDown={e => onNodePointerDown(e, n)}
                  onPointerMove={onNodePointerMove}
                  onPointerUp={onNodePointerUp}
                  onPointerCancel={onNodePointerCancel}
                  onLostPointerCapture={onNodeLostPointerCapture}
                  onClick={() => onNodeClick(n)}
                  onDoubleClick={() => onNodeDoubleClick(n)}
                  onContextMenu={e => onNodeContextMenu(e, n)}
                >
                  {editingId === id ? (
                    <input
                      autoFocus
                      value={editingText}
                      onChange={e => setEditingText(e.target.value)}
                      onPointerDown={e => e.stopPropagation()}
                      onClick={e => e.stopPropagation()}
                      onDoubleClick={e => e.stopPropagation()}
                      onKeyDown={e => {
                        e.stopPropagation() // 同上：Esc 取消改名时不要把整页关掉
                        if (e.key === 'Enter') { e.preventDefault(); commitEdit() }
                        else if (e.key === 'Escape') { e.preventDefault(); setEditingId(null) }
                      }}
                      onBlur={commitEdit}
                      className="kb-field-control min-w-0 flex-1 text-[12.5px] text-[var(--text-primary)]"
                    />
                  ) : (
                    <>
                      <span className={`min-w-0 flex-1 truncate ${ln.hasChildren ? 'pr-5' : ''}`}>{n.text}</span>
                      {/* 链接视觉：右上角 12px 链接图标，title = refTitle || ref（方案 §5.4） */}
                      {linked && (
                        <span
                          data-mm-link-badge
                          data-tip={linkTitle(n)}
                          aria-label={linkTitle(n)}
                          className="absolute -top-1.5 -right-1.5 z-[3] grid h-3 w-3 place-items-center rounded-full bg-[var(--accent)] text-white shadow-[0_0_0_2px_var(--bg-primary)]"
                        >
                          <Link2 size={8} strokeWidth={2.4} />
                        </span>
                      )}
                      {/* 折叠箭头独立：stopPropagation，只折叠不跳链接 */}
                      {ln.hasChildren && (
                        <button
                          type="button"
                          data-mm-toggle
                          data-mm-no-drag
                          data-tip={n.collapsed ? `展开（${hiddenCount}）` : '折叠'}
                          aria-label={n.collapsed ? `展开（${hiddenCount}）` : '折叠'}
                          onPointerDown={e => e.stopPropagation()}
                          onClick={e => { e.stopPropagation(); toggleFold(n) }}
                          onDoubleClick={e => e.stopPropagation()}
                          className="absolute right-1 top-1/2 z-[4] flex h-5 min-w-[19px] -translate-y-1/2 items-center justify-center gap-px rounded-[5px] px-[3px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                        >
                          {n.collapsed && <span className="text-[9px] leading-none tabular-nums">{hiddenCount}</span>}
                          <ChevronDown size={11} className={`kb-chevron shrink-0 ${n.collapsed ? '-rotate-90' : ''}`} />
                        </button>
                      )}
                    </>
                  )}
                  {/* 悬停操作：加子节点 / 删除（左上角，让出右上角链接图标） */}
                  {editingId !== id && (
                    <span className="mm-node-act absolute -top-2.5 left-1 hidden group-hover:flex items-center gap-0.5 z-10">
                      <button type="button" data-tip="添加子节点" aria-label="添加子节点"
                        onPointerDown={e => e.stopPropagation()}
                        onClick={e => { e.stopPropagation(); addChild(n) }}
                        className="w-4 h-4 rounded-full bg-[var(--accent)] text-white flex items-center justify-center hover:bg-[var(--accent-hover)]"><Plus size={10} /></button>
                      {!isRoot && (
                        <button type="button" data-tip="删除节点" aria-label="删除节点"
                          onPointerDown={e => e.stopPropagation()}
                          onClick={e => { e.stopPropagation(); delNode(n) }}
                          className="w-4 h-4 rounded-full bg-[var(--bg-secondary)] border border-[var(--border-color)] text-[var(--text-secondary)] flex items-center justify-center hover:bg-[var(--danger)]/15 hover:text-[var(--danger)]"><X size={10} /></button>
                      )}
                    </span>
                  )}
                </div>
              )
            })}
          </div>

          {/* 拖拽覆盖层：幽灵（DOM 克隆）/ 虚线预览 / 3px 插入线 */}
          <svg className="pointer-events-none absolute inset-0 z-30 h-full w-full overflow-visible" aria-hidden>
            <path ref={previewRef} d="" fill="none" stroke="var(--accent)" strokeWidth={1.5} strokeDasharray="5 5" style={{ opacity: 0 }} />
          </svg>
          {insertLine && (
            <div
              data-mm-insert-line
              aria-hidden
              className="pointer-events-none absolute z-40 h-[3px] rounded-full"
              style={{ left: insertLine.left, top: insertLine.top, width: insertLine.width, background: insertLine.danger ? 'var(--danger)' : 'var(--accent)' }}
            >
              <span
                className="absolute -left-1 -top-[2px] h-[7px] w-[7px] rounded-full"
                style={{ background: insertLine.danger ? 'var(--danger)' : 'var(--accent)' }}
              />
            </div>
          )}
          <div ref={ghostLayerRef} className="pointer-events-none absolute inset-0 z-50" />

          {/* 缩放条 */}
          <div className="mm-zoombar absolute right-3 bottom-3 z-30 flex items-center gap-0.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] p-1 shadow-sm">
            <button type="button" data-tip="缩小" aria-label="缩小" onClick={() => zoomBy(1 / 1.15)}
              className="w-6 h-6 rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors">−</button>
            <button type="button" data-tip="重置 100%" aria-label="重置 100%" onClick={() => { stopCamAnim(); viewRef.current = { ...viewRef.current, s: 1 }; applyView() }}
              className="w-6 h-6 rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors">⤾</button>
            <button type="button" data-tip="放大" aria-label="放大" onClick={() => zoomBy(1.15)}
              className="w-6 h-6 rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors">+</button>
          </div>
        </div>
      )}

      {/* 节点右键菜单（portal；动作都走 mutate） */}
      {ctxMenu && ctxNode && (
        <MindMapContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          hasLink={hasLink(ctxNode)}
          isRoot={ctxNode._id === doc?.root._id}
          onRename={() => beginEdit(ctxNode)}
          onAddChild={() => addChild(ctxNode)}
          onAddLink={() => openLinkPicker(ctxNode, ctxMenu.x, ctxMenu.y)}
          onRemoveLink={() => removeLink(ctxNode)}
          onDelete={() => delNode(ctxNode)}
          onClose={() => setCtxMenu(null)}
        />
      )}

      {/* 页面链接选择器 */}
      {linkPicker && (
        <MindMapLinkPicker
          x={linkPicker.x}
          y={linkPicker.y}
          excludePath={relPath}
          onPick={pick => { applyLink(linkPicker.id, pick) }}
          onClose={() => setLinkPicker(null)}
        />
      )}

      {/* 导出面板（行内，非模态） */}
      {exportOpen && (
        <div className="shrink-0 border-t border-[var(--border-color)] bg-[var(--bg-primary)] px-3.5 py-3">
          <div className="text-[12.5px] font-medium mb-2.5">
            导出为知识库笔记
            <span className="ml-2 font-normal text-[11px] text-[var(--text-muted)]">将同时写入多级大纲 + Mermaid 代码块</span>
          </div>
          <div className="flex flex-wrap gap-3">
            <label className="flex flex-col gap-1 text-[11px] text-[var(--text-secondary)]">
              标题
              <input value={expTitle} onChange={e => setExpTitle(e.target.value)}
                className="min-w-[180px] rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]" />
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-[var(--text-secondary)]">
              分类
              <select value={expCat} onChange={e => setExpCat(e.target.value)}
                className="min-w-[180px] rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]">
                <option value="">（未分类）</option>
                {cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
          </div>
          <button type="button" onClick={() => setPreview(v => !v)}
            className="mt-2.5 text-[11.5px] text-[var(--accent)] hover:underline">{preview ? '预览 Markdown ▴' : '预览 Markdown ▾'}</button>
          {preview && (
            <pre className="mt-2 max-h-[180px] overflow-auto rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] px-3 py-2 text-[11.5px] leading-relaxed text-[var(--text-secondary)] whitespace-pre-wrap">{srcPreview}</pre>
          )}
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" onClick={() => setExportOpen(false)}
              className="px-2.5 py-1 rounded-md text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] transition-colors">取消</button>
            <button type="button" onClick={() => void doExport()}
              className="px-3 py-1 rounded-md bg-[var(--accent)] text-white text-[12px] hover:bg-[var(--accent-hover)] transition-colors">确认导出</button>
          </div>
        </div>
      )}
    </div>
  )
}
