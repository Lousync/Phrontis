import type { PluginRiskLevel } from '../../types'
import { LEVEL_META } from '../../modules/settings/plugins/pluginMeta'

/**
 * 插件安全等级徽标（S / A / B / C）。
 *
 * 旧插件模块内联过一份，v3.67.0 抽到共享层供「插件中心 / 插件设置页 / 市场卡片」共用。
 * 颜色、文案全部来自 LEVEL_META，不在调用方另写一套。
 */
export function LevelBadge({ level, size = 'sm' }: { level: PluginRiskLevel; size?: 'sm' | 'lg' }) {
  const meta = LEVEL_META[level]
  return (
    <span
      className={`inline-flex items-center gap-1 rounded font-medium shrink-0 ${size === 'lg' ? 'px-2 py-0.5 text-[11px]' : 'px-1.5 py-px text-[10px]'}`}
      style={{ color: meta.color, border: `1px solid ${meta.color}55`, background: `${meta.color}14` }}
      data-tip={`安全等级 ${level} · ${meta.label}`}
      aria-label={`安全等级 ${level} · ${meta.label}`}
    >
      {meta.icon}
      {meta.label}
    </span>
  )
}
