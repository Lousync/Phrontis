import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'

/**
 * 阅读器侧栏伸缩 + Ctrl/Cmd+B（方案 docs/single-file-reader-plan.md §13.1）。
 *
 * 三处阅读器共用（R2 先落、R1 复用）：MD / PDF / EPUB 的侧栏宽度与开合状态。
 * 接口已按方案冻结 —— 新增能力请同步改方案，别只改这里（R1 按此签名直接接入）。
 *
 * 行为口径：
 * - 宽度存 `localStorage['reader.sidebar.<kind>.width']`；缺省 / 非法值回 `defaultWidth`，clamp `[min,max]`。
 * - Ctrl+B / Cmd+B 只在 `enabled`（= 单文件阅读器窗口）时绑定：
 *   `window` **捕获阶段**拦截（Monaco / 输入框聚焦也生效），`preventDefault` + `stopPropagation`，忽略 repeat。
 * - 拖拽：手柄 5px、`col-resize`、`touch-action:none`、`setPointerCapture`；
 *   拖动期间直接改宽度（消费方据此关闭 transition，不做重排），双击复位默认宽度。
 * - 主窗口里的 PDF/EPUB（书架 / 知识库 / AI 教学）传 `enabled:false`：固定宽度、不抢 Ctrl+B。
 */

export type ResizableSidebarKind = 'md' | 'pdf' | 'epub'

export interface UseResizableSidebarOptions {
  kind: ResizableSidebarKind
  defaultWidth: number
  min: number
  max: number
  /** 只在 reader-window 开启 Ctrl+B；书架/知识库里的 PDF/EPUB 仍用固定宽度 */
  enabled?: boolean
  /** 拖拽结束（pointerup / 双击复位）后回调，用于 PDF fitWidth / EPUB 重新分页 */
  onCommit?: (width: number) => void
}

export interface ResizableSidebarResizerProps {
  onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void
  onPointerMove: (e: ReactPointerEvent<HTMLElement>) => void
  onPointerUp: (e: ReactPointerEvent<HTMLElement>) => void
  onDoubleClick: () => void
}

export interface ResizableSidebar {
  width: number
  open: boolean
  setOpen: (v: boolean) => void
  toggle: () => void
  resizing: boolean
  reset: () => void
  resizerProps: ResizableSidebarResizerProps
}

const STORAGE_PREFIX = 'reader.sidebar.'

function storageKey(kind: ResizableSidebarKind): string {
  return `${STORAGE_PREFIX}${kind}.width`
}

function clampWidth(n: number, min: number, max: number): number {
  const lo = Math.min(min, max)
  const hi = Math.max(min, max)
  if (!Number.isFinite(n)) return lo
  return Math.min(hi, Math.max(lo, Math.round(n)))
}

/** 读持久化宽度：缺省 / 非法值（NaN、≤0、格式坏）一律回落 defaultWidth，再 clamp。 */
function readStoredWidth(
  kind: ResizableSidebarKind,
  defaultWidth: number,
  min: number,
  max: number,
): number {
  const fallback = clampWidth(defaultWidth, min, max)
  try {
    const raw = window.localStorage.getItem(storageKey(kind))
    if (raw === null) return fallback
    const n = Number(raw)
    if (!Number.isFinite(n) || n <= 0) return fallback
    return clampWidth(n, min, max)
  } catch {
    // localStorage 不可用（隐私模式 / 配额异常）：不阻塞阅读，退回默认宽度
    return fallback
  }
}

function persistWidth(kind: ResizableSidebarKind, width: number): void {
  try {
    window.localStorage.setItem(storageKey(kind), String(Math.round(width)))
  } catch {
    /* 持久化失败不影响本次阅读 */
  }
}

export function useResizableSidebar({
  kind,
  defaultWidth,
  min,
  max,
  enabled = true,
  onCommit,
}: UseResizableSidebarOptions): ResizableSidebar {
  const [width, setWidth] = useState<number>(() => (
    enabled
      ? readStoredWidth(kind, defaultWidth, min, max)
      : clampWidth(defaultWidth, min, max)
  ))
  const widthRef = useRef(width)
  const [open, setOpen] = useState(true)
  const [resizing, setResizing] = useState(false)

  /** 拖拽起点（null = 未在拖） */
  const dragRef = useRef<{ pointerId: number; startX: number; startWidth: number } | null>(null)
  /** pointerdown 时挂上的原生兜底监听（capture 丢失 / 指针在窗口外抬起） */
  const detachNativeRef = useRef<(() => void) | null>(null)
  /** onCommit 最新引用：拖拽期间消费方可能重渲染换闭包 */
  const onCommitRef = useRef(onCommit)
  useEffect(() => { onCommitRef.current = onCommit }, [onCommit])

  const applyWidth = useCallback((next: number) => {
    const w = clampWidth(next, min, max)
    widthRef.current = w
    setWidth(w)
  }, [min, max])

  const finishDrag = useCallback(() => {
    if (!dragRef.current) return
    dragRef.current = null
    detachNativeRef.current?.()
    detachNativeRef.current = null
    setResizing(false)
    persistWidth(kind, widthRef.current)
    onCommitRef.current?.(widthRef.current)
  }, [kind])

  /** 卸载时清掉可能在途的拖拽监听 */
  useEffect(() => () => {
    detachNativeRef.current?.()
    detachNativeRef.current = null
    dragRef.current = null
  }, [])

  // enabled 切换（main 窗口 ↔ 阅读器窗口）：关闭时固定默认宽；开启时回到持久化宽度
  useEffect(() => {
    const next = enabled
      ? readStoredWidth(kind, defaultWidth, min, max)
      : clampWidth(defaultWidth, min, max)
    applyWidth(next)
  }, [enabled, kind, defaultWidth, min, max, applyWidth])

  // Ctrl/Cmd+B：只有 enabled 绑定；捕获阶段保证 Monaco / 输入框聚焦也生效
  useEffect(() => {
    if (!enabled) return
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return
      if (!(e.ctrlKey || e.metaKey)) return
      if (e.altKey || e.shiftKey) return
      if (e.key.toLowerCase() !== 'b') return
      e.preventDefault()
      e.stopPropagation()
      setOpen((v) => !v)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [enabled])

  const reset = useCallback(() => {
    const w = clampWidth(defaultWidth, min, max)
    applyWidth(w)
    persistWidth(kind, w)
    onCommitRef.current?.(w)
  }, [applyWidth, defaultWidth, kind, min, max])

  const toggle = useCallback(() => setOpen((v) => !v), [])

  const onPointerDown = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    if (!enabled || e.button !== 0) return
    // 压掉浏览器默认的文本选择 / 拖拽启动
    e.preventDefault()
    dragRef.current = { pointerId: e.pointerId, startX: e.clientX, startWidth: widthRef.current }
    setResizing(true)
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* 不支持则靠 window 监听兜底 */ }
    // 指针在窗口外抬起 / capture 意外丢失时也能收尾（finishDrag 幂等）
    const up = () => finishDrag()
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    detachNativeRef.current = () => {
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [enabled, finishDrag])

  const onPointerMove = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    const d = dragRef.current
    if (!d || d.pointerId !== e.pointerId) return
    applyWidth(d.startWidth + (e.clientX - d.startX))
  }, [applyWidth])

  const onPointerUp = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    const d = dragRef.current
    if (!d || d.pointerId !== e.pointerId) return
    try { e.currentTarget.releasePointerCapture(e.pointerId) } catch { /* 已释放 */ }
    finishDrag()
  }, [finishDrag])

  const onDoubleClick = useCallback(() => {
    if (!enabled) return
    reset()
  }, [enabled, reset])

  return {
    width,
    open,
    setOpen,
    toggle,
    resizing,
    reset,
    resizerProps: { onPointerDown, onPointerMove, onPointerUp, onDoubleClick },
  }
}
