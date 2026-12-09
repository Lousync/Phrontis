/**
 * 独立设置窗口标题栏（v3.67.0，自绘无边框窗口）。
 *
 * 只放三件事：红绿灯窗控、「设置」标题、拖拽区。
 * 不复用主窗口 TitleBar（它带仓库名 / 更新 / 主题 / 置顶等主窗口语义）。
 */

import { useEffect, useState } from 'react'
import { Maximize2, Minimize2, Minus, Settings, X } from 'lucide-react'

function TrafficLight({ color, title, onClick, children }: {
  color: string
  title: string
  onClick: () => void
  children?: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-tip={title}
      aria-label={title}
      className="no-drag flex h-5 w-5 items-center justify-center hover:brightness-90"
    >
      <span
        className="flex h-4 w-4 items-center justify-center rounded-full leading-none text-black/60"
        style={{ backgroundColor: color }}
      >
        <span className="flex items-center justify-center leading-none opacity-0 transition-opacity duration-100 group-hover/traffic:opacity-90">
          {children}
        </span>
      </span>
    </button>
  )
}

export function SettingsTitleBar() {
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    try {
      void window.api.isMaximized().then(setMaximized).catch(() => { /* 静默 */ })
    } catch { /* 静默 */ }
    try { window.api.onMaximizeChange(setMaximized) } catch { /* 静默 */ }
  }, [])

  return (
    <header
      data-wb="settingsTitleBar"
      className="kb-titlebar drag-region relative z-[75] flex h-9 shrink-0 select-none items-center border-b border-[var(--border-color)] bg-[color-mix(in_srgb,var(--bg-tertiary)_72%,transparent)] px-2 backdrop-blur-md"
    >
      <div className="grid h-full w-full grid-cols-[1fr_auto_1fr] items-center gap-2">
        <div className="group/traffic no-drag flex items-center gap-0.5">
          <TrafficLight color="#ff5f57" title="关闭" onClick={() => { try { void window.api.close() } catch { /* 静默 */ } }}>
            <X size={8} strokeWidth={1.6} />
          </TrafficLight>
          <TrafficLight color="#febc2e" title="最小化" onClick={() => { try { void window.api.minimize() } catch { /* 静默 */ } }}>
            <Minus size={8} strokeWidth={1.6} />
          </TrafficLight>
          <TrafficLight
            color="#28c840"
            title={maximized ? '还原' : '最大化'}
            onClick={() => { try { void window.api.maximize() } catch { /* 静默 */ } }}
          >
            {maximized ? <Minimize2 size={8} strokeWidth={1.6} /> : <Maximize2 size={8} strokeWidth={1.6} />}
          </TrafficLight>
        </div>

        <div className="pointer-events-none flex min-w-0 max-w-[52vw] items-center justify-center gap-1.5">
          <Settings size={12} className="shrink-0 text-[var(--text-muted)]" />
          <span className="truncate text-[12.5px] tracking-[0.005em] text-[var(--text-secondary)]">设置</span>
        </div>

        <div className="no-drag flex items-center justify-end" aria-hidden="true" />
      </div>
    </header>
  )
}
