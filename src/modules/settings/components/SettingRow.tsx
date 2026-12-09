import type { ReactNode } from 'react'

/**
 * 设置页行式设置项（v3.67.0）。
 *
 * 统一两列网格：左 = 标签 + 一行行为描述，右 = 控件列（固定 260px，右缘对齐）。
 * 这是「多个条目对齐」的唯一落点：页面不要再各自写 `flex justify-between` / `max-w-md`。
 *
 * 铁律 11：本组件只负责行内布局，不承担滚动；页面根节点仍须 `h-full`，滚动由内容区承担。
 * 铁律 13：只做颜色过渡（hover），不动布局属性；不要加 `transition-all`。
 */
export interface SettingRowProps {
  label: ReactNode
  description?: ReactNode
  /** 搜索跳转锚点；不传则不渲染 data-setting-anchor */
  anchor?: string
  /** 右侧控件；由调用方决定宽度（select 260 / number 160 / segmented 自适应 / switch 右贴边） */
  control: ReactNode
  className?: string
}

export function SettingRow({ label, description, anchor, control, className = '' }: SettingRowProps) {
  return (
    <div
      data-setting-anchor={anchor}
      className={`grid grid-cols-[minmax(0,1fr)_260px] items-center gap-6 border-t border-[var(--border-color)] px-[18px] py-[13px] transition-colors hover:bg-[var(--bg-hover)] max-[760px]:grid-cols-1 max-[760px]:items-start max-[760px]:gap-2 ${className}`}
    >
      <div className="min-w-0">
        <div className="text-[13.5px] leading-snug text-[var(--text-primary)]">{label}</div>
        {description ? (
          <div className="mt-0.5 line-clamp-2 text-[11.5px] leading-relaxed text-[var(--text-muted)]">{description}</div>
        ) : null}
      </div>
      <div className="flex min-h-[30px] min-w-0 items-center justify-end max-[760px]:justify-start">
        {control}
      </div>
    </div>
  )
}
