import type { ReactNode } from 'react'

/**
 * 设置页分组卡（v3.67.0）。
 *
 * 标题 + 可选描述 + 行式设置项；12px 圆角、1px 边框、--bg-secondary。
 * 与 `SettingsGroup`（可折叠分组，AI 页长列表用）分工：
 *   · SettingGroup = 常显分组卡，普通设置页用；
 *   · SettingsGroup = 可折叠 + 锚点自动展开，AI 模型 / MCP / Skill 等长列表用。
 */
export interface SettingGroupProps {
  title?: ReactNode
  description?: ReactNode
  children: ReactNode
  className?: string
}

export function SettingGroup({ title, description, children, className = '' }: SettingGroupProps) {
  return (
    <section className={`mb-[18px] overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] ${className}`}>
      {(title || description) ? (
        <div className="px-[18px] pb-2.5 pt-3.5">
          {title ? (
            <div className="text-[11.5px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">{title}</div>
          ) : null}
          {description ? (
            <div className="mt-1 text-[11.5px] leading-relaxed text-[var(--text-muted)]">{description}</div>
          ) : null}
        </div>
      ) : null}
      <div>{children}</div>
    </section>
  )
}

/**
 * 设置页页头（v3.67.0）：内容区最上方的页面标题。
 * 页面副标题能删就删（§9.3 重复副标题口径）；确有信息量时才传 `description`。
 */
export function SettingsPageHeader({ title, description }: { title: ReactNode; description?: ReactNode }) {
  return (
    <div className="mb-6">
      <h1 className="text-[18px] font-semibold leading-tight text-[var(--text-primary)]">{title}</h1>
      {description ? (
        <p className="mt-1.5 text-[12px] leading-relaxed text-[var(--text-muted)]">{description}</p>
      ) : null}
    </div>
  )
}
