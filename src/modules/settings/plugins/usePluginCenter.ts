import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  pluginAuditList, pluginFetchRegistry, pluginGetAllowedLevels, pluginGetSettingsSchema,
  pluginGetSettingValues, pluginInstall, pluginInstallFromFile, pluginListInstalled,
  pluginSetAllowedLevels, pluginSetEnabled, pluginSetGranted, pluginUninstall,
  onPluginInstalledChanged, knowledgePackGetState,
} from '../../../lib/ipc'
import { showToast } from '../../../lib/toast'
import { CAPABILITY_LABELS } from './pluginMeta'
import type {
  PluginAuditEntry, PluginRegistryEntry, PluginRiskLevel, PluginSettingItem, PluginSummary,
} from '../../../types'

/**
 * 设置 → 插件中心的数据层（v3.67.0）。
 *
 * 只复用既有插件 IPC，不新增主进程通道。安装 / 卸载 / 启停 / 授权后统一刷新已安装列表，
 * 并派发 `plugins-changed` 兼容旧插件模块与主题重载逻辑。
 */

export interface PluginConsentState {
  entry: PluginRegistryEntry
  isUpdate: boolean
  level: PluginRiskLevel
  newContributions: string[]
  newCapabilities: string[]
  /** 当前勾选的能力（B / C 级） */
  granted: string[]
}

export interface PluginPackInfo {
  spaceName?: string
  notebookCount?: number
  totalPages?: number
}

const MARKET_TTL = 5 * 60 * 1000
let marketCache: { entries: PluginRegistryEntry[]; fetchedAt: number } | null = null
let marketInflight: Promise<{ ok: boolean; plugins: PluginRegistryEntry[]; message?: string }> | null = null

async function fetchRegistryShared(force = false) {
  if (!force && marketCache && Date.now() - marketCache.fetchedAt < MARKET_TTL) {
    return { ok: true, plugins: marketCache.entries }
  }
  if (marketInflight) return marketInflight
  marketInflight = pluginFetchRegistry()
    .then(r => {
      if (r.ok) marketCache = { entries: r.plugins, fetchedAt: Date.now() }
      return { ok: r.ok, plugins: r.plugins ?? [], message: r.message }
    })
    .catch((e: unknown) => ({ ok: false, plugins: [] as PluginRegistryEntry[], message: String((e as Error)?.message ?? e) }))
    .finally(() => { marketInflight = null })
  return marketInflight
}

/** 搜索索引复用：与插件市场同一份缓存，失败静默降级为空列表 */
export async function loadRegistryForSearch(): Promise<PluginRegistryEntry[]> {
  const r = await fetchRegistryShared(false)
  return r.ok ? r.plugins : []
}

/** 插件声明式设置：schema + 当前值（含默认值合并） */
export async function loadPluginSettings(pluginId: string): Promise<{ schema: PluginSettingItem[]; values: Record<string, unknown> }> {
  const [schema, values] = await Promise.all([
    pluginGetSettingsSchema(pluginId).catch(() => ({ schema: [] as PluginSettingItem[] })),
    pluginGetSettingValues(pluginId).catch(() => ({ values: {} as Record<string, unknown> })),
  ])
  return { schema: schema.schema ?? [], values: values.values ?? {} }
}

/** 插件最近活动（最多 20 条，主进程侧已截断） */
export async function loadPluginAudit(pluginId: string): Promise<PluginAuditEntry[]> {
  return pluginAuditList(pluginId).catch(() => [])
}

function notifyPluginsChanged(): void {
  window.dispatchEvent(new CustomEvent('plugins-changed'))
  void import('../../../lib/pluginService').then(m => m.ensurePluginThemeStyles()).catch(() => null)
}

export function usePluginCenter() {
  const [installed, setInstalled] = useState<PluginSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [market, setMarket] = useState<PluginRegistryEntry[]>(marketCache?.entries ?? [])
  const [marketLoading, setMarketLoading] = useState(marketCache === null)
  const [marketError, setMarketError] = useState('')
  const [busy, setBusy] = useState(false)
  const [installingId, setInstallingId] = useState<string | null>(null)
  const [allowedLevels, setAllowedLevels] = useState<string[]>(['S', 'A', 'B'])
  const [consent, setConsent] = useState<PluginConsentState | null>(null)
  const [consentPackInfo, setConsentPackInfo] = useState<PluginPackInfo | null>(null)
  const aliveRef = useRef(true)

  useEffect(() => () => { aliveRef.current = false }, [])

  const refreshInstalled = useCallback(async () => {
    try {
      const list = await pluginListInstalled()
      if (!aliveRef.current) return
      setInstalled(list)
      setError('')
    } catch (e) {
      if (!aliveRef.current) return
      setError(String((e as Error)?.message ?? e) || '无法读取已安装插件')
    } finally {
      if (aliveRef.current) setLoading(false)
    }
  }, [])

  const refreshMarket = useCallback(async (force = false) => {
    setMarketLoading(true)
    setMarketError('')
    try {
      const r = await fetchRegistryShared(force)
      if (!aliveRef.current) return
      if (r.ok) setMarket(r.plugins)
      else setMarketError(r.message || '插件仓库暂时不可用')
    } finally {
      if (aliveRef.current) setMarketLoading(false)
    }
  }, [])

  const refresh = useCallback(async () => {
    await Promise.all([refreshInstalled(), refreshMarket(false)])
  }, [refreshInstalled, refreshMarket])

  useEffect(() => {
    void refreshInstalled()
    pluginGetAllowedLevels().then(setAllowedLevels).catch(() => null)
    const off = onPluginInstalledChanged(() => { void refreshInstalled() })
    return () => { off() }
  }, [refreshInstalled])

  // 安装授权弹层里展示内容包规模（与旧插件模块同源）
  useEffect(() => {
    setConsentPackInfo(null)
    if (!consent || !(consent.entry.contributions ?? []).includes('knowledgePages')) return
    let alive = true
    knowledgePackGetState(consent.entry.id)
      .then(r => {
        if (alive && r.ok) {
          setConsentPackInfo({ spaceName: r.spaceName, notebookCount: r.notebookCount, totalPages: r.totalPages })
        }
      })
      .catch(() => null)
    return () => { alive = false }
  }, [consent])

  const install = useCallback(async (entry: PluginRegistryEntry, granted?: string[]) => {
    setBusy(true)
    setInstallingId(entry.id)
    setConsent(null)
    try {
      const r = await pluginInstall(entry.downloadUrl, granted)
      if (!r.success) {
        showToast({ type: 'error', message: r.message || '安装失败' })
        return false
      }
      showToast({ type: 'success', message: `「${entry.name}」安装成功` })
      notifyPluginsChanged()
      await refreshInstalled()
      return true
    } catch (e) {
      showToast({ type: 'error', message: String((e as Error)?.message ?? e) })
      return false
    } finally {
      if (aliveRef.current) {
        setBusy(false)
        setInstallingId(null)
      }
    }
  }, [refreshInstalled])

  /** 安装入口：按安全等级决定是否先弹授权确认（S 级直装） */
  const requestInstall = useCallback((entry: PluginRegistryEntry) => {
    const level: PluginRiskLevel = entry.riskLevel || 'S'
    const existing = installed.find(x => x.id === entry.id)
    const isUpdate = Boolean(existing)
    const declaredCapabilities = entry.capabilities || []

    if (level === 'B' || level === 'C') {
      const prev = existing?.grantedCapabilities || []
      const initial = isUpdate ? declaredCapabilities.filter(c => prev.includes(c)) : declaredCapabilities
      setConsent({
        entry,
        isUpdate,
        level,
        newContributions: [],
        newCapabilities: declaredCapabilities.filter(c => !prev.includes(c)),
        granted: initial,
      })
      return
    }

    if (level === 'A') {
      const dataKeys = (entry.contributions || []).filter(k => k === 'habitPresets' || k === 'bookmarkPresets' || k === 'automationRule' || k === 'knowledgePages')
      const newKeys = isUpdate ? dataKeys.filter(k => !(existing?.contributions || []).includes(k)) : []
      if (isUpdate && newKeys.length === 0) {
        void install(entry)
        return
      }
      setConsent({ entry, isUpdate, level, newContributions: newKeys, newCapabilities: [], granted: [] })
      return
    }

    void install(entry)
  }, [installed, install])

  const confirmConsent = useCallback(async () => {
    if (!consent) return
    const granted = consent.level === 'B' || consent.level === 'C' ? consent.granted : undefined
    await install(consent.entry, granted)
  }, [consent, install])

  const cancelConsent = useCallback(() => setConsent(null), [])

  const setConsentGranted = useCallback((caps: string[]) => {
    setConsent(v => (v ? { ...v, granted: caps } : v))
  }, [])

  const installFromFile = useCallback(async () => {
    setBusy(true)
    try {
      const r = await pluginInstallFromFile()
      if (r.success) {
        showToast({ type: 'success', message: '插件安装成功' })
        notifyPluginsChanged()
        await refreshInstalled()
      } else if (r.message && r.message !== '已取消') {
        showToast({ type: 'error', message: r.message })
      }
    } catch (e) {
      showToast({ type: 'error', message: String((e as Error)?.message ?? e) })
    } finally {
      if (aliveRef.current) setBusy(false)
    }
  }, [refreshInstalled])

  const uninstall = useCallback(async (id: string) => {
    setBusy(true)
    try {
      const p = installed.find(x => x.id === id)
      const r = await pluginUninstall(id)
      if (!r.success) {
        showToast({ type: 'error', message: r.message || '卸载失败' })
        return false
      }
      showToast({
        type: 'success',
        message: p?.riskLevel === 'A' || p?.riskLevel === 'B' || p?.riskLevel === 'C'
          ? '插件已卸载（已导入的数据保留）'
          : '插件已卸载',
      })
      notifyPluginsChanged()
      await refreshInstalled()
      return true
    } catch (e) {
      showToast({ type: 'error', message: String((e as Error)?.message ?? e) })
      return false
    } finally {
      if (aliveRef.current) setBusy(false)
    }
  }, [installed, refreshInstalled])

  const setEnabled = useCallback(async (id: string, enabled: boolean) => {
    setBusy(true)
    try {
      const r = await pluginSetEnabled(id, enabled)
      if (!r.success) {
        showToast({ type: 'error', message: r.message || '操作失败' })
        return
      }
      await refreshInstalled()
      notifyPluginsChanged()
      showToast({ type: 'success', message: enabled ? '插件已启用' : '插件已禁用' })
    } catch (e) {
      showToast({ type: 'error', message: String((e as Error)?.message ?? e) })
    } finally {
      if (aliveRef.current) setBusy(false)
    }
  }, [refreshInstalled])

  const setGranted = useCallback(async (id: string, capabilities: string[]) => {
    setBusy(true)
    try {
      const r = await pluginSetGranted(id, capabilities)
      if (!r.success) {
        showToast({ type: 'error', message: r.message || '操作失败' })
        return
      }
      await refreshInstalled()
      showToast({
        type: 'info',
        message: capabilities.length
          ? `已授权：${capabilities.map(c => CAPABILITY_LABELS[c] || c).join('、')}`
          : '已撤销全部能力授权',
      })
    } finally {
      if (aliveRef.current) setBusy(false)
    }
  }, [refreshInstalled])

  const setAllowLevel = useCallback(async (level: string, on: boolean) => {
    const next = on
      ? Array.from(new Set([...allowedLevels, level]))
      : allowedLevels.filter(x => x !== level)
    try {
      const r = await pluginSetAllowedLevels(next)
      if (r.success) {
        setAllowedLevels(next)
        showToast({ type: 'info', message: on ? `已允许 ${level} 级插件` : `已关闭 ${level} 级插件许可` })
        await refreshMarket(true)
      } else {
        showToast({ type: 'error', message: r.message || '设置失败' })
      }
    } catch (e) {
      showToast({ type: 'error', message: String((e as Error)?.message ?? e) })
    }
  }, [allowedLevels, refreshMarket])

  const installedMap = useMemo(() => new Map(installed.map(p => [p.id, p])), [installed])

  return {
    installed,
    installedMap,
    loading,
    error,
    market,
    marketLoading,
    marketError,
    busy,
    installingId,
    allowedLevels,
    consent,
    consentPackInfo,
    refresh,
    refreshInstalled,
    refreshMarket,
    install,
    requestInstall,
    installFromFile,
    uninstall,
    setEnabled,
    setGranted,
    setAllowLevel,
    confirmConsent,
    cancelConsent,
    setConsentGranted,
  }
}

export type PluginCenter = ReturnType<typeof usePluginCenter>
