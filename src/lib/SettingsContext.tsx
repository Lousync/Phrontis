import { createContext, useContext, useEffect, useState, useCallback, useMemo, type ReactNode } from 'react'
import type { AppSettings, SettingsKey } from './settings'
import { SETTINGS_DEFAULTS } from './settings'
import { getAllSettings, setSetting } from './ipc'

interface SettingsCtx {
  s: AppSettings
  /** 真实设置是否已从主进程加载完成(默认值 ≠ 加载完成,依赖 s 做一次性判断的逻辑必须等它) */
  ready: boolean
  update: <K extends SettingsKey>(key: K, value: AppSettings[K]) => void
}

const Ctx = createContext<SettingsCtx | null>(null)

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [s, setS] = useState<AppSettings>(SETTINGS_DEFAULTS)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    getAllSettings().then(v => { setS(v); setReady(true) })
  }, [])

  // Listen for settings refresh from import
  useEffect(() => {
    const handler = () => { getAllSettings().then(setS) }
    window.addEventListener('settings-imported', handler)
    return () => window.removeEventListener('settings-imported', handler)
  }, [])

  // 跨窗口设置同步（v3.67.0）：主进程 settings:set 成功后广播 { key, value }，
  // 这里按 key 合并 —— 不整量 getSettings 重拉，避免高频拖动 / 布局写入时抖动。
  // 旧 dataNotify('settings') 保留给 Reader / DayPanel 继续全量重拉（见 update）。
  useEffect(() => {
    const off = window.api?.onSettingsChanged?.(({ key, value }) => {
      setS(prev => (key in prev ? ({ ...prev, [key]: value } as AppSettings) : prev))
    })
    return () => off?.()
  }, [])

  const update = useCallback(<K extends SettingsKey>(key: K, value: AppSettings[K]) => {
    setS(prev => ({ ...prev, [key]: value }))
    setSetting(key, value)
    // 外观类设置变更 → 通知日程打卡小窗重新应用主题/缩放（跨窗口同步）
    if (key === 'theme' || key === 'zoom' || key === 'editorFont') {
      try { window.api?.dataNotify?.({ scope: 'settings' }) } catch { /* ignore */ }
    }
  }, [])

  // value 引用稳定化：Provider 因父级重渲染而重跑时不再产生新对象，
  // 避免全体 useSettings() 消费者被连带重渲染（原先内联字面量每次都新）。
  const value = useMemo(() => ({ s, ready, update }), [s, ready, update])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useSettings(): SettingsCtx {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useSettings must be used within SettingsProvider')
  return ctx
}
