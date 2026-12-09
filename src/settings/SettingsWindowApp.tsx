/**
 * 独立设置窗口根应用（v3.67.0，App.tsx 根部早退进入）。
 *
 * 与主窗口共用同一份主题 / 字体逻辑，但不渲染 VaultPicker / ActivityBar /
 * WorkbenchShell / AssistantPanel / Tab 栏。Toast / TooltipHost / GlobalConfirm
 * 三个宿主必须在这个窗口里单独挂（主窗口那套不在同一个 BrowserWindow）。
 *
 * 跨窗口边界：
 * - 主进程 `settings:navigate` → 本窗口内导航（不转发回主窗口）；
 * - 主进程 `settings:changed` → 重新应用外观（主题 / 字体 / 昼夜引擎）；
 * - `release-notes:open` / `onboarding:show` / `tab:open` → 转 main:command 由主窗口执行；
 * - `plugins:open` / `settings:open` → 本窗口内导航，不转发。
 */

import { useCallback, useEffect } from 'react'
import { applyThemeClass, FONT_CSS_MAP } from '../lib/settings'
import { getAllSettings } from '../lib/ipc'
import { useDataChanged } from '../lib/dataChanged'
import { setDaycycleTimeOverride, startDaycycleEngine, stopDaycycleEngine } from '../lib/daycycleEngine'
import { Toast } from '../components/shared/Toast'
import { TooltipHost } from '../components/shared/TooltipHost'
import { GlobalConfirm } from '../components/shared/GlobalConfirm'
import { SettingsModule, navigateToSettingsSection } from '../modules/settings'
import { SettingsTitleBar } from './SettingsTitleBar'
import type { SettingsOpenDetail } from '../types'

export function SettingsWindowApp() {
  const applyAppearance = useCallback(async () => {
    try {
      const s = await getAllSettings()
      const rawTheme = String(s.theme || 'dark')
      // 历史值归一化：旧版插件主题 id 可能带 "."（会破坏 CSS 类选择器）
      const theme = rawTheme.replace(/[^a-zA-Z0-9_-]/g, '-')

      if (rawTheme.startsWith('plugin-')) {
        try {
          const m = await import('../lib/pluginService')
          await m.ensurePluginThemeStyles()
        } catch {
          // 插件主题已卸载 / 插件服务异常：退回基础主题类，别把窗口卡在无样式状态
        }
      }
      applyThemeClass(theme)

      if (FONT_CSS_MAP[s.editorFont]) {
        document.documentElement.style.setProperty('--font-sans', FONT_CSS_MAP[s.editorFont])
      }

      // 昼夜引擎：独立窗口不会自动继承主窗口 App 层效果，必须自己起停（方案 §13.7）。
      if (theme === 'daycycle') {
        if (import.meta.env.DEV) {
          const override = s.daycycleTimeOverride
          setDaycycleTimeOverride(typeof override === 'number' && override >= 0 ? override : null)
        } else {
          // 正式版忽略持久化冻结值（与主窗口 App 同口径）
          setDaycycleTimeOverride(null)
        }
        startDaycycleEngine()
      } else {
        stopDaycycleEngine()
      }
    } catch {
      applyThemeClass('dark')
    }
  }, [])

  // 昼夜主题预览时间（设置 → 外观）：拖动滑块只改引擎覆盖值，不重跑整套主题 + View Transition。
  const applyDaycycleOverride = useCallback(async () => {
    try {
      const s = await getAllSettings()
      if (String(s.theme || '') !== 'daycycle') return
      if (import.meta.env.DEV) {
        const override = s.daycycleTimeOverride
        setDaycycleTimeOverride(typeof override === 'number' && override >= 0 ? override : null)
      } else {
        setDaycycleTimeOverride(null)
      }
    } catch { /* 读设置失败：保持当前预览时间 */ }
  }, [])

  useEffect(() => {
    void applyAppearance()
    return () => { stopDaycycleEngine() }
  }, [applyAppearance])

  // 旧通道：本窗口 / 其它窗口 update() 后 dataNotify('settings')（Reader / DayPanel 也用它全量重拉）
  useDataChanged('settings', () => { void applyAppearance() })

  // 新通道（v3.67.0）：主进程 settings:set 成功后的 key/value 广播。
  // 只有影响窗口外观的键才重跑完整 applyAppearance；昼夜预览时间只改引擎覆盖值。
  useEffect(() => {
    const off = window.api?.onSettingsChanged?.(({ key }) => {
      if (key === 'theme' || key === 'editorFont') void applyAppearance()
      else if (key === 'daycycleTimeOverride') void applyDaycycleOverride()
    })
    return () => off?.()
  }, [applyAppearance, applyDaycycleOverride])

  // 主进程要求导航（设置窗口已存在 → 聚焦 + 定位；新建窗口 → dom-ready 后投递）。
  // 空 detail = 仅聚焦当前页，不导航。
  useEffect(() => {
    const off = window.api?.onSettingsNavigate?.((detail: SettingsOpenDetail | undefined) => {
      const d = detail ?? {}
      if (!d.page && !d.aiTab && !d.anchor) return
      navigateToSettingsSection(d.page ?? 'appearance', d.aiTab, d.anchor)
    })
    return () => off?.()
  }, [])

  // Esc：搜索有内容时由 SettingsSearch 自己 preventDefault + 清空（不会到这里）；
  // 其余情况关闭设置窗口。GlobalConfirm / 下拉 / 数值输入都用 stopPropagation 先吃掉 Esc。
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      try { void window.api.close() } catch { /* 窗口正在销毁 */ }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // 跨模块动作桥：设置窗口没有主窗口的 App 状态，这些动作只能转回主窗口执行。
  useEffect(() => {
    const onReleaseNotes = () => window.api?.sendMainCommand?.({ type: 'release-notes' })
    const onOnboarding = () => window.api?.sendMainCommand?.({ type: 'onboarding' })
    const onTabOpen = (e: Event) => {
      const tab = (e as CustomEvent<{ tab?: unknown }>).detail?.tab
      if (typeof tab === 'string' && tab) window.api?.sendMainCommand?.({ type: 'tab', tab })
    }
    // 插件市场 / 设置内部跳转留在本窗口完成，不转发。
    // `settings:open` 由 SettingsModule 自己的模块级监听消费（A 不重复导航，避免双跳）。
    const onPluginsOpen = () => navigateToSettingsSection('market')

    window.addEventListener('release-notes:open', onReleaseNotes)
    window.addEventListener('onboarding:show', onOnboarding)
    window.addEventListener('tab:open', onTabOpen)
    window.addEventListener('plugins:open', onPluginsOpen)
    return () => {
      window.removeEventListener('release-notes:open', onReleaseNotes)
      window.removeEventListener('onboarding:show', onOnboarding)
      window.removeEventListener('tab:open', onTabOpen)
      window.removeEventListener('plugins:open', onPluginsOpen)
    }
  }, [])

  /**
   * 根容器**恒不透明**（与 ReaderWindowApp 同口径）：不挂 `kb-app-root`（daycycle 主题会把它
   * 让成透明给天空画布），直接内联 `var(--bg-primary)`；圆角去掉，非透明窗口露角只是底色缝。
   */
  return (
    <div
      data-wb="settingsWindowApp"
      className="flex h-screen flex-col overflow-hidden rounded-none bg-[var(--bg-primary)]"
      style={{ backgroundColor: 'var(--bg-primary)' }}
    >
      <SettingsTitleBar />
      <div className="min-h-0 min-w-0 flex-1">
        <SettingsModule />
      </div>
      <Toast />
      <TooltipHost />
      <GlobalConfirm />
    </div>
  )
}
