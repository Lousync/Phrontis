import { useState, useEffect, useCallback, useRef, useMemo, Suspense, lazy } from 'react'
import { createPortal } from 'react-dom'
import { Bot, Command, FileSearch } from 'lucide-react'
import type { TabName, KnowledgePage, KnowledgeCategory, KnowledgeTag, BookKind, AppNoticeInfo, SettingsOpenDetail } from './types'

import { labelOf as tabLabel, isTabName } from './lib/appModules'
import { WORKBENCH_TABBAR_EXCLUDED, AI_ASSISTANT_SHORTCUT_DISABLED } from './lib/workbenchLayout'
import { VOCAB_ENTRY_ENABLED } from './lib/featureFlags'
import { WorkbenchShell } from './components/workbench/WorkbenchShell'
import { WorkbenchPageBar, PAGE_OWNED } from './components/workbench/WorkbenchPageBar'
import { WorkbenchRightPanel } from './components/workbench/WorkbenchRightPanel'
import { ToolHost, PluginToolHost, TOOLS_WITH_SIDEBAR, isToolTabId, toolIdOfTab, toolTabId } from './components/workbench/toolRegistry'
import { parseWorkbenchLayout, RAIL_FOLLOW_MAP, QUIZ_ENTRY_ENABLED, WORKBENCH_BOOKMARKS, LOCATE_QUIZ_VIEW_EVENT, QUIZ_VIEW_TOGGLED_EVENT, QUIZ_VIEW_CLOSE_REQUEST_EVENT, type RailModule } from './lib/workbenchLayout'

import { TitleBar, ActivityBar, GlobalConfirm } from './components/shared'
import { DaycycleBackdropHost } from './components/shared/DaycycleBackdrop'
import { ZenHotZone } from './components/shared/ZenHotZone'
import { WorkbenchStatusBar } from './components/shared/WorkbenchStatusBar'
import { CommandPalette, type PaletteItem } from './components/shared/CommandPalette'
import { WorkbenchEmptyState, type WorkbenchHint } from './components/workbench/WorkbenchEmptyState'
import { CodePluginHosts } from './components/shared/CodePluginHosts'
import { Toast } from './components/shared/Toast'
import { TooltipHost } from './components/shared/TooltipHost'
import { FONT_CSS_MAP, applyThemeClass } from './lib/settings'
import { setDaycycleTimeOverride, startDaycycleEngine, stopDaycycleEngine } from './lib/daycycleEngine'
import { useSettings } from './lib/SettingsContext'
import { isEditingInput, allowsWorkbenchShortcut } from './lib/shortcuts'
import { registerSelectionAskHost, type SelectionAskHost } from './lib/assistantContext'
import { setGlobalActiveTab } from './lib/activeTab'
import { getKnowledgePages, getKnowledgeCategories, getKnowledgeTags, workspaceGetCurrent, getReleaseNotesState, pluginListCommands, onPluginInstalledChanged, excerptList, agentTakeAdoptNotice, onAppNotice, takeAppNotices, openSettingsWindow } from './lib/ipc'
import { getPluginTools } from './lib/pluginService'
import { requestPluginViewActivation, dispatchCodePluginAction } from './lib/pluginCommandBus'
import { requestSourceDraftPrefill } from './lib/bookSourceDraftBus'
import { showToast } from './lib/toast'
import type { PluginCommandInfo } from './types'
import type { PluginTool } from './lib/pluginService'
/* 模块引入方式（2026-09-10 二次修正：回退到静态 import）
   曾把 12 个模块改成 React.lazy 做代码分割——首屏从 13.3MB 降到 3.37MB，但代价是
   「每次打开应用后，进入一个尚未访问过的模块都要现取 chunk」：生产下数十 ms，
   dev 下还要叠加 vite 的按需编译（数百 ms）。即使用空闲 + 悬停预热补偿，实测仍能感到
   约 100ms 停顿（chunk 就绪后，Suspense 从 fallback 切回真实内容还要整树渲染一次）。
   本项目是「多 Tab 首挂后 display:none 常驻保活」架构、模块切换极频繁，
   用首屏体积换切换延迟不划算。故模块改回静态 import；
   **真正的大头（monaco 8.3MB / pdfjs / heic-to）仍由各自宿主组件 lazy 拆出**，
   兼顾启动体积与切换手感。 */
import { BlogModule } from './modules/blog'
import type { BlogJump } from './modules/blog'
import type { SummaryKind } from './lib/summary'
import { ScheduleModule } from './modules/schedule'
import { ScheduleUiProvider } from './modules/schedule/ScheduleUiContext'
import { AccountingModule } from './modules/accounting'
import { VocabModule } from './modules/vocab'
import { ACCOUNTING_EDIT_EVENT, ACCOUNTING_NEW_EVENT, ACCOUNTING_RECUR_NEW_EVENT, ACCOUNTING_RECUR_EDIT_EVENT } from './modules/accounting/shared'
// 情报（v3.12.0）：工作台内 Tab + 动态文章页签（intel-a:<itemId>）
import { IntelModule } from './modules/intel'
import { IntelArticleView } from './modules/intel/IntelArticleView'
import { isIntelArticleTab, intelArticleIdOf, intelArticleTabId } from './modules/intel/tabs'
import { KnowledgeModule } from './modules/knowledge'
import { MomentsModule } from './modules/moments'
import { RecycleBinModule } from './modules/recycle'
import { SettingsModule } from './modules/settings'
import { HelpModule } from './modules/help'
import { ToolboxModule } from './modules/toolbox'
import { PluginsModule } from './modules/plugins'
import { BookshelfModule } from './modules/bookshelf'
import { AiTeachingModule } from './modules/ai-teaching'
import { AiAssistantModule } from './modules/ai-assistant'
import { ReleaseNotesModule } from './modules/release-notes'
// 书市（2026-09-22 · S4）：左栏独立整窗模块。**静态 import** —— 铁律 20 的 lazy 只点名引擎类
// （monaco / pdfjs / heic-to 宿主），书市纯渲染 + IPC，进主包是对的。
import { BookMarketModule } from './modules/bookmarket'
import { DashboardModule } from './modules/dashboard'
// 用量（v3.9.0）：图标条最左窄列整窗模块。静态 import（纯渲染 + IPC，无引擎依赖）。
import { UsageModule } from './modules/usage'
// 左栏书架大纲态（内含 pdfjs —— 必须 lazy，不进主包；见上方模块引入方式注释）
const PdfRailPanel = lazy(() => import('./components/shared/pdf/PdfRailPanel').then((m) => ({ default: m.PdfRailPanel })))
// 左栏书架书目条目视图（2026-09-19）：未在读任何书时左栏放书列表（封面 + 书名 + 进度条）
const BookshelfSideList = lazy(() => import('./modules/bookshelf/BookshelfSideList').then((m) => ({ default: m.BookshelfSideList })))
// 左栏 EPUB 目录态（B 段）：只做目录（foliate 的 book.toc），缩略图/书签是空状态。
// 同样 lazy —— 它 import 的是 foliate 的 TOC 数据结构消费方，别把引擎拖进主包。
const EpubRailPanel = lazy(() => import('./components/shared/epub/EpubRailPanel').then((m) => ({ default: m.EpubRailPanel })))

import { FillPopup } from './modules/toolbox/components/FillPopup'
import { VaultPicker } from './components/shared/VaultPicker'
import { KB_PDF_GOTO_PAGE, KB_TXT_GOTO_PARA, KB_EPUB_GOTO_CFI, KB_OPEN_EXCERPT_LOC, KB_PDF_ZOOM_FIT, hasVisiblePdfReader } from './components/shared/pdf/pdfEvents'
import { bookDisplayName, bookEngineOf, bookKindOf } from 'phrontis-core/kbStore/bookFormats'
import { PomodoroProvider } from './modules/toolbox/hooks/PomodoroContext'
import { Onboarding } from './components/shared/Onboarding'
import { ImportModal } from './modules/shared/components/ImportModal'
import { useCheckinReminder } from './lib/useCheckinReminder'
import { installFileOpUndoShortcuts, undoFileOp, redoFileOp } from './lib/fileOpHistory'
import { paletteCommands, groupLabelOf } from './lib/commandRegistry'
import { initModalDimSync } from './lib/mainDimSync'
import { AssistantPanel } from './components/shared/AssistantPanel'
import { AiChatTab } from './components/shared/AssistantPanel/ChatBody'
import { DayPanelWindowApp } from './daypanel/DayPanelWindowApp'
import { ReaderWindowApp } from './reader/ReaderWindowApp'
import { SettingsWindowApp } from './settings/SettingsWindowApp'
import { RootErrorBoundary } from './components/shared/RootErrorBoundary'
import { WindowResizeHandles } from './components/shared/WindowResizeHandles'
// 仅类型引用,编译期擦除,不会把 devtools 模块带进正式版 bundle
import type { DevToolsModuleProps } from './modules/devtools'
/** 看板「更新说明入口」的文案版本号展示由 `ReleaseNotesState.currentVersion` 提供，
 *  启动不再自动跳页（2026-11-14 拍板）。 */

/** 模块 chunk 拉取期间的占位（仅首次访问该 Tab 时出现一瞬，之后由保活层常驻） */
function ModuleLoadingFallback() {
  return <div className="flex-1 flex items-center justify-center text-[12px] text-[var(--text-muted)] select-none">加载中…</div>
}

export default function App() {
  // Fill popup mode: render standalone popup instead of full app
  if (window.api.isFillPopup) {
    return <FillPopup />
  }
  // 日程与打卡小窗：独立 BrowserWindow 加载 #/day-panel（argv 由主进程注入），渲染独立面板
  if (window.api.isDayPanel) {
    return <DayPanelWindowApp />
  }
  // 单文件阅读器窗口：系统「打开方式」创建的独立 BrowserWindow。
  // 必须在 Vault 逻辑与全部 hooks 之前早退——阅读器窗口没有当前仓库，也不该挂主窗口的任何数据订阅。
  if (window.api.isReaderWindow) {
    return <ReaderWindowApp />
  }
  // 独立设置窗口（v3.67.0）：同样在全部 Vault / 主窗口 hooks 之前早退。
  // 设置窗口不挂主窗口的 Tab / 仓库 / 助手订阅，主题与缩放由 SettingsWindowApp 自己应用。
  if (window.api.isSettingsWindow) {
    return <SettingsWindowApp />
  }
  // 2026-09-17 第三轮反馈：允许全部标签关闭（拍板③）→ activeTab 可为 null = 空态（无激活模块）。
  // 初始 null = settings 恢复前的空窗（占位改 null 而非 'blog'：'blog' 会被 openTabs 登记
  // 成假标签——settings 在 mount 前往往已 ready，ready 判定拦不住；null 由 !activeTab 守卫天然拦住）。
  const [activeTab, setActiveTab] = useState<TabName | null>(null)
  /** 最近停留过的工作台模块标签（看板右列的「上一次」标记；2026-11-14 首页重做） */
  const [lastWorkbenchTab, setLastWorkbenchTab] = useState<TabName | null>(null)
  // v3.17.0 背单词暂不开放：入口全部收起；万一旧深链 / 小窗指令把它设进来，立即落回工作台
  useEffect(() => {
    if (activeTab === 'vocab' && !VOCAB_ENTRY_ENABLED) setActiveTab(null)
  }, [activeTab])
  const [sidebarOpen, setSidebarOpen] = useState(true)
  // B-38：toggleLeftSidebar 的稳定读数（回调不挂 sidebarOpen 依赖，keydown 监听器不必重挂）
  const sidebarOpenRef = useRef(sidebarOpen)
  sidebarOpenRef.current = sidebarOpen
  const [sidebarWidths, setSidebarWidths] = useState<Record<string, number>>({})
  const [importModalOpen, setImportModalOpen] = useState(false)
  const [importBackupPath, setImportBackupPath] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  // 启动检测一次性标记（无当前仓库 → 出 VaultPicker；见下方 startupChecked 效应）
  const [startupChecked, setStartupChecked] = useState(false)
  // 启动仓库选择页（startupVaultPicker，默认开）：已有仓库时每次进入先给一次选择/快速直入的机会
  const [startupPickerOpen, setStartupPickerOpen] = useState(false)
  // 日程打卡侧边栏（WeChat 模式）：v3.4.0 批次4 起内嵌态由右栏小工具接管（控件迁移），
  // 本窗口只保留**脱离态**（独立桌面窗口）；dayPanelDetached 同时驱动右栏控件互斥显示
  const [dayPanelDetached, setDayPanelDetached] = useState(false)
  // 窗口宽度：任务栏最大宽度与窗口联动（窄窗口自动收窄，主体不被压扁）
  const [winWidth, setWinWidth] = useState(() => window.innerWidth)
  useEffect(() => {
    const onResize = () => setWinWidth(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // 文件操作撤销快捷键（Ctrl+Z 撤销 / Ctrl+Shift+Z·Ctrl+Y 重做）：
  // 编辑区与知识库共用一份栈；焦点在 Monaco/输入框时自动让路给文本撤销（isEditingInput）
  useEffect(() => installFileOpUndoShortcuts(), [])

  // 全屏弹窗遮罩 → dock 小窗压暗同步（dock 是独立 OS 窗口，页内遮罩照不到；见 lib/mainDimSync.ts）
  useEffect(() => { initModalDimSync() }, [])

  // 窗口圆角：透明窗口自绘 18px 大圆角；最大化/全屏时切直角（贴满屏幕时圆角会露四角缝）。
  // fsHint = 禅模式已请求全屏的乐观态：Windows 下 enter-full-screen 事件可能迟到或缺失，
  // 以「禅模式自己发起的全屏」直接置直角最可靠；事件到达后以真实状态为准
  const [winMax, setWinMax] = useState(false)
  const [winFs, setWinFs] = useState(false)
  const [fsHint, setFsHint] = useState(false)
  useEffect(() => {
    window.api?.isMaximized?.().then(setWinMax)
    window.api?.onMaximizeChange?.(setWinMax)
    window.api?.onFullscreenChange?.(setWinFs)
  }, [])
  const winRounded = !winMax && !winFs && !fsHint

  // v3.4.0 批次3：左栏模块态 slot 节点（模块侧栏 portal 目标，挂载点迁移）。
  // 以 state 持有保证 portal 目标出现后触发重渲染；ref 回调用 useCallback 稳定引用，
  // React 卸载节点时才以 null 调用，避免内联箭头每帧触发 setState（editor R1-W1 同款手法）
  const [wbModSlotEl, setWbModSlotEl] = useState<HTMLElement | null>(null)
  const wbModSlotRef = useCallback((node: HTMLDivElement | null) => {
    setWbModSlotEl(node)
  }, [])

  // 模块态头部动作槽（2026-09-19 反馈）：模块自己的标题行删除，聚焦/写作等按钮 portal 到
  // 左栏头部（🏠 🔒）最右。ref/state 手法与 wbModSlotEl 同款。
  const [wbModActionsEl, setWbModActionsEl] = useState<HTMLElement | null>(null)
  const wbModActionsRef = useCallback((node: HTMLDivElement | null) => {
    setWbModActionsEl(node)
  }, [])

  // v3.4.0「页面条置顶」（2026-09-18）：中间栏页面条内的两个页签组槽 —— 编辑器与知识库
  // 各自把现有页签条 portal 进来（与上面 wbModSlotEl 同款手法与托管语义）。
  // ★ 当年还有一个「内容级操作槽」（插图/大纲/预览/保存全部 的悬浮胶囊）挂在内容区右上角浮层里，
  // 批 2（2026-10-12）随胶囊整条退役 —— 知识库的动作已全部收进 NoteTopBar。
  const [wbEditorPageEl, setWbEditorPageEl] = useState<HTMLElement | null>(null)
  const wbEditorPageRef = useCallback((node: HTMLDivElement | null) => { setWbEditorPageEl(node) }, [])
  const [wbKnowledgePageEl, setWbKnowledgePageEl] = useState<HTMLElement | null>(null)
  const wbKnowledgePageRef = useCallback((node: HTMLDivElement | null) => { setWbKnowledgePageEl(node) }, [])
  // 页面级分屏（Fork A）：主栏=模块容器（保活不动）；副栏=「第二页视图」槽，由拥有该页面的模块 portal 进来。
  // 栏头同理：副栏段=副栏页面标签槽（模块 portal）+ App 的「合并回主栏」。
  const [wbSecondaryPageEl, setWbSecondaryPageEl] = useState<HTMLElement | null>(null)
  const wbSecondaryPageRef = useCallback((node: HTMLDivElement | null) => { setWbSecondaryPageEl(node) }, [])
  const [wbSecondaryContentEl, setWbSecondaryContentEl] = useState<HTMLElement | null>(null)
  const wbSecondaryContentRef = useCallback((node: HTMLDivElement | null) => { setWbSecondaryContentEl(node) }, [])
  // 拖分隔条改比例：以内容区几何为准
  const pageSplitContainerRef = useRef<HTMLDivElement | null>(null)
  // 知识库沉浸阅读 / 图谱模式：模块自己让整条页面条隐藏（那些形态下外壳行也该让位，模块内无法触及）
  const [knowledgeImmersive, setKnowledgeImmersive] = useState(false)
  const handleKnowledgeImmersive = useCallback((v: boolean) => setKnowledgeImmersive(v), [])

  // 左栏模块态（书签侧边栏）：null = 总览态。跟随逻辑见下方 effect（RAIL_FOLLOW_MAP + leftLocked）
  const [railModule, setRailModule] = useState<RailModule | null>(null)
  // 左栏工具侧栏态（2026-09-17 右栏优化轮）：激活工具标签属于 TOOLS_WITH_SIDEBAR 时，
  // 该工具的侧栏 portal 进左栏模块态 slot（与 railModule 互斥共用 slot；锁定/树模式优先）。
  // RailModule 类型不动——工具侧栏态是瞬态跟随（随 activeToolTab 变化），不进书签/持久化体系。
  const [railTool, setRailTool] = useState<string | null>(null)

  // 禅模式（docs/zen-mode-design.md）：0=off 1=Z1 专注 2=禅。唯一真相源在 App 层——
  // Z2 需隐藏标题栏/活动栏（模块内无法触及）。入口 = 命令面板「布局：禅模式（全屏沉浸）」；
  // 退出三条：ZenHotZone 顶栏热区 / Esc（模块内）/ 命令面板同一条命令再执行一次；
  // 持久化档位由 changeZen 统一收口
  const [zenLevel, setZenLevel] = useState<number>(0)

  const { s, update, ready: settingsReady } = useSettings()
  const workbench = !!s.uiWorkbench
  // 工作台布局（workbenchLayout 键钝解析）：左栏锁定/树模式供跟随与左栏交互用
  const wbLayout = useMemo(() => parseWorkbenchLayout(s.workbenchLayout), [s.workbenchLayout])
  // B-38（2026-10-25）：「收起/展开左栏」的**唯一动作**。托管形态下列宽真源在
  // `wbLayout.leftCollapsed`（WorkbenchShell 只看它），`sidebarOpen` 只管模块 portal 内容显隐；
  // 只切后者的表象 = 内容原地变空、列不收（Ctrl+B 用户实测）。两个状态一起翻，
  // 托管 / 非托管两种形态都成立；Ctrl+B 与命令面板「sidebar」都走这里。
  const toggleLeftSidebar = useCallback(() => {
    const next = !sidebarOpenRef.current
    setSidebarOpen(next)
    try {
      update('workbenchLayout', JSON.stringify({ ...wbLayout, leftCollapsed: !next }))
    } catch { /* 布局串坏时保底只切 sidebarOpen */ }
  }, [wbLayout, update])
  // 布局 · 活动栏整条显隐。原名「自定义布局」的标题栏下拉已于 2026-09-17 整条删除，
  // 唯一入口收敛到命令面板「布局：隐藏/显示活动栏」（快捷键 Ctrl+Shift+P）。
  // 与逐模块显隐互不干扰：这里关的是「活动栏这个容器本身」。
  // 缺省 true：老仓库 settings.json 里没这个键 → 不因升级被突然藏掉活动栏
  const activityBarVisible = s.activityBarVisible !== false

  // OS 全屏的单一真相源：两个请求方各自表态，合成后才下发——
  //   ① 禅模式 Z2（受 zenFullscreen 开关约束）② 命令面板「布局：全屏」（VS Code F11 语义，与禅无关）
  // 刻意「合成」而不是各自记账：分开记账时退出禅模式会连带关掉用户自己开的全屏，两边状态失同步。
  // fsActiveRef = 当前已下发的全屏是否为我们自己请求的——用于躲开启动时空跑一次 setFullscreen(false)
  // （那会把「窗口恰好处于全屏」的现场踢掉）。退出还原（最大化 → 重新最大化，普通 → 还原 bounds）由主进程负责
  const [osFullscreen, setOsFullscreen] = useState(false)
  const wantFullscreen = (zenLevel >= 2 && !!s.zenFullscreen) || osFullscreen
  const fsActiveRef = useRef(false)
  useEffect(() => {
    if (wantFullscreen === fsActiveRef.current) return
    fsActiveRef.current = wantFullscreen
    setFsHint(wantFullscreen)
    window.api?.setFullscreen?.(wantFullscreen)
  }, [wantFullscreen])

  // R1-W2：命令面板 / 快速切换器（Ctrl+Shift+P / Ctrl+O），两布局均可用（docs/rework-workbench-design.md §3）
  const [palette, setPalette] = useState<null | 'command' | 'file'>(null)
  // ---- 空态三条指令的动作真源（v3.5.0，2026-10-13）----------------------------------------
  // 工作台全关空态要摆「打开命令面板 / 快速打开文件 / AI 助手」三条可点击提示，它们各自
  // 都已有别的调用方（前两条 = 全局快捷键监听；第三条 = Ctrl+J 路由）。**动作只能有一份实现**：
  // 三个 useCallback 就是那份唯一真相源，快捷键 / Ctrl+J / 空态提示三处一律调它们。
  // 反面教材：把 AI 助手那段 update('workbenchLayout', …) 内联进 effect 里，空态就只能照抄
  // 一遍 —— 之后权重、折叠判定一改就必然漂移。契约 verify-empty-state-hints.mjs 有断言锁。
  const openCommandPalette = useCallback(() => {
    setPalette((p) => (p === 'command' ? null : 'command'))
  }, [])
  const openQuickOpen = useCallback(() => {
    setPalette((p) => (p === 'file' ? null : 'file'))
  }, [])
  /** 唤出 / 收起右栏 AI 助手。★ 不含「整窗模块下让位」的闸门 —— 那是**快捷键路由**的事
   *  （整窗模块里 Ctrl+J 归悬浮 AssistantPanel 处理，见下方 Ctrl+J effect 的 early return），
   *  而空态提示只可能在全关空态出现（那时 activeTab 恒为 null，闸门必然放行）。 */
  const toggleWorkbenchAi = useCallback(() => {
    // 先派 ai-assistant:close 收掉可能开着的浮层：右栏与浮层同为 ChatBody，
    // 叠着会出现两块对话（且浮层盖在右栏正上方，视觉上像同一个东西）。
    window.dispatchEvent(new Event('ai-assistant:close'))
    // 开 = 右栏可见且停在 AI Tab → 再按 = 收起；否则唤出（展开右栏并切到 AI Tab）
    const open = !wbLayout.rightCollapsed && wbLayout.rightTab === 'ai'
    update('workbenchLayout', JSON.stringify({ ...wbLayout, rightTab: 'ai', rightCollapsed: open }))
  }, [wbLayout, update])
  const [fileItems, setFileItems] = useState<PaletteItem[]>([])
  const [fileLoading, setFileLoading] = useState(false)
  // 插件命令（plugin-phase1-design C3）：命令面板聚合 + 执行分发（切模块激活视图 / 推常驻 Worker）
  const [pluginCommands, setPluginCommands] = useState<PluginCommandInfo[]>([])
  useEffect(() => {
    const load = () => { void pluginListCommands().then(setPluginCommands).catch(() => null) }
    load()
    const off = onPluginInstalledChanged(load)
    return off
  }, [])
  // 插件 UI 工具清单（批次4）：右栏入口区的插件工具标签宿主匹配用（ToolLauncherZone 自持一份渲染清单）
  const [pluginTools, setPluginTools] = useState<PluginTool[]>([])
  useEffect(() => {
    const load = () => { void getPluginTools().then(setPluginTools).catch(() => null) }
    load()
    window.addEventListener('plugins-changed', load)
    return () => window.removeEventListener('plugins-changed', load)
  }, [])
  // 工具箱「回主页」信号（单调递增）：已在工具箱时点击活动栏图标 → +1，工具箱模块据此退出当前工具。
  // 用信号而非命令布尔值：同一信号值不会重复触发，连续点击每次都生效
  const [toolboxHomeSignal, setToolboxHomeSignal] = useState(0)

  // 禅模式档位统一出口：内存 + 持久化。入口 = 命令面板「布局：禅模式（全屏沉浸）」
  // （标题栏「自定义布局」菜单已于 2026-09-17 整条删除，这是进禅的唯一入口）；
  // Esc / 顶部 8px 热区退出也走这里，保证持久化一致
  const changeZen = useCallback((n: number) => { setZenLevel(n); update('zenLevel', n) }, [update])

  // ---- 全局搜索（反馈轮：顶栏搜索框删除，入口搬进左栏搜索态——总览态 🔍 / Ctrl+P / Ctrl+`）----
  // 打开页面/定位目录仍经事件通道进知识库模块（openKnowledgePageFromSearch / locateKnowledgeCategoryFromSearch）
  const [leftSearchMode, setLeftSearchMode] = useState(false)
  const openKnowledgePageFromSearch = useCallback((pageId: string) => {
    setActiveTab('knowledge')
    // 冷启动时知识库模块可能尚未挂载（保活注册表为空），延迟派发等监听器就绪
    window.setTimeout(() => window.dispatchEvent(new CustomEvent('kb-open-knowledge-page', { detail: { pageId } })), 100)
  }, [])
  const locateKnowledgeCategoryFromSearch = useCallback((categoryId: string) => {
    setActiveTab('knowledge')
    window.setTimeout(() => window.dispatchEvent(new CustomEvent('kb-locate-knowledge-category', { detail: { categoryId } })), 100)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // 全局 Esc 退禅兜底（开发负责人 2026-09-15 拍板「全生效」）：禅入口不再挂在编辑器 / AI 教学
      // 手里之后，从任意模块都能进禅，但此前只有那两个模块自己监听 Esc，其余模块只能摸顶部 8px 热区。
      // 编辑器 / AI 教学仍优先走自己那份（带「先关本模块弹窗再退禅」的档位逻辑，App 不抢）；
      // 命令面板 / 快速切换器开着时 Esc 归它们收。
      if (e.key === 'Escape' && zenLevel >= 2 && !palette) {
        const zenOwnerActive = activeTab === 'aiTeaching'
        if (!zenOwnerActive) { e.preventDefault(); changeZen(0); return }
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && (e.key === 'P' || e.key === 'p')) {
        e.preventDefault()
        openCommandPalette()
        return
      }
      // Ctrl+, 打开独立设置窗口（v3.67.0）：设置已不是主窗口 Tab，走与 settings:open 同一入口。
      // 不直接引用 openSettings（本 effect 声明在它之前，依赖数组会踩 TDZ），改派事件由监听器消费。
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key === ',') {
        e.preventDefault()
        window.dispatchEvent(new Event('settings:open'))
        return
      }
      // 左栏搜索态快捷键（反馈轮：顶栏搜索框删除后，Ctrl+P / Ctrl+` / Ctrl+Shift+F 全部指向左栏搜索）
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'p' || e.key === 'P' || e.key === '`')) {
        e.preventDefault()
        setLeftSearchMode(true)
        return
      }
      if (e.ctrlKey && e.shiftKey && !e.altKey && (e.key === 'F' || e.key === 'f')) {
        e.preventDefault()
        setLeftSearchMode(true)
        return
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'o' || e.key === 'O')) {
        e.preventDefault()
        openQuickOpen()
        return
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // 依赖带全：退禅兜底需要读到当前禅档位 / 激活模块 / 面板态，重挂监听比 ref 镜像直白
    // （openCommandPalette / openQuickOpen 是稳定引用，进数组只为过 exhaustive-deps）
  }, [zenLevel, activeTab, palette, changeZen, openCommandPalette, openQuickOpen])

  // 快速切换器数据源：知识页索引（默认 vault 读源带 path → 经 kb-open-note 在编辑器组打开）
  useEffect(() => {
    if (palette !== 'file') return
    let alive = true
    setFileLoading(true)
    getKnowledgePages()
      .then((ps) => {
        if (!alive) return
        setFileItems(
          (ps ?? [])
            .filter((p) => !!p.path)
            .map((p) => ({
              id: p.id,
              label: p.title || (p.path as string),
              hint: p.path ?? undefined,
              group: '知识页',
              run: () => {
                setPalette(null)
                if (p.path) window.dispatchEvent(new CustomEvent('kb-open-note', { detail: { relPath: p.path } }))
              },
            })),
        )
        setFileLoading(false)
      })
      .catch(() => { if (alive) setFileLoading(false) })
    return () => { alive = false }
  }, [palette])

  /**
   * 打开（或聚焦）独立设置窗口（v3.67.0）。
   *
   * 设置不再占用主窗口的整窗 Tab：这里只把「去哪一页」交给主进程，不 setActiveTab，
   * 不登记 openTabs（WORKBENCH_TABBAR_EXCLUDED 里的 settings 身份只作为兜底保留）。
   */
  const openSettings = useCallback((detail?: SettingsOpenDetail) => {
    try {
      void openSettingsWindow(detail)
        .then((ok) => { if (!ok) showToast({ type: 'error', message: '无法打开设置窗口' }) })
        .catch((e) => {
          console.warn('[settings-window] open failed:', e)
          showToast({ type: 'error', message: '无法打开设置窗口' })
        })
    } catch (e) {
      console.warn('[settings-window] open failed:', e)
      showToast({ type: 'error', message: '无法打开设置窗口' })
    }
  }, [])

  /** 切到某模块。
   *  守卫（F-4 根治）：传入的 id 必须仍在模块清单里 —— 否则渲染层 switch 无对应 case，
   *  会得到一个**空白页**（退役模块 id 可能来自旧持久化设置 / 插件命令 / 深链）。
   *  非清单值一律不打开任何模块（落回工作台空态），既不硬撑一个兜底模块、也不静默吞掉。 */
  const openTab = useCallback((tab: TabName) => {
    // 暂不开放的功能：即使从命令面板 / 事件 / 插件命令进来，也不打开
    if (tab === 'vocab' && !VOCAB_ENTRY_ENABLED) return
    // 设置 / 插件市场（v3.67.0）：不再占主窗口整窗 Tab，一律转独立设置窗口。
    // 保留下面 renderModuleContent 的 case 作为兜底（旧持久化 / 深链 / 插件命令）。
    if (tab === 'settings') { openSettings(); return }
    if (tab === 'plugins') { openSettings({ page: 'market' }); return }
    setActiveTab(isTabName(tab) ? tab : null)
    setNoteJumpFrom(null)   // 命令面板等手动切换同样清返回 chip（与 handleTabChange 同口径）
    setSidebarOpen(true)
    setPalette(null)
  }, [openSettings])

  /** 插件命令执行分发（plugin-phase1-design C3）：有视图 → 切模块激活；code 插件 → 推常驻 Worker */
  const SLOT_MODULE: Record<string, TabName> = { knowledge: 'knowledge', blog: 'blog', schedule: 'schedule', aiTeach: 'aiTeaching' }
  const runPluginCommand = useCallback((c: PluginCommandInfo) => {
    if (c.viewSlot) {
      const mod = SLOT_MODULE[c.viewSlot.split('.')[0]]
      if (mod) {
        openTab(mod)
        // 模块可能刚首挂：稍候广播激活（PluginSlotEntry 同时消费暂存请求，双保险）
        const slot = c.viewSlot
        window.setTimeout(() => requestPluginViewActivation(c.pluginId, slot), 80)
        return
      }
    }
    if (c.type === 'code') {
      if (!dispatchCodePluginAction(c.pluginId, 'command', { commandId: c.id })) {
        showToast({ type: 'info', message: `插件「${c.name}」后台未运行，无法执行命令` })
      }
      setPalette(null)
      return
    }
    showToast({ type: 'info', message: '该插件没有可打开的视图' })
    setPalette(null)
  }, [openTab])

  /** 空态三条指令提示（v3.5.0，2026-10-13）：**刻意不进上面的面板清单** ——
   *  三条里的「打开命令面板」若进 buildCommandItems 就是自指（面板里出现「打开命令面板」）。
   *  本函数只做「文案 + 键位 + 图标 → 已抽好的动作函数」的绑定，动作实现一律在上方 useCallback。
   *  为什么是这三条：判据 =「界面上看不见、只能靠快捷键记忆的能力」（详见 WorkbenchEmptyState 头注）。 */
  const buildEmptyHints = (): WorkbenchHint[] => [
    { id: 'palette', label: '打开命令面板', keys: ['Ctrl', 'Shift', 'P'], icon: <Command size={15} />, run: openCommandPalette },
    { id: 'quick-open', label: '快速打开文件', keys: ['Ctrl', 'O'], icon: <FileSearch size={15} />, run: openQuickOpen },
    { id: 'ai-assistant', label: 'AI 助手', keys: ['Ctrl', 'J'], icon: <Bot size={15} />, run: toggleWorkbenchAi },
  ]

  // 真源里 palette:true 的命令 → 动作绑定表（v3.5.0 L2，2026-10-13）。
  // ★ 契约 .AGENT/scripts/commands/verify-commands-registry.mjs §2 对它做**双射检查**：
  //   这里的每个键必须在真源里标了 palette:true；真源里每条 palette:true 也必须在这里有绑定，
  //   少一边都 FAIL（防「真源声明了但点了没反应」与「偷偷多接一条真源里没有的命令」）。
  // ★ 键直接用真源 id（不另加前缀）：与本文件既有的 open-* / toggle-* / plugin-cmd-* 不冲突，
  //   而且面板「最近使用」就是拿这个 id 落 localStorage 的 —— 改名会让用户的历史失效。
  // ★ 写成函数而不是 const 对象：这个对象引用了 `fullWindowTab`，它声明在本文件 **1358 行**
  //   （本函数之后）—— 写成 const 对象会在每次渲染时踩 TDZ（铁律 11 记过这类坑）。
  const buildPaletteBindings = (): Record<string, () => void> => ({
    'sidebar': () => toggleLeftSidebar(),
    'global-search': () => setLeftSearchMode(true),
    'quick-open': () => openQuickOpen(),
    'ai-side': () => toggleWorkbenchAi(),
    'open-settings': () => openSettings(),
    'right-panel': () => {
      if (fullWindowTab) return   // 与 Ctrl+Alt+B 同口径（App.tsx:1586）
      update('workbenchLayout', JSON.stringify({ ...wbLayout, rightCollapsed: !wbLayout.rightCollapsed }))
    },
    'undo': () => { void undoFileOp() },
    'redo': () => { void redoFileOp() },
    'zoom-in': () => update('zoom', Math.min(s.zoomMax, +(s.zoom + s.zoomStep).toFixed(2))),
    'zoom-out': () => update('zoom', Math.max(s.zoomMin, +(s.zoom - s.zoomStep).toFixed(2))),
    // 新建知识页：走**已有**的跨模块事件（面板与桌面「新建」共用同一条），
    // 监听端在知识库模块（handleTreeNewPick），不在这里直接创建 —— 读写分工铁律：
    // 建页的写入只发生在知识库文件树/编辑器那条通道上。
    'kb-new': () => window.dispatchEvent(new CustomEvent('kb-editor-new-page')),
    // 新建 / 打开今日文章：同 kb-new，走模块自己的跨模块事件（监听端在博客模块）
    'blog-new': () => window.dispatchEvent(new CustomEvent('blog-new-entry')),
    // 新建任务：同上（监听端在日程模块）
    'sch-new': () => window.dispatchEvent(new CustomEvent('schedule-new-task')),
    // 笔记模块内的两条：关闭当前标签页 / 沉浸阅读进出（监听端都在知识库模块）
    'kb-close-tab': () => window.dispatchEvent(new CustomEvent('kb-close-active-tab')),
    'kb-immersive': () => window.dispatchEvent(new CustomEvent('kb-toggle-immersive')),
    // PDF 适应窗口：与阅读器自己的 Ctrl+0 是同一个动作（走 pdfEvents 的 KB_PDF_ZOOM_FIT，
    // 监听端只让**当前可见**的那个阅读器响应 —— 两个实例并存与可见性判定的理由见该常量头注）
    'pdf-zoom-fit': () => window.dispatchEvent(new CustomEvent(KB_PDF_ZOOM_FIT)),
  })

  const buildCommandItems = (): PaletteItem[] => {
    // ★ 真源里标了 palette:true 的命令排在最前（都带键位；门控不过的不列）—— 面板此前
    //   完全不知道快捷键，正是 L1 真源化才让它有了键位可显示（见 docs/ui-updates.md §45）。
    const bind = buildPaletteBindings()
    const items: PaletteItem[] = paletteCommands({ workbench, fullWindowTab, activeTab }).map((c) => ({
      id: c.id,
      label: c.label,
      group: groupLabelOf(c.group),
      keys: c.keys,
      run: bind[c.id] ?? (() => {}),
    }))
    const tabs: Array<{ id: TabName; label: string; hint?: string }> = [
      { id: 'knowledge', label: '打开 笔记', hint: '阅读 / 编辑 / 导航' },
      { id: 'aiTeaching', label: '打开 AI教学', hint: '讲义 / 研读 / 出题' },
      { id: 'blog', label: '打开 博客' },
      { id: 'schedule', label: '打开 日程' },
      { id: 'intel', label: '打开 情报' },
      { id: 'moments', label: '打开 说说' },
      { id: 'recycle', label: '打开 回收站' },
      { id: 'settings', label: '打开 设置' },
      { id: 'toolbox', label: '打开 工具箱' },
      { id: 'help', label: '打开 帮助' },
      { id: 'releaseNotes', label: '打开 更新说明', hint: '本版做了什么' },
    ]
    items.push(...tabs.map((t) => ({
      id: `open-${t.id}`,
      label: t.label,
      hint: t.hint,
      group: '打开模块',
      run: () => openTab(t.id),
    })))
    items.push(
      { id: 'toggle-workbench', label: workbench ? '布局：切回 旧布局' : '布局：启用 Workbench 外壳（实验）', group: '界面设置', run: () => { update('uiWorkbench', !workbench); setPalette(null) } },
      { id: 'toggle-lineno', label: s.showLineNumbers ? '编辑器：隐藏行号' : '编辑器：显示行号', group: '界面设置', run: () => { update('showLineNumbers', !s.showLineNumbers); setPalette(null) } },
      // 布局三条命令（活动栏显隐 / 禅模式 / OS 全屏）：标题栏「自定义布局」下拉于 2026-09-17 整条删除后，
      // 这里成为这三项能力的唯一入口（设置页 ui:false，不再另开入口）
      { id: 'toggle-activitybar', label: activityBarVisible ? '布局：隐藏活动栏' : '布局：显示活动栏', group: '界面设置', run: () => { update('activityBarVisible', !activityBarVisible); setPalette(null) } },
      { id: 'toggle-zen', label: zenLevel >= 2 ? '布局：退出禅模式' : '布局：禅模式（全屏沉浸）', group: '界面设置', run: () => { changeZen(zenLevel >= 2 ? 0 : 2); setPalette(null) } },
      { id: 'toggle-fullscreen', label: osFullscreen ? '布局：退出全屏' : '布局：全屏', group: '界面设置', run: () => { setOsFullscreen(!osFullscreen); setPalette(null) } },
    )
    // 插件命令（plugin-phase1-design C3）：hint = 插件名，与内置命令并列
    for (const c of pluginCommands) {
      items.push({
        id: `plugin-cmd-${c.pluginId}.${c.id}`,
        label: c.title,
        hint: c.name,
        group: '插件命令',
        run: () => runPluginCommand(c),
      })
    }
    return items
  }

  useCheckinReminder()
  const mountedTabs = useRef<Set<TabName>>(new Set())  // keep modules alive after first visit
  /** 中间标签条显示的已打开 Tab（v3.4.0）：只能由入口产生，无「＋新建」按钮；activeTab 变化时自动追加（见下方 effect）。
      2026-09-17 拍板：恢复为标签条数据源（文档标签式，可关闭/拖拽/全关空态），可关闭与重排由 closeTab / handleReorder 消费。
      批次4 起元素放宽为 string：模块标签 = TabName，工具标签 = `tool:<toolId>`（右栏工具入口区产生，不占 TabName）。 */
  const [openTabs, setOpenTabs] = useState<string[]>([])
  /** 激活的工具标签页（`tool:<toolId>` | null）。与 activeTab 互斥共现：工具标签激活时 activeTab=null
      （模块保活层照常 display:none 常驻），激活模块标签时清空。批次4 方案 §10.2「点击入口 → 中间开工具标签页」。 */
  const [activeToolTab, setActiveToolTab] = useState<string | null>(null)
  /** 激活的情报文章页签（`intel-a:<itemId>` | null，v3.12.0 docs/intel-module-plan.md §6.2）。
      同 activeToolTab 口径：与 activeTab 互斥共现、共用 openTabs 序列，但语义是「条目」不是「工具」，
      故独立状态（关闭 / 过期兜底都按条目处理，标题映射 intelTitles 供页面条渲染）。 */
  const [activeIntelTab, setActiveIntelTab] = useState<string | null>(null)
  /** 文章页签标题映射（itemId → 标题）：页面条 tabLabel 用；条目标题在打开时随事件带来，无需反查 */
  const intelTitlesRef = useRef<Map<string, string>>(new Map())
  const mountedIntelTabs = useRef<Set<string>>(new Set())

  /** 打开番茄钟工具标签页（2026-11-16 反馈：与其余工具一致，不再走 absolute 覆盖面板）。
      「pomodoro:activate」事件、右栏入口、工具箱画廊、状态栏、右栏小控件、小窗跳转全部收口到这里；
      计时状态仍在 PomodoroProvider（面板本身只是标签页宿主里的一份渲染）。 */
  const openPomodoroTab = useCallback(() => {
    setActiveTab(null)
    setActiveIntelTab(null)
    setActiveToolTab(toolTabId('pomodoro'))
  }, [])

  // ---- 页面级分屏（Fork A）状态 ----
  // 只承载「页面」（文档）；模块标签一律不进这里（模块整体不分栏）。null = 单栏。
  // 页面目前只来自知识库（编辑器退役）；secondaryPageIds = 被挪到副栏的页面 id。
  const [pageSplit, setPageSplit] = useState<{
    orientation: 'row' | 'column'
    ratio: number
    secondaryPageIds: string[]
    secondaryActiveId: string | null
  } | null>(null)
  const pageSplitActive = !!pageSplit
  const pageSplitRef = useRef(pageSplit)
  pageSplitRef.current = pageSplit
  /** 拆分：把某页面从主栏挪入新建的副栏 */
  const splitPageToPane = useCallback((pageId: string, orientation: 'row' | 'column') => {
    setPageSplit({ orientation, ratio: 0.5, secondaryPageIds: [pageId], secondaryActiveId: pageId })
  }, [])
  /** 合并：副栏页面回主栏（回单栏） */
  const mergePagePanes = useCallback(() => setPageSplit(null), [])
  /** 切换副栏激活页面 */
  const setSecondaryActive = useCallback((pageId: string) => {
    setPageSplit((p) => p ? { ...p, secondaryActiveId: pageId } : p)
  }, [])
  /** 移动页面到副栏（一页只在一栏：已含则不重复） */
  const movePageToPane = useCallback((pageId: string) => {
    setPageSplit((p) => p ? { ...p, secondaryPageIds: p.secondaryPageIds.includes(pageId) ? p.secondaryPageIds : [...p.secondaryPageIds, pageId], secondaryActiveId: pageId } : p)
  }, [])
  /** 副栏移走/关闭某页面；副栏空 → 自动合并回单栏 */
  const removePageFromPane = useCallback((pageId: string) => {
    setPageSplit((p) => {
      if (!p) return p
      const ids = p.secondaryPageIds.filter((x) => x !== pageId)
      if (!ids.length) return null
      return { ...p, secondaryPageIds: ids, secondaryActiveId: p.secondaryActiveId === pageId ? ids[0] : p.secondaryActiveId }
    })
  }, [])
  // 分隔条拖拽调比例（夹 0.2~0.8）；以内容区几何为准
  const startPageSplitDrag = useCallback((e: { preventDefault: () => void }) => {
    e.preventDefault()
    const container = pageSplitContainerRef.current
    if (!container) return
    const rect = container.getBoundingClientRect()
    const orientation = pageSplitRef.current?.orientation ?? 'row'
    const move = (ev: PointerEvent) => {
      const ratio = orientation === 'column' ? (ev.clientY - rect.top) / rect.height : (ev.clientX - rect.left) / rect.width
      setPageSplit((p) => p ? { ...p, ratio: Math.min(0.8, Math.max(0.2, ratio)) } : p)
    }
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }, [])
  // 页面级分屏持久化：settings 就绪后恢复一次；此后变化写回 wbLayout.pageSplit。
  const pageSplitRestoredRef = useRef(false)
  useEffect(() => {
    if (!settingsReady || pageSplitRestoredRef.current) return
    pageSplitRestoredRef.current = true
    const ps = wbLayout.pageSplit
    if (!ps) return
    setPageSplit({ orientation: ps.orientation, ratio: ps.ratio, secondaryPageIds: ps.secondaryPageIds, secondaryActiveId: ps.secondaryActiveId ?? ps.secondaryPageIds[0] ?? null })
  }, [settingsReady, wbLayout])
  useEffect(() => {
    if (!settingsReady || !pageSplitRestoredRef.current) return
    const next = pageSplit
      ? { orientation: pageSplit.orientation, ratio: pageSplit.ratio, secondaryPageIds: pageSplit.secondaryPageIds, secondaryActiveId: pageSplit.secondaryActiveId }
      : null
    if (JSON.stringify(wbLayout.pageSplit ?? null) === JSON.stringify(next)) return
    update('workbenchLayout', JSON.stringify({ ...wbLayout, pageSplit: next }))
  }, [settingsReady, pageSplit, wbLayout, update])

  // 模块标签内容指针持久化（2026-11-07 分屏留存轮）：冷启动不再落工作台空态。
  // 恢复一次 + 此后变化写回（结构对齐上面 pageSplit 两个 effect）。只收合法模块标签：
  // isTabName 校验 + 排除整窗/图标条面板（它们不进标签条）+ vocab 入口关闭时剔除；
  // 工具（tool:）/ 情报文章（intel-a:）页签是瞬态设计，不恢复。
  //
  // 2026-11-14 看板首页重做：**启动落看板**（顶层视图），但仍恢复 openTabs ——
  // 看板右列的工作台窗口就是列这些标签，点一条直达。`lastActiveTab` 不再决定可见标签。
  const tabsRestoredRef = useRef(false)
  // 工具/情报页签激活时 activeTab=null（互斥共现），但用户上次所在的仍是那个模块标签——
  // 用 ref 记住最后一个非空模块标签，落盘时兜底，恢复才不会落空态
  const lastModuleTabRef = useRef<TabName | null>(null)
  useEffect(() => { if (activeTab) lastModuleTabRef.current = activeTab }, [activeTab])
  useEffect(() => {
    if (!settingsReady || tabsRestoredRef.current) return
    tabsRestoredRef.current = true
    const tabs = wbLayout.lastOpenTabs.filter((t) => isTabName(t)
      && !WORKBENCH_TABBAR_EXCLUDED.includes(t)
      && (t !== 'vocab' || VOCAB_ENTRY_ENABLED))
    const last = wbLayout.lastActiveTab && isTabName(wbLayout.lastActiveTab) ? wbLayout.lastActiveTab : null
    if (tabs.length) setOpenTabs(tabs)
    if (last && tabs.includes(last)) setLastWorkbenchTab(last)
    setActiveTab('dashboard')
  }, [settingsReady, wbLayout])
  useEffect(() => {
    if (!settingsReady || !tabsRestoredRef.current) return
    const nextTabs = openTabs.filter((t) => isTabName(t) && !WORKBENCH_TABBAR_EXCLUDED.includes(t))
    const nextActive = activeTab ?? (lastModuleTabRef.current && openTabs.includes(lastModuleTabRef.current) ? lastModuleTabRef.current : null)
    if (JSON.stringify(wbLayout.lastOpenTabs) === JSON.stringify(nextTabs) && (wbLayout.lastActiveTab ?? null) === (nextActive ?? null)) return
    update('workbenchLayout', JSON.stringify({ ...wbLayout, lastOpenTabs: nextTabs, lastActiveTab: nextActive }))
  }, [settingsReady, openTabs, activeTab, wbLayout, update])

  // 启动检测当前仓库：无 → 仓库选择页（VaultPicker，新老用户统一）；有且开启「每次启动选择仓库」→ 启动形态选择页
  // sessionStorage 一次性标记：应用内切库会整窗 reload（数据激活重读约定），热重载不再打扰；冷启动才重新出页
  useEffect(() => {
    if (!loaded || startupChecked || !settingsReady) return
    let alive = true
    window.api?.workspaceGetCurrent?.()
      .then((cur) => {
        if (!alive) return
        if (!cur) setVaultPickOpen(true)
        else if (s.startupVaultPicker && s.onboardingDone && !sessionStorage.getItem('kb-startup-picker-shown')) {
          sessionStorage.setItem('kb-startup-picker-shown', '1')
          setStartupPickerOpen(true)
        }
      })
      .catch(() => { if (alive) setVaultPickOpen(true) })
      .finally(() => { if (alive) setStartupChecked(true) })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, startupChecked, settingsReady])

  // 启动不再落到任何模块 —— **工作台（三栏外壳 + 全关空态）就是默认首屏**。
  // 2026-09-25 拍板：删掉「启动时默认显示」设置项，启动落点那套机制（resolveStartupTab /
  // 可启动标记）随之退役；activeTab 初值本来就是 null，删掉这段 effect 即达成新口径。
  // （旧注释保留的教训：曾经的兜底循环含 recycle/help，导致「把侧边栏模块全隐藏 + 重启」开回收站。）

  // ---- 更新说明：看板上的「未读入口」（2026-11-14 拍板，取代「启动 2s 后自动跳整页」）----
  // 判定仍在主进程（app.getVersion() vs 仓库 `.knowbase/modules/release-notes/index.json`
  // 的基线），渲染层只消费 `unread`。启动**不再抢首屏**：看板照常落下，有未读就在 hero
  // 日期行右端出一枚入口，点进去仍是原来那页（工作区里的普通标签）。
  // 回到看板时重取一次 —— 读过会推进基线（markShown 不广播），入口随之消失。
  // 无当前仓库 / IPC 未就绪 → 静默失败，绝不打扰（更新说明不值得为它弹错误）。
  const activeTabRef = useRef<TabName | null>(null)
  useEffect(() => { activeTabRef.current = activeTab }, [activeTab])
  const tabBeforeNotes = useRef<TabName | null>(null)
  const [notesUnread, setNotesUnread] = useState<{ version: string } | null>(null)
  useEffect(() => {
    if (!settingsReady || !loaded) return
    if (activeTab !== null && activeTab !== 'dashboard') return
    let alive = true
    getReleaseNotesState()
      .then((st) => { if (alive) setNotesUnread(st?.unread ? { version: st.currentVersion } : null) })
      .catch(() => { /* 静默 */ })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsReady, loaded, activeTab])

  // ---- 存量 AI 会话认领的一次性告知（会话随仓库走，2026-10-13）----
  // 认领发生在主进程「仓库成为当前仓库」时，而切库收尾是整窗重载——当场广播的 Toast 会被抹掉，
  // 所以主进程留成待取文件，这里启动后取一次（主进程侧取走即删，只会展示一次）。
  // 延迟 600ms：错开首屏渲染；更新说明的 2s 自动打开不冲突（Toast 在右下角，各走各的）。
  const adoptNoticeCheckedRef = useRef(false)
  useEffect(() => {
    if (!settingsReady || !loaded || adoptNoticeCheckedRef.current) return
    adoptNoticeCheckedRef.current = true
    let alive = true
    const timer = window.setTimeout(() => {
      agentTakeAdoptNotice()
        .then((n) => {
          if (!alive || !n) return
          showToast({
            type: 'info',
            message: `已把 ${n.sessions} 条历史会话归入仓库「${n.vaultName}」`,
            detail: 'AI 对话自本版起随仓库走，不再跨仓库共享；原数据仍保留在应用数据目录下。',
          })
        })
        .catch(() => { /* 静默：告知失败不值得为它弹错误 */ })
    }, 600)
    return () => { alive = false; window.clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsReady, loaded])

  // ---- 主进程侧用户可见告警（Linux 平台化阶段 1）----
  // 启动期降级事实（全局快捷键没注册上 / 文件监听配额不足 / 回收站不可用）原先只有主进程终端能看到；
  // 从桌面图标启动时用户看不到终端 ⇒ 主进程留成待取队列 + 实时广播，这里**先订阅、后补取**，
  // 并在本地按 `id` 去重（订阅与取队列有一个极小的重叠窗口，同一 id 可能到两次；
  // 投递策略见 electron/lib/appNotice.ts 头注释）。
  // 900ms 延迟：错开首屏渲染与存量会话认领那条（600ms），Toast 各自堆叠不冲突。
  const appNoticeReadyRef = useRef(false)
  useEffect(() => {
    if (!settingsReady || !loaded || appNoticeReadyRef.current) return
    appNoticeReadyRef.current = true
    let alive = true
    const shown = new Set<string>()
    const show = (n: AppNoticeInfo) => {
      if (!alive || shown.has(n.id)) return
      shown.add(n.id)
      showToast({ type: n.type, message: n.message, detail: n.detail })
    }
    const off = onAppNotice(show)
    const timer = window.setTimeout(() => {
      takeAppNotices().then((list) => { if (alive) list.forEach(show) }).catch(() => { /* 静默：告警取不到本身不值得弹错误 */ })
    }, 900)
    return () => { alive = false; off(); window.clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsReady, loaded])
  /** 「知道了」：回到进更新说明之前那个模块；**没有来源时回工作台空态**
   *  （启动即看板，已无「启动项」可退；非法 id 的兜底统一由 openTab 的守卫负责）。 */
  const dismissReleaseNotes = useCallback(() => {
    const prev = tabBeforeNotes.current
    tabBeforeNotes.current = null
    if (prev) openTab(prev)
    else setActiveTab(null)
  }, [openTab])

  /** 看板入口 → 更新说明页（2026-11-14）。来源记成看板，关闭后回看板而不是空态。
   *  走的仍是原来那条路：普通标签、开在工作区里（侧栏照常），与手动入口同形态。 */
  const openNotesFromBoard = useCallback(() => {
    tabBeforeNotes.current = 'dashboard'
    setActiveTab('releaseNotes')
    setSidebarOpen(true)
  }, [])

  // Apply theme class to <html> — reacts to async loaded settings (fixes stale-default bug)
  // 插件主题:先确保 <style> 已注入,再应用主题类(插件主题依赖运行时注入的 CSS 变量)
  // 历史值归一化:旧版可能存了带 "." 的插件主题 id(点号会破坏 CSS 类选择器)
  useEffect(() => {
    const raw = s.theme
    const theme = raw.replace(/[^a-zA-Z0-9_-]/g, '-')
    if (theme !== raw) update('theme', theme)
    if (theme.startsWith('plugin-')) {
      import('./lib/pluginService').then(m => m.ensurePluginThemeStyles()).then(() => applyThemeClass(theme)).catch(() => applyThemeClass(theme))
    } else {
      applyThemeClass(theme)
    }
  }, [s.theme, settingsReady, update])

  // 昼夜动态主题引擎（docs/daycycle-theme-plan.md）：选中时每分钟把整套主题变量写到 <html>；
  // 切走 / 卸载必须 stop —— 引擎写的是内联 style，不清除会污染之后的所有主题。
  // settingsReady 门卫：避免默认值阶段误启动（真实设置加载完成前 s.theme 可能还是旧默认）。
  useEffect(() => {
    if (!settingsReady) return
    if (s.theme === 'daycycle') {
      startDaycycleEngine()
      return () => stopDaycycleEngine()
    }
    stopDaycycleEngine()
  }, [s.theme, settingsReady])

  // 昼夜主题预览时间（设置 → 外观 → 昼夜背景）：-1 = 跟随本机时间，其余 = 冻结在指定分钟。
  // 单独一条 effect：拖动进度条只调 setDaycycleTimeOverride 立即重算，不重启引擎定时器。
  // ★ 仅开发版：正式版忽略持久化值（dev 的 settings.json 带到正式版也不会把主题冻住）。
  useEffect(() => {
    if (!import.meta.env.DEV) {
      setDaycycleTimeOverride(null)
      return
    }
    if (!settingsReady || s.theme !== 'daycycle') return
    // 存量用户 settings.json 里没有这个键（getAll 只回缓存、不补默认值），undefined 必须按实时处理
    const override = s.daycycleTimeOverride
    setDaycycleTimeOverride(typeof override === 'number' && override >= 0 ? override : null)
  }, [s.theme, s.daycycleTimeOverride, settingsReady])

  // Apply persisted settings on first render — 必须等真实设置加载完成,否则会用默认值覆盖一次
  useEffect(() => {
    if (!settingsReady) return
    if (FONT_CSS_MAP[s.editorFont]) document.documentElement.style.setProperty('--font-sans', FONT_CSS_MAP[s.editorFont])
    setSidebarWidths({
      sidebarWidth_blog: s.sidebarWidth_blog,
      sidebarWidth_schedule: s.sidebarWidth_schedule,
      sidebarWidth_knowledgeCat: s.sidebarWidth_knowledgeCat,
      sidebarWidth_knowledgePages: s.sidebarWidth_knowledgePages,
      sidebarWidth_devtools: s.sidebarWidth_devtools,
    })
    setLoaded(true)
  }, [settingsReady]) // eslint-disable-line react-hooks/exhaustive-deps

  // 空闲预热大 chunk（性能 2026-09-20）：PageEditor 静态内联 monaco（构建产物 monaco chunk 8.12MB），
  // 不预热时**首次打开笔记页面**（哪怕只是阅读态）都要现拉现解析这 8MB —— dev 下体感约 2s。
  // 启动完成后在浏览器空闲期后台 import，把拉取+解析成本从「用户开门瞬间」挪到「启动后空闲」。
  // 串行排队（monaco 优先、pdfjs 靠后），不与启动路径抢主线程。
  useEffect(() => {
    if (!loaded) return
    const w = window as Window & {
      requestIdleCallback?: (cb: (deadline: IdleDeadline) => void, opts?: { timeout: number }) => number
      cancelIdleCallback?: (id: number) => void
    }
    const idle = (fn: () => void, timeout: number): number =>
      w.requestIdleCallback ? w.requestIdleCallback(fn, { timeout }) : window.setTimeout(fn, timeout)
    const ids = [
      idle(() => { void import('./modules/knowledge/components/PageEditor').catch(() => {}) }, 4000),
      idle(() => { void import('./components/shared/pdf/PdfReaderView').catch(() => {}) }, 10000),
    ]
    return () => { for (const id of ids) { w.cancelIdleCallback?.(id); window.clearTimeout(id) } }
  }, [loaded])

  // Listen for import modal open
  useEffect(() => {
    const handler = () => { setImportBackupPath(null); setImportModalOpen(true) }
    window.addEventListener('open-import-modal', handler)
    return () => window.removeEventListener('open-import-modal', handler)
  }, [])

  // Drag a backup zip anywhere onto the window → auto-open import and restore it
  useEffect(() => {
    const onDrop = (e: DragEvent) => {
      const files = e.dataTransfer?.files
      if (!files || files.length === 0) return
      const zip = Array.from(files).find(f => /\.zip$/i.test(f.name))
      if (!zip) return
      e.preventDefault()
      e.stopPropagation()
      try {
        const p = window.api.getPathForFile(zip)
        if (p) {
          setImportBackupPath(p)
          setImportModalOpen(true)
        }
      } catch { /* ignore */ }
    }
    document.addEventListener('drop', onDrop, true)
    return () => document.removeEventListener('drop', onDrop, true)
  }, [])

  // Listen for settings:open — 打开独立设置窗口并定位到目标页（v3.67.0）。
  // 兼容旧 detail 形状 `{ section, aiTab, anchor }`（section → page）；空 detail = 只开窗。
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<{ page?: string; section?: string; aiTab?: string; anchor?: string }>).detail
      // aiTab 单独出现时按 AI 工具页处理（旧调用方可能只带页签）
      const page = detail?.page ?? detail?.section ?? (detail?.aiTab ? 'aiTools' : undefined)
      const hasTarget = !!page || !!detail?.aiTab || !!detail?.anchor
      openSettings(hasTarget ? {
        page: page as SettingsOpenDetail['page'],
        aiTab: detail?.aiTab as SettingsOpenDetail['aiTab'],
        anchor: detail?.anchor,
      } : undefined)
    }
    window.addEventListener('settings:open', handler)
    return () => window.removeEventListener('settings:open', handler)
  }, [openSettings])

  // Listen for tab:open — 通用「打开某模块标签页」（设置页跳看板 / 对话内跳用量），detail.tab 走清单校验
  useEffect(() => {
    const handler = (e: Event) => {
      const tab = (e as CustomEvent<{ tab?: unknown }>).detail?.tab
      if (isTabName(tab)) openTab(tab)
    }
    window.addEventListener('tab:open', handler)
    return () => window.removeEventListener('tab:open', handler)
  }, [openTab])

  // Listen for knowledge:open — navigate to knowledge tab(插件导入完成后「去知识库查看」)
  useEffect(() => {
    const handler = () => { setActiveTab('knowledge'); setSidebarOpen(true) }
    window.addEventListener('knowledge:open', handler)
    return () => window.removeEventListener('knowledge:open', handler)
  }, [])

  // 读写分工：知识库「在编辑器中打开」→ 切到编辑器 Tab 并打开同一文件
  // ISS-2026-09-04-07：跳转改走 App state + props（pendingOpenRel）。
  // 旧实现 = window 事件 + 一次性 window pending：保活层（renderMounted）在切 Tab 时
  // 会重建编辑器实例，旧实例的 listener 消费事件后随实例一起被丢弃，新实例拿不到
  // pending → 永远空态。state+props 不受实例重建影响。
  // ★ 反馈 8（2026-09-27）：pendingOpenRel 此前只是声明、未接线 —— kb-open-note handler 仍在
  // 同步派发 kb-open-note-rel 事件，而知识库模块**冷挂载前没有监听器**，事件必丢（表象：看板
  // 「最近编辑」首跳只切 Tab、不开页、无返回 chip；第二次点击模块已保活才正常）。现在真正接线：
  // handler 投递 {relPath, seq}，KnowledgeModule 挂载后经 prop 消费。seq 让同路径连续跳可重触发。
  const [pendingOpenRel, setPendingOpenRel] = useState<{ relPath: string; seq: number; startEdit?: boolean } | null>(null)
  const pendingOpenRelSeqRef = useRef(0)
  const consumePendingOpenRel = useCallback(() => setPendingOpenRel(null), [])
  // P2：从助手定制菜单「自定义指令文件夹」→ 切到知识库并在左栏文件树展开目标目录。
  // 与 pendingOpenRel 同范式：state + props，知识库冷挂载后仍能消费。
  const [pendingRevealRel, setPendingRevealRel] = useState<{ relPath: string; seq: number } | null>(null)
  const pendingRevealRelSeqRef = useRef(0)
  const consumePendingRevealRel = useCallback(() => setPendingRevealRel(null), [])
  // UI 优化条目6：跳转来源记录——kb-open-note 带 from（如 aiTeaching），编辑器出「← 返回 X」chip；
  // 新跳转覆盖旧来源，任何手动切 Tab（handleTabChange / openTab）清除
  // 转发给 knowledge 的通道见上方 pendingOpenRel（知识页/草稿/PDF/源码统一由文件视图语境消化）。
  // N-4（2026-09-26）：编辑区退役后跳转落到知识库，from 被丢弃、返回 chip 整条断链——
  // 现把 from 记进 state 并喂给 WorkbenchPageBar 的 lead 槽（prop 一直在、无人喂），chip 复活。
  const [noteJumpFrom, setNoteJumpFrom] = useState<TabName | null>(null)
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as { relPath?: string; from?: TabName; startEdit?: boolean } | undefined
      setActiveTab('knowledge')
      // from 收口：只认模块清单内的合法 TabName（'desktop' 等非法值不产生 chip）；
      // from==='knowledge' = 知识库自己派发的（散文件/附件），返回自己毫无意义 → 不记
      const from = detail?.from
      setNoteJumpFrom(from && isTabName(from) && from !== 'knowledge' ? from : null)
      if (detail?.relPath) {
        pendingOpenRelSeqRef.current += 1
        // startEdit（2026-09-28 快速草稿）：打开即编辑态，只对该次打开生效
        setPendingOpenRel({ relPath: detail.relPath, seq: pendingOpenRelSeqRef.current, startEdit: detail.startEdit === true })
      }
    }
    window.addEventListener('kb-open-note', handler)
    return () => window.removeEventListener('kb-open-note', handler)
  }, [])

  /**
   * 书架全屏打开（P4 D8）：右侧查看器书架页签的「全屏阅读」把当前书交回书架模块。
   * 只带 relPath —— 书名 / 引擎由书架与阅读器自己推导（与摘录「回到原文」同一条口径，
   * 避免又出现「从右侧进来显示文件名、从书架进来显示书名」的两套名字）。
   */
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as { relPath?: string } | undefined
      const relPath = String(detail?.relPath ?? '').trim()
      if (!relPath) return
      setActiveToolTab(null)
      setBookshelfReading({ relPath, name: bookDisplayName(relPath), kind: bookKindOf(relPath) ?? 'pdf' })
      setActiveTab('bookshelf')
    }
    window.addEventListener('kb-open-book', handler)
    return () => window.removeEventListener('kb-open-book', handler)
  }, [])

  // P2 文件树定位：只切 Tab + 投递「展开这个目录」，不打开右侧编辑区
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as { relPath?: string } | undefined
      const relPath = String(detail?.relPath ?? '').trim()
      if (!relPath) return
      setActiveTab('knowledge')
      pendingRevealRelSeqRef.current += 1
      setPendingRevealRel({ relPath, seq: pendingRevealRelSeqRef.current })
    }
    window.addEventListener('kb-reveal-tree', handler)
    return () => window.removeEventListener('kb-reveal-tree', handler)
  }, [])

  // v3.4.0 PDF 划词 → AI 教学（pdf-reader 方案 §6）：事件只送意图，payload 走 state+props
  // （ISS-2026-09-04-07：保活层实例重建会丢 window 一次性变量）。消费后立即清空防重复跳转。
  const [pendingAsk, setPendingAsk] = useState<{ question: string; source?: { type: string; relPath: string; page: number; excerpt: string } } | null>(null)
  /** B-26：划词「问 AI」路由到右栏时要投递的选段。走 state+props 而不直接摸右栏输入框 ——
   *  右栏**折叠时整个组件是卸载的**（`ResizablePanel` 只渲染 visible 的子节点），而右栏默认折叠。 */
  const [pendingRightAsk, setPendingRightAsk] = useState<string | null>(null)
  /** 记账：中央「记一笔 / 编辑某笔」路由到右栏记账面板。同 pendingRightAsk —— 右栏折叠时整个卸载，
   *  故监听挂 App 层；'new' = 新建，其余 = 待编辑流水 id。展开右栏 + 切记账 Tab 由本层完成。 */
  const [pendingAccountingEdit, setPendingAccountingEdit] = useState<string | 'new' | null>(null)
  /** 记账·定期收支：左栏「＋ 新增 / 编辑」路由到右栏记账面板的规则表单。同 pendingAccountingEdit——
   *  右栏折叠时 AccountingPanel 整个卸载（收不到 window 事件），故由 App 存 state + 展开右栏后经 prop 投递。 */
  const [pendingAccountingRule, setPendingAccountingRule] = useState<string | 'new' | null>(null)
  useEffect(() => {
    const openAccountTab = () => update('workbenchLayout', JSON.stringify({ ...wbLayout, rightTab: 'account', rightCollapsed: false }))
    const onEdit = (e: Event) => {
      const id = (e as CustomEvent<{ id?: string }>).detail?.id
      if (!id) return
      setPendingAccountingEdit(id)
      openAccountTab()
    }
    const onNew = () => {
      setPendingAccountingEdit('new')
      openAccountTab()
    }
    const onRecurNew = () => {
      setPendingAccountingRule('new')
      openAccountTab()
    }
    const onRecurEdit = (e: Event) => {
      const id = (e as CustomEvent<{ id?: string }>).detail?.id
      if (!id) return
      setPendingAccountingRule(id)
      openAccountTab()
    }
    window.addEventListener(ACCOUNTING_EDIT_EVENT, onEdit)
    window.addEventListener(ACCOUNTING_NEW_EVENT, onNew)
    window.addEventListener(ACCOUNTING_RECUR_NEW_EVENT, onRecurNew)
    window.addEventListener(ACCOUNTING_RECUR_EDIT_EVENT, onRecurEdit)
    return () => {
      window.removeEventListener(ACCOUNTING_EDIT_EVENT, onEdit)
      window.removeEventListener(ACCOUNTING_NEW_EVENT, onNew)
      window.removeEventListener(ACCOUNTING_RECUR_NEW_EVENT, onRecurNew)
      window.removeEventListener(ACCOUNTING_RECUR_EDIT_EVENT, onRecurEdit)
    }
  }, [wbLayout, update])
  useEffect(() => {
    const handler = (e: Event) => {
      const d = (e as CustomEvent).detail as { question?: string; source?: { type: string; relPath: string; page: number; excerpt: string } } | undefined
      if (!d?.question) return
      setPendingAsk({ question: d.question, source: d.source })
      setActiveTab('aiTeaching')
    }
    window.addEventListener('kb-ai-teaching-ask', handler)
    return () => window.removeEventListener('kb-ai-teaching-ask', handler)
  }, [])

  // 2026-09-17 拍板（书架内自渲染）：点书在书架标签页内部打开阅读器，不再借编辑器文档标签。
  // 阅读状态上收 App（单一真相源）：书架模块消费 + 左栏大纲态（PdfRailPanel）同步跟随。
  // 全格式阅读器一期（2026-09-20）：补 kind —— 决定书架内渲染哪个阅读引擎 + 右栏阅读侧栏。
  const [bookshelfReading, setBookshelfReading] = useState<{ relPath: string; name: string; kind: BookKind } | null>(null)
  /** 左栏阅读态展示对象：**仅书架内正在读的书**。kind 决定左栏挂 PDF 三件套还是回落书目列表。
   *  2026-09-21：原先的 second source「编辑器激活的 PDF」已随编辑器模块退役失效（全仓无人派发
   *  kb-editor-doc-changed，判定恒假），连同其监听一并清除——保留会让人误以为编辑器 PDF 仍进左栏。 */
  const railReaderDoc: { relPath: string; kind: BookKind } | null = bookshelfReading
    ? { relPath: bookshelfReading.relPath, kind: bookshelfReading.kind }
    : null

  // 摘录导出的「回到原文」（v3.5.0 第 5 项 · C4）：知识库「读书笔记」页里的 `kbloc:` 链接
  // 由 MarkdownPreview 单点拦下后派发到这里 —— 解出书 → 打开该书（切到书架标签）→ 定位到摘录所在页/段。
  // 只在这里读一次数据（摘录按 id 查 → 拿 kind 与 locator），阅读器仍从事件拿跳转意图，不新增 second source。
  useEffect(() => {
    const onOpen = (e: Event) => {
      const href = String((e as CustomEvent<{ href?: string }>).detail?.href ?? '')
      const m = /^kbloc:([^#]+)#(.+)$/.exec(href)
      if (!m) { showToast({ type: 'error', message: '无法解析摘录定位链接' }); return }
      const key = m[1]
      const excerptId = m[2]
      const slash = key.indexOf('/')
      const rootId = slash > 0 ? key.slice(0, slash) : ''
      const relPath = slash >= 0 ? key.slice(slash + 1) : ''
      if (!rootId || !relPath) { showToast({ type: 'error', message: '摘录定位链接缺少书籍信息' }); return }
      void (async () => {
        const cur = await workspaceGetCurrent().catch(() => null)
        if (!cur || cur.rootId !== rootId) {
          showToast({ type: 'info', message: '原书不在当前仓库，无法回到原文' })
          return
        }
        const r = await excerptList(rootId, relPath).catch(() => null)
        const ex = r?.ok ? (r.excerpts ?? []).find((x) => x.id === excerptId) : undefined
        if (!ex) {
          showToast({ type: 'info', message: '这条摘录已不在原书里（可能已被删除）' })
          return
        }
        setActiveToolTab(null)
        // kind 以**磁盘上的书**为准（bookKindOf(relPath)），不用摘录里存的 ex.kind ——
        // 摘录是历史数据，B 段之前的 epub 摘录不可能存在，而旧版 txt 摘录的 kind 字段也不可全信。
        const kind = bookKindOf(relPath) ?? ex.kind
        // 书名兜底：这条路上只有 relPath（摘录里没有 DTO），拿不到书架的展示名，
        // 所以先按文件名给一个 —— 书架模块拿到清单后会用它自己的 `displayName` 覆盖（S4 收口，
        // 见 modules/bookshelf/index.tsx 的 readingName），展示名推导仍然只有上游那一处。
        setBookshelfReading({ relPath, name: bookDisplayName(relPath), kind })
        setActiveTab('bookshelf')
        requestAnimationFrame(() => {
          if (kind === 'pdf' && ex.page) {
            window.dispatchEvent(new CustomEvent(KB_PDF_GOTO_PAGE, { detail: { relPath, page: ex.page } }))
          } else if (kind === 'txt' && typeof ex.paraIndex === 'number') {
            window.dispatchEvent(new CustomEvent(KB_TXT_GOTO_PARA, { detail: { relPath, paraIndex: ex.paraIndex } }))
          } else if (bookEngineOf(relPath) === 'foliate' && ex.cfi) {
            // 分支判据用**引擎**而非 `kind === 'epub'`：foliate 系 = epub + fb2 + fbz，
            // 写死 epub 会让 fb2/fbz 的「回到原文」静默失效（没有 else，不报错、就是不动）。
            window.dispatchEvent(new CustomEvent(KB_EPUB_GOTO_CFI, { detail: { relPath, cfi: ex.cfi } }))
          }
        })
      })()
    }
    window.addEventListener(KB_OPEN_EXCERPT_LOC, onOpen)
    return () => window.removeEventListener(KB_OPEN_EXCERPT_LOC, onOpen)
  }, [])

  // 日程侧边栏（v3.2.0 ⑮）桌面磁贴的日历 → 日志跳转。
  // 与 kb-open-note 同范式：事件只送意图，payload 走 state + props
  // （保活层会重建 BlogModule 实例，靠 window 一次性变量会丢）。消费后立即清空，
  // 免得切走再切回又跳一次。
  const [pendingBlogJump, setPendingBlogJump] = useState<BlogJump | null>(null)
  useEffect(() => {
    const onDate = (e: Event) => {
      const date = (e as CustomEvent<{ date?: string }>).detail?.date
      if (typeof date !== 'string' || !date) return
      setPendingBlogJump({ kind: 'date', date })
      setActiveTab('blog')
    }
    const onSummary = (e: Event) => {
      const d = (e as CustomEvent<{ kind?: SummaryKind; start?: string; end?: string }>).detail
      if (!d?.kind || !d.start || !d.end) return
      setPendingBlogJump({ kind: 'summary', summaryKind: d.kind, start: d.start, end: d.end })
      setActiveTab('blog')
    }
    window.addEventListener('blog-open-date', onDate)
    window.addEventListener('blog-open-summary', onSummary)
    return () => {
      window.removeEventListener('blog-open-date', onDate)
      window.removeEventListener('blog-open-summary', onSummary)
    }
  }, [])

  // Listen for help:open — navigate to help tab(入口:设置弹出菜单/Toast 深链)
  useEffect(() => {
    const handler = () => { setActiveTab('help'); setSidebarOpen(true) }
    window.addEventListener('help:open', handler)
    return () => window.removeEventListener('help:open', handler)
  }, [])

  // Listen for release-notes:open — 设置→关于与更新 / 活动栏齿轮菜单的手动入口。
  // 走事件而非 prop：与 settings:open / help:open / onboarding:show 的既有通道一致，
  // 模块页本身不需要知道是谁把它打开的。
  // 同时记下来源（F-4）：手动打开也要让「知道了」能回到原模块，否则会另开一个标签页。
  useEffect(() => {
    const handler = () => {
      const prev = activeTabRef.current
      tabBeforeNotes.current = prev === 'releaseNotes' ? null : prev
      setActiveTab('releaseNotes'); setSidebarOpen(true); setPalette(null)
    }
    window.addEventListener('release-notes:open', handler)
    return () => window.removeEventListener('release-notes:open', handler)
  }, [])

  // Listen for ai-learn:goto —— AI 学堂「动手做」跳模块（学堂自身先收起，避免浮层压住目标）
  useEffect(() => {
    const handler = (e: Event) => {
      const tab = (e as CustomEvent<{ tab?: TabName }>).detail?.tab
      if (tab) { setActiveTab(tab); setSidebarOpen(true) }
    }
    window.addEventListener('ai-learn:goto', handler)
    return () => window.removeEventListener('ai-learn:goto', handler)
  }, [])

  // Listen for plugins:open — 插件市场已迁入设置（v3.67.0），不再切主窗口整窗 Tab。
  // 旧 PluginsModule 保留为兜底路由，但没有可见入口。
  useEffect(() => {
    const handler = () => openSettings({ page: 'market' })
    window.addEventListener('plugins:open', handler)
    return () => window.removeEventListener('plugins:open', handler)
  }, [openSettings])

  // AI 起草书源（S5）：主进程 builtin.booksource.draft 广播 → 切到书市 + 预填「新建书源」表单。
  // 草案先过 bookSourceDraftBus 暂存 —— 书市模块首访才挂载，广播可能早于挂载（只发事件会漏）。
  // toast 是必需的：切模块会打断用户当前操作，不说缘由就成了「屏幕自己跳了」。
  // 悬浮 AI 面板是 App 级挂载（见下面 <AssistantPanel>），切到整窗独占的书市后回复仍可见。
  useEffect(() => {
    const off = window.api?.onBookMarketSourceDraft?.(({ draft }) => {
      if (!draft) return
      requestSourceDraftPrefill(draft)
      setActiveTab('bookMarket')
      showToast({
        type: 'info',
        message: 'AI 起草了一份书源配置',
        detail: '已切到书市并预填表单：请核对字段、自己填写凭据后点「添加」',
      })
    })
    return () => { off?.() }
  }, [])

  // 接收小窗指令：日程与打卡小窗「打开任务模块/完整配置」→ 切换主窗口 Tab；
  // v3.67.0 起同样的通道承接设置窗口发来的跨模块动作（更新说明 / 新手引导 / 打开 Tab）。
  useEffect(() => {
    const off = window.api?.onMainCommand?.((p) => {
      if (p?.type === 'release-notes') {
        openTab('releaseNotes')
        return
      }
      if (p?.type === 'onboarding') {
        window.dispatchEvent(new CustomEvent('onboarding:show'))
        return
      }
      if (p?.type === 'tab' && typeof p.tab === 'string' && isTabName(p.tab)) {
        openTab(p.tab)
        return
      }
      if (p?.type === 'switch-tab' && typeof p.tab === 'string') {
        // 番茄钟小窗「在主窗口控制」：直接激活番茄钟工具标签页（tool 参数专指，不走 toolbox 画廊中转）
        if (p.tool === 'pomodoro') {
          openPomodoroTab()
          return
        }
        // 白名单走唯一真相源：旧版把清单抄在这里，缺 editor / aiTeaching / desktop
        // —— 小窗喊「切到编辑器」会被静默拒绝，症状是「点了没反应」。
        if (isTabName(p.tab)) {
          setActiveTab(p.tab)
          setSidebarOpen(true)
          // 子工具深链（如小窗书签 → 工具箱·网址导航）：目标模块监听 toolbox:open-tool 自行激活
          if (p.tool) window.dispatchEvent(new CustomEvent('toolbox:open-tool', { detail: { tool: p.tool } }))
        }
      }
    })
    return () => { off?.() }
  }, [openPomodoroTab, openTab])

  // 番茄钟外部入口（工具箱画廊 / 状态栏胶囊 / 右栏小控件「去评分」）统一激活工具标签页。
  // Provider 侧仍监听同一事件维护计时状态（预设 / 恢复），两边互不替代。
  useEffect(() => {
    const handler = () => openPomodoroTab()
    window.addEventListener('pomodoro:activate', handler)
    return () => window.removeEventListener('pomodoro:activate', handler)
  }, [openPomodoroTab])

  // 日程截止提醒：系统通知被点击 → 主进程已唤起窗口，这里切到日程模块
  useEffect(() => {
    const off = window.api?.onScheduleReminderClick?.(() => {
      setActiveTab('schedule')
      setSidebarOpen(true)
    })
    return () => { off?.() }
  }, [])

  // 手机伴侣：手机发起配对请求 → 全局 toast（WP7 10.4——此前确认框只在「工具箱 → 手机伴侣」
  // 面板打开时才渲染，用户在别的页面时手机端只会一直等确认）。点「去确认」跳手机伴侣面板。
  useEffect(() => {
    const off = window.api?.onCompanionPairRequest?.((view) => {
      showToast({
        type: 'info',
        message: `「${view?.deviceName || '手机'}」请求配对`,
        detail: `验证码 ${view?.code || '----'}，请到 工具箱 → 手机伴侣 与手机屏幕核对后允许`,
        duration: 10000,
        action: {
          label: '去确认',
          onClick: () => {
            setActiveTab('toolbox')
            setSidebarOpen(true)
            window.dispatchEvent(new CustomEvent('toolbox:open-tool', { detail: { tool: 'phone-companion' } }))
          },
        },
      })
    })
    return () => { off?.() }
  }, [])

  // 日程打卡侧边栏：脱离态变化推送（独立窗口打开/销毁）。
  // v3.4.0 批次4：内嵌态由右栏小工具接管，detached=false 不再需要「恢复内嵌显示」。
  useEffect(() => {
    const off = window.api?.onDayPanelStateChanged?.(({ detached }) => {
      setDayPanelDetached(detached)
    })
    return () => { off?.() }
  }, [])
  // 全局快捷键 Ctrl+Alt+S toggle：脱离中 → 吸附回右栏（关独立窗口）；否则脱离为独立窗口
  useEffect(() => {
    const off = window.api?.onDayPanelToggleVisibility?.(() => {
      if (dayPanelDetached) void window.api?.dayPanelDockBack?.()
      else void window.api?.dayPanelPopout?.()
    })
    return () => { off?.() }
  }, [dayPanelDetached])

  // 开发者工具 — 仅 DEV 动态加载:打包构建时 import.meta.env.DEV 被静态替换为 false,
  // 动态 import 随之被 tree-shaking 移除,devtools 模块代码不进入产物
  const [DevToolsModuleDynamic, setDevtoolsNode] = useState<React.ComponentType<DevToolsModuleProps> | null>(null)
  // 终端模块（v3.5.0）— 首次打开该 Tab 才拉 chunk：xterm ≈ 415KB，不进首屏静态闭包（铁律 20 同 monaco/pdfjs 口径）
  const [TerminalModuleDynamic, setTerminalNode] = useState<React.ComponentType<{ active: boolean; sidebarEl: HTMLElement | null }> | null>(null)
  useEffect(() => {
    if (activeTab === 'terminal') {
      import('./modules/terminal').then(m => setTerminalNode(() => m.default)).catch(() => { /* 加载失败下次激活重试 */ })
    }
  }, [activeTab])
  useEffect(() => {
    if (import.meta.env.DEV) {
      import('./modules/devtools').then(m => setDevtoolsNode(() => m.DevToolsModule))
      // AI 测试桥:安装渲染层日志采集(console / error / rejection → 主进程)
      import('./devbridge/collector').then(m => m.installRendererCollector()).catch(() => { /* 桥未启用 */ })
    }
  }, [])

  // AI 测试桥:上报当前激活模块,使 GET /state 能反映真实路由
  useEffect(() => {
    if (!import.meta.env.DEV) return
    import('./devbridge/collector')
      .then(m => m.reportUiState({ activeModule: activeTab ?? undefined }))
      .catch(() => { /* 桥未启用 */ })
  }, [activeTab])

  // First-run onboarding — show once after load & unlock; re-openable from settings
  // 依赖 settingsReady:等真实设置到位后再判断,避免默认值 onboardingDone:false 造成的竞态弹出
  const [onboardingOpen, setOnboardingOpen] = useState(false)
  // 首启仓库选择（Obsidian 式）：新手引导的前置步骤——无当前仓库时先选/建仓库，完成后再进引导
  const [vaultPickOpen, setVaultPickOpen] = useState(false)
  // DEV「开始界面」预览（TitleBar 轮巡按钮发事件）：三个开始界面三选一开关，null=全关
  useEffect(() => {
    const onPreview = (e: Event) => {
      const mode = (e as CustomEvent).detail as 'first' | 'startup' | null
      setVaultPickOpen(mode === 'first')
      setStartupPickerOpen(mode === 'startup')
    }
    window.addEventListener('dev:startScreen', onPreview)
    return () => window.removeEventListener('dev:startScreen', onPreview)
  }, [])
  useEffect(() => {
    if (!settingsReady || !loaded || s.onboardingDone) return
    let cancelled = false
    workspaceGetCurrent()
      .then((cur) => {
        if (cancelled) return
        if (cur?.rootId) setOnboardingOpen(true)
        else setVaultPickOpen(true)
      })
      .catch(() => { if (!cancelled) setVaultPickOpen(true) })
    return () => { cancelled = true }
  }, [settingsReady, loaded, s.onboardingDone])
  useEffect(() => {
    // 重看引导（设置 → 关于）走与首启一致的流程：无当前仓库时先出仓库选择
    const handler = () => {
      workspaceGetCurrent()
        .then((cur) => { if (cur?.rootId) setOnboardingOpen(true); else setVaultPickOpen(true) })
        .catch(() => setOnboardingOpen(true))
    }
    window.addEventListener('onboarding:show', handler)
    return () => window.removeEventListener('onboarding:show', handler)
  }, [])

  // 界面缩放（v3.13.2）：改为 Chromium 页面缩放，由主进程统一应用（electron/main/uiZoom.ts）。
  // 这里原本是 `documentElement.style.fontSize = zoom × 16px` —— 只影响 rem，全仓 2700+ 处
  // text-[Npx] 绝对像素一个都不会变大，用户调到 120% 只看到留白变大。页面缩放对 px 同样生效。
  // 一次性迁移提示：主进程把老配置的 120% 抬到 130% 时写 uiZoomNotice，这里弹一次后清空。
  useEffect(() => {
    if (!settingsReady || !s.uiZoomNotice) return
    showToast({
      type: 'info',
      message: '界面缩放已调整为 100%',
      detail: '窗口最大化 / 全屏时会自动放大到 130%，避免大屏下字显得小；可在 设置 → 通用与行为 → 界面缩放 调整或关闭',
    })
    update('uiZoomNotice', '')
  }, [settingsReady, s.uiZoomNotice, update])

  // Sync active tab for module-level shortcut guards (hidden modules stay mounted)
  useEffect(() => { setGlobalActiveTab(activeTab ?? '') }, [activeTab])

  // Blue-outline drag workaround
  useEffect(() => {
    const onDragOver = (e: DragEvent) => { e.preventDefault() }
    const onDragStart = () => { document.body.classList.add('dragging') }
    const onDragEnd = () => { document.body.classList.remove('dragging') }
    document.addEventListener('dragover', onDragOver, true)
    document.addEventListener('dragstart', onDragStart)
    document.addEventListener('dragend', onDragEnd)
    document.addEventListener('drop', onDragEnd)
    return () => {
      document.body.classList.remove('dragging')
      document.removeEventListener('dragover', onDragOver, true)
      document.removeEventListener('dragstart', onDragStart)
      document.removeEventListener('dragend', onDragEnd)
      document.removeEventListener('drop', onDragEnd)
    }
  }, [])

  // 标签条同步（v3.4.0）：任何通道的 setActiveTab（handleTabChange / 全局事件 / 命令面板 / 启动落点）
  // 都会走到这里 —— openTabs 统一在此追加，杜绝「某条打开路径漏登记」。
  // 2026-09-17 拍板：openTabs 恢复为标签条数据源（文档标签式）；aiTeaching 整窗「返回工作台」
  // 也按 openTabs 找回上一个标签。!activeTab 守卫 = 启动占位期（null）不登记假标签；
  // EXCLUDED = 图标条功能面板（回收站/插件/工具箱/动态/设置）与 aiTeaching/devtools，
  // 点击只切换视图不登记标签（第四轮反馈拍板②），图标条常驻可随时返回。
  // 批次4：工具标签（activeToolTab）同批登记——模块与工具标签共用一条 openTabs 序列。
  useEffect(() => {
    if (!activeTab || WORKBENCH_TABBAR_EXCLUDED.includes(activeTab)) return
    setOpenTabs((ts) => (ts.includes(activeTab) ? ts : [...ts, activeTab]))
  }, [activeTab])
  useEffect(() => {
    if (!activeToolTab) return
    setOpenTabs((ts) => (ts.includes(activeToolTab) ? ts : [...ts, activeToolTab]))
  }, [activeToolTab])
  // 情报文章页签同批登记（v3.12.0）：与工具标签同一条 openTabs 序列
  useEffect(() => {
    if (!activeIntelTab) return
    setOpenTabs((ts) => (ts.includes(activeIntelTab) ? ts : [...ts, activeIntelTab]))
  }, [activeIntelTab])

  // quizViewOpen / 页签组可见性（2026-09-19）：声明在 closeTab 之前——其全关判定 deps 渲染期就要读
  const [quizViewOpen, setQuizViewOpen] = useState(false)
  // 页面条「错题本」条目 ✕ 的关闭来源标记：CustomEvent 派发是同步的，置位 → CLOSE_REQUEST →
  // knowledge 同步回流 TOGGLED → 此处消费后于 onClose 复位。区分「标签条关闭」（对齐关=回总览）
  // 与「模块内开关关闭」（回知识库树态）。
  const quizTabCloseRef = useRef(false)
  const [kbStripVisible, setKbStripVisible] = useState(false)
  // 关闭标签（✕ / 中键）。2026-09-19 反馈拍板（需求而非 bug）：**关掉激活标签 = 一律回总览空态**，
  // 不再自动落邻居标签——哪怕还有其他标签页，它们原样留在页面条（未激活），点击再激活；
  // 左栏同步退回顶层。「标签 ↔ 左栏」关系收敛为两条可预期规则：点标签 = 左栏跟随；关标签 = 回总览。
  // （旧「右邻居优先落点」语义保留在编辑器/知识库内部的文档页签 landingAfterClose，模块级标签不用。）
  const closeTab = useCallback((tab: string) => {
    // 阅读态清空的唯一事实源（全格式阅读器一期）：书架标签删除 → 右栏阅读入口随之消失
    // （右栏 reading prop 以 openTabs.includes('bookshelf') 为前提，但清 state 是无条件的彻底收口）
    if (tab === 'bookshelf') setBookshelfReading(null)
    const i = openTabs.indexOf(tab)
    if (i === -1) return
    let next = openTabs.filter((t) => t !== tab)
    const isTool = isToolTabId(tab)
    const isIntel = isIntelArticleTab(tab)
    const isActive = isTool ? activeToolTab === tab : isIntel ? activeIntelTab === tab : activeTab === tab
    if (isActive) {
      setActiveToolTab(null)
      setActiveIntelTab(null)
      setActiveTab(null)
      setRailModule(null)
    }
    // 全关兜底（2026-09-19 反馈：关掉博客后左栏转到笔记）：剩余标签全部「不可见」=
    // PAGE_OWNED 空壳（模块条目不进页面条、无停靠页面时页签组也不出现）→ 用户视角已无
    // 标签页，按全关收尾：清掉隐形空壳、activeTab/左栏回总览。可见性由模块上报。
    const tabVisible = (t: string) =>
      isToolTabId(t) || isIntelArticleTab(t) || !PAGE_OWNED.includes(t) ||
      (t === 'knowledge' && (kbStripVisible || quizViewOpen))
    if (!next.some(tabVisible)) {
      next = next.filter((t) => !PAGE_OWNED.includes(t))
      setActiveToolTab(null)
      setActiveIntelTab(null)
      setActiveTab(null)
      setRailModule(null)
    }
    setOpenTabs(next)
    if (isIntel) intelTitlesRef.current.delete(intelArticleIdOf(tab))
  }, [openTabs, activeTab, activeToolTab, activeIntelTab, kbStripVisible, quizViewOpen])
  // 标签拖拽重排（现成机制恢复）：只调 openTabs 顺序，激活标签跟内容走、不变
  const handleReorder = useCallback((tabs: string[]) => setOpenTabs(tabs), [])

  /** 进模块态 → leftMode 落回总览（树模式互斥修复，方案 §2.1）。
   *  根因：leftMode 持久化在 workbenchLayout（Shell 读），railModule 是 App 态；树模式渲染分支
   *  遮蔽模块态，跟随 effect 把 railModule 置了也看不见。两个真实缺陷同根：
   *  ① 树里开过文件后按 🏠 回总览只翻 leftMode → 渲染落到 railModule 侧栏（不是总览）；
   *  ② 树模式里点活动栏切模块 → 左栏纹丝不动。
   *  拍板（2026-09-29）：任何入口进模块态 = 视为放弃树模式，leftMode 一并落回 'overview'。
   *  ⚠️ 只从「用户显式进模块态」的动作调用（书签 / 活动栏 / 标签条点击），**跟随不动** ——
   *  树里开文件（kb-open-note → setActiveTab('knowledge')）必须留在树模式（原型交互拍板）。 */
  const exitTreeModeForModule = useCallback(() => {
    if (wbLayout.leftMode !== 'tree') return
    update('workbenchLayout', JSON.stringify({ ...wbLayout, leftMode: 'overview' }))
  }, [wbLayout, update])

  const lastWorkbenchTabRef = useRef<TabName | null>(null)
  const handleTabChange = (tab: TabName) => {
    // 暂不开放的功能：书签 / 标签条 / 图标条任何路径都不进入
    if (tab === 'vocab' && !VOCAB_ENTRY_ENABLED) return
    // 设置 / 插件市场（v3.67.0）：活动栏、书签、磁贴、命令面板等旧入口一律转独立设置窗口。
    if (tab === 'settings') { openSettings(); return }
    if (tab === 'plugins') { openSettings({ page: 'market' }); return }
    setActiveToolTab(null)  // 切回模块标签时退出工具标签（工具标签关闭走 ✕ / 落点分流）
    setActiveIntelTab(null) // 同口径：模块标签互斥退出情报文章页签（v3.12.0）
    setNoteJumpFrom(null)   // 手动切 Tab 清返回 chip（条目6 口径；chip 自身的返回点击也走这里，消费即清）
    exitTreeModeForModule() // 进模块态 → leftMode 落回总览（树模式互斥修复，见函数头注）
    // F-5（2026-09-30）：进「整窗模块」前记下当时的工作台标签，点活动栏「工作台」回来若它仍开着则恢复
    if (WORKBENCH_TABBAR_EXCLUDED.includes(tab) && activeTab && !WORKBENCH_TABBAR_EXCLUDED.includes(activeTab)) {
      lastWorkbenchTabRef.current = activeTab
      setLastWorkbenchTab(activeTab)
    }
    if (tab === activeTab) {
      // 工具箱专属（2026-09-10）：已在工具箱时再点活动栏图标 = 退出当前工具、回到工具箱主界面。
      // 通用行为对图标条无意义 —— v3.4.0 起图标条幂等哲学：重复点击已激活模块 = 无操作
      //（旧「再点当前 = 切模块侧栏」语义随双态设计废弃，模块侧栏将由左栏双态接管，见方案 §3.6）
      if (tab === 'toolbox') { setToolboxHomeSignal(n => n + 1); return }
      return
    }
    setActiveTab(tab); setSidebarOpen(true); window.dispatchEvent(new CustomEvent('tab-switched'))
  }

  /**
   * 回工作台（2026-11-14 看板首页重做：从看板、或从任何整窗模块）。
   *
   * 唯一口子 —— 图标条「工作台」按钮与看板右列「打开工作台」都走这里，
   * 避免两处各写一份「落哪个标签」的判定（反馈 10 / F-5 的口径）。
   */
  const goWorkbench = useCallback(() => {
    setActiveToolTab(null)
    setActiveIntelTab(null)
    const back = lastWorkbenchTabRef.current
    if (back && openTabs.includes(back)) { setActiveTab(back); return }
    setActiveTab(null)
    setRailModule(null)
  }, [openTabs])

  // ---- 工具标签页（v3.4.0 批次4，方案 §10.2）----
  // 右栏工具入口点击 → 中间开对应工具标签页；重复点击同入口 = 激活已有标签（openTabs includes
  // 判定 + openTabs 登记处去重），关闭走文档标签通用 ✕。
  // 2026-11-16：番茄钟不再特判覆盖面板，与其余工具一样按 tool:<toolId> 开标签（见 openPomodoroTab）。
  // 插件工具标签：App 层持插件工具清单（pluginTools），tool:<pluginId:toolId> 按清单匹配宿主。
  const handleOpenTool = useCallback((toolId: string) => {
    setActiveTab(null)
    setActiveIntelTab(null)
    setActiveToolTab(toolTabId(toolId))
  }, [])

  // ---- 情报文章页签（v3.12.0，docs/intel-module-plan.md §6.2）----
  // feed 卡片点击 → 已开则激活（去重），否则新开；标题随事件带来（页面条 tabLabel 反查 intelTitlesRef）。
  // 重启恢复不落地（openTabs 会话态）——条目被 prune 后由 IntelArticleView 渲染「已过期」空态卡兜底。
  const handleOpenIntelArticle = useCallback((itemId: string, title: string) => {
    intelTitlesRef.current.set(itemId, title)
    const tabId = intelArticleTabId(itemId)
    setOpenTabs((ts) => (ts.includes(tabId) ? ts : [...ts, tabId]))
    setActiveTab(null)
    setActiveToolTab(null)
    setActiveIntelTab(tabId)
  }, [])

  /** 🤖（情报顶栏）→ 展开右栏并落 📡 情报助手 Tab（D5：右栏条件 Tab） */
  const handleExpandIntelAssistant = useCallback(() => {
    update('workbenchLayout', JSON.stringify({ ...wbLayout, rightTab: 'intel', rightCollapsed: false }))
  }, [wbLayout, update])

  const handleOpenPluginTool = useCallback((tool: PluginTool) => {
    setActiveTab(null)
    setActiveToolTab(toolTabId(`${tool.pluginId}:${tool.toolId}`))
  }, [])

  /** 工具标签页宿主：内置工具走共享 ToolHost；插件工具按清单匹配 PluginToolHost；
      onBack（组件头部「← 返回」）= 关闭该标签（标签页语境的「返回」语义）。
      侧栏适配（2026-09-17 右栏优化轮）：激活的有侧栏工具（TOOLS_WITH_SIDEBAR）且左栏未被锁定时，
      侧栏 portal 进左栏模块态 slot；锁定瞬间/槽未就绪 sidebarHosted=true & el=null → 侧栏渲染 null；
      非激活工具（display:none 保活中）不参与 → 回落内嵌侧栏。 */
  const renderToolTabHost = (tabId: string) => {
    const tid = toolIdOfTab(tabId)
    const pluginTool = pluginTools.find((t) => `${t.pluginId}:${t.toolId}` === tid)
    if (pluginTool) return <PluginToolHost tool={pluginTool} onBack={() => closeTab(tabId)} />
    const toolHosted = tabId === activeToolTab && !wbLayout.leftLocked && TOOLS_WITH_SIDEBAR.has(tid)
    const toolSidebarEl = toolHosted ? wbModSlotEl : null
    return <ToolHost toolId={tid} onBack={() => closeTab(tabId)} sidebarEl={toolSidebarEl} sidebarHosted={toolHosted} />
  }

  /** 情报文章页签宿主（v3.12.0 §6.2，保活同工具标签）：已开条目常驻 display:none；
      「回情报页」= 切回情报模块标签；「关闭本页签」= closeTab（含过期条目兜底路径）。 */
  function renderIntelArticleMounted(tabId: string, on: boolean) {
    if (on) mountedIntelTabs.current.add(tabId)
    if (!on && !mountedIntelTabs.current.has(tabId)) return null
    return (
      <div key={tabId} className="kb-view-fade flex-1 min-h-0" style={on ? undefined : { display: 'none' }}>
        <IntelArticleView
          itemId={intelArticleIdOf(tabId)}
          onBack={() => handleTabChange('intel')}
          onClose={() => closeTab(tabId)}
        />
      </div>
    )
  }

  // ---- 左栏书签（v3.4.0 批次3）----
  // 跟随（原型 v15「自动跟随」）：激活标签变为映射内模块且未锁定时，左栏进入该模块侧边栏态；
  // 不在映射内的标签（设置/工具箱/动态…）不动左栏，锁定（leftLocked）时不跟随。
  // 仅跳过首挂那次；且 mount 后 2s 内不武装——settings 异步恢复 activeTab（占位 'blog' →
  // 恢复值）的那次变化同样不拉左栏（原型 v15 启动=总览态；S3 探针实证启动被拉进模块态）；
  // 武装后的重跑会「追上」当前映射内标签（锁定期间切过的上下文，解锁即恢复跟随）
  const followMountedRef = useRef(false)
  const followArmedRef = useRef(false)
  useEffect(() => {
    const t = window.setTimeout(() => { followArmedRef.current = true }, 2000)
    return () => window.clearTimeout(t)
  }, [])
  useEffect(() => {
    if (!followMountedRef.current) { followMountedRef.current = true; return }
    if (!followArmedRef.current) return
    if (wbLayout.leftLocked) return
    const m = activeTab ? RAIL_FOLLOW_MAP[activeTab] : undefined
    if (m) setRailModule(m)
    // 反馈 10（2026-09-27）：中间区真正空了（无模块标签也无工具标签）→ 左栏归位顶层。
    // 此前跟随只负责「进模块态」，从不归位 —— 任何绕过 closeTab 的清空路径都会把模块态留在左栏。
    // 工具标签打开时（activeToolTab 非空）不动左栏 ——「不在映射内的标签不碰 railModule」哲学不变。
    else if (!activeTab && !activeToolTab) setRailModule(null)
  }, [activeTab, activeToolTab, wbLayout.leftLocked])

  // 工具标签 → 左栏工具侧栏态跟随（2026-09-17 右栏优化轮，语义对齐 RAIL_FOLLOW_MAP：
  // 「不在映射内的标签不动左栏」——无侧栏工具/切回文档标签只清工具态，不碰 railModule）。
  // 锁定时不跟随（侧栏归属权留给用户）；归属判定见 renderToolTabHost（锁定时工具侧栏回落内嵌）。
  useEffect(() => {
    if (!followArmedRef.current) return
    if (wbLayout.leftLocked) { setRailTool(null); return }
    const tid = activeToolTab && isToolTabId(activeToolTab) ? toolIdOfTab(activeToolTab) : null
    setRailTool(tid && TOOLS_WITH_SIDEBAR.has(tid) ? tid : null)
  }, [activeToolTab, wbLayout.leftLocked])

  // 错题本视图开合反向联动（批次5 反馈轮，QUIZ_VIEW_TOGGLED_EVENT）：非书签路径（树内入口）
  // 进出错题本时 knowledge 派发 {open}——左栏非锁定则切 quiz 态（关 = 回 knowledge 树态），
  // 避免「主体错题本 + 左栏知识库树」的双侧栏错位。quizViewOpen 同时作为标签跟随的特判依据：
  // knowledge 标签当前显示的可能是错题本子视图，此时点标签条「知识库」应保持 quiz 态而非切回知识库树
  // （quizViewOpen 等三个状态声明在 closeTab 之前——closeTab 的全关判定 deps 渲染期就要读它们）
  useEffect(() => {
    const handler = (e: Event) => {
      const open = (e as CustomEvent<{ open?: boolean }>).detail?.open ?? true
      setQuizViewOpen(open)
      if (wbLayout.leftLocked) return
      // 页面条「错题本」条目 ✕（quizTabCloseRef 置位）：对齐模块标签「关=回总览」——
      // 当时正看着错题本（activeTab=knowledge）才清视图落总览；知识库标签无停靠页签则随壳清理。
      // 模块内入口（侧栏错题本/收藏开关）关闭 → 维持回知识库树态。
      if (!open && quizTabCloseRef.current) {
        if (activeTab === 'knowledge') {
          setActiveToolTab(null)
          setActiveTab(null)
          setRailModule(null)
        }
        if (!kbStripVisible) setOpenTabs((ts) => ts.filter((t) => t !== 'knowledge'))
        return
      }
      setRailModule(open ? 'quiz' : 'knowledge')
    }
    window.addEventListener(QUIZ_VIEW_TOGGLED_EVENT, handler)
    return () => window.removeEventListener(QUIZ_VIEW_TOGGLED_EVENT, handler)
  }, [wbLayout.leftLocked, activeTab, kbStripVisible])

  
  // 阅读器工具栏「大纲」→ 解锁左栏 + 展开左栏 + 切 bookshelf 模块态（兜底入口，方案 §2）
  useEffect(() => {
    const handler = () => {
      if (wbLayout.leftLocked || wbLayout.leftCollapsed) {
        update('workbenchLayout', JSON.stringify({ ...wbLayout, leftLocked: false, leftCollapsed: false }))
      }
      setRailModule('bookshelf')
    }
    window.addEventListener('kb-rail-show-bookshelf-outline', handler)
    return () => window.removeEventListener('kb-rail-show-bookshelf-outline', handler)
  }, [wbLayout, update])

  // 阅读器请求阅读空间（2026-09-18 书架反馈）→ **左右两栏一起收**给书页让位。
  // 来源：PdfReaderView 判定「整页适配下宽度是瓶颈」时派发（见那里的 spaceAskedRef 注释）；
  // 每次进入阅读只派发一次，用户之后手动展开不会被再收走（不在窗口尺寸变化时重复触发）。
  useEffect(() => {
    const handler = () => {
      if (wbLayout.leftCollapsed && wbLayout.rightCollapsed) return
      update('workbenchLayout', JSON.stringify({ ...wbLayout, leftCollapsed: true, rightCollapsed: true }))
    }
    window.addEventListener('kb-reader-request-space', handler)
    return () => window.removeEventListener('kb-reader-request-space', handler)
  }, [wbLayout, update])

  /** 书签点击（第四轮拍板①：幂等激活——再点当前书签不再退出模块态，退出只走「‹ 返回总览」。
      旧「再点退出」会把左栏退回总览而 activeTab 仍停在该模块，出现「总览态 + 书签高亮」的怪状态）；
      错题本 = openTab('knowledge') + kb-locate-quiz-view 定位事件；其余直开对应标签 */
  const handleBookmarkClick = (key: RailModule) => {
    setRailModule(key)
    exitTreeModeForModule() // 进模块态 → 左栏退出树模式（互斥收口，见 exitTreeModeForModule 头注）
    const b = WORKBENCH_BOOKMARKS.find((x) => x.key === key)
    if (!b) return
    if (key === 'quiz') {
      handleTabChange('knowledge')
      // 冷启动时知识库模块可能尚未挂载（保活注册表为空），延迟派发等监听器就绪（同 kb-open-knowledge-page 约定）
      window.setTimeout(() => window.dispatchEvent(new CustomEvent(LOCATE_QUIZ_VIEW_EVENT)), 100)
    } else {
      handleTabChange(b.tab)
    }
  }

  /** 🔖 书签选显菜单（v10 拍板落地）：切换某书签显隐并持久化；隐藏当前激活的书签时自动退出模块态 */
  const handleBookmarkVisibility = (key: string) => {
    const hidden = wbLayout.bookmarksHidden.includes(key)
    const next = hidden
      ? wbLayout.bookmarksHidden.filter((k) => k !== key)
      : [...wbLayout.bookmarksHidden, key]
    update('workbenchLayout', JSON.stringify({ ...wbLayout, bookmarksHidden: next }))
    if (!hidden && railModule === key) setRailModule(null)
  }

  /** 左栏模块态「← 返回总览」：清模块态（含工具侧栏态），锁定态顺带自动解锁（原型 lpBack 语义） */
  const handleBackToOverview = () => {
    setRailModule(null)
    setRailTool(null)
    if (wbLayout.leftLocked) update('workbenchLayout', JSON.stringify({ ...wbLayout, leftLocked: false }))
  }

  /** 左栏散文件点击 → 知识库文件视图语境打开（Phase 2 批次 2：kb-open-note 统一改道）；
      startEdit = 打开即编辑态（快速草稿专用，2026-09-28） */
  const handleOpenLooseFile = (relPath: string, opts?: { startEdit?: boolean }) => {
    window.dispatchEvent(new CustomEvent('kb-open-note', { detail: { relPath, from: 'knowledge', startEdit: opts?.startEdit === true } }))
  }

  // 日程打卡侧边栏脱离 toggle（Ctrl+Alt+S）见上方 onDayPanelToggleVisibility 订阅；
  // 标题栏那枚按钮已于 2026-09-23 隐藏（属未实现的「侧边栏 DIY」方向），故此处不再提供调用入口。

  // Ctrl+= / Ctrl+- zoom — synced with settings
  // 作用域仲裁（2026-09-20 反馈「界面缩放和页面缩放冲突」）：正在读 PDF 时，这组快捷键归阅读器
  // 页面缩放（PdfReaderView 自行处理），全局界面缩放让位。判据两条 —— ★ 第二条是 2026-10-13
  // （K-2）补的，因为阅读器后来多了一个挂载点（笔记编辑器里的 PDF 附件）：
  //   ① 书架 Tab + 开着书：App 侧有 state，任何书类型都算（现状，不动）；
  //   ② 屏幕上有**可见的** PdfReaderView：笔记侧那个实例的 relPath 只有 PageEditor 知道，
  //      App 拿不到，只能问可见性（探针见 pdfEvents.ts 的 hasVisiblePdfReader，隐藏实例不计入）。
  // 少了 ② 的表象：笔记里按 Ctrl+= → 界面缩放一档 + 附件也放大一档（两个 window 监听器谁也拦不住谁，
  // preventDefault 只拦浏览器默认行为，不拦另一个监听器）。
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey) return
      const zoomKey = e.key === '=' || e.key === '+' || e.key === '-' || e.key === '_'
      if (zoomKey && ((bookshelfReading && activeTab === 'bookshelf') || hasVisiblePdfReader())) return
      if (e.code === 'Equal' || e.code === 'NumpadAdd') {
        e.preventDefault()
        const n = Math.min(s.zoomMax, +(s.zoom + s.zoomStep).toFixed(2))
        update('zoom', n)
      }
      if (e.code === 'Minus' || e.code === 'NumpadSubtract') {
        e.preventDefault()
        const n = Math.max(s.zoomMin, +(s.zoom - s.zoomStep).toFixed(2))
        update('zoom', n)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [s.zoom, s.zoomMin, s.zoomMax, s.zoomStep, update, bookshelfReading, activeTab])

  // Ctrl+B — toggle sidebar（Alt 修饰的组合键不拦：Ctrl+Alt+B 归工作台右栏，见下方处理器）
  // F-9：终端（.xterm）与聊天输入框（[data-wb-keys]）对 Ctrl+B 开豁免——它们里 Ctrl+B 无本地语义，
  // 工作台键优先，不被 isEditingInput 粗闸门吞掉（xterm 侧另配 attachCustomKeyEventHandler 不发 ^B）。
  // B-38：动作本体在 toggleLeftSidebar（wbLayout 声明处），此处只挂键。
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && !e.altKey && e.key === 'b') {
        if (isEditingInput(e) && !allowsWorkbenchShortcut(e)) return
        e.preventDefault()
        toggleLeftSidebar()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // B-38：依赖 toggleLeftSidebar —— 它闭包着 wbLayout，缺了会把首帧布局当基线写回
  }, [toggleLeftSidebar])

  // 工具标签页保活集合（批次4）：**必须声明在下方 `if (!loaded) return null` 早退之前**——
  // hook 若落在早退之后，首挂（loaded=false）与恢复后的两次渲染 hook 数不同 = React #310 整屏崩
  // （2026-09-17 实机启动白屏根因，与 PDF 批次 806a12d 同一类病；教训：早退组件的 hook 一律前置）。
  const mountedToolTabs = useRef<Set<string>>(new Set())

  /**
   * 渲染行的模块序列 —— **单一父节点、顺序恒定**（保活的关键，勿改成「可见模块单列」）。
   *
   * 顺序 = `mountedTabs` 访问序（稳定，不随 activeTab 变化），于是模块在 children 里的下标
   * 恒定 → 切换不触发卸载重建。
   *
   * ⚠️ 绝不能把「当前可见模块」单列到数组之外 —— 那会让可见↔隐藏换子节点槽位，
   * React 按位置卸载重建（ISS-2026-09-04-07 的真实成因）。
   */
  const rowModules = useMemo<TabName[]>(() => {
    const visited = Array.from(mountedTabs.current)
    // activeTab 兜底首访（renderMounted 的 on=true 会 add，但首帧要先进数组）
    if (activeTab && !visited.includes(activeTab)) visited.push(activeTab)
    return visited
    // mountedTabs 是 ref（不进依赖）；activeTab 变化时重算即可
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab])

  /** 整窗模块（2026-09-17 第五轮拍板修正）：回收站/插件市场/工具箱/动态/设置与 aiTeaching/devtools
      一样**与工作台平级**——激活时整窗独占（左右栏与标签条隐藏，见 suppressSides），
      不再呈现为「工作台内的子模块」；EXCLUDED 同时承担「不登记为标签页」的过滤。 */
  const fullWindowTab = activeTab !== null && WORKBENCH_TABBAR_EXCLUDED.includes(activeTab)

  /**
   * 看板↔工作台的过渡编排（2026-09-27）：
   *   进看板 —— 两侧侧栏**立刻**收（收起从来不加延迟），看板内容随后淡入（见 DashboardModule 的入场动效）
   *   出看板 —— 看板立刻淡出，两侧侧栏**晚 130ms** 再弹（`ResizablePanel.openDelayMs`）
   * 只在「上一帧是看板、这一帧不是」时给延迟，其余整窗模块（设置/回收站…）维持原样不延迟。
   */
  const prevTabRef = useRef<TabName | null>(null)
  const backFromDashboard = prevTabRef.current === 'dashboard' && activeTab !== 'dashboard'
  useEffect(() => { prevTabRef.current = activeTab }, [activeTab])

  // 总览空态（看板方案 §5 反馈 9，2026-09-27）：无模块标签也无工具标签 —— 中间卡片壳切半透明档
  // （并去掉卡片自己的渐变图，0.92 不透明度会把粒子盖没），让外壳垫底的主题特效画布透出来；
  // 有标签时维持 88% 实感不动（「中间的标签页还是不要做的太透明」）。
  const centerEmpty = activeTab === null && !activeToolTab && !activeIntelTab

  // AI 助手快捷键闸门（2026-09-22 拍板）：AI 教学区自己就是 AI 对话区，在那里 Ctrl+J / Ctrl+Shift+J
  // 一律不响应（详见 AI_ASSISTANT_SHORTCUT_DISABLED 的注释）。
  // ★ 刻意**不**并进上面的 suspendShortcut —— 那个的语义是「宿主接管了 Ctrl+J」，工作台内恒为 true；
  //   把 Ctrl+Shift+J 也挂上去会连带废掉工作台里现有的「全屏学堂」，超出本条目范围。
  const aiShortcutDisabled = activeTab !== null && AI_ASSISTANT_SHORTCUT_DISABLED.includes(activeTab)

  // Ctrl+Alt+B — 切换工作台右栏（2026-09-19 反馈：工作台区对齐 AI 教学的右栏快捷键；
  // 整窗模块下左右栏本就退场（suppressSides），跳过避免改了布局却看不见）。
  // ⚠️ 必须在 `if (!loaded) return null` 早退**之前**声明（React #310：早退组件的 hook 一律前置）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isEditingInput(e)) return
      if (e.ctrlKey && e.altKey && e.key.toLowerCase() === 'b') {
        if (fullWindowTab) return
        e.preventDefault()
        update('workbenchLayout', JSON.stringify({ ...wbLayout, rightCollapsed: !wbLayout.rightCollapsed }))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullWindowTab, wbLayout, update])

  // 笔记区「关联网络」右轨打开 → 自动收起工作台右栏（两个右栏同开太挤；2026-10-09 反馈）。
  // 单向：关联网络关掉不自动恢复右栏（用户拍板）。
  useEffect(() => {
    const handler = () => {
      if (wbLayout.rightCollapsed) return
      update('workbenchLayout', JSON.stringify({ ...wbLayout, rightCollapsed: true }))
    }
    window.addEventListener('kb-collapse-right-panel', handler)
    return () => window.removeEventListener('kb-collapse-right-panel', handler)
  }, [wbLayout, update])

  // Ctrl+J — 上下文路由（2026-09-21 用户拍板）：工作台内唤出**右栏 AI 侧栏**（再按收起）；
  // 整窗模块不拦，由悬浮 AssistantPanel 自己的监听处理（唤出悬浮 AI 助手）。
  // 动作本体已抽到 toggleWorkbenchAi（唯一真相源，空态「AI 助手」提示调同一份）；
  // 本 effect 只负责**路由**：整窗模块 early return + 拦默认行为。
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'j')) return
      if (fullWindowTab) return // 整窗模块：悬浮助手自己的监听处理
      e.preventDefault()
      toggleWorkbenchAi()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [fullWindowTab, toggleWorkbenchAi])

  /** 「有书在读」的统一口径：右栏阅读 Tab 与 B-26 划词路由**共用这一份**
   *  （两处各写一遍必然漂移 —— cbz 那条排除尤其容易被漏掉）。cbz 不给：整页是图片、无文字层。 */
  const rightReading = openTabs.includes('bookshelf') && bookshelfReading && bookshelfReading.kind !== 'cbz'
    ? bookshelfReading
    : null

  // ── B-26：阅读器划词「问 AI」的落点 = 右栏 AI 对话（而不是从右侧滑出的悬浮侧栏）─────────
  // 阅读器浮条原本只有两个出口（AI 教学就地接管 / 全局悬浮侧栏），右栏 AI 态从没被登记成候选。
  // 右栏才是与 Ctrl+J 同一处、且与悬浮侧栏**共用主进程同一份会话真源**的落点（换皮不换会话）。
  //
  // ★ 宿主注册在 **App**、不在右栏组件里：右栏折叠/整窗时 `WorkbenchRightPanel` 会**整体卸载**
  //   （`ResizablePanel` 只渲染 visible 的子节点），而右栏**默认就是折叠的** —— 注册在它里面等于
  //   最常见的那个场景下根本没注册。注册在常驻的 App，选段经 state 转交右栏（它挂载后消费）。
  //
  // ★ 五条「放手」条件全收口在 accept()（false ⇒ 交给模块自己的宿主 / 原样回退悬浮侧栏，**不许静默无反应**）：
  //   ① 没有书在读；② 右栏 AI Tab 被 ⋯ 菜单藏了；③ 对话已扩成 aiChat 中间标签（右栏原位是
  //   token 面板，看不到输入框 —— 用户 2026-09-22 拍板：放手回退）；④ AI 助手模块激活（自带输入框，
  //   右栏原位是用量面板 —— 由模块自己的 SelectionAskHost 接管，v3.15.2）；⑤ 整窗模块（左右栏退场，
  //   展开也看不见 —— 与上面 Ctrl+Alt+B / Ctrl+J 同款闸门）。③④⑤ 构造上都不可达（划词只可能发生
  //   在阅读器 / 模块可见时），但**判据写全**比依赖「不可达」稳。
  //
  // ★ 用 ref 兜最新实况：注册只在挂载时做一次（deps 为空）。注册表是**栈**，重注册会把本宿主
  //   顶到 AI 教学之上（后者激活即接管，是本条要保护的地盘），所以不能让依赖驱动它反复进出。
  const rightAskRef = useRef<SelectionAskHost>({ accept: () => false, ask: () => {} })
  useEffect(() => {
    rightAskRef.current = {
      accept: () => !fullWindowTab && activeTab !== 'aiChat' && activeTab !== 'aiAssistant'
        && !wbLayout.panelTabsHidden.includes('ai'),
      ask: (text) => {
        // 与 Ctrl+J 同款两步：先收掉可能开着的浮层（两个 ChatBody 叠着 = 两块对话），再展开右栏 AI
        window.dispatchEvent(new Event('ai-assistant:close'))
        update('workbenchLayout', JSON.stringify({ ...wbLayout, rightTab: 'ai', rightCollapsed: false }))
        setPendingRightAsk(text)
      },
    }
  })
  useEffect(() => registerSelectionAskHost({
    accept: () => rightAskRef.current.accept(),
    ask: (text) => rightAskRef.current.ask(text),
  }), [])

  if (!loaded) return null

  /** 页面条整行隐藏（v3.4.0 页面条置顶）：知识库沉浸阅读 / 图谱模式本来就是全幅形态，行让位 */
  const pageBarHidden = activeTab === 'knowledge' && knowledgeImmersive

  /** 模块内容（on = 该模块当前在屏幕激活）
      —— 页面条置顶后页签条 portal 进外壳页面条。 */
  function renderModuleContent(name: TabName, on: boolean): React.ReactNode {
    switch (name) {
      case 'blog': return <BlogModule showLineNumbers={s.showLineNumbers} sidebarOpen={sidebarOpen} sidebarWidths={sidebarWidths} onSnapCloseSidebar={() => setSidebarOpen(false)} onSnapOpenSidebar={() => setSidebarOpen(true)} blogJump={pendingBlogJump} onBlogJumpConsumed={() => setPendingBlogJump(null)} sidebarEl={on && railModule === 'blog' ? wbModSlotEl : null} sidebarHosted={on} modActionsEl={on && railModule === 'blog' ? wbModActionsEl : null} />
      case 'schedule': return <ScheduleModule isActive={on} sidebarOpen={sidebarOpen} sidebarWidths={sidebarWidths} onSnapCloseSidebar={() => setSidebarOpen(false)} onSnapOpenSidebar={() => setSidebarOpen(true)} sidebarEl={on && railModule === 'schedule' ? wbModSlotEl : null} sidebarHosted={on} />
      case 'knowledge': return <KnowledgeModule sidebarOpen={sidebarOpen} sidebarWidths={sidebarWidths} onSnapCloseSidebar={() => setSidebarOpen(false)} onSnapOpenSidebar={() => setSidebarOpen(true)} isActive={on} sidebarEl={on && (railModule === 'knowledge' || railModule === 'quiz') ? wbModSlotEl : null} sidebarVariant={railModule === 'quiz' ? 'quiz' : 'knowledge'} sidebarHosted={on} pageBarEl={wbKnowledgePageEl} pageBarHosted onImmersiveChange={handleKnowledgeImmersive} modActionsEl={on && (railModule === 'knowledge' || railModule === 'quiz') ? wbModActionsEl : null} onStripVisibleChange={setKbStripVisible} onPageTabActivate={() => { handleTabChange('knowledge'); if (!wbLayout.leftLocked) setRailModule('knowledge') }} pendingRelPath={pendingOpenRel} onPendingRelConsumed={consumePendingOpenRel} pendingRevealRel={pendingRevealRel} onPendingRevealConsumed={consumePendingRevealRel} secondaryPageIds={pageSplit?.secondaryPageIds ?? []} secondaryActiveId={pageSplit?.secondaryActiveId ?? null} secondaryBarEl={wbSecondaryPageEl} secondaryContentEl={wbSecondaryContentEl} splitDisabled={pageSplitActive} onSplitPage={splitPageToPane} onSecondaryActivate={setSecondaryActive} onMergeSplit={mergePagePanes} onRemoveSecondary={removePageFromPane} onMovePageToPane={movePageToPane} onBackToWorkbench={() => { setActiveToolTab(null); setActiveTab(null); setRailModule(null) }} onMigratePageTab={(oldId, newId) => setPageSplit((p) => p ? { ...p, secondaryPageIds: p.secondaryPageIds.map((x) => (x === oldId ? newId : x)), secondaryActiveId: p.secondaryActiveId === oldId ? newId : p.secondaryActiveId } : p)} />
      case 'moments': return <MomentsModule />
      case 'bookshelf': return (
        <BookshelfModule
          isActive={on}
          reading={bookshelfReading}
          onOpenBook={(relPath, name, kind) => {
            setBookshelfReading({ relPath, name, kind })
            // 阅读发生时左栏切书架大纲态（锁定除外；若本就处于书架态则无感）
            if (!wbLayout.leftLocked) setRailModule('bookshelf')
          }}
          onCloseBook={() => setBookshelfReading(null)}
        />
      )
      case 'aiTeaching': return <AiTeachingModule isActive={on} zenLevel={zenLevel} onZenLevelChange={changeZen} pendingAsk={pendingAsk} onConsumePendingAsk={() => setPendingAsk(null)} />
      // AI助手（v3.9.0）：工作台内 Tab，模块侧栏（任务列表 / 作用域）portal 进左栏模块槽
      case 'aiAssistant': return <AiAssistantModule isActive={on} sidebarEl={on && railModule === 'aiAssistant' ? wbModSlotEl : null} sidebarHosted={on} modActionsEl={on && railModule === 'aiAssistant' ? wbModActionsEl : null} />
      // aiChat = AI 对话中间标签（v3.4.0 批次5，方案 §4）：右栏 AI 态点 ⤢ 进入，关标签自动回右栏小对话。
      // 激活时左栏经 RAIL_FOLLOW_MAP 切 aiChat 模块态——侧栏（会话列表/会话大纲）portal 进 slot
      case 'aiChat': return <AiChatTab active={on} sidebarEl={on && railModule === 'aiChat' ? wbModSlotEl : null} modActionsEl={on && railModule === 'aiChat' ? wbModActionsEl : null} />
      // 书市：书源检索 + 下载上架。「去书架」是原型里没有的功能增量（整窗模块无法自跳 Tab，
      // 原型只能 toast 说明），实机由 App 的回调真跳转（方案 §11.3）
      case 'bookMarket': return <BookMarketModule onOpenShelf={() => handleTabChange('bookshelf')} />
      // 用量（v3.9.0）：图标条整窗模块，无模块侧栏，整窗铺满
      case 'usage': return <UsageModule />
      // 看板（2026-09-27；2026-11-14 重做为「今日纸」首页）：**应用顶层视图**，
      // 图标条最上面那枚进入，左右栏与页面条退场（WORKBENCH_TABBAR_EXCLUDED）。
      // 回看板只走图标条；看板自己不再有返回箭头，工作台 / AI 教学里也没有「↑ 看板」按钮。
      // 右列三个模块窗口：工作台窗口列 openTabs（点一条直达）、AI 教学窗口吃快照里的 course、
      // AI 用量窗口吃快照里的 aiUsage（额度条自己拉 llm:quota:get）。
      case 'dashboard': return <DashboardModule
        openTabs={openTabs.filter((t): t is TabName => isTabName(t))}
        lastTab={lastWorkbenchTab}
        onOpenTab={handleTabChange}
        onOpenWorkbench={goWorkbench}
        onJumpSchedule={() => handleTabChange('schedule')}
        // 更新说明入口（2026-11-14）：只在「有未读 + 「新版本时在看板提醒」开着」时出。
        // 开关关掉 = 连这枚入口都不出现（用户要的是彻底静默）。
        notes={s.releaseNotesAutoOpen === false ? null : notesUnread}
        onOpenNotes={openNotesFromBoard}
      />
      case 'recycle': return <RecycleBinModule isActive={on} />
      // 终端（v3.5.0，docs/terminal-module-design.md）：工作台内 Tab，动态加载（xterm 不进首屏）；模块侧栏托管会话列表
      case 'terminal': return TerminalModuleDynamic
        ? <TerminalModuleDynamic active={on} sidebarEl={on && railModule === 'terminal' ? wbModSlotEl : null} />
        : <ModuleLoadingFallback />
      // 记账：工作台内 Tab，中央三视图 + 左栏模块侧栏 portal；录入/导入在右栏「记账」面板
      case 'accounting': return <AccountingModule isActive={on} sidebarEl={on && railModule === 'accounting' ? wbModSlotEl : null} sidebarHosted={on} />
      // 背单词（v3.17.0）：iframe 保活挂载，切走不卸载当前章节；左栏模块态展示今日词表
      case 'vocab': return <VocabModule isActive={on} sidebarEl={on && railModule === 'vocab' ? wbModSlotEl : null} />
      // 情报（v3.12.0）：工作台内 Tab，feed 主页 + 左栏源过滤侧栏 portal；文章页签走动态 id（§6.2）
      case 'intel': return <IntelModule isActive={on} sidebarEl={on && railModule === 'intel' ? wbModSlotEl : null} sidebarHosted={on} onOpenArticle={handleOpenIntelArticle} onOpenSettings={() => handleTabChange('settings')} onExpandAssistant={handleExpandIntelAssistant} />
      case 'settings': return <SettingsModule />
      case 'toolbox': return <ToolboxModule homeSignal={toolboxHomeSignal} />
      case 'plugins': return <PluginsModule />
      case 'help': return <HelpModule />
      case 'devtools': return DevToolsModuleDynamic ? <DevToolsModuleDynamic sidebarOpen={sidebarOpen} sidebarWidths={sidebarWidths} onSnapCloseSidebar={() => setSidebarOpen(false)} onSnapOpenSidebar={() => setSidebarOpen(true)} /> : null
      case 'releaseNotes': return <ReleaseNotesModule onDismiss={dismissReleaseNotes} />
      default: return null
    }
  }
  /** 槽位级保活挂载：首次出现在任意栏后常驻（display:none 保活） */
  function renderMounted(name: TabName, on: boolean) {
    if (on) mountedTabs.current.add(name)
    if (!on && !mountedTabs.current.has(name)) return null
    // Suspense 不产生 DOM 节点，容器布局与改前一致；fallback 只在该模块 chunk 首次拉取期间出现。
    // 切 Tab 动效（docs/ui-animation-plan.md A 类）：display:none → 显示时浏览器会重新起播 CSS 动画，
    // 所以同一个 kb-view-fade 类在每次切换时自动重放，无需卸载重建（保活语义不变）。
    // 这里用**纯淡入**而非 kb-view-in：模块容器内含 Monaco / PDF canvas / 插件 iframe，
    // 位移动画会把整棵子树提升为合成层重新栅格化（见计划文档 §五 风险表）。
    return (
      <div key={name} className="kb-view-fade flex-1 min-h-0" style={on ? undefined : { display: 'none' }}>
        <Suspense fallback={<ModuleLoadingFallback />}>{renderModuleContent(name, on)}</Suspense>
      </div>
    )
  }

  /** 工具标签页槽位级保活挂载（批次4）：同一工具标签只渲染一份，切走 display:none 常驻
      （工具内状态如密码本解锁态不因切换丢失）。集合声明见上方 hooks 区（早退之前）。
      宿主组件见 renderToolTabHost。 */
  function renderToolMounted(tabId: string, on: boolean) {
    if (on) mountedToolTabs.current.add(tabId)
    if (!on && !mountedToolTabs.current.has(tabId)) return null
    return (
      <div key={tabId} className="kb-view-fade flex-1 min-h-0" style={on ? undefined : { display: 'none' }}>
        {renderToolTabHost(tabId)}
      </div>
    )
  }

  // 主栏页面条（模块条目 + 知识库/编辑器页签组槽）。分屏时与副栏段并排，单栏时独占整行。
  const mainPageBar = (
    <WorkbenchPageBar
      tabs={openTabs}
      active={activeToolTab ?? activeIntelTab ?? activeTab}
      onSelect={(id) => {
        if (isToolTabId(id)) {
          setActiveTab(null)
          setActiveIntelTab(null)
          setActiveToolTab(id)
          if (!wbLayout.leftLocked) {
            const tid = toolIdOfTab(id)
            setRailTool(TOOLS_WITH_SIDEBAR.has(tid) ? tid : null)
          }
        } else if (isIntelArticleTab(id)) {
          // 情报文章页签：激活条目页（去重登记已在 openTabs），左栏不动（文章页不切侧栏）
          setActiveTab(null)
          setActiveToolTab(null)
          setActiveIntelTab(id)
        } else if (id === 'quiz') {
          handleTabChange('knowledge')
          window.setTimeout(() => window.dispatchEvent(new CustomEvent(LOCATE_QUIZ_VIEW_EVENT)), 100)
          if (!wbLayout.leftLocked) setRailModule('quiz')
        } else {
          const t = id as TabName
          handleTabChange(t)
          if (!wbLayout.leftLocked) {
            const m = t === 'knowledge' && quizViewOpen ? 'quiz' : RAIL_FOLLOW_MAP[t]
            if (m) setRailModule(m)
          }
        }
      }}
      onClose={(id) => {
        if (id === 'quiz') {
          quizTabCloseRef.current = true
          window.dispatchEvent(new CustomEvent(QUIZ_VIEW_CLOSE_REQUEST_EVENT))
          quizTabCloseRef.current = false
          return
        }
        closeTab(id)
      }}
      onReorder={handleReorder}
      editorSlotRef={wbEditorPageRef}
      knowledgeSlotRef={wbKnowledgePageRef}
      showQuizEntry={QUIZ_ENTRY_ENABLED && quizViewOpen && openTabs.includes('knowledge')}
      quizEntryActive={quizViewOpen && activeTab === 'knowledge'}
      intelTitleOf={(tabId) => intelTitlesRef.current.get(intelArticleIdOf(tabId))}
      hidePages={zenLevel >= 1}
      lead={activeTab === 'knowledge' && noteJumpFrom ? (
        <button
          onClick={() => handleTabChange(noteJumpFrom)}
          data-tip={`回到 ${tabLabel(noteJumpFrom)}`} aria-label={`回到 ${tabLabel(noteJumpFrom)}`}
          data-wb="noteReturnChip"
          data-wb-return-to={noteJumpFrom}
          className="kb-item-in flex items-center gap-0.5 rounded-full border border-[var(--border-color)] bg-[var(--bg-secondary)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
        >
          ← 返回 {tabLabel(noteJumpFrom)}
        </button>
      ) : null}
    />
  )

  return (
    <RootErrorBoundary>
    <div className={`kb-app-root kb-theme-gradient-img flex flex-col h-screen bg-[var(--bg-primary)] overflow-hidden [transform:translateZ(0)] ${winRounded ? 'rounded-[var(--window-radius)]' : 'rounded-none'}`}>
      <CodePluginHosts />
      {zenLevel < 2 ? (
        <TitleBar />
      ) : (
        <ZenHotZone zenLevel={zenLevel} onZenLevelChange={changeZen} />
      )}
      <PomodoroProvider>
        <DaycycleBackdropHost zenLevel={zenLevel} />
        <div className="flex flex-1 flex-col overflow-hidden">
        <div className="flex flex-1 overflow-hidden">
          {/* 活动栏两个收起来源：禅模式 Z2（隐壳）与 activityBarVisible=false（用户经命令面板显式隐藏），取并集 */}
          {zenLevel < 2 && activityBarVisible && (
            <ActivityBar
              active={activeTab}
              onChange={handleTabChange}
              // 2026-11-14 看板首页重做：看板是顶层视图，入口只此一枚（工作台 / AI 教学里都没有「返回」按钮）
              onBoard={() => handleTabChange('dashboard')}
              // 反馈 10（2026-09-27）：「回工作台」= 回**总览态**，不再落「最后文档标签 ?? knowledge」——
              // 旧兜底会落到一个没开任何页面的知识库模块（中间无页面、左栏却被跟随拉成笔记区）。
              // 总览态下页面条原样保留各标签，点击即恢复；收尾口径与 closeTab / 反馈1 返回一致。
              // F-5（2026-09-30）：恢复「进整窗模块前」的工作台标签（仍在 openTabs 时），
              // 否则落总览态。判定收口在 goWorkbench（看板右列的「打开工作台」共用）。
              onWorkbench={goWorkbench}
              flush={winMax}
            />
          )}
<main className="flex-1 flex overflow-hidden bg-transparent relative">
            {/* 工作台三栏外壳（v3.4.0 批次3）：左栏=书签双态（总览/模块侧栏/树模式+锁定+仓库切换） | 中间栏(卡片壳) | 右栏(占位，批次4 填控件)。
                DayPanel 保持 main 层平级（批次4 迁入右栏）；aiTeaching 整窗形态隐藏左右栏（suppressSides，方案 §2） */}
            {/* 左栏书架态（拍板 B：三件套只在左栏一份；portal 独立于书架标签页挂载；随 railModule 卸载）。
                2026-09-19 反馈：未在读任何书（railReaderDoc 为空）→ 左栏放书目条目视图
                （封面 + 书名 + 进度条，点击即开读），不再空置。
                2026-09-21 修复：三件套**按 kind 分发** —— PdfRailPanel 依赖 pdfjs、且只认 PDF
                （对 .txt 解析必失败并静默降级成空壳三件套）；TXT 在读时回落书目列表 + 当前书高亮。
                B 段（2026-09-21）：分发判据升级为**引擎**（bookEngineOf(relPath)，表在 bookFormats）——
                pdf → PdfRailPanel / epub → EpubRailPanel（目录）/ 其余 → 书目列表 + 当前书高亮。
                用引擎而非 kind 二值：阶段 2 的 fb2/fbz/cbz 落 foliate 后这里零改动。 */}
            {railModule === 'bookshelf' && wbModSlotEl ? createPortal(
              <Suspense fallback={<div className="flex h-full items-center justify-center text-[11.5px] text-[var(--text-muted)]">加载中…</div>}>
                {railReaderDoc && bookEngineOf(railReaderDoc.relPath) === 'pdf' ? (
                  <PdfRailPanel readerDoc={railReaderDoc} />
                ) : railReaderDoc && bookEngineOf(railReaderDoc.relPath) === 'foliate' ? (
                  <EpubRailPanel readerDoc={railReaderDoc} />
                ) : (
                  <BookshelfSideList
                    activeRelPath={railReaderDoc?.relPath ?? null}
                    onOpenBook={(relPath, name, kind) => setBookshelfReading({ relPath, name, kind })}
                  />
                )}
              </Suspense>,
              wbModSlotEl,
              'wb-bookshelf-rail',
            ) : null}
            <ScheduleUiProvider>
            <WorkbenchShell
              activeTab={activeTab}
              railModule={railModule}
              railTool={railTool}
              modSlotRef={wbModSlotRef}
              modActionsRef={wbModActionsRef}
              onBookmarkClick={handleBookmarkClick}
              onBookmarkVisibility={handleBookmarkVisibility}
              onBackToOverview={handleBackToOverview}
              onOpenLooseFile={handleOpenLooseFile}
              onPluginBookmark={handleTabChange}
              suppressSides={fullWindowTab}
              sidesOpenDelayMs={backFromDashboard ? 130 : 0}
              maximized={zenLevel >= 2 || winMax}
              leftSearch={{
                mode: leftSearchMode,
                onEnter: () => setLeftSearchMode(true),
                onExit: () => setLeftSearchMode(false),
                onOpenPage: openKnowledgePageFromSearch,
                onLocateCategory: locateKnowledgeCategoryFromSearch,
                onRunCommand: (id) => openTab(id as TabName),
              }}
              right={
                <WorkbenchRightPanel
                  dayPanelDetached={dayPanelDetached}
                  onDockDayPanel={() => { void window.api?.dayPanelDockBack?.() }}
                  onOpenTool={handleOpenTool}
                  onOpenPluginTool={handleOpenPluginTool}
                  onOpenSchedule={() => handleTabChange('schedule')}
                  // 右栏 AI 态原位显示「用量 + 改动文件」面板（token 面板）的时机：
                  // aiChat（AI 对话整页）或 aiAssistant（左栏书签「AI助手」模块）激活中。
                  // 两者中间主体都是对话 —— 右栏若再放一份小对话 = 同屏两个聊天窗口（2026-10-24 用户反馈）。
                  // 切走模块 → 右栏主动回对话态但标签保留；点回标签 → 右栏再变用量面板。
                  // 不自动展开右栏、不自动切 Tab（用户拍板：只在右栏原本就在 AI Tab 时替换）。
                  aiUsagePanel={activeTab === 'aiChat' || activeTab === 'aiAssistant'}
                  onExpandAiChat={() => handleTabChange('aiChat')}
                  onOpenChangeFile={(relPath) => handleOpenLooseFile(relPath)}
                  // 右栏「阅读」侧栏（全格式阅读器一期）：有书在读且书架标签在位时出现第三个条件 Tab。
                  // ★ cbz（画集/漫画）**不给**这个 Tab（阶段 2b 拍板①）：面板内容是书签 + 摘录，
                  //   而 cbz 整页是图片，没有文字层 ⇒ 摘录格式层面不存在；书签虽已落地
                  //   （2026-09-22，foliate 系存 CFI），但 schema 侧 `FOLIATE_KINDS` 明确不收 cbz
                  //   ⇒ cbz 存不进书签，Tab 里的书签区恒空 —— 仍然不该给。
                  //   「某格式不支持的功能，侧栏不出对应入口，不做中性空态占位」—— 与 EpubRailPanel 同一口径。
                  //   传 null 即 Tab 消失，且右栏自动回落到首个可见 Tab（WorkbenchRightPanel 的 effectiveTab）。
                  reading={rightReading}
                  // 记账模块激活 → 右栏出现条件性「记账」面板 Tab（记一笔 + JSON 导入）
                  accountingActive={activeTab === 'accounting'}
                  // 日程模块激活 → 右栏出现条件性「日程助手」Tab（日程 AI 化 P1）
                  scheduleActive={activeTab === 'schedule'}
                  // 情报模块激活 → 右栏出现条件性「📡 情报助手」Tab（v3.12.0 D5：source='intel' 独立会话）
                  intelActive={activeTab === 'intel'}
                  pendingAccountingEdit={pendingAccountingEdit}
                  onConsumeAccountingEdit={() => setPendingAccountingEdit(null)}
                  pendingAccountingRule={pendingAccountingRule}
                  onConsumeAccountingRule={() => setPendingAccountingRule(null)}
                  // B-26：划词「问 AI」路由过来的选段（宿主在 App，见上面的 rightAskRef 注释）
                  pendingAsk={pendingRightAsk}
                  onConsumePendingAsk={() => setPendingRightAsk(null)}
                  onLocatePdfPage={(page) => {
                    if (activeTab !== 'bookshelf') handleTabChange('bookshelf')
                    requestAnimationFrame(() => {
                      if (bookshelfReading?.kind === 'pdf') {
                        window.dispatchEvent(new CustomEvent(KB_PDF_GOTO_PAGE, { detail: { relPath: bookshelfReading.relPath, page } }))
                      }
                    })
                  }}
                  onLocateExcerpt={(loc) => {
                    if (activeTab !== 'bookshelf') handleTabChange('bookshelf')
                    requestAnimationFrame(() => {
                      if (!bookshelfReading) return
                      if (loc.kind === 'pdf' && loc.page) {
                        window.dispatchEvent(new CustomEvent(KB_PDF_GOTO_PAGE, { detail: { relPath: bookshelfReading.relPath, page: loc.page } }))
                      } else if (loc.kind === 'txt' && typeof loc.paraIndex === 'number') {
                        window.dispatchEvent(new CustomEvent(KB_TXT_GOTO_PARA, { detail: { relPath: bookshelfReading.relPath, paraIndex: loc.paraIndex } }))
                      } else if (bookEngineOf(bookshelfReading.relPath) === 'foliate' && loc.cfi) {
                        // foliate 系（epub / fb2 / fbz）的定位键是 CFI（不是页码/段号）：
                        // 右栏摘录条目点击 → 阅读器 resolveNavigation 后跳转。
                        // 判据同上用**在读那本书的引擎**，不用 loc.kind —— 写死 epub 时
                        // fb2/fbz 点了没反应且无任何报错。
                        window.dispatchEvent(new CustomEvent(KB_EPUB_GOTO_CFI, { detail: { relPath: bookshelfReading.relPath, cfi: loc.cfi } }))
                      }
                    })
                  }}
                />
              }
              center={
            <>
            {/* 主内容区卡片壳：与左右两侧(ActivityBar / 日程打卡面板)同款圆角+阴影+留白，三卡对称。
                半透明底色 + 顶缘高光 = 液态玻璃卡片；禅模式 Z2+ 或 最大化（UI 优化条目1）全屏化（去边距/圆角/边框，贴满屏幕）。
                ⚠️ `min-h-0` 不可删（2026-09-17 根因修复）：它是 flex 列里的 flex item，
                默认 `min-height:auto` 会让「内容的最小高度」把它撑破——模块里只要有一份超过一屏的
                内容（长文档 / PDF / 长列表），这一层就从 774px 撑到内容实际高度（实测 1712px），
                而外壳 `overflow-hidden` 把溢出直接裁掉：**内容看得见上半屏、滚轮却完全不动**
                （实测 scrollHeight 1718 vs clientHeight 786）。补 `min-h-0` 后本层回到 774px，
                溢出下移给内层卡片的 `overflow-hidden`，由模块自己的滚动容器接管 → 滚动恢复。
                与 `docs/release-notes-design.md` §4「模块根节点必须 h-full」是同一类病（高度约束断了）。 */}
            <div className={`min-h-0 transition-all duration-300 ease-out ${zenLevel >= 2 || winMax ? 'flex min-w-0 flex-1' : 'm-1.5 flex min-w-0 flex-1'}`}>
              <div className={`${centerEmpty ? '' : 'kb-theme-gradient-img'} kb-dc-center${centerEmpty ? ' kb-dc-empty' : ''} relative flex min-h-0 flex-1 flex-col overflow-hidden transition-all duration-300 ease-out ${zenLevel >= 2 || winMax
                ? (centerEmpty ? 'bg-[color-mix(in_srgb,var(--bg-primary)_40%,transparent)]' : 'bg-[color-mix(in_srgb,var(--bg-primary)_92%,transparent)]')
                : (centerEmpty
                  ? 'rounded-xl border border-[var(--border-color)] bg-[color-mix(in_srgb,var(--bg-primary)_30%,transparent)] shadow-[inset_0_1px_0_var(--glass-edge),0_6px_24px_rgba(0,0,0,0.16)]'
                  : 'rounded-xl border border-[var(--border-color)] bg-[color-mix(in_srgb,var(--bg-primary)_88%,transparent)] shadow-[inset_0_1px_0_var(--glass-edge),0_6px_24px_rgba(0,0,0,0.16)]')}`}>
              {/* 顶部标签条（v3.4.0 方案 §3.2；2026-09-17 第三轮反馈拍板定稿）：文档标签式动态
                  标签（openTabs，可关闭/拖拽重排/全关空态），模块按钮不上标签栏——模块由书签 /
                  图标条入口打开。整窗模块（EXCLUDED 平级模块）激活时整条隐藏（同 aiTeaching，方案 §2） */}
              {/* 顶部页面条（v3.4.0「页面条置顶」2026-09-18）：中间栏第一行 = 一条页面条，
                  模块条目与两个模块的页面条目同排（编辑器文件青笔 / 知识库页面蓝书，靠图标区分来源）。
                  原「子模块标签条」取消——编辑器 / 知识库由各自页面条目代表，模块切换走左栏书签 / 图标条。
                  整窗模块（EXCLUDED 平级模块）激活时整条隐藏（同 aiTeaching，方案 §2）；
                  知识库沉浸阅读 / 图谱模式由模块反向通知让位（pageBarHidden）。 */}
              {!fullWindowTab && !pageBarHidden && (pageSplitActive ? (
                <div className="flex min-h-0 min-w-0" style={{ flexDirection: pageSplit!.orientation }}>
                  <div className="flex min-w-0" style={{ order: 0, flexGrow: pageSplit!.ratio, flexShrink: 1, flexBasis: 0 }}>
                    {mainPageBar}
                  </div>
                  <div
                    className={`kb-pane-divider${pageSplit!.orientation === 'column' ? ' is-col' : ''}`}
                    style={{ order: 1 }}
                    onPointerDown={startPageSplitDrag}
                    aria-hidden
                  />
                  <div className="flex min-w-0 items-stretch" style={{ order: 2, flexGrow: 1 - pageSplit!.ratio, flexShrink: 1, flexBasis: 0 }}>
                    <div ref={wbSecondaryPageRef} data-pb-slot="secondary" className="flex min-w-0 flex-1 items-end gap-1" />
                    <button
                      onClick={mergePagePanes}
                      data-tip="关闭分屏（页面合并回主栏）" aria-label="关闭分屏（页面合并回主栏）"
                      className="shrink-0 self-center px-2 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      合并回主栏
                    </button>
                  </div>
                </div>
              ) : mainPageBar)}
              {/* 整窗模块的「回工作台」入口 = 图标条顶部「工作台」按钮（2026-09-17 bug 修复轮：
                  原右上角浮动「工作台」按钮删除——入口统一收敛到 ActivityBar，避免同一功能两处入口） */}
              {/* 编辑器组（W3 · Editor Groups v1）：主栏渲染。
                  v3.4.0 批次3：旧 R1-W1 全局侧栏槽（wbSidebarEl）已删除——editor 文件树与
                  knowledge/schedule/blog 侧栏统一由左栏模块态 slot（wbModSlotEl）portal 承接 */}
              <div ref={pageSplitContainerRef} className="flex min-h-0 min-w-0 flex-1" style={{ flexDirection: pageSplit?.orientation ?? 'row' }}>
                <div className="relative flex min-h-0 min-w-0 flex-1 flex-col" style={pageSplitActive ? { order: 0, flexGrow: pageSplit!.ratio, flexShrink: 1, flexBasis: 0 } : undefined}>
                  {/* 模块渲染区。
                      ★ 保活结构：模块容器**全部是这一行的直接子元素**（单一父节点），DOM 顺序按
                      `mountedTabs` 访问序恒定不变；可见性只由 style 的 `display` 决定，不换父节点。
                      为什么必须这样：React 的 reconciliation 作用域是「父节点 + children 数组」，
                      把「当前可见模块」挪到数组之外/换父节点 = 旧位置删除 + 新位置新增 →
                      模块内 useState 全归零（实机探针实证过：知识库页签组 items 2 → 0）。
                      已验证的错路：① 挂跨父节点稳定 key（key 只在同父节点内有效）；
                      ② createPortal 换 target（一样重挂）。 */}
                  <div className="relative flex min-h-0 min-w-0 flex-1">
                    {/* 内容级操作浮层已退役（批 2，2026-10-12，docs/nonmd-topbar-design.md）：
                        这里原是 `data-wb="mainPane"` 外壳 + `data-wb="floatBar"` 悬浮胶囊，内含
                        「内容级动作槽」与知识库页面级动作槽 `#editor-toolbar-slot`（半透明毛玻璃底、
                        静息收成小把手、次级钮标 `.kb-float-hide`、空胶囊靠 `:not(:has(button))` 隐身）。
                        ★ 为什么整条删掉：md 的动作 2026-10-11 已搬进 `NoteTopBar`，非 md 的动作
                        批 2 也搬进去了 ⇒ 胶囊的两个槽都没有写入方。其中 `wbContentActionsEl`
                        自 v3.4.0「页面条置顶」之后就一直是**死代码**（全仓无写入方）。
                        ★ 顶栏是**行内渲染**，不再 portal 到主栏单例槽 ⇒ 分屏两栏各挂各的顶栏，
                        不存在两实例抢槽的问题。 */}
                    {/* 模块容器序列：可见模块撑满（flex-1），其余 display:none 常驻保活。
                        ISS-2026-09-04-02 / -07：可见与隐藏模块必须在**同一个 keyed 数组**里，
                        否则可见↔隐藏换子节点槽位会被 React 按位置卸载重建。 */}
                    {rowModules.map((t) => (
                      <div
                        key={t}
                        data-pane="main"
                        className="relative flex min-h-0 flex-1 flex-col"
                        style={{ display: t === activeTab ? undefined : 'none', minWidth: 0 }}
                      >
                        {renderMounted(t, t === activeTab)}
                      </div>
                    ))}
                    {/* 工具标签宿主（批次4，保活）：**绝对定位铺满主栏区域**，不参与上面的 flex 流。
                        激活的可见，其余已开工具 display:none 常驻（工具内状态如密码本解锁态不丢）。
                        ⚠️ 门条件必须含 activeToolTab 本身（2026-09-28 实锤）：只看 mountedToolTabs.size
                        是「鸡生蛋」死门——容器块被 ref 空集拦住 → renderToolMounted 永远不被调用 →
                        ref 永远空。表象 = 冷启动后第一次点右栏工具入口，标签页出现但中间区全空白
                        （0 console error，纯渲染门死锁，e2dad19 引入）。 */}
                    {(activeToolTab || mountedToolTabs.current.size > 0) && (
                      <div
                        className="absolute inset-y-0 left-0 z-20 flex min-h-0 w-full flex-col"
                        style={{ display: activeToolTab ? undefined : 'none' }}
                      >
                        {activeToolTab && renderToolMounted(activeToolTab, true)}
                        {Array.from(mountedToolTabs.current)
                          .filter((t) => t !== activeToolTab)
                          .map((t) => renderToolMounted(t, false))}
                      </div>
                    )}
                    {/* 情报文章页签宿主（v3.12.0 §6.2）：与工具标签同款绝对定位保活层。
                        门条件含 activeIntelTab 本身（同 renderToolMounted 的「鸡生蛋」死门教训）。 */}
                    {(activeIntelTab || mountedIntelTabs.current.size > 0) && (
                      <div
                        className="absolute inset-y-0 left-0 z-20 flex min-h-0 w-full flex-col"
                        style={{ display: activeIntelTab ? undefined : 'none' }}
                      >
                        {activeIntelTab && renderIntelArticleMounted(activeIntelTab, true)}
                        {Array.from(mountedIntelTabs.current)
                          .filter((t) => t !== activeIntelTab)
                          .map((t) => renderIntelArticleMounted(t, false))}
                      </div>
                    )}
                    {/* 全关空态（2026-09-17 拍板③）：无激活模块且无工具标签时显示引导页；
                        绝对定位铺满主栏区域（不参与 flex 流，避免挤动两栏几何）。
                        2026-10-13：图标下补三条指令提示（组件 = components/workbench/WorkbenchEmptyState，
                        动作真源 = 上方 openCommandPalette / openQuickOpen / toggleWorkbenchAi）。 */}
                    {activeTab === null && !activeToolTab && !activeIntelTab && (
                      <WorkbenchEmptyState hints={buildEmptyHints()} />
                    )}
                  </div>
                  {/* AI 助手右下浮钮已移除（2026-09-16）：AI 对话入口迁移（批次5 中间栏 aiChat 标签），
                      Ctrl+J 链路保留不受影响（ai-assistant:toggle 事件链路随浮钮一并废除，2026-09-22 清理） */}
                </div>
                {/* 分隔条与副栏必须与「主栏 div」平级（同为 pageSplitContainerRef 的直接子节点）。
                    ⚠️ 不能写进主栏 div 内：主栏是 flex-col，flexGrow 会作用在纵轴上，
                    副栏会塌成主栏底部的横条、容器右侧留白（2026-10-12 实机复现）。 */}
                {pageSplitActive && (
                  <div
                    className={`kb-pane-divider${pageSplit!.orientation === 'column' ? ' is-col' : ''}`}
                    style={{ order: 1 }}
                    onPointerDown={startPageSplitDrag}
                    aria-hidden
                  />
                )}
                {pageSplitActive && (
                  <div
                    ref={wbSecondaryContentRef}
                    data-pane="g2"
                    className="relative flex min-h-0 min-w-0 flex-1 flex-col"
                    style={{ order: 2, flexGrow: 1 - pageSplit!.ratio, flexShrink: 1, flexBasis: 0 }}
                  />
                )}
              </div>
              </div>
            </div>
            </>
              }
            />
            </ScheduleUiProvider>
          </main>
      {/* 全局 AI 助手侧栏。shellLeft = 全屏扩张时要避让的活动栏占位宽度
          （活动栏不渲染时 → 0：禅模式 Z2 隐壳，或用户显式隐藏了活动栏；最大化 flush → 56；否则 56 + mx-1.5 两侧留白）。
          suspendShortcut：工作台内 Ctrl+J 归 App 路由（唤出右栏 AI 侧栏），整窗模块才归本组件。
          aiShortcutDisabled：AI 教学区连 Ctrl+Shift+J 也一并禁（AI_ASSISTANT_SHORTCUT_DISABLED 清单） */}
      <AssistantPanel
        shellLeft={zenLevel >= 2 || !activityBarVisible ? 0 : winMax ? 56 : 68}
        suspendShortcut={!fullWindowTab}
        aiShortcutDisabled={aiShortcutDisabled}
      />
        </div>
      {workbench && <WorkbenchStatusBar />}
        </div>
      </PomodoroProvider>
      {palette === 'command' && (
        <CommandPalette
          placeholder="输入命令…（如：打开编辑器 / 切换布局）"
          items={buildCommandItems()}
          footer="↑↓ 选择 · Enter 执行 · Esc 关闭"
          onClose={() => setPalette(null)}
        />
      )}
      {palette === 'file' && (
        <CommandPalette
          placeholder="搜索页面：标题 / 路径（如：虚拟存储器）"
          items={fileItems}
          loading={fileLoading}
          emptyHint="仓库中暂无可打开的 .md 页面（需 vault 读源并已建索引）"
          footer="基于知识页索引 · Enter 在编辑器打开 · 再按 Ctrl+O 关闭"
          onClose={() => setPalette(null)}
        />
      )}
      {/* UI 优化条目1.7：最大化态边缘/顶栏拖拽恢复热区（Edge 式 v2，随 winMax 挂载/卸载） */}
      {winMax && <WindowResizeHandles />}
      <Toast />
      <TooltipHost />
      <GlobalConfirm />
      {vaultPickOpen && <VaultPicker onDone={(created) => { setVaultPickOpen(false); if (!s.onboardingDone) setOnboardingOpen(true); if (created) setActiveTab('knowledge') }} />}
      {startupPickerOpen && <VaultPicker startup onDone={() => setStartupPickerOpen(false)} />}
      {onboardingOpen && (
        <Onboarding
          onComplete={() => { update('onboardingDone', true); setOnboardingOpen(false) }}
        />
      )}
      {importModalOpen && <ImportModal onClose={() => setImportModalOpen(false)} initialBackupPath={importBackupPath} />}
    </div>
    </RootErrorBoundary>
  )
}
