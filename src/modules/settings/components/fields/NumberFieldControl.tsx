import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Minus, Plus, RotateCcw } from 'lucide-react'
import { AnchoredLayer } from '../../../../components/shared/AnchoredLayer'

/**
 * 控件版数值输入（v3.67.0）：只渲染步进 / 输入 / 单位，不带标题与描述。
 *
 * 与旧 `NumberField` 的分工：
 *   · `NumberField` = 标题 + 说明 + 预设 chips（旧版页面，保留兼容）；
 *   · `NumberFieldControl` = 纯控件，放进 `SettingRow` 右列（宽 160、右缘对齐）。
 *
 * 行为沿用 NumberField：数字直输 + 步进 ±，输入即生效（~300ms 防抖）；
 * 越界红边提示、不写入，失焦回滚到最近合法值；非默认值时提供「还原默认」。
 */
export interface NumberFieldControlProps {
  value: number
  onCommit: (v: number) => void
  min?: number
  max?: number
  step?: number
  unit?: string
  /** 快捷预设档位（下拉选择；不传则不显示） */
  presets?: number[]
  /** 显示「还原默认」按钮并还原到该值（不传则不显示） */
  defaultValue?: number
  /** 无障碍名（右列没有可见标题，读屏需要） */
  label?: string
  className?: string
}

export function NumberFieldControl({
  value, onCommit, min, max, step = 1, unit, presets, defaultValue, label, className = '',
}: NumberFieldControlProps) {
  const [text, setText] = useState(String(value))
  const [invalid, setInvalid] = useState(false)
  const [presetsOpen, setPresetsOpen] = useState(false)
  const timer = useRef<number | null>(null)
  const presetRef = useRef<HTMLButtonElement>(null)

  useEffect(() => { setText(String(value)); setInvalid(false) }, [value])
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current) }, [])

  const inRange = (n: number) =>
    Number.isFinite(n) && (min === undefined || n >= min) && (max === undefined || n <= max)

  const commit = (n: number) => {
    if (inRange(n)) { onCommit(n); setInvalid(false) }
    else { setInvalid(true) }
  }
  const commitText = (raw: string) => {
    const n = Number(raw.trim())
    if (raw.trim() === '' || Number.isNaN(n)) { setInvalid(true); return }
    commit(n)
  }
  const queueCommit = (raw: string) => {
    if (timer.current) window.clearTimeout(timer.current)
    const n = Number(raw.trim())
    setInvalid(raw.trim() !== '' && !inRange(n))
    if (raw.trim() === '' || Number.isNaN(n)) return
    timer.current = window.setTimeout(() => commit(n), 300)
  }
  const bounce = (dir: 1 | -1) => {
    const next = value + dir * step
    const clamped = Math.min(max ?? next, Math.max(min ?? next, next))
    if (inRange(clamped)) onCommit(clamped)
  }

  return (
    <div className={`w-[160px] max-w-full ${className}`}>
      <div className="flex items-center gap-1">
        <div className={`flex h-[30px] min-w-0 flex-1 items-center rounded-md border transition-colors ${
          invalid ? 'border-[var(--danger)] bg-[var(--danger)]/5' : 'border-[var(--border-color)] bg-[var(--input-bg)] focus-within:border-[var(--accent)]'
        }`}>
          <button
            type="button"
            onClick={() => bounce(-1)}
            className="grid h-full w-7 shrink-0 place-items-center text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
            data-tip="减小" aria-label={label ? `减小${label}` : '减小'}
          >
            <Minus size={12} />
          </button>
          <input
            type="text"
            inputMode="decimal"
            value={text}
            onChange={e => { setText(e.target.value); queueCommit(e.target.value) }}
            onKeyDown={e => {
              if (e.key === 'Enter') { commitText(text); (e.target as HTMLInputElement).blur() }
              else if (e.key === 'Escape') { e.stopPropagation(); setText(String(value)); setInvalid(false) }
            }}
            onBlur={() => {
              const n = Number(text.trim())
              if (text.trim() === '' || Number.isNaN(n) || !inRange(n)) { setText(String(value)); setInvalid(false) }
            }}
            onFocus={e => e.target.select()}
            spellCheck={false}
            className="kb-field-control min-w-0 flex-1 px-0.5 text-center text-[12.5px] tabular-nums text-[var(--text-primary)]"
            aria-label={label ?? '数值输入'}
          />
          {unit && <span className="shrink-0 pr-1 text-[11px] text-[var(--text-muted)]">{unit}</span>}
          <button
            type="button"
            onClick={() => bounce(1)}
            className="grid h-full w-7 shrink-0 place-items-center text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
            data-tip="增大" aria-label={label ? `增大${label}` : '增大'}
          >
            <Plus size={12} />
          </button>
        </div>
        {presets && presets.length > 0 && (
          <>
            <button
              ref={presetRef}
              type="button"
              onClick={() => setPresetsOpen(v => !v)}
              onKeyDown={e => {
                if (presetsOpen && e.key === 'Escape') {
                  e.preventDefault()
                  e.stopPropagation()
                  setPresetsOpen(false)
                }
              }}
              className="grid size-6 shrink-0 place-items-center rounded text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              data-tip="预设档位" aria-label={label ? `${label}预设档位` : '预设档位'}
            >
              <ChevronDown size={12} className={`kb-chevron ${presetsOpen ? 'rotate-180' : ''}`} />
            </button>
            <AnchoredLayer
              anchorRef={presetRef}
              open={presetsOpen}
              onClose={() => setPresetsOpen(false)}
              align="end"
              gap={4}
              className="min-w-[96px] overflow-hidden rounded-md border border-[var(--border-color)] bg-[var(--bg-secondary)] py-1 shadow-lg"
            >
              {presets.map(p => (
                <button
                  key={p}
                  type="button"
                  onClick={() => { setPresetsOpen(false); onCommit(p) }}
                  className={`flex w-full items-center justify-end gap-2 px-2.5 py-1 text-[11.5px] tabular-nums transition-colors hover:bg-[var(--bg-hover)] ${
                    value === p ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {p}{unit ?? ''}
                </button>
              ))}
              {defaultValue !== undefined && value !== defaultValue && (
                <button
                  type="button"
                  onClick={() => { setPresetsOpen(false); onCommit(defaultValue) }}
                  className="flex w-full items-center justify-end gap-1.5 border-t border-[var(--border-color)] px-2.5 py-1 text-[11px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <RotateCcw size={10} /> 默认 {defaultValue}{unit ?? ''}
                </button>
              )}
            </AnchoredLayer>
          </>
        )}
        {(!presets || presets.length === 0) && defaultValue !== undefined && value !== defaultValue && (
          <button
            type="button"
            onClick={() => onCommit(defaultValue)}
            className="grid size-6 shrink-0 place-items-center rounded text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            data-tip={`还原默认 ${defaultValue}${unit ?? ''}`} aria-label={`还原默认 ${defaultValue}${unit ?? ''}`}
          >
            <RotateCcw size={11} />
          </button>
        )}
      </div>
      {invalid && (
        <p className="mt-1 text-[11px] leading-tight text-[var(--danger)]">
          请输入 {min ?? '−∞'} ~ {max ?? '∞'} 之间的数值
        </p>
      )}
    </div>
  )
}
