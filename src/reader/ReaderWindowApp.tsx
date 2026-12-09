/**
 * 单文件阅读器窗口根应用（App.tsx 根部早退进入）。
 *
 * 与主窗口共用同一份 theme / font 应用逻辑；不渲染 VaultPicker / ActivityBar /
 * WorkbenchShell / AssistantPanel / Tab 栏。Toast / TooltipHost / GlobalConfirm
 * 三个宿主必须在这个窗口里单独挂（主窗口那套不在同一个 BrowserWindow）。
 */

import { useCallback, useEffect } from 'react'
import { applyThemeClass, FONT_CSS_MAP } from '../lib/settings'
import { getAllSettings } from '../lib/ipc'
import { useDataChanged } from '../lib/dataChanged'
import { Toast } from '../components/shared/Toast'
import { TooltipHost } from '../components/shared/TooltipHost'
import { GlobalConfirm } from '../components/shared/GlobalConfirm'
import { ReaderShell } from './ReaderShell'

export function ReaderWindowApp() {
  const applyAppearance = useCallback(async () => {
    try {
      const s = await getAllSettings()
      const theme = String(s.theme || 'dark').replace(/[^a-zA-Z0-9_-]/g, '-')
      if (String(s.theme || 'dark').startsWith('plugin-')) {
        try {
          const m = await import('../lib/pluginService')
          await m.ensurePluginThemeStyles()
          applyThemeClass(theme)
        } catch {
          applyThemeClass(theme)
        }
      } else {
        applyThemeClass(theme)
      }
      if (FONT_CSS_MAP[s.editorFont]) {
        document.documentElement.style.setProperty('--font-sans', FONT_CSS_MAP[s.editorFont])
      }
    } catch {
      applyThemeClass('dark')
    }
  }, [])

  useEffect(() => { void applyAppearance() }, [applyAppearance])
  useDataChanged('settings', () => { void applyAppearance() })

  /**
   * 根容器**恒不透明**：阅读器窗口已改 `transparent: false`（§14.1），这里再做两层保险：
   * - 不再挂 `kb-app-root` —— daycycle 主题有一条 `html.theme-daycycle .kb-app-root
   *   { background-color: transparent }`（给主窗口天空画布让路），阅读器窗口没有天空画布，
   *   挂上它就会把 gutter 让成透明；
   * - 直接内联 `backgroundColor: var(--bg-primary)`，优先级高于主题类，插件主题也压得住。
   * 圆角一并去掉：非透明窗口的圆角外只能露出窗口底色，不如整窗直角更符合「整个窗口不透明」。
   */
  return (
    <div
      data-wb="readerApp"
      className="kb-theme-gradient-img flex h-screen flex-col overflow-hidden rounded-none bg-[var(--bg-primary)]"
      style={{ backgroundColor: 'var(--bg-primary)' }}
    >
      <ReaderShell />
      <Toast />
      <TooltipHost />
      <GlobalConfirm />
    </div>
  )
}
