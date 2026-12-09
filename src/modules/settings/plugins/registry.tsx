import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Boxes, Store } from 'lucide-react'
import { PluginIcon } from '../../../components/shared/ModuleIcons'
import { onPluginInstalledChanged, pluginListInstalled } from '../../../lib/ipc'
import { PluginIconImg } from '../../../components/shared/PluginIconImg'
import type { PluginSummary } from '../../../types'
import { PluginMarketPage } from './PluginMarketPage'
import { PluginOverviewPage } from './PluginOverviewPage'
import { PluginSettingsPage } from './PluginSettingsPage'
import { loadPluginSettings, loadRegistryForSearch } from './usePluginCenter'

/**
 * 插件中心的对接缝（v3.67.0，冻结接口见设置方案 §10.1）。
 *
 * SettingsModule 只依赖本文件的三个导出；插件内部状态、页面与数据流全部留在 plugins/ 目录。
 * 页面 id：`market` / `core-plugins` / `third-party` / `plugin:<id>`。
 * 插件设置项锚点：`plugin:<id>:<key>`。
 */

export interface SettingsPluginNavItem {
  id: string
  label: string
  icon?: ReactNode
  badge?: string
  status?: 'on' | 'off'
}

export interface SettingsPluginNavGroup {
  label: string
  items: SettingsPluginNavItem[]
}

function useInstalledPlugins(): PluginSummary[] {
  const [installed, setInstalled] = useState<PluginSummary[]>([])

  useEffect(() => {
    let alive = true
    const load = () => {
      pluginListInstalled()
        .then(list => { if (alive) setInstalled(list) })
        .catch(() => null)
    }
    load()
    const off = onPluginInstalledChanged(load)
    return () => { alive = false; off() }
  }, [])

  return installed
}

export function usePluginNavGroups(): SettingsPluginNavGroup[] {
  const installed = useInstalledPlugins()

  return useMemo(() => {
    const builtin = installed.filter(p => p.builtin)
    const third = installed.filter(p => !p.builtin)
    const pluginItem = (p: PluginSummary): SettingsPluginNavItem => ({
      id: `plugin:${p.id}`,
      label: p.name,
      icon: <PluginIconImg src={p.icon} size={14} />,
      status: p.enabled && !p.broken ? 'on' : 'off',
    })

    return [
      {
        label: '核心插件',
        items: [
          { id: 'core-plugins', label: '核心插件', icon: <Boxes size={15} />, badge: builtin.length ? String(builtin.length) : undefined },
          ...builtin.map(pluginItem),
        ],
      },
      {
        label: '第三方插件',
        items: [
          { id: 'third-party', label: '第三方插件', icon: <PluginIcon size={15} />, badge: third.length ? String(third.length) : undefined },
          ...third.map(pluginItem),
          { id: 'market', label: '插件市场', icon: <Store size={15} /> },
        ],
      },
    ]
  }, [installed])
}

export function isPluginSettingsPage(page: string): boolean {
  return page === 'market' || page === 'core-plugins' || page === 'third-party' || page.startsWith('plugin:')
}

export function renderPluginSettingsPage(page: string): ReactNode {
  if (page === 'market') return <PluginMarketPage />
  if (page === 'core-plugins') return <PluginOverviewPage kind="core" />
  if (page === 'third-party') return <PluginOverviewPage kind="third" />
  if (page.startsWith('plugin:')) {
    const pluginId = page.slice('plugin:'.length)
    if (!pluginId) return null
    return <PluginSettingsPage pluginId={pluginId} />
  }
  return null
}

/**
 * 搜索索引项。字段与设置搜索的 `SettingItem` 同构，只把 `section` 换成 `page`：
 * 插件页不是 SettingsSection，需要设置壳用 `SettingsPageId` 跳转。
 */
export interface PluginSearchItem {
  id: string
  page: string
  anchor?: string
  group: string
  label: string
  desc?: string
  keywords: string[]
  status?: 'on' | 'off'
}

/**
 * 已安装插件 + 其声明式设置项 + 市场条目。
 *
 * 主进程侧 registry 有 10 分钟缓存，这里再走 5 分钟模块缓存；任何一步失败都静默降级，
 * 不让插件搜索拖慢设置首屏。
 */
export function usePluginSearchItems(): PluginSearchItem[] {
  const installed = useInstalledPlugins()
  const [schemas, setSchemas] = useState<Record<string, Array<{ key: string; label: string; desc?: string }>>>({})
  const [market, setMarket] = useState<Array<{ id: string; name: string; description?: string; category?: string }>>([])

  useEffect(() => {
    let alive = true
    if (installed.length === 0) {
      setSchemas({})
      return () => { alive = false }
    }
    void Promise.all(installed.map(async p => {
      const { schema } = await loadPluginSettings(p.id)
      return [p.id, schema.map(it => ({ key: it.key, label: it.label, desc: it.desc }))] as const
    }))
      .then(pairs => { if (alive) setSchemas(Object.fromEntries(pairs)) })
      .catch(() => null)
    return () => { alive = false }
  }, [installed])

  useEffect(() => {
    let alive = true
    loadRegistryForSearch()
      .then(list => {
        if (alive) setMarket(list.map(p => ({ id: p.id, name: p.name, description: p.description, category: p.category })))
      })
      .catch(() => null)
    return () => { alive = false }
  }, [])

  return useMemo(() => {
    const items: PluginSearchItem[] = []

    for (const p of installed) {
      const parent = p.builtin ? '核心插件' : '第三方插件'
      items.push({
        id: `plugin:${p.id}`,
        page: `plugin:${p.id}`,
        group: parent,
        label: p.name,
        desc: p.description,
        keywords: [p.id, p.author ?? '', p.builtin ? '内置' : '第三方', ...(p.broken ? ['损坏'] : []), ...(p.enabled ? [] : ['已禁用'])],
        status: p.enabled && !p.broken ? 'on' : 'off',
      })
      for (const setting of schemas[p.id] ?? []) {
        items.push({
          id: `plugin:${p.id}:${setting.key}`,
          page: `plugin:${p.id}`,
          anchor: `plugin:${p.id}:${setting.key}`,
          group: p.name,
          label: setting.label,
          desc: setting.desc,
          keywords: [p.name, p.id, setting.key],
          status: p.enabled && !p.broken ? 'on' : 'off',
        })
      }
    }

    for (const p of market) {
      if (installed.some(x => x.id === p.id)) continue
      items.push({
        id: `market:${p.id}`,
        page: 'market',
        group: '插件市场',
        label: p.name,
        desc: p.description,
        keywords: [p.id, p.category ?? '', '插件市场', '安装'],
      })
    }

    return items
  }, [installed, schemas, market])
}

export { navigateToPluginPage, openPluginSettings } from './pluginNav'
