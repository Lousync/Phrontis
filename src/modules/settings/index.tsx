import { useState, useEffect, useRef } from 'react'
import { getAppVersion } from '../../lib/ipc'
import { ThemeFxLayer } from '../../components/shared/ThemeFxLayer'
import { AppearanceView } from './views/AppearanceView'
import { EditorView } from './views/EditorView'
import { GeneralView } from './views/GeneralView'
import { DataView } from './views/DataView'
import { SecurityView } from './views/SecurityView'
import { AiToolsView } from './views/AiToolsView'
import { ShortcutsView } from './views/ShortcutsView'
import { ModulesView } from './views/ModulesView'
import { AboutView } from './views/AboutView'
import { SettingsNav } from './components/SettingsNav'
import {
  isPluginSettingsPage, renderPluginSettingsPage, usePluginNavGroups, usePluginSearchItems,
} from './plugins/registry'
import {
  setPendingAnchor,
  type SettingsSection, type SettingsPageId, type SettingItem, type AiTab,
} from './sections'

export type { SettingsSection, AiTab, SettingsPageId }

/**
 * 设置模块（v3.67.0 双栏壳）。
 *
 * 左栏 `SettingsNav`（搜索 + 分类 + 插件分组，独立滚动）；
 * 右栏内容区 `max-width: 760px` 居中，分组卡 + 行式设置项。
 * 根节点 `h-full`，滚动落在内容区自己身上（铁律 11：模块根不写 `flex-1`）。
 *
 * 路由身份仍是 `SettingsModule`：主窗口整窗 Tab 作为兜底保留，
 * 独立设置窗口由 `SettingsWindowApp` 直接渲染本组件。
 */

// Module-level targets for cross-component navigation (toast "查看详情" etc.)
let pendingPage: SettingsPageId | null = null
// AI 工具页内部页签直达(如助手"去配置模型"→ models)
let pendingAiTab: AiTab | null = null
let pendingAnchor: string | null = null

interface SettingsOpenDetail {
  /** 旧口径（主窗口整窗 Tab 时代） */
  section?: SettingsSection
  /** 新口径（独立设置窗口） */
  page?: SettingsPageId
  aiTab?: AiTab
  anchor?: string
}

// 模块评估期即捕获事件:设置模块未挂载时 dispatch 的 detail 不会丢(组件内监听器来不及注册)
window.addEventListener('settings:open', (e: Event) => {
  const detail = (e as CustomEvent).detail as SettingsOpenDetail | undefined
  const page = detail?.page ?? detail?.section
  if (page) pendingPage = page
  if (detail?.aiTab) pendingAiTab = detail.aiTab
  if (detail?.anchor) pendingAnchor = detail.anchor
})

/**
 * 外部跳转入口（主窗口事件 / 设置窗口 `settings:navigate`）。
 * 兼容旧签名：`navigateToSettingsSection('modules')`。
 */
export function navigateToSettingsSection(page: SettingsPageId = 'appearance', aiTab?: AiTab, anchor?: string) {
  pendingPage = page
  pendingAiTab = aiTab ?? null
  pendingAnchor = anchor ?? null
  // 必须把 detail 一并带出：主窗口里的调用方（博客「管理模板」等）用它把目标页传给
  // App 的 settings:open 监听器 → 主进程 → 独立设置窗口；只靠模块级 pending 变量
  // 跨不了 BrowserWindow（那是各 renderer 各自的内存）。
  window.dispatchEvent(new CustomEvent('settings:open', { detail: { page, aiTab, anchor } }))
}

export function SettingsModule() {
  const [page, setPage] = useState<SettingsPageId>('appearance')
  const [aiTabOverride, setAiTabOverride] = useState<AiTab | undefined>(undefined)
  /** 每次跳转自增，用于强制重挂 AI 工具视图并重新触发滚动高亮 */
  const [jumpSeq, setJumpSeq] = useState(0)
  const [query, setQuery] = useState('')
  const [anchor, setAnchor] = useState<string | null>(null)
  const [appVersion, setAppVersion] = useState('')

  const contentRef = useRef<HTMLDivElement>(null)
  const flashTimer = useRef<number | null>(null)

  const pluginGroups = usePluginNavGroups()
  const pluginSearchItems = usePluginSearchItems()

  useEffect(() => { getAppVersion().then(setAppVersion).catch(() => {}) }, [])

  // Consume pending page on mount
  useEffect(() => {
    if (pendingPage) {
      setPage(pendingPage)
      pendingPage = null
      setAiTabOverride((pendingAiTab as AiTab | null) ?? undefined)
      pendingAiTab = null
      if (pendingAnchor) { setPendingAnchor(pendingAnchor); setAnchor(pendingAnchor); pendingAnchor = null }
    }
    // 模块常驻保活:后续跳转经事件 detail/pending 到达,这里同步消费
    const onOpen = (e: Event) => {
      const detail = (e as CustomEvent).detail as SettingsOpenDetail | undefined
      const target = detail?.page ?? detail?.section ?? pendingPage
      if (!target) return
      pendingPage = null
      if (detail?.aiTab) pendingAiTab = detail.aiTab
      const nextAnchor = detail?.anchor ?? pendingAnchor
      pendingAnchor = null
      setQuery('')
      setPage(target)
      setAiTabOverride(target === 'aiTools' ? ((pendingAiTab as AiTab | null) ?? undefined) : undefined)
      pendingAiTab = null
      setJumpSeq(n => n + 1)
      contentRef.current?.scrollTo({ top: 0 })
      if (nextAnchor) { setPendingAnchor(nextAnchor); setAnchor(nextAnchor) }
      else setAnchor(null)
    }
    window.addEventListener('settings:open', onOpen)
    return () => window.removeEventListener('settings:open', onOpen)
  }, [])

  // 跳转到具体设置项：切大项 → (必要时)切 AI 页签 → 滚动并高亮
  const jumpTo = (item: SettingItem) => {
    setPage(item.section)
    setAiTabOverride(item.section === 'aiTools' ? (item.aiTab ?? 'models') : undefined)
    setJumpSeq(n => n + 1)
    setQuery('')
    // 先回到顶部：锚点可能条件渲染（如「固定日期」仅在月总结为固定日时出现），
    // 找不到时至少让用户落在目标大项的开头，而不是上一页的滚动位置
    contentRef.current?.scrollTo({ top: 0 })
    // 广播给各视图：目标若在默认收起的折叠分组内，视图自动展开
    setPendingAnchor(item.id)
    setAnchor(item.id)
  }

  // 左栏切页：清掉上一页的锚点与搜索，回到内容顶部
  const navigate = (next: SettingsPageId) => {
    setPage(next)
    setAiTabOverride(undefined)
    setJumpSeq(n => n + 1)
    setQuery('')
    setAnchor(null)
    contentRef.current?.scrollTo({ top: 0 })
  }

  // 插件搜索结果：可带插件设置项锚点（`plugin:<id>:<key>`）
  const openPlugin = (next: SettingsPageId, itemAnchor?: string) => {
    setPage(next)
    setAiTabOverride(undefined)
    setJumpSeq(n => n + 1)
    setQuery('')
    contentRef.current?.scrollTo({ top: 0 })
    if (itemAnchor) {
      setPendingAnchor(itemAnchor)
      setAnchor(itemAnchor)
    } else {
      setAnchor(null)
    }
  }

  // 目标锚点出现后再滚动 + 闪烁高亮（AI 页签 / 插件页可能异步渲染）
  useEffect(() => {
    if (!anchor) return
    let raf = 0
    let tries = 0
    let settled = false

    const tick = () => {
      const el = contentRef.current?.querySelector<HTMLElement>(`[data-setting-anchor="${anchor}"]`)
      if (el) {
        settled = true
        setPendingAnchor(null) // 滚动定位成功，清除待展开标记
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        el.classList.remove('setting-anchor-flash')
        void el.offsetWidth // 强制回流，保证连续跳转时动画能重放
        el.classList.add('setting-anchor-flash')
        if (flashTimer.current) window.clearTimeout(flashTimer.current)
        flashTimer.current = window.setTimeout(() => {
          el.classList.remove('setting-anchor-flash')
        }, 2000)
        return
      }
      if (tries++ < 180) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => { if (!settled) cancelAnimationFrame(raf) }
  }, [anchor, jumpSeq, page])

  useEffect(() => () => { if (flashTimer.current) window.clearTimeout(flashTimer.current) }, [])

  return (
    <div className="kb-theme-surface relative flex h-full">
      {/* 主题氛围特效：垫底画布（左右两栏 z-[1] 压在其上） */}
      <ThemeFxLayer />
      <SettingsNav
        className="kb-glass-chrome"
        page={page}
        query={query}
        onQueryChange={setQuery}
        onNavigate={navigate}
        onPickItem={jumpTo}
        onPickPluginItem={(item) => openPlugin(item.page as SettingsPageId, item.anchor)}
        pluginGroups={pluginGroups}
        pluginItems={pluginSearchItems}
        appVersion={appVersion}
      />

      {/* Right content */}
      <div className="relative z-[1] flex min-w-0 flex-1 flex-col overflow-hidden">
        <div ref={contentRef} className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[760px] px-10 pb-16 pt-[30px] max-[760px]:px-5">
            {/* 切换大项时内容淡入上移（key 变化触发重挂载 → 动画重播） */}
            <div key={`${page}-${jumpSeq}`} className="kb-view-in">
              <SettingsPage page={page} aiTabOverride={aiTabOverride} jumpSeq={jumpSeq} />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function SettingsPage({
  page, aiTabOverride, jumpSeq,
}: {
  page: SettingsPageId
  aiTabOverride?: AiTab
  jumpSeq: number
}) {
  // 插件中心页（核心插件 / 第三方插件 / 市场 / 单插件设置）由 C 线 registry 分发
  if (isPluginSettingsPage(page)) return <>{renderPluginSettingsPage(page)}</>

  switch (page) {
    case 'appearance': return <AppearanceView />
    case 'editor': return <EditorView />
    case 'general': return <GeneralView />
    case 'data': return <DataView />
    case 'security': return <SecurityView />
    case 'aiTools': return (
      <AiToolsView
        key={`${aiTabOverride ?? 'default'}-${jumpSeq}`}
        initialTab={aiTabOverride}
      />
    )
    case 'shortcuts': return <ShortcutsView />
    case 'modules': return <ModulesView />
    case 'about': return <AboutView />
    default: return null
  }
}
