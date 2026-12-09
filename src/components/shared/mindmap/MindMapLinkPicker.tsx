/**
 * 思维导图 · 页面链接选择器（docs/mindmap-interaction-plan.md §5.3）。
 *
 * 数据来自 `getKnowledgePages()`（只读索引，不建页 / 不建标签），候选由纯函数
 * `suggestMindMapLinkTargets` 过滤 / 排序 / 截断。380×440 浮层，搜索 + 类型图标 +
 * 标题 + 仓库相对路径；键盘 ↑↓ / Enter / Esc，鼠标可选；无结果时不显示空态句子。
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { File, FileImage, FileJson, FileText, FileType, Search, type LucideIcon } from 'lucide-react'
import { getKnowledgePages } from '../../../lib/ipc'
import {
  mindMapLinkKind, normalizeRelPath, suggestMindMapLinkTargets,
  type MindMapLinkKind, type MindMapLinkPick,
} from '../../../lib/mindmapLink'
import type { KnowledgePage } from '../../../types/index'

const KIND_ICON: Record<MindMapLinkKind, LucideIcon> = {
  md: FileText,
  txt: FileType,
  pdf: FileType,
  image: FileImage,
  mindmap: FileJson,
  file: File,
}

export interface MindMapLinkPickerProps {
  /** 锚点（屏幕坐标；来自右键菜单或节点矩形） */
  x: number
  y: number
  /** 当前导图自身（仓库相对路径）：从候选中排除 */
  excludePath?: string
  onPick: (pick: MindMapLinkPick) => void
  onClose: () => void
}

export function MindMapLinkPicker({ x, y, excludePath, onPick, onClose }: MindMapLinkPickerProps) {
  const [pages, setPages] = useState<KnowledgePage[]>([])
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const panelRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<CSSProperties>({ left: x, top: y })
  const [origin, setOrigin] = useState('top left')

  useEffect(() => {
    let alive = true
    getKnowledgePages()
      .then((list) => { if (alive) setPages(Array.isArray(list) ? list : []) })
      .catch(() => { if (alive) setPages([]) })
    return () => { alive = false }
  }, [])

  const items = useMemo(
    () => suggestMindMapLinkTargets(query, pages, { excludePath, limit: 50 }),
    [query, pages, excludePath],
  )

  useEffect(() => {
    setActive((a) => (items.length ? Math.min(Math.max(a, 0), items.length - 1) : -1))
  }, [items])

  // 键盘选中项滚进可视区（浮层较小，长列表必须跟随）
  useEffect(() => {
    if (active < 0) return
    const el = listRef.current?.querySelector<HTMLElement>(`[data-mm-pick-index="${active}"]`)
    try { el?.scrollIntoView({ block: 'nearest' }) } catch { /* noop */ }
  }, [active])

  // 实测尺寸后钳进视口（12px 边距；与方案 §5.3 的 380×440 一致）
  useLayoutEffect(() => {
    const el = panelRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const left = Math.max(12, Math.min(x, window.innerWidth - r.width - 12))
    const top = Math.max(12, Math.min(y, window.innerHeight - r.height - 12))
    setPos({ left, top })
    setOrigin(`${top < y ? 'bottom' : 'top'} ${left < x ? 'right' : 'left'}`)
  }, [x, y])

  useEffect(() => {
    // 同右键菜单：PageEditor 的 Escape 会关页签，必须在捕获阶段拦下
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  const choose = (page: KnowledgePage | undefined): void => {
    if (!page?.path) return
    const path = normalizeRelPath(page.path)
    onPick({ id: page.id, path, title: page.title || path, kind: mindMapLinkKind(page) })
    onClose()
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[80] kb-pop-layer"
      onMouseDown={onClose}
      onContextMenu={(e) => { e.preventDefault(); onClose() }}
    >
      <div
        ref={panelRef}
        data-mm-link-picker
        className="absolute flex h-[440px] max-h-[calc(100vh-24px)] w-[380px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] shadow-xl kb-pop"
        style={{ ...pos, transformOrigin: origin }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 border-b border-[var(--border-color)] p-2.5">
          <div className="kb-field flex h-[34px] items-center gap-2 rounded-[7px] px-2.5">
            <Search size={14} className="shrink-0 text-[var(--text-muted)]" />
            <input
              autoFocus
              value={query}
              data-mm-link-search
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation()
                if (e.key === 'ArrowDown') {
                  e.preventDefault()
                  if (items.length) setActive((a) => Math.min((a < 0 ? -1 : a) + 1, items.length - 1))
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault()
                  if (items.length) setActive((a) => Math.max((a < 0 ? items.length : a) - 1, 0))
                } else if (e.key === 'Enter') {
                  e.preventDefault()
                  choose(items[active])
                } else if (e.key === 'Escape') {
                  e.preventDefault()
                  onClose()
                }
              }}
              placeholder="搜索页面"
              aria-label="搜索页面"
              className="kb-field-control min-w-0 flex-1 text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
          </div>
        </div>

        <div ref={listRef} className="min-h-0 flex-1 overflow-auto p-[5px]" role="listbox" aria-label="知识库页面">
          {items.map((page, i) => {
            const kind = mindMapLinkKind(page)
            const Icon = KIND_ICON[kind]
            const isActive = i === active
            return (
              <button
                key={`${page.id}:${page.path}`}
                type="button"
                role="option"
                aria-selected={isActive}
                data-mm-pick-index={i}
                data-mm-pick-path={page.path}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(page)}
                className={`flex h-[52px] w-full items-center gap-2.5 rounded-[7px] px-[9px] text-left transition-colors ${
                  isActive
                    ? 'bg-[var(--bg-hover)] shadow-[inset_2px_0_0_var(--accent)]'
                    : 'hover:bg-[var(--bg-hover)]'
                }`}
              >
                <span className="grid h-[27px] w-[27px] shrink-0 place-items-center rounded-md bg-[var(--bg-primary)] text-[var(--text-secondary)]">
                  <Icon size={14} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] leading-snug text-[var(--text-primary)]">{page.title || page.path}</span>
                  <span className="mt-0.5 block truncate font-mono text-[9.5px] leading-snug text-[var(--text-secondary)]">{page.path}</span>
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </div>,
    document.body,
  )
}
