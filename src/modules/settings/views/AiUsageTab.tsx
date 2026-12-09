import { ArrowRight, Gauge } from 'lucide-react'
import { useSettings } from '../../../lib/SettingsContext'
import { HelpHint } from '../../../components/shared/HelpHint'
import { SettingGroup } from '../components/SettingGroup'
import { SettingRow } from '../components/SettingRow'
import type { AiToolUsage } from '../../../types'

/**
 * 设置 → AI → 用量。
 *
 * 本页只留工具调用量（月度上限 + 本月进度，与拦截逻辑同源）；
 * Token / 费用 / 账户额度由整窗「用量」模块承担，这里只放跳转入口，避免两处口径。
 */
export function AiUsageTab({ usage, onUsageChange }: {
  usage: AiToolUsage
  onUsageChange: (u: AiToolUsage) => void
}) {
  const { s, update } = useSettings()

  const limit = s.aiToolMonthlyLimit ?? 0
  const pct = limit > 0 ? Math.min(100, Math.round((usage.used / limit) * 100)) : 0
  const overLimit = limit > 0 && usage.used >= limit

  return (
    <div data-setting-anchor="aiTools.usage">
      <SettingGroup title="工具调用量">
        <SettingRow
          label={(
            <span className="flex min-w-0 items-center gap-1.5">
              <Gauge size={14} className="shrink-0 text-[var(--accent)]" />
              <span className="truncate">本月调用</span>
              <HelpHint text="本自然月内 AI 工具的调用总次数，内置工具与外部 MCP 工具均计入。" />
            </span>
          )}
          description={overLimit ? '已达到本月调用上限，下月 1 日自动恢复。' : undefined}
          control={(
            <span className={`tabular-nums ${overLimit ? 'text-[var(--danger)]' : 'text-[var(--text-secondary)]'}`}>
              {usage.used} / {limit > 0 ? limit : '不限'}
            </span>
          )}
        />

        {limit > 0 && (
          <div className="border-t border-[var(--border-color)] px-[18px] py-2.5">
            <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-hover)]">
              <div
                className={`h-full rounded-full ${overLimit ? 'bg-[var(--danger)]' : 'bg-[var(--accent)]'}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        )}

        <div data-setting-anchor="aiTools.monthlyLimit">
          <SettingRow
            label={(
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="truncate">月度调用上限</span>
                <HelpHint text="0 表示不限；超出后本月的调用会被拒绝，下月 1 日自动恢复。" />
              </span>
            )}
            control={(
              <input
                type="number"
                min={0}
                value={String(limit)}
                onChange={e => {
                  const n = Math.max(0, Math.floor(Number(e.target.value) || 0))
                  void update('aiToolMonthlyLimit', n)
                  onUsageChange({ ...usage, limit: n })
                }}
                className="w-[160px] rounded border border-[var(--border-color)] bg-[var(--input-bg)] px-2 py-1 text-right text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            )}
          />
        </div>

        <div data-setting-anchor="aiTools.llmUsage">
          <SettingRow
            label="用量看板"
            description="全部 AI 调用的 token / 估算费用 / 账户额度"
            control={(
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('tab:open', { detail: { tab: 'usage' } }))}
                className="group flex items-center gap-1.5 rounded-md border border-[var(--border-color)] px-3 py-1.5 text-[11.5px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                打开
                <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" />
              </button>
            )}
          />
        </div>
      </SettingGroup>
    </div>
  )
}
