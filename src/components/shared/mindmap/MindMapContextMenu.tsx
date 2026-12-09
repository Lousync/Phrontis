/**
 * 思维导图 · 节点右键菜单（docs/mindmap-interaction-plan.md §5.2）。
 *
 * 只负责长相 / portal / 视口钳位 / 关闭口径；动作由 MindMapView 注入。
 * 关闭：点外部（满屏透明层）/ Esc / 滚轮 / 滚动。面板 position: fixed，z-index 70，
 * 高于画布覆盖层（ghost 50 / 插入线 40）与工具条。
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { Link2, Link2Off, Pencil, Plus, Trash2, type LucideIcon } from 'lucide-react'

interface MenuItem {
  key: string
  label: string
  icon: LucideIcon
  note?: string
  danger?: boolean
  disabled?: boolean
  onSelect: () => void
}

export interface MindMapContextMenuProps {
  x: number
  y: number
  hasLink: boolean
  isRoot: boolean
  onRename: () => void
  onAddChild: () => void
  onAddLink: () => void
  onRemoveLink: () => void
  onDelete: () => void
  onClose: () => void
}

export function MindMapContextMenu({
  x, y, hasLink, isRoot, onRename, onAddChild, onAddLink, onRemoveLink, onDelete, onClose,
}: MindMapContextMenuProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<CSSProperties>({ left: x, top: y })
  const [origin, setOrigin] = useState('top left')

  // 实测尺寸后钳进视口（与 FileContextMenu / useContextMenuPosition 同口径：8px 边距）
  useLayoutEffect(() => {
    const el = panelRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const left = Math.max(8, Math.min(x, window.innerWidth - r.width - 8))
    const top = Math.max(8, Math.min(y, window.innerHeight - r.height - 8))
    setPos({ left, top })
    setOrigin(`${top < y ? 'bottom' : 'top'} ${left < x ? 'right' : 'left'}`)
  }, [x, y, hasLink, isRoot])

  useEffect(() => {
    // ★ capture + stopPropagation：PageEditor 也监听 window keydown 的 Escape（关当前页签）。
    //   冒泡阶段 stopPropagation 拦不住同元素的兄弟监听，必须在捕获阶段先把事件掐掉。
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      onClose()
    }
    const onScroll = (): void => onClose()
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('wheel', onScroll, { capture: true, passive: true })
    window.addEventListener('scroll', onScroll, { capture: true })
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('wheel', onScroll, { capture: true })
      window.removeEventListener('scroll', onScroll, { capture: true })
    }
  }, [onClose])

  const items: Array<MenuItem | { separator: true }> = [
    { key: 'rename', label: '重命名', icon: Pencil, note: 'F2', onSelect: onRename },
    { key: 'add-child', label: '添加子节点', icon: Plus, note: 'Tab', onSelect: onAddChild },
    { key: 'add-link', label: '添加链接', icon: Link2, note: 'Ctrl+K', onSelect: onAddLink },
  ]
  if (hasLink) {
    items.push({ key: 'remove-link', label: '移除链接', icon: Link2Off, onSelect: onRemoveLink })
  }
  items.push({ separator: true })
  items.push({
    key: 'delete',
    label: '删除',
    icon: Trash2,
    note: 'Del',
    danger: true,
    disabled: isRoot,
    onSelect: onDelete,
  })

  return createPortal(
    <div
      className="fixed inset-0 z-[70] kb-pop-layer"
      onMouseDown={onClose}
      onContextMenu={(e) => { e.preventDefault(); onClose() }}
    >
      <div
        ref={panelRef}
        data-mm-ctx
        role="menu"
        className="absolute min-w-[172px] rounded-[10px] border border-[var(--border-color)] bg-[var(--bg-secondary)] p-[5px] shadow-xl kb-pop"
        style={{ ...pos, transformOrigin: origin }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {items.map((it, i) => 'separator' in it ? (
          <div key={`sep-${i}`} aria-hidden className="my-1 h-px bg-[var(--border-color)]" />
        ) : (
          <button
            key={it.key}
            type="button"
            role="menuitem"
            data-mm-ctx-item={it.key}
            disabled={it.disabled}
            onClick={() => { it.onSelect(); onClose() }}
            className={`flex w-full items-center gap-2 rounded-md px-2.5 py-[6px] text-left text-[12.5px] leading-snug transition-colors disabled:cursor-default disabled:opacity-40 ${
              it.danger
                ? 'text-[var(--danger)] hover:bg-[var(--bg-hover)]'
                : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <it.icon size={14} className={`shrink-0 ${it.danger ? 'text-[var(--danger)]' : 'text-[var(--text-muted)]'}`} />
            <span className="min-w-0 truncate">{it.label}</span>
            {it.note && <span className="ml-auto shrink-0 pl-2.5 text-[10px] text-[var(--text-secondary)]">{it.note}</span>}
          </button>
        ))}
      </div>
    </div>,
    document.body,
  )
}
