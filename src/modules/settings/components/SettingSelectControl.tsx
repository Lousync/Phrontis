import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { AnchoredLayer } from '../../../components/shared/AnchoredLayer'
import type { SelectOption } from './SettingSelect'

/**
 * 控件版下拉（v3.67.0）：只渲染下拉框本身，不带标题与描述。
 *
 * 与旧 `SettingSelect` 的分工：
 *   · `SettingSelect` = 标题 + 说明 + 下方控件（旧版页面迁移中，保留兼容）；
 *   · `SettingSelectControl` = 纯控件，放进 `SettingRow` 右列（固定 260px、右缘对齐）。
 *
 * 视觉与交互沿用 SettingSelect：点开为悬浮选项列表，悬浮 / ↑↓ 高亮，
 * 底部展示该项说明，选中即生效并收起；Esc 只收下拉，不冒泡（设置窗口的 Esc 是清搜索 / 关窗）。
 */
export interface SettingSelectControlProps {
  options: SelectOption[]
  value: string
  onChange: (id: string) => void
  /** 无障碍名（右列没有可见标题，读屏需要） */
  label?: string
  disabled?: boolean
  className?: string
}

export function SettingSelectControl({
  options, value, onChange, label, disabled = false, className = '',
}: SettingSelectControlProps) {
  const [open, setOpen] = useState(false)
  const [activeId, setActiveId] = useState(value)
  const triggerRef = useRef<HTMLButtonElement>(null)

  // 外部值变化（跨窗口同步 / 复位）时对齐高亮项
  useEffect(() => { if (!open) setActiveId(value) }, [value, open])

  const openList = () => { if (disabled) return; setActiveId(value); setOpen(true) }

  const move = (delta: number) => {
    const idx = options.findIndex(o => o.id === activeId)
    const next = options[(idx + delta + options.length) % options.length]
    if (next) setActiveId(next.id)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return
    if (open && e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
      return
    }
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openList() }
      return
    }
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1) }
    else if (e.key === 'Enter') {
      e.preventDefault()
      const target = options.find(o => o.id === activeId)
      if (target) { onChange(target.id); setOpen(false) }
    }
  }

  const current = options.find(o => o.id === value)
  const active = options.find(o => o.id === activeId)

  return (
    <div className={`relative w-full min-w-0 ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onKeyDown}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        className="flex h-[30px] w-full items-center justify-between gap-2 rounded-md border border-[var(--border-color)] bg-[var(--input-bg)] px-2.5 text-[12.5px] text-[var(--text-primary)] outline-none transition-colors hover:border-[var(--text-disabled)] focus:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span className="flex min-w-0 items-center gap-2">
          {current?.icon && <span className="shrink-0 text-[var(--text-muted)]">{current.icon}</span>}
          <span className="truncate">{current?.label ?? '—'}</span>
        </span>
        <ChevronDown size={13} className={`kb-chevron shrink-0 text-[var(--text-muted)] ${open ? 'rotate-180' : ''}`} />
      </button>

      <AnchoredLayer
        anchorRef={triggerRef}
        open={open}
        onClose={() => setOpen(false)}
        matchWidth
        align="end"
        className="overflow-hidden rounded-md border border-[var(--border-color)] bg-[var(--bg-secondary)] shadow-lg"
      >
        <div role="listbox" aria-label={label} className="max-h-[260px] overflow-y-auto py-1">
          {options.map(o => {
            const isActive = o.id === activeId
            return (
              <button
                key={o.id}
                type="button"
                role="option"
                aria-selected={o.id === value}
                onMouseEnter={() => setActiveId(o.id)}
                onClick={() => { onChange(o.id); setOpen(false) }}
                className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12.5px] transition-colors ${
                  isActive ? 'bg-[var(--bg-selected)] text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'
                }`}
              >
                {o.icon && <span className="shrink-0 text-[var(--text-muted)]">{o.icon}</span>}
                <span className="flex-1 truncate">{o.label}</span>
                {o.isDefault && (
                  <span className="shrink-0 text-[10px] text-[var(--text-disabled)]">默认</span>
                )}
                {o.id === value && <Check size={13} className="shrink-0 text-[var(--accent)]" />}
              </button>
            )
          })}
        </div>
        {active?.desc && (
          <div className="border-t border-[var(--border-color)] px-3 py-2 text-[11px] leading-relaxed text-[var(--text-muted)]">
            {active.desc}
          </div>
        )}
      </AnchoredLayer>
    </div>
  )
}
