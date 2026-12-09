// 必须最先引入：IPC 注册幂等包装（dev 下 repo 模块被打包两份时避免重复注册崩溃）
import './ipcSafe'
import { app, BrowserWindow, dialog, ipcMain, screen, shell, protocol, clipboard, nativeImage, Menu, net, Tray, powerMonitor } from 'electron'
import { configureCore } from 'phrontis-core/kbStore/vaultContext'

// phrontis-core 宿主注入（kbcore 抽取后）：数据层共享包需要 userData 目录
// （settings.json 的 currentVaultId / recentVaults 与 globalJsonStore 全局域都从这走）。
// ★ 调用点必须在下方「开发版数据隔离」分支**之后**：kbcore 的 data/vaults.json /
//   globalJsonStore 都从注入的 userDataDir 解析——若在隔离 setPath 之前注入，
//   dev 实例会读到全局目录的 vault 注册表（2026-11-07 探针实测：dev 实例打开了
//   全局注册的真实仓库）。core 的读取全部发生在 app ready 之后，此处注入仍先于它们。
// 无 GPU/无头环境（AI 驱动真机测试）显式 KNOWBASE_DISABLE_GPU=1 时禁用 GPU 加速，防渲染进程连带崩溃
// ⚠️ Linux 平台化（2026-10-19 实测）：这里的 appendSwitch('no-sandbox') 在 Linux 上**无效** ——
//    sandbox 在 JS 主脚本执行前就已定下来，设了照样 `FATAL:setuid_sandbox_host.cc` + core dump。
//    Linux 关沙箱只能走命令行 --no-sandbox 或 env ELECTRON_DISABLE_SANDBOX=1，
//    由 scripts/launch.js 按需注入（判据与恢复修法见 scripts/electron-bin.js）。
if (process.env.KNOWBASE_DISABLE_GPU === '1') {
  app.commandLine.appendSwitch('disable-gpu')
  app.commandLine.appendSwitch('no-sandbox')
}

// ===== 磁盘缓存上限（2026-10-28）=====
// Chromium 的 HTTP 缓存默认无上限：实测正式版 `%APPDATA%/knowbase/Cache` 涨到 289MB
// （网络剪藏图片 / 书市封面 / 更新包分片）。这里钉 128MB，超限由 Chromium 自行淘汰，
// 不影响功能，只是少占盘。必须在 app ready 之前设置。
app.commandLine.appendSwitch('disk-cache-size', String(128 * 1024 * 1024))

// ===== 原生内存取证开关（v3.16.1 F-1）=====
// 默认关闭：`--enable-heap-profiling=native` 会给每次原生分配加采样钩子，开销与运行形态都会变，
// 不适合常驻。需要复现「AI 教学长回合把渲染进程原生堆撑爆」时显式带上
// `KNOWBASE_NATIVE_HEAP_PROFILE=1` 启动，再用 DevTools Memory → Native memory 取样。
if (process.env.KNOWBASE_NATIVE_HEAP_PROFILE === '1') {
  app.commandLine.appendSwitch('enable-heap-profiling', 'native')
  console.log('[Memory] native heap profiling enabled (KNOWBASE_NATIVE_HEAP_PROFILE=1)')
}

// ===== Linux 显示后端守卫（2026-10-19）=====
// 本项目只支持 X11 / XWayland。原生 Wayland 下这两块直接失效（本机实测）：
//   · 窗口定位 —— dayPanelWindow 的贴顶停靠 / 桌面小组件、自绘边缘拖拽恢复走的都是 setBounds；
//   · globalShortcut —— register() 返回 false（密码快速填充、日程小窗三组热键全废），
//     且 screen.workArea 不带 GNOME 顶栏 strut（顶部停靠会藏到顶栏底下）。
// ★ 本开关**不能**在这里 appendSwitch 钉死：实测 appendSwitch('ozone-platform', …) 对该开关无效
//   （臭氧平台在 JS 主脚本执行前就已选定），只有 env ELECTRON_OZONE_PLATFORM_HINT 与命令行
//   --ozone-platform 有效 —— 由 scripts/launch.js 负责钉 x11。
//   这里只做**可观测性**：后端不是 x11 就明确告警一次，免得将来 Electron 升级改默认值后，
//   变成「窗口位置不对、热键没反应」的悬案（对照：HINT=auto 在 Wayland 会话下会主动选中 Wayland）。
if (process.platform === 'linux') {
  const ozone = app.commandLine.getSwitchValue('ozone-platform')
  if (ozone && ozone !== 'x11') {
    console.warn(
      `[platform] Linux 显示后端 = '${ozone}'（非 x11）。原生 Wayland 下窗口定位与全局热键不会工作；` +
      '请用 ELECTRON_OZONE_PLATFORM_HINT=x11 或 --ozone-platform=x11 启动。',
    )
  }
}

// ===== Linux 桌面标识（2026-10-20 修）=====
// 不要为了坞里显示 Phrontis 去改 app.name：Electron 在 Linux 上把 safeStorage 的钥匙串条目
// 也存在 app.getName() 名下（实测 knowbase 与 Phrontis 互相解不开对方的密文）——
// 改名会让存量 API Key / 密码本全部「无法解密」。正确做法是让 .desktop 的
// StartupWMClass 去匹配窗口实际 WM_CLASS（package.json name = knowbase，故写 knowbase），
// 匹配成功后 GNOME 显示的是 .desktop 的 Name=Phrontis 与 Icon=phrontis。
import { join, basename, resolve, sep, extname } from 'path'
import { readFileSync, writeFileSync, existsSync, createReadStream, cpSync, mkdirSync, statSync, readdirSync, appendFileSync, renameSync, unlinkSync } from 'fs'
import { Readable } from 'stream'
import { assertSecretBoxRoundTrip, registerSecretBoxHandlers, secretStorageBackend } from '../lib/secretBox'
import {
  startRendererMemoryProbe, formatMemorySample, formatMetricsSnapshot,
  type RendererMemoryProbe,
} from '../lib/rendererMemoryProbe'
import { registerPomodoroBroadcast } from './pomodoroState'
import { initDesktopBridge } from '../lib/desktopBridge'
import { registerEntryHandlers } from '../database/repositories/entryRepo'
import { registerTagHandlers } from '../database/repositories/tagRepo'
import { registerScheduleHandlers } from '../database/repositories/scheduleRepo'
import { registerIntelHandlers } from '../database/repositories/intelRepo'
import { startIntelScheduler, stopIntelScheduler } from '../lib/intel/scheduler'
import { registerKnowledgeHandlers } from '../database/repositories/knowledgeRepo'
import { registerExportHandlers } from '../database/repositories/exportRepo'
import { registerRecycleBinHandlers } from '../database/repositories/recycleBinRepo'
import { registerImportHandlers } from '../database/repositories/importRepo'
import { registerUserHandlers } from '../database/repositories/userRepo'
import { registerToolboxHandlers } from '../database/repositories/toolboxRepo'
import { registerPasswordHandlers } from '../database/repositories/passwordRepo'
import { registerMomentsHandlers } from '../database/repositories/momentsRepo'
import { registerAttachmentHandlers, getAttachmentFilePath } from '../database/repositories/attachmentRepo'
import { registerVaultBackupHandlers } from '../database/repositories/vaultBackupRepo'
import { registerRepoConfigHandlers } from '../database/repositories/repoConfigRepo'
import { registerCheckinHandlers } from '../database/repositories/checkinRepo'
import { registerPageStoreHandlers } from '../database/repositories/pageStoreRepo'
import { registerShareCardHandlers } from '../database/repositories/shareCardRepo'
import { registerBookmarkHandlers } from '../database/repositories/bookmarkRepo'
import { registerPetHandlers } from '../database/repositories/petRepo'
import { registerAccountingHandlers } from '../database/repositories/accountingRepo'
import { registerVocabHandlers } from '../database/repositories/vocabRepo'
import { registerSuperviseHandlers } from '../database/repositories/superviseRepo'
import { registerSummaryHandlers } from '../database/repositories/summaryRepo'
import { registerBlogTemplateHandlers } from '../database/repositories/blogTemplateRepo'
import { registerBlogSummaryHandlers } from '../database/repositories/blogSummaryRepo'
import { registerQuizHandlers } from '../database/repositories/quizRepo'
import { registerPdfReaderHandlers } from '../database/repositories/pdfReaderRepo'
import { registerReaderStateHandlers } from '../database/repositories/readerStateRepo'
import { registerDashboardHandlers } from '../database/repositories/dashboardRepo'
import { registerUsageHandlers } from '../database/repositories/usageRepo'
import { registerExcerptHandlers } from '../database/repositories/excerptRepo'
import { registerWebPaneHandlers } from '../database/repositories/webPaneRepo'
import { disposeAllWebPanes } from '../lib/webPaneView'
import { registerBookMarketHandlers } from '../database/repositories/bookMarketRepo'
import { startSuperviseScheduler, stopSuperviseScheduler, enqueueExternalPush } from '../lib/pushService'
import { initScheduleReminders } from '../lib/scheduleReminder'
import { initPasswordFiller, destroyPasswordFiller } from './passwordFiller'
import { initDayPanel, disposeDayPanel, isPopoutOpen, dayPanelShortcutState } from './dayPanelWindow'
import { registerWindowBus, broadcastDataChanged, broadcast, BROADCAST_CHANNEL } from './windowBus'
import { noteFocus, noteSuspended, flushAppUsageNow, startAppUsageCollector } from 'phrontis-core/appUsageStore'
import { registerDevtoolsHandlers } from './devtools'
import { registerUpdateHandlers } from '../lib/updateService'
import { registerReleaseNotesHandlers } from '../lib/releaseNotes'
import { registerPluginHandlers, getPluginsRoot } from '../lib/pluginRegistry'
import { registerAiToolHandlers } from '../lib/aiTools'
import { registerKbVisualProtocol } from '../lib/kbVisualProtocol'
import { registerBuiltinTools } from '../lib/builtinTools'
import { registerMcpHandlers, restoreMcpConnections } from '../lib/mcpService'
import { registerSkillHandlers } from '../lib/skillService'
import { registerLlmHandlers } from '../lib/llmService'
import { registerModelCatalogHandlers } from '../lib/modelCatalogStore'
import { registerAgentHandlers } from '../lib/agentService'
import { registerAgentCompressHandlers } from '../lib/agentCompress'
import { registerInlineSuggestHandlers } from '../lib/aiAssistant/inlineSuggest'
import { registerSemanticIndexHandlers } from '../lib/semanticIndex'
import { registerKnowledgeSearchHandlers } from '../lib/knowledgeSearch'
import { registerAiTeachingFolderHandlers, migrateRootDir as migrateAiTeachRootDir, rootDirName as aiTeachRootDirName } from '../lib/aiTeachingFolders'
import { registerAssistantConstraintsHandlers } from '../lib/assistantConstraints'
import { registerAssistantCommandsHandlers } from '../lib/assistantCommands'
import { registerAssistantHooksHandlers } from '../lib/assistantHooks'
import { registerAiTeachingWorkspaceHandlers } from '../lib/aiTeachingWorkspaces'
import { registerAiTeachingSourceHandlers } from '../lib/aiTeachingSources'
import { registerAiTeachingSourceRegistryHandlers } from '../lib/aiTeachingSourceRegistry'
import { registerAiTeachingProfileHandlers } from '../lib/aiTeachingProfile'
import { registerAiTeachingCourseHandlers } from '../lib/aiTeachingCourse'
import { registerAiTeachingCourseEndHandlers } from '../lib/aiTeachingCourseEnd'
import { registerAiTeachingFavoriteHandlers } from '../lib/aiTeachingFavorites'
import { registerTranslateHandlers } from '../lib/translateService'
import { registerPdfHandlers } from '../lib/pdfService'
import { registerDocsReadHandlers } from '../lib/docsIpc'
import { registerLanShareHandlers } from '../lib/lanShare'
import { registerCompanionHandlers, companionAutoStartIfConfigured } from '../lib/phoneCompanion'
import { registerTerminalHandlers } from '../database/repositories/terminalRepo'
import { killAllAiJobs } from '../lib/terminalService'
import { applyBookMarketProxy, initBookMarketProxy } from '../lib/bookMarket/netSession'
import { registerClipperHandlers, startClipperServer, stopClipperServer } from '../lib/clipperServer'
import { registerWorkspaceHandlers, trashAllRegisteredVaults, clearVaultRegistry } from '../lib/workspaceManager'
import { closeVaultWatcher } from '../lib/fsWatcher'
import { pushAppNotice, registerAppNoticeHandlers } from '../lib/appNotice'
import { registerNoteLoadDiagHandlers } from '../lib/noteLoadDiag'
import { parseReaderFileArgs } from '../lib/readerArgs'
import { flushReaderExternalStateNow } from '../lib/readerExternalState'
import { flushAllReaders, hasOpenReaderWindows, openReaderWindow, registerReaderHandlers } from './readerWindow'
import { disposeSettingsWindow, openSettingsWindow, validateSettingsOpenDetail } from './settingsWindow'
import { disposeAllReaderSessions } from '../lib/readerSession'
import { checkXdgTrash, detectStatusNotifierHost, statusNotifierHostCached } from '../lib/linuxDesktop'
import { readClipboardFilePaths } from '../lib/clipboardFiles'
import { registerVaultArchiveHandlers } from '../lib/vaultArchive'
import { getCurrentVault, setCurrentVault, getVaultAttachmentsRoot } from 'phrontis-core/kbStore/vaultContext'
import { setSystemExcludeRoots, getSystemExcludeRoots } from 'phrontis-core/kbStore/knowledgeIndex'
import { SETTINGS } from '../../src/lib/settings'
import { applyUiZoomTo, applyUiZoomToAll, getEffectiveUiZoom, registerUiMinSize, setUiZoom, setUiZoomBoostResolver } from './uiZoom'

// 附件自定义协议：attachment://{id}/ 与 attachment://{id}/?thumb=1
// 插件自定义协议：plugin://{id}/{file} — UI 插件的沙箱页面(配合 iframe sandbox 使用)
// AI教学示意图渲染协议：kbview://vault/<rel>.html — 工件栏沙箱 iframe 载体（不继承父文档 CSP，见 kbVisualProtocol.ts）
protocol.registerSchemesAsPrivileged([
  { scheme: 'attachment', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
  { scheme: 'plugin', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: 'kbview', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  // 背单词（v3.17.0）：qwerty-learner 静态构建产物。standard + secure 才有独立 origin，
  // 其 IndexedDB / localStorage 才能持久化（iframe 加 allow-same-origin，但仍是跨源，碰不到宿主）。
  { scheme: 'vocab', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
])

// ===== 数据隔离：开发版（npm run dev）使用独立 userData 目录 =====
// 已安装版用默认 %APPDATA%/knowbase；开发版用 %APPDATA%/knowbase (dev <目录名>)。
// 按检出目录名隔离 → 主仓库与各 git worktree 的 dev 实例数据互不影响、单实例锁互不冲突。
// 必须在任何模块读取 userData 路径之前执行（下方 settingsPath 是第一个消费者），
// 且在 requestSingleInstanceLock 之前。
// 首次运行时从正式版目录快照一份现有数据（跳过易锁死的缓存目录）；
// 想重新迁移：删除对应「knowbase (dev ...)」目录即可。设置 KNOWBASE_SHARED_DATA=1 可强制共用。
if (!app.isPackaged && process.env.KNOWBASE_SHARED_DATA !== '1') {
  const sharedDir = app.getPath('userData')
  const devDir = `${sharedDir} (dev ${basename(app.getAppPath())})`
  const marker = join(devDir, '.dev-migrated')
  if (!existsSync(marker)) {
    try {
      if (!existsSync(devDir)) mkdirSync(devDir, { recursive: true })
      cpSync(sharedDir, devDir, {
        recursive: true,
        filter: src => !/[\\/](Cache|Code Cache|GPUCache|DawnCache|DawnGraphiteCache|DawnWebGPUCache|Crashpad|crashpad|blob_storage|Session Storage)([\\/]|$)/i.test(src),
      })
      console.log('[DataIsolation] Copied data from shared dir to dev dir:', devDir)
    } catch (e) {
      console.warn('[DataIsolation] Failed to copy legacy data (file may be locked), dev dir will use the copied subset:', e)
    }
    try { writeFileSync(marker, new Date().toISOString()) } catch { /* ignore */ }
  }
  app.setPath('userData', devDir)
}

// phrontis-core 宿主注入（kbcore 抽取后）：数据层共享包需要 userData 目录
// （settings.json 的 currentVaultId / recentVaults 与 globalJsonStore 全局域都从这走）。
// ★ 必须在隔离 setPath 之后注入 —— 理由见文件顶部注释（2026-11-07 探针实测踩坑）。
configureCore({ userDataDir: app.getPath('userData'), appVersion: app.getVersion() })

// 阅读器 IPC 尽早注册（v3.66.0）：second-instance 可能在 whenReady 异步体跑完前就带着文件参数
// 创建阅读器窗口；如果等到 whenReady 末尾才注册，窗口一加载就会撞上「No handler registered」。
registerReaderHandlers()

// ===== 崩溃/异常留痕（黑匣子）：写入 userData/crash-log.txt，供事后定位 =====
// 轮转：超过 2MB 就把旧文件改名为 crash-log.txt.1（只留一代）。此前无轮转，
// 实测正式版累积到 137.6MB / 246 万行，白白占盘。
const CRASH_LOG_MAX_BYTES = 2 * 1024 * 1024
{
  const crashLog = () => {
    try { return join(app.getPath('userData'), 'crash-log.txt') } catch { return 'crash-log.txt' }
  }
  const rotateCrashLog = (file: string): void => {
    try {
      if (statSync(file).size < CRASH_LOG_MAX_BYTES) return
    } catch { return /* 文件不存在 = 不需要轮转 */ }
    try {
      const prev = `${file}.1`
      try { unlinkSync(prev) } catch { /* 上一代不存在 */ }
      renameSync(file, prev)
    } catch { /* 轮转失败就继续向原文件追加，留痕优先 */ }
  }
  const logCrash = (tag: string, detail: string): void => {
    try {
      const line = `\n[${new Date().toISOString()}] ${tag} v${app.getVersion()}\n${detail}\n`
      const file = crashLog()
      rotateCrashLog(file)
      appendFileSync(file, line)
    } catch { /* 留痕失败不影响主流程 */ }
  }
  process.on('uncaughtException', err => {
    logCrash('uncaughtException', err.stack ?? String(err))
    console.error('[crash] uncaughtException:', err)
  })
  process.on('unhandledRejection', reason => {
    const stack = (reason as Error)?.stack ?? String(reason)
    logCrash('unhandledRejection', stack)
    console.error('[crash] unhandledRejection:', reason)
  })
  app.on('child-process-gone', (_e, details) => {
    if (details.reason === 'clean-exit') return
    logCrash(`child-process-gone(${details.type})`, `reason=${details.reason} exitCode=${details.exitCode}`)
  })
  ;(globalThis as any).__kbLogRendererGone = (details: { reason: string; exitCode: number }): void => {
    if (details.reason === 'clean-exit') return
    logCrash('render-process-gone', `reason=${details.reason} exitCode=${details.exitCode}`)
  }
  // 供后续代码（内存采样 / 崩溃上下文）复用同一个轮转与落盘口径
  ;(globalThis as any).__kbLogCrashLine = logCrash
}

// ===== Settings memory cache =====
// 禁用 Electron 默认应用菜单：其 View 角色绑定了 Ctrl+R / Ctrl+Shift+R（强制刷新）
// / F11 等全局加速键，会在用户操作时整页重载回启动模块。应用自定义快捷键见各模块。
Menu.setApplicationMenu(null)
const settingsPath = join(app.getPath('userData'), 'settings.json')
let settingsCache: Record<string, unknown> = {}
let saveTimer: ReturnType<typeof setTimeout> | null = null

function loadSettingsFromDisk(): Record<string, unknown> {
  let raw: Record<string, unknown> = {}
  try { raw = existsSync(settingsPath) ? JSON.parse(readFileSync(settingsPath, 'utf-8')) : {} } catch { raw = {} }
  // 数据源默认值兜底已全部退役（R6 去库化收官：storageData/storageKnowledge/storageBlog
  // 三键随 sqlite 读源退役，知识库/博客/结构化模块恒 vault 文件，无读源分支残留）。
  // 仓库状态键唯一属主是 vaultContext（直写文件）：主进程缓存绝不能持有其快照，
  // 否则任何一次 flush（含退出前）都会把 currentVaultId/recentVaults 覆盖回启动时
  // 的旧值——用户表现为「切换仓库重启后被打回原仓库」。
  delete raw['currentVaultId']
  delete raw['recentVaults']
  return raw
}

function flushSettingsToDisk(): void {
  saveTimer = null
  try {
    // 合并写回：保留文件中 settingsCache 没有的键（如 kbStore 的 currentVaultId），
    // 避免整体覆盖把其它模块写入 settings.json 的字段抹掉
    const existing = existsSync(settingsPath) ? JSON.parse(readFileSync(settingsPath, 'utf-8')) : {}
    const merged = { ...existing, ...settingsCache }
    writeFileSync(settingsPath, JSON.stringify(merged, null, 2))
  } catch (err) { console.error('Failed to persist settings:', err) }
}

/**
 * AI教学产物根 = 软件生成区（P0-D，2026-11-16 用户拍板）：
 * 整棵从知识库索引排除 —— 笔记区只装个人知识，教学运行时文件（会话锚点 / CONSTRAINTS /
 * 教材 / 练习 / visuals …）只在 AI教学模块与文件树「软件文件」节里出现。
 *
 * 三处必须重灌（任一处漏 = 排除集与设置分叉）：
 *  ① 启动读完 settings（本函数在 whenReady 里紧跟 loadSettingsFromDisk 调用）；
 *  ② 设置里改「AI教学产物根目录」（含改名迁移后）；
 *  ③ 「清空所有数据」重置 settings 之后。
 * 排除集随产物根动态，所以只能从设置里取，不能写死目录名。
 */
function applyAiTeachIndexExclude(): void {
  const before = getSystemExcludeRoots().join('\n')
  setSystemExcludeRoots([aiTeachRootDirName((k) => settingsCache[k])])
  // 排除集真的变了（启动首灌 / 改名 / 重置）才广播 —— 笔记区索引内容随之变化，各面板要重读
  if (before !== getSystemExcludeRoots().join('\n')) broadcastDataChanged('knowledge')
}

// 允许打包后 file:// 环境下加载本地 module worker（pdf.js 阅读器需要）
app.commandLine.appendSwitch('allow-file-access-from-files')

// ★ 关闭 Windows「窗口遮挡」判定（2026-09-21 实测根因）：
//   窗口被别的窗口盖住时，Chromium 会把页面标记为 hidden，连带**冻结 requestAnimationFrame 与
//   IntersectionObserver**。而 pdf.js 3.11 的渲染步进正是 rAF 驱动的（display/api.js：
//   `useRequestAnimationFrame: !intentPrint` → `_scheduleNext()` 里走 window.requestAnimationFrame），
//   于是「被遮挡期间发起的那次渲染」永远不结束：画布一片空白、渲染池的 4 个并发槽被僵尸占满，
//   之后缩放/滚动触发的重渲全部排不进去 —— 用户看到的就是「中间页不显示 + 缩放不好用」，
//   且要等下一次滚动（新的一次 IO 投递）才可能自愈。
//   关掉该判定后，被遮挡期间 rAF/IO 照常投递，渲染能正常收尾，回到前台时页面已经画好。
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')

// 单实例锁 — 防止多窗口数据不同步（sql.js 内存数据库无跨进程共享能力）
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  // 已有实例在运行：本实例立即终止，不得执行任何后续初始化。
  // 注意不能用 app.quit()（异步，不阻断同步代码）：whenReady 回调仍会
  // 注册 232 个 IPC + createWindow()，导致窗口闪现后进程
  // 退出，表现为「关闭后再次启动窗口闪烁闪退」。app.exit() 直接终止，
  // 非主实例无任何资源可清理（数据库/窗口尚未创建），安全。
  app.exit(0)
}

let mainWindow: BrowserWindow | null = null
/** 主窗口是否曾经创建过（readerOnlyMode 判定：冷启动只开阅读器 = 从未建过主窗） */
let mainWindowEverCreated = false
/** 冷启动带文件参数：只开阅读器，不建主窗 / 托盘；最后一个阅读器销毁后退出 */
let readerOnlyMode = false
/** 主窗口事件挂接器：registerWindowHandlers 注册后可由后续 createWindow 复用（阅读器先启动的场景） */
let mainWindowEventBinder: (() => void) | null = null
/** 渲染进程原生内存采样（v3.16.1 F-1）：窗口级生命周期，见 lib/rendererMemoryProbe.ts */
let rendererMemProbe: RendererMemoryProbe | null = null

// ===== 渲染进程崩溃兜底（v3.16.1 F-1）=====
// 透明无边框窗口在渲染进程死掉后没有内容可画，只剩一个透明圆角框；此前只打日志，
// 用户从托盘 / 任务栏再唤起时看到的就是这个「死窗口」。这里做两级恢复：
//  · 首次崩溃：自动 reload 一次，尽量把界面救回来（当前未落库的回合会丢）；
//  · 60 秒内再次崩溃：不再自动 reload（防崩溃循环），弹原生对话框让用户选择重启 / 退出。
const RENDERER_CRASH_WINDOW_MS = 60_000
let lastRendererCrashAt = 0

function recoverCrashedRenderer(win: BrowserWindow, trigger: 'crash' | 'show'): void {
  if (win.isDestroyed()) return
  const now = Date.now()
  const repeated = now - lastRendererCrashAt < RENDERER_CRASH_WINDOW_MS
  lastRendererCrashAt = now
  if (trigger === 'crash' && !repeated) {
    // 后台崩溃时不要先 show() 死窗口：直接原地 reload，等用户下次唤起时已是好界面
    console.warn('[Window] renderer crashed → reload once')
    setTimeout(() => {
      if (!win.isDestroyed()) win.webContents.reload()
    }, 400)
    return
  }
  // 需要用户选择：先把窗口显示出来，否则原生对话框可能没有可见的父窗口
  if (!win.isVisible()) win.show()
  void dialog.showMessageBox(win, {
    type: 'error',
    title: 'Phrontis 界面已崩溃',
    message: repeated ? '界面连续崩溃，已停止自动重载。' : '界面已崩溃。',
    detail: '当前未保存的对话回合可能丢失；仓库里的笔记与结构化数据不受影响。可以重启界面，或退出后重新打开应用。',
    buttons: ['重启界面', '退出应用'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  }).then(({ response }) => {
    if (win.isDestroyed()) return
    if (response === 1) { isQuitting = true; app.quit(); return }
    lastRendererCrashAt = 0
    win.webContents.reload()
  }).catch(() => { /* 对话框失败不阻断；窗口仍可由用户手动关闭 */ })
}

// ===== 托盘常驻：主窗口 X = 隐藏，任务栏独立存活（用户决策 2026-08-31）=====
let isQuitting = false
let tray: Tray | null = null

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow()
    return
  }
  // 渲染进程已崩溃：直接把死窗口 show() 出来只会得到「透明窗框」（F-1）
  if (mainWindow.webContents.isCrashed()) {
    recoverCrashedRenderer(mainWindow, 'show')
    return
  }
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

// F-3（2026-09-26）：托盘与任务栏图标共用 appIcon.ts 唯一事实源（isPackaged 分叉候选 +
// 有限重试 + 内嵌真图标兜底）；打包态能从磁盘装载的前提是 package.json extraResources 带出 build/icon.png
import { loadAppIconSync, loadAppIconWithRetry } from '../lib/appIcon'

async function createTray(): Promise<void> {
  // Linux 平台化（阶段 1）：托盘图标能不能显示，取决于会话里有没有 StatusNotifierHost。
  // 没有宿主时**不建托盘** —— 建了也只是个看不见的图标，却会让「点 X 隐藏窗口」变成
  // 「应用消失且找不回来」（判据见 lib/linuxDesktop.ts 头注释；排障走 KNOWBASE_FORCE_TRAY=1）。
  if (process.platform === 'linux') {
    // 宿主由 GNOME Shell 扩展（ubuntu-appindicators）提供；登录后它可能比应用晚几秒出现
    // （实测：扩展重载期间启动应用 → 首次探测失败，托盘直接没了）。短重试，避免「这次登录刚好没托盘」。
    let host = await detectStatusNotifierHost()
    for (let attempt = 0; !host && attempt < 3; attempt++) {
      await new Promise((r) => setTimeout(r, 1200))
      host = await detectStatusNotifierHost()
    }
    if (!host) {
      console.warn('[Tray] 未检测到状态栏宿主（org.kde.StatusNotifierWatcher）→ 不创建托盘，关闭主窗口将直接退出应用')
      return
    }
  }
  try {
    const { img, source } = await loadAppIconWithRetry(4, 400, (m) => console.warn('[Tray]', m))
    let image = img
    if (process.platform === 'win32') image = image.resize({ width: 16, height: 16 })
    tray = new Tray(image)
    tray.setToolTip('Phrontis · 日程打卡')
    // 只留应用级动作：托盘是「应用还在运行」的指示 + 显示/退出。
    // 任务栏模式（自由漂浮/顶部停靠/桌面小组件）已整条删除（2026-10-20），顶栏联动由 GNOME 扩展承担。
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: '显示主窗口', click: showMainWindow },
      { type: 'separator' },
      { label: '退出 Phrontis', click: () => { isQuitting = true; app.quit() } },
    ]))
    tray.on('click', showMainWindow)
    console.log('[Tray] Tray created (icon source:', source + ')')
  } catch (e) {
    console.warn('[Tray] Failed to create (non-fatal):', e)
  }
}

function createWindow(): void {
  mainWindowEverCreated = true
  readerOnlyMode = false
  console.log('[Window] ELECTRON_RENDERER_URL =', process.env.ELECTRON_RENDERER_URL || '(empty)')
  // 透明窗口 + 渲染层自绘大圆角（用户决策 2026-09-05）：系统 DWM 圆角半径固定 ~8px 不可调，
  // 且与 acrylic 材质互斥；改为透明窗口后磨砂感由应用内分层半透明模拟，旧系统无兼容性差异
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    title: 'Phrontis',
    frame: false,                          // 无边框 → 自定义标题栏
    titleBarStyle: 'hidden',              // macOS 隐藏原生标题栏
    transparent: true,                     // 透明底 → 根容器 18px 自绘圆角（最大化时渲染层自动切直角）
    icon: loadAppIconSync().img,  // 任务栏按钮显式用应用图标（F-3：与托盘同一事实源；打包态 exe 自带图标仍是最终权威）
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,                         // preload 仅用 contextBridge/ipcRenderer/webUtils,完全兼容沙箱
      contextIsolation: true,
      nodeIntegration: false,
      // 全应用关闭拼写检查（v3.16.1 方案 B）：中文/英文混写的笔记与 AI 对话里，
      // Chromium 的红色波浪线只会制造噪声；窗口级开关覆盖全部输入框，新增窗口也必须同步。
      spellcheck: false
    }
  })

  // 缩放分层（2026-09-20 / v3.13.2 改口径）：界面缩放现在走 Chromium 页面缩放
  // （webContents.setZoomFactor，见 ./uiZoom），PDF 页面缩走阅读器内部 zoom —— 仍是两层，
  // 互不叠加。这里关掉的只是**捏合 / Ctrl+滚轮**那条视觉缩放通道（setVisualZoomLevelLimits），
  // 否则它会与设置里的缩放再叠一层。
  mainWindow.webContents.setVisualZoomLevelLimits(1, 1)
  // 页面缩放必须在 dom-ready 之后应用：加载前设值会被本次导航覆盖，且值会被取整（实测 1.5 → 1.25）
  registerUiMinSize(mainWindow, 900, 600)
  mainWindow.webContents.on('dom-ready', () => applyUiZoomTo(mainWindow))

  // 安全：主窗口自身永不导航(应用为单页,任何导航请求均为异常/注入行为)。
  // 例外：同 URL 的 reload——Electron 把 location.reload() 也当导航触发本事件，
  // 无差别 preventDefault 会静默吞掉它（P8 仓库切换整窗重载失效、UI 卡旧仓库的根因）。
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const win = mainWindow
    if (win && url === win.webContents.getURL()) return
    event.preventDefault()
  })

  console.log('[Boot] Phrontis main ready - net-v2 -', app.getVersion())

  // 开发模式：F12 切换 DevTools（默认菜单已禁用）
  mainWindow.webContents.on('before-input-event', (_event, input) => {
    if (!app.isPackaged && input.type === 'keyDown' && input.key === 'F12') {
      mainWindow?.webContents.toggleDevTools()
    }
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    // 一律不在应用内开新窗口;网页链接转交系统浏览器,其余(file:// 等)直接拒绝
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    // ★ B-19：该事件对**子帧**同样触发 —— 书籍内容帧（blob:）在「帧还没加载完就被拆掉/换掉」的
    //   时序上报 ERR_ABORTED(-3)，那是有意取消、不是窗口级故障。不判主帧就会把它按窗口错误报，
    //   每次进出书籍各来一条，混在真故障里增加排查噪声。
    if (!isMainFrame) return
    console.error('[Window] did-fail-load:', { errorCode, errorDescription, validatedURL })
  })
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    console.error('[Window] render-process-gone:', details)
    ;(globalThis as any).__kbLogRendererGone?.(details)
    // 正常退出 / 正在退出不算崩溃：不记录内存上下文，避免每次关窗都往 crash-log 里加噪声
    if (details.reason === 'clean-exit' || isQuitting) return
    // 原生内存取证（F-1）：进程已经没了，只能记录**崩溃前最后一次**采样与此刻的全进程 metrics。
    // peak 值尤其关键 —— 崩溃后 RSS 会立刻归零，但 peak 还留着「涨到过多大」。
    try {
      const last = rendererMemProbe?.latest()
      if (last) (globalThis as any).__kbLogCrashLine?.('renderer-mem-last', formatMemorySample(last))
      ;(globalThis as any).__kbLogCrashLine?.('app-metrics-at-crash', formatMetricsSnapshot(app.getAppMetrics()))
    } catch { /* 取证失败不影响恢复流程 */ }
    const win = mainWindow
    if (win && !win.isDestroyed()) recoverCrashedRenderer(win, 'crash')
  })
  // ★ B-19：渲染层 error 级消息**按「来源+消息体」去重限流**再转发。
  //   一次「退出书籍回书架」实测在 1.45s 内向这里投递 266 条**同一条** RO 环告警；
  //   无条件转发会把 `npm run dev` 的终端整屏刷掉，真报错被淹没（也正是这批刷屏把 devbridge
  //   500 条日志环挤爆、吃掉了同段的其它证据）。同一条消息每个窗口只放行一次，
  //   被压掉的条数在下次放行时标出来 —— **不整条静音**（别的模块可能真出问题）。
  const rendererLogSeen = new Map<string, { at: number; suppressed: number }>()
  const RENDERER_LOG_WINDOW_MS = 1000
  mainWindow.webContents.on('console-message', (_event, level, message, line, sourceId) => {
    if (level < 2) return
    const now = Date.now()
    const key = `${sourceId}:${message}`
    const prev = rendererLogSeen.get(key)
    if (prev && now - prev.at < RENDERER_LOG_WINDOW_MS) {
      prev.suppressed += 1
      return
    }
    const suppressed = prev?.suppressed ?? 0
    rendererLogSeen.set(key, { at: now, suppressed: 0 })
    // 窗口外且久未出现的键及时回收，防长期挂机无界增长
    if (rendererLogSeen.size > 200) {
      for (const [k, v] of rendererLogSeen) {
        if (now - v.at > 10_000) rendererLogSeen.delete(k)
      }
    }
    console.error('[Renderer]', message, `(${sourceId}:${line})`, suppressed > 0 ? `[+${suppressed} 条同类已折叠]` : '')
  })

  // 加载页面
  if (process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  // 渲染进程原生内存采样（F-1）：每 30 秒写 userData/renderer-mem.log，
  // 崩溃时由上面的 render-process-gone 读「最后一次样本」一并写进 crash-log。
  // 隐藏到托盘后仍继续（用户报告的场景正是应用在后台）。
  rendererMemProbe?.stop()
  rendererMemProbe = startRendererMemoryProbe(mainWindow)

  mainWindow.on('closed', () => {
    rendererMemProbe?.stop()
    rendererMemProbe = null
    mainWindow = null
    // 主窗口真正关闭（托盘「退出」路径）→ 销毁任务栏窗口，让退出流程收尾
    disposeDayPanel()
    // 设置窗口依附主窗口存在：主窗没了还留着它 = 孤儿窗口（无宿主可回，主题/数据也不再有人改）
    disposeSettingsWindow()
  })

  // 托盘常驻：点 X = 隐藏到托盘（任务栏独立存活），不退出应用；真正退出走托盘菜单
  mainWindow.on('close', (e) => {
    if (isQuitting) return
    // Linux 平台化（阶段 1，已拍板决策 #3）：隐藏窗口的前提是**托盘真的能用** ——
    // 没有托盘（无状态栏宿主，或图标装载失败）时藏窗口 = 应用消失且无法唤回，
    // 故此时不劫持 close，直接走真退出。Windows / macOS 行为保持不变。
    if (process.platform === 'linux' && !(tray && statusNotifierHostCached())) return
    e.preventDefault()
    mainWindow?.hide()
  })

  // 阅读器先启动（readerOnlyMode）后用户再从托盘/二次启动打开主窗口时，
  // registerWindowHandlers 已经注册完毕；这里补挂窗口事件，避免「后建主窗收不到最大化/全屏态」。
  mainWindowEventBinder?.()
}

// ===== 窗口控制 + 缩放 + 设置 IPC =====
// 最大化态兜底（真机验证 · UI 优化条目1 的根因）：
// Windows 上 frame:false + transparent:true 的窗口调用 maximize() 后，bounds 已铺满工作区，
// 但 isMaximized() 仍返回 false 且不触发 'maximize' 事件 → 渲染层收不到窗口态变化，
// 自绘圆角与卡片留白都不会切换，表现为「最大化后四个角填不满」。故这里以
// 「bounds 覆盖工作区」的几何判定兜底，任何尺寸/位置变化后都主动同步一次给渲染层。
function coversWorkArea(win: BrowserWindow): boolean {
  if (win.isDestroyed() || win.isMinimized()) return false
  const b = win.getBounds()
  const wa = screen.getDisplayMatching(b).workArea
  return b.x <= wa.x + 2 && b.y <= wa.y + 2 && b.width >= wa.width - 2 && b.height >= wa.height - 2
}
function isWinMaximized(win?: BrowserWindow | null): boolean {
  if (!win || win.isDestroyed()) return false
  // Linux（2026-10-25）：maximize 由 WM 真接管，isMaximized() 可靠；「覆盖工作区」几何兜底
  // 只治 Windows 透明无边框窗口的 isMaximized 失真，Linux 保留反而把「拖大的普通窗口」
  // 误判成最大化 —— 点最大化按钮变成还原、侧栏开合被跳过、边缘热区挂到普通窗口上。
  if (process.platform === 'linux') return win.isMaximized()
  return win.isMaximized() || coversWorkArea(win)
}

/** 阅读器窗口最大化前的 bounds（透明无边框窗口的 isMaximized 可能失真，用几何兜底 + 记录恢复位置） */
const readerPreMaxBounds = new WeakMap<BrowserWindow, Electron.Rectangle>()

/**
 * 窗口控制 IPC 的目标窗口：一律按发送方取（v3.66.0 阅读器窗口接入）。
 * fallback mainWindow：极早期/异常情况下拿不到 sender 窗口时保持旧行为（主窗口控制不回归）。
 */
function winForEvent(e: Electron.IpcMainInvokeEvent | Electron.IpcMainEvent): BrowserWindow | null {
  const win = BrowserWindow.fromWebContents(e.sender)
  return win && !win.isDestroyed() ? win : mainWindow
}
function registerWindowHandlers(): void {
  let lastMaxSent: boolean | null = null
  let preMaxBounds: Electron.Rectangle | null = null

  /**
   * 窗口态同步（UI 优化条目1 · 2026-10-20 真机回归修复）。
   *
   * 透明无边框窗口的 maximize/unmaximize 是**异步落定**的：调用返回时
   * win.isMaximized() / getBounds() 仍可能是切换前的值（Windows 上 'maximize'
   * 事件还可能根本不触发，见上方 407-410 行）。旧实现只在动作后立刻 sync 一次，
   * 于是最大化读到 false、还原读到 true，再由 lastMaxSent 去重锁死 —— 渲染层
   * 的 winMax 正好反了：最大化仍有 6px 留白，还原反而贴边。
   *
   * 现在改为「乐观发目标态 + 延时轮询校正」：
   * - 动作路径先按意图发一次（按钮即时响应）；
   * - 之后 50ms 轮询，连续两次观测一致才发，避开动画中间态；
   * - 有明确目标态时，等目标态出现再发，超时（1.2s）以真实状态兜底；
   * - 事件路径只登记轮询，不再同步读（同步读必然读到旧状态）。
   */
  let maxSyncTimer: ReturnType<typeof setInterval> | null = null
  let maxSyncUntil = 0
  let maxExpected: boolean | null = null
  let maxExpectedUntil = 0
  let maxLastObserved: boolean | null = null
  let maxStableTicks = 0

  // 边缘拖拽收尾巩固帧的代际守卫（Linux）：任何新的窗口几何写入（新拖拽 / 最大化 / 全屏 / 侧栏动画）
  // 都递增代数，让未落地的巩固 setTimeout 失效 —— 否则 120ms 后它会把已经变化的窗口拉回旧目标
  let edgeFinalizeGen = 0
  const bumpEdgeFinalize = (): void => { edgeFinalizeGen++ }

  const sendMaxState = (maxed: boolean): void => {
    const win = mainWindow
    if (!win || win.isDestroyed() || win.webContents.isDestroyed()) return
    if (maxed === lastMaxSent) return
    lastMaxSent = maxed
    console.log(`[Window] maxState -> ${maxed}`)
    win.webContents.send('window:maximizeChange', maxed)
    // ⚠️ 这里**不要**算缩放：maximize 路径是先乐观调用本函数（此刻 WM 的 isMaximized / bounds
    // 还是旧值，实测读到 false → 缩放停在基础档；反向还原时反之把最大化档留在了窗口态）。
    // 缩放一律由 scheduleZoomSync 在几何落定后重算 —— 见下方 resize/move 监听。
  }

  /**
   * 页面缩放重算（v3.13.2）：窗口几何落定后 120ms 再算一次有效缩放。
   *
   * 为什么不直接读 isMaximized()：本机 X11 下「铺满工作区」的窗口可能并不处于 WM 最大化态
   * （实测 bounds = 1920×1048、isMaximized() = false），只看 WM 标志会漏掉用户真正看到的
   * 「最大化」。所以判定 = isMaximized ∪ isFullScreen ∪ coversWorkArea，且等几何稳定后再算 ——
   * maximize/unmaximize 的瞬间 bounds 还是旧值。
   */
  let zoomSyncTimer: ReturnType<typeof setTimeout> | null = null
  const scheduleZoomSync = (): void => {
    if (zoomSyncTimer) clearTimeout(zoomSyncTimer)
    zoomSyncTimer = setTimeout(() => {
      zoomSyncTimer = null
      const w = mainWindow
      if (!w || w.isDestroyed() || w.webContents.isLoading()) return
      applyUiZoomTo(w)
    }, 120)
  }

  const syncMaxState = (): void => {
    const win = mainWindow
    if (!win || win.isDestroyed()) return
    sendMaxState(isWinMaximized(win))
  }

  const stopMaxSync = (): void => {
    if (maxSyncTimer) {
      clearInterval(maxSyncTimer)
      maxSyncTimer = null
    }
    maxSyncUntil = 0
    maxExpected = null
    maxExpectedUntil = 0
    maxLastObserved = null
    maxStableTicks = 0
  }

  /** expected 仅在「由本应用发起的最大化/还原/全屏退出」时传入；外部 OS 动作传 undefined。 */
  const scheduleMaxSync = (expected?: boolean, windowMs = 1200): void => {
    const win = mainWindow
    if (!win || win.isDestroyed()) return
    const now = Date.now()
    maxSyncUntil = Math.max(maxSyncUntil, now + windowMs)
    if (expected !== undefined) {
      maxExpected = expected
      maxExpectedUntil = now + windowMs
    }
    if (maxSyncTimer) return
    maxLastObserved = null
    maxStableTicks = 0
    maxSyncTimer = setInterval(() => {
      const w = mainWindow
      if (!w || w.isDestroyed()) {
        stopMaxSync()
        return
      }
      const observed = isWinMaximized(w)
      if (observed === maxLastObserved) maxStableTicks += 1
      else {
        maxLastObserved = observed
        maxStableTicks = 1
      }

      const waitingForExpected = maxExpected !== null && Date.now() < maxExpectedUntil
      if (maxStableTicks >= 2 && (!waitingForExpected || observed === maxExpected)) {
        sendMaxState(observed)
        if (observed === maxExpected) {
          maxExpected = null
          maxExpectedUntil = 0
        }
      }

      if (Date.now() >= maxSyncUntil) {
        // 超时兜底：目标态始终没出现（动作被系统拒绝/窗口被外部接管）→ 以真实状态收口
        if (maxExpected !== null) sendMaxState(observed)
        stopMaxSync()
      }
    }, 50)
  }

  ipcMain.handle('window:minimize', (e) => {
    winForEvent(e)?.minimize()
    // WeChat 模式下小窗要么内嵌在主窗口、要么是独立顶层窗口；最小化主窗口时：
    //   - 内嵌态：随主窗口最小化（同一 BrowserWindow）
    //   - 独立态：保持可见（用户可能想让小窗单独常驻），不联动
  })
  ipcMain.handle('window:maximize', (e) => {
    const win = winForEvent(e)
    if (!win || win.isDestroyed()) return
    bumpEdgeFinalize()
    // 阅读器窗口：简单 toggle（无侧栏/边缘拖拽/缩放联动）；乐观发一次目标态，
    // Windows 透明无边框窗口的 'maximize' 事件可能不触发（与主窗口同因）。
    if (win !== mainWindow) {
      const nextMax = !isWinMaximized(win)
      if (nextMax) {
        readerPreMaxBounds.set(win, win.getBounds())
        win.maximize()
      } else {
        if (win.isMaximized()) win.unmaximize()
        else {
          const prev = readerPreMaxBounds.get(win)
          if (prev) win.setBounds(prev)
        }
        readerPreMaxBounds.delete(win)
      }
      if (!win.isDestroyed()) win.webContents.send('window:maximizeChange', nextMax)
      return
    }
    // 防御：若边缘跟随循环仍在跑（mouseup 丢失、窗口外松手等），强停后再切最大化，
    // 否则 maximize() 与循环每帧互写 → 恶性闪烁
    stopEdgeDrag()
    const nextMax = !isWinMaximized(win)
    console.log(`[Window] maxToggle nextMax=${nextMax} isMaximized=${win.isMaximized()} bounds=${JSON.stringify(win.getBounds())}`)
    if (!nextMax) {
      // 未进最大化态的透明无边框窗口，unmaximize()/restore() 都可能无效 → 回落到记录的原始 bounds
      if (win.isMaximized()) win.unmaximize()
      else if (preMaxBounds) win.setBounds(preMaxBounds)
      else win.restore()
    } else {
      preMaxBounds = win.getBounds()
      win.maximize()
    }
    // 乐观态让渲染层立刻开始 300ms 过渡；真实状态由 scheduleMaxSync 在落定后校正
    sendMaxState(nextMax)
    scheduleMaxSync(nextMax)
    // 缩放等几何落定后再算（乐观 sendMaxState 此刻读到的 bounds / isMaximized 还是旧值）
    scheduleZoomSync()
  })
  ipcMain.handle('window:close', (e) => winForEvent(e)?.close())
  ipcMain.handle('window:isMaximized', (e) => isWinMaximized(winForEvent(e)))

  // OS 级全屏（禅模式 Z2+）：覆盖系统任务栏，比最大化更彻底的沉浸。
  // 进入前记录窗口状态，退出时还原（最大化态 → 重新最大化，普通态 → 还原 bounds）
  let preFsMaximized = false
  let preFsBounds: Electron.Rectangle | null = null
  ipcMain.handle('window:set-fullscreen', (e, flag: boolean) => {
    const win = winForEvent(e)
    if (!win || win.isDestroyed()) return
    bumpEdgeFinalize()
    if (win !== mainWindow) {
      win.setFullScreen(!!flag)
      return
    }
    stopEdgeDrag()
    if (flag && !win.isFullScreen()) {
      // 用 isWinMaximized 而不是裸 isMaximized：透明无边框窗口的贴满态可能不进 OS 最大化
      preFsMaximized = isWinMaximized(win)
      preFsBounds = preFsMaximized ? null : win.getBounds()
      win.setFullScreen(true)
    } else if (!flag && win.isFullScreen()) {
      win.setFullScreen(false)
      if (preFsMaximized) {
        if (!win.isMaximized()) win.maximize()
      } else if (preFsBounds) {
        win.setBounds(preFsBounds)
      }
      preFsBounds = null
      // 退出全屏会切回「最大化」或「还原」—— 同样等落定后再报，避免读成全屏中间态
      sendMaxState(preFsMaximized)
      scheduleMaxSync(preFsMaximized)
    }
  })

  // 抽屉式日程面板：renderer 发送「面板期望宽度」（0 = 收回）。增量协议（2026-09-08 重写）——
  // 打开/拖拽 = 当前窗口宽 + (期望宽 − 上次期望宽)，收回 = 当前窗口宽 − 上次期望宽。
  // 旧「打开时刻基准锚点」的绝对值协议在用户展开态手动放大/缩小窗口后锚点过期：
  // 收起回跳旧基准宽（窗口骤缩，用户实锤），拖拽也会把放大后的窗口拉回旧基准+面板宽。
  // 增量语义下任意窗口尺寸变化后开合都正确；重复/乱序/HMR 重发的同值消息 delta=0 不漂移。
  // 最大化/全屏时窗口由系统管理，自动跳过；右缘越界则整体左移夹回工作区。
  // animate = true 时窗口宽度缓动过渡（开合平滑展开/收回），拖拽调宽传 false 即时跟随。
  let lastDrawerWidth = 0 // 最近一次上报的面板期望宽（>0 = 抽屉开；收回 settle 后清零）
  let drawerAnimTimer: ReturnType<typeof setInterval> | null = null
  const stopDrawerAnim = () => {
    if (drawerAnimTimer) { clearInterval(drawerAnimTimer); drawerAnimTimer = null }
  }
  /** 窗口 bounds 缓动过渡（easeOutCubic，约 200ms）；新请求到来或异常时中断，latest-wins */
  const animateWindowTo = (win: Electron.BrowserWindow, target: Electron.Rectangle, onSettle?: () => void) => {
    stopDrawerAnim()
    const start = win.getBounds()
    const t0 = performance.now()
    const duration = 200
    drawerAnimTimer = setInterval(() => {
      if (win.isDestroyed()) { stopDrawerAnim(); return }
      if (win.isMaximized() || win.isFullScreen()) { stopDrawerAnim(); onSettle?.(); return }
      const p = Math.min(1, (performance.now() - t0) / duration)
      const e = 1 - Math.pow(1 - p, 3)
      const w = Math.round(start.width + (target.width - start.width) * e)
      const x = Math.round(start.x + (target.x - start.x) * e)
      if (p >= 1) {
        stopDrawerAnim()
        win.setBounds({ x: target.x, y: target.y, width: target.width, height: target.height })
        onSettle?.()
        return
      }
      win.setBounds({ x, y: start.y, width: w, height: start.height })
    }, 16)
  }
  ipcMain.handle('window:resizeForSidebar', (e, width: number, animate = false) => {
    const win = winForEvent(e)
    // 抽屉式日程面板只在主窗口存在；阅读器窗口调用 = no-op
    if (!win || win !== mainWindow || win.isDestroyed() || typeof width !== 'number' || !Number.isFinite(width)) {
      return { applied: false }
    }
    bumpEdgeFinalize()
    stopEdgeDrag()
    // 贴满/最大化（isWinMaximized = OS maximize ∪ 覆盖工作区——无边框窗口 isMaximized() 不可靠）
    // 时窗口由用户管理，侧栏开合不改窗口尺寸。2026-09-08 实锤：裸 isMaximized() 漏判贴满态，
    // 最大化收侧栏把窗口一起缩了。
    if (isWinMaximized(win) || win.isFullScreen()) return { applied: false, reason: 'maximized' }
    stopDrawerAnim()
    const b = win.getBounds()
    const { workArea } = screen.getDisplayMatching(b)
    const req = Math.max(0, Math.round(width))
    // 面板宽度由渲染层按 **CSS px** 报上来，窗口 bounds 是 **DIP** —— 页面缩放后两者差一个 zoom，
    // 不折算的话 130% 时「开侧栏把窗口撑宽」会撑少 23%、最小宽度判定也会提前挡住。
    const zoom = getEffectiveUiZoom(win)
    const minWinW = Math.round(900 * zoom)

    // 收回：当前窗口宽 − 上次面板宽（增量语义，见上；动画进行中忽略重复请求防目标漂移）
    if (req <= 0) {
      if (lastDrawerWidth === 0) return { applied: false }
      const w = Math.max(minWinW, Math.min(workArea.width, b.width - Math.round(lastDrawerWidth * zoom)))
      if (w === b.width) {
        lastDrawerWidth = 0
        return { applied: false }
      }
      const target = { ...b, width: w }
      if (animate) animateWindowTo(win, target, () => { lastDrawerWidth = 0 })
      else { win.setBounds(target); lastDrawerWidth = 0 }
      return { applied: true, width: w }
    }

    // 开合缓动进行中忽略重复请求（否则中间态 bounds 参与计算会漂移目标）
    if (drawerAnimTimer) return { applied: false, reason: 'animating' }

    // 打开/拖拽：当前窗口宽 + 宽度增量。首次打开 lastDrawerWidth=0 → delta=期望宽（整体外扩）；
    // 拖拽每帧 delta=与上帧差（跟手）；用户手动改窗后 delta 基于实时 bounds 永远正确。
    // 右缘越界则整体左移夹回工作区防膨胀。
    const delta = Math.round((req - lastDrawerWidth) * zoom)
    const w = Math.max(minWinW, Math.min(workArea.width, b.width + delta))
    lastDrawerWidth = req
    let x = b.x
    if (w > b.width && x + w > workArea.x + workArea.width) {
      x = Math.max(workArea.x, workArea.x + workArea.width - w)
    }
    const target = { x, y: b.y, width: w, height: b.height }
    if (target.width === b.width && target.x === b.x) return { applied: true, width: w }
    if (animate) animateWindowTo(win, target)
    else win.setBounds(target)
    return { applied: true, width: w }
  })

  // UI 优化条目1.7：最大化后边缘拖拽 → 恢复窗口 + 对边固定 + 被拖边贴随鼠标（Edge 式 v2）。
  // 无埋窗口在最大化态由 OS 接管，原生 resize 热区不响应——渲染层在四边/四角渲染透明热区，
  // mousedown 经此 IPC 交主进程接管：unmaximize → 按恢复几何（preMaxBounds）锚定对边 →
  // 轮询光标实时 setBounds（v2 贴鼠标）。edge='move' 为顶栏拖拽恢复模式（比例映射 + 跟随移动）。
  let edgeDrag: { edge: string; anchor: Electron.Rectangle; p0: Electron.Point; timer: ReturnType<typeof setInterval> | null; lastRect: Electron.Rectangle | null } | null = null
  // 设计最小尺寸（CSS px）；实际 clamp 用的 DIP 值要乘当前页面缩放（见 edgeRectFromCursor）
  const MINW = 900, MINH = 600
  const stopEdgeDrag = (): void => {
    if (edgeDrag?.timer) clearInterval(edgeDrag.timer)
    edgeDrag = null
  }
  /** 恢复几何基准：进最大化前的 bounds；无记录（异常路径）时按工作区 70% 居中兜底 */
  const edgeRestoreRef = (cur: Electron.Rectangle): Electron.Rectangle => {
    if (preMaxBounds) return preMaxBounds
    const { workArea: wa } = screen.getDisplayMatching(cur)
    return {
      x: Math.round(wa.x + wa.width * 0.15), y: Math.round(wa.y + wa.height * 0.12),
      width: Math.round(wa.width * 0.7), height: Math.round(wa.height * 0.7),
    }
  }
  /** 按拖拽边与光标求矩形：对边固定自锚定基准，被拖边贴光标，min clamp 朝拖拽方向撑 */
  const edgeRectFromCursor = (edge: string, ref: Electron.Rectangle, c: Electron.Point): Electron.Rectangle => {
    const dragTop = edge === 'top' || edge.startsWith('top-')
    const dragBottom = edge === 'bottom' || edge.startsWith('bottom-')
    let x = ref.x, y = ref.y
    let right = ref.x + ref.width, bottom = ref.y + ref.height
    if (edge.includes('left')) x = c.x
    if (edge.includes('right')) right = c.x
    if (dragTop) y = c.y
    if (dragBottom) bottom = c.y
    // 最小尺寸按有效缩放折算：最大化时 900 CSS px 需要 1170 DIP（130%），否则布局会被压窄
    const zoom = getEffectiveUiZoom(mainWindow)
    const minW = Math.round(MINW * zoom)
    const minH = Math.round(MINH * zoom)
    if (right - x < minW) { if (edge.includes('left')) x = right - minW; else right = x + minW }
    if (bottom - y < minH) { if (dragTop) y = bottom - minH; else bottom = y + minH }
    return { x, y, width: right - x, height: bottom - y }
  }
  ipcMain.handle('window:edgeResizeStart', (e, edge: string) => {
    const win = winForEvent(e)
    // 边缘拖拽恢复仅主窗口使用；阅读器窗口无自绘边缘热区
    if (!win || win !== mainWindow || win.isDestroyed() || typeof edge !== 'string' || !/^(top|bottom|left|right|top-left|top-right|bottom-left|bottom-right|move)$/.test(edge)) {
      return { ok: false }
    }
    bumpEdgeFinalize()
    stopEdgeDrag()
    const cur = win.getBounds()
    const p0 = screen.getCursorScreenPoint()
    console.log(`[Window] edgeStart edge=${edge} isMaximized=${win.isMaximized()} bounds=${JSON.stringify(cur)} cursor=${JSON.stringify(p0)}`)
    let anchor: Electron.Rectangle
    if (edge === 'move') {
      // 顶栏拖拽恢复：水平方向按光标在最大化宽度中的比例映射（Chrome 同款），垂直方向标题栏贴光标下 18px
      const ref = edgeRestoreRef(cur)
      const { workArea: wa } = screen.getDisplayMatching(cur)
      const relX = cur.width > 0 ? (p0.x - cur.x) / cur.width : 0.5
      const x = Math.max(wa.x - ref.width + 120, Math.min(Math.round(p0.x - ref.width * relX), wa.x + wa.width - 120))
      const y = Math.max(wa.y, Math.min(Math.round(p0.y - 18), wa.y + wa.height - 40))
      anchor = { x, y, width: ref.width, height: ref.height }
    } else {
      anchor = edgeRectFromCursor(edge, edgeRestoreRef(cur), p0)
    }
    if (win.isMaximized()) {
      // Linux（X11/XWayland，2026-10-25 实测）：unmaximize() 异步落定（约 30-40ms），且 Mutter 以
      // 「客户端在 maximized 态最后一次 setBounds 的几何」为 unmaximize 恢复目标。旧顺序（先 unmaximize
      // 再 setBounds）会让 Mutter 的迟到恢复插进应用的 setBounds 流 —— 窗口先跳目标、再被恢复覆盖、
      // 再被跟随循环写回，几何三连跳。正确顺序：先把恢复目标钉成 anchor 再 unmaximize，全程只跳一次。
      // Windows 透明无边框窗口常不进真最大化态（unmaximize 可能无效），维持旧顺序靠 setBounds 覆盖。
      if (process.platform === 'linux') win.setBounds(anchor)
      win.unmaximize()
    }
    win.setBounds(anchor)
    // 从最大化拖边缘 = 目标还原态：先发直角/留白，再等 setBounds 落定后校正
    sendMaxState(false)
    scheduleMaxSync(false)
    edgeDrag = { edge, anchor, p0, timer: null, lastRect: anchor }
    // 跟随循环：光标轮询（DIP 一致）实时 setBounds；mouseup（渲染层）/ 窗口失焦兜底收尾
    edgeDrag.timer = setInterval(() => {
      const w = mainWindow
      const drag = edgeDrag
      if (!drag || !w || w.isDestroyed()) { stopEdgeDrag(); return }
      const c = screen.getCursorScreenPoint()
      if (drag.edge === 'move') {
        const a = drag.anchor
        const r = { x: a.x + (c.x - p0.x), y: a.y + (c.y - p0.y), width: a.width, height: a.height }
        w.setBounds(r)
        drag.lastRect = r
      } else {
        const r = edgeRectFromCursor(drag.edge, drag.anchor, c)
        w.setBounds(r)
        drag.lastRect = r
      }
    }, 16)
    return { ok: true }
  })
  ipcMain.handle('window:edgeResizeEnd', (e) => {
    const win = winForEvent(e)
    if (!win || win !== mainWindow) return { ok: false }
    const rect = edgeDrag?.lastRect ?? null
    console.log(`[Window] edgeEnd target=${JSON.stringify(rect)} bounds=${JSON.stringify(mainWindow?.getBounds() ?? null)}`)
    stopEdgeDrag()
    if (rect && process.platform === 'linux') {
      // Linux（XWayland）：Configure 请求异步排队，跟随循环停止后 Mutter 仍可能应用积压的
      // 迟到一帧（实测：最终几何回退一帧位移）。延迟 120ms 巩固最后目标一次；代际守卫保证
      // 期间发生新拖拽 / 最大化 / 全屏 / 侧栏动画时不抢写。
      const gen = edgeFinalizeGen
      setTimeout(() => {
        const w = mainWindow
        if (gen !== edgeFinalizeGen || edgeDrag || !w || w.isDestroyed()) return
        if (w.isMaximized() || w.isFullScreen()) return
        w.setBounds(rect)
      }, 120)
    }
    return { ok: true }
  })

  // 窗口置顶（锁定）
  ipcMain.handle('window:setAlwaysOnTop', (e, onTop: boolean) => {
    const win = winForEvent(e)
    if (!win) return false
    win.setAlwaysOnTop(!!onTop)
    return win.isAlwaysOnTop()
  })
  ipcMain.handle('window:isAlwaysOnTop', (e) => winForEvent(e)?.isAlwaysOnTop() ?? false)
  ipcMain.handle('window:reload', (e) => { winForEvent(e)?.webContents.reload() })

  // 主窗口事件挂接（独立成函数：阅读器先启动时主窗尚未创建，后续 createWindow 可复用同一套）
  const attachMainWindowEvents = (): void => {
    const win = mainWindow
    if (!win || win.isDestroyed()) return
    // 事件只登记轮询：事件触发时窗口态往往还没落定，同步读会读到旧值（旧实现就是这么反的）
    const diagWinEvt = (name: string): void => {
      if (win.isDestroyed()) return
      // 只记低频事件；resize/move 拖拽期间每 16ms 一条会刷屏，不入日志
      console.log(`[Window] evt ${name} bounds=${JSON.stringify(win.getBounds())} isMax=${win.isMaximized()}`)
    }
    win.on('maximize', () => { diagWinEvt('maximize'); scheduleMaxSync(); scheduleZoomSync() })
    win.on('unmaximize', () => { diagWinEvt('unmaximize'); scheduleMaxSync(); scheduleZoomSync() })
    // 全屏同样算「最大化档」：进入/退出时重算一次有效缩放（不是最大化时 sendMaxState 不会变）
    win.on('enter-full-screen', () => {
      if (!win.isDestroyed()) win.webContents.send('window:fullscreenChange', true)
      scheduleZoomSync()
    })
    win.on('leave-full-screen', () => {
      if (!win.isDestroyed()) win.webContents.send('window:fullscreenChange', false)
      scheduleZoomSync()
    })
    win.on('closed', () => { stopEdgeDrag(); stopMaxSync() })
    win.on('blur', () => { console.log('[Window] evt blur'); stopEdgeDrag() }) // 拖拽中失焦（Alt-Tab 等）兜底收尾，防跟随循环悬挂
    // 几何兜底路径（透明无边框窗口不进最大化态）依赖 bounds 变化后重估，故 resize/move 也登记
    win.on('resize', () => { scheduleMaxSync(); scheduleZoomSync() })
    win.on('move', () => { scheduleMaxSync(); scheduleZoomSync() })
    // 后建主窗（阅读器专用冷启动 → 用户再开主窗）也要拿到初始最大化态
    syncMaxState()
    scheduleMaxSync()
  }
  mainWindowEventBinder = attachMainWindowEvents
  attachMainWindowEvents()
  syncMaxState()
  scheduleMaxSync()

  // 缩放 — 仅缩放内容区（不缩放 chrome）


  // 设置持久化（内存缓存 + 防抖写盘）
  ipcMain.handle('settings:get', (_e, key: string) => {
    return settingsCache[key] ?? null
  })
  ipcMain.handle('settings:getAll', () => {
    return { ...settingsCache }
  })
  ipcMain.handle('settings:set', (_e, key: string, value: unknown) => {
    // 键白名单 + 值类型校验:防止渲染层被注入后覆写任意配置(如 trashExportDir 指向系统目录)
    if (typeof key !== 'string' || !(key in SETTINGS)) return false
    const expected = typeof (SETTINGS as unknown as Record<string, { default: unknown }>)[key].default
    if (typeof value !== expected) return false
    // AI教学 P1（3-15）：aiTeachRootDir 改名 → 当前仓库旧根目录重命名迁移；
    // 失败（占用/权限）保留原文件夹并广播提示不阻塞，仅新名非法时回滚设置值
    if (key === 'aiTeachRootDir' && typeof value === 'string') {
      const raw = settingsCache[key]
      const prev = typeof raw === 'string' && raw ? raw : String((SETTINGS as unknown as Record<string, { default: unknown }>).aiTeachRootDir.default)
      if (prev !== value) {
        settingsCache[key] = value
        const r = migrateAiTeachRootDir(prev, value)
        if (!r.ok && r.error === '目录名不合法') { settingsCache[key] = prev; return false }
        // 产物根改名 = 索引排除集变化（旧名漏回来 / 新名还被排除会同时发生）
        applyAiTeachIndexExclude()
        if (saveTimer) clearTimeout(saveTimer)
        saveTimer = setTimeout(flushSettingsToDisk, 500)
        broadcast(BROADCAST_CHANNEL.settingsChanged, { key, value })
        return true
      }
    }
    settingsCache[key] = value
    if (key === 'aiTeachRootDir') applyAiTeachIndexExclude()
    // 界面缩放（v3.13.2）：立刻应用到所有窗口（含日程小窗），不等 500ms 落盘防抖
    if (key === 'zoom') setUiZoom(value)
    // 最大化自动放大开关：只影响「是否乘 1.2」，改了要立刻重算当前窗口
    if (key === 'uiZoomMaximizedBoost') applyUiZoomToAll()
    // 书市代理（方案 §三）：改完**立刻**灌进 bookmarket 分区 —— 只作用于书市那座 session，
    // 不动 defaultSession。失败不打断设置写入（代理串写错不该连带设置都存不下），
    // 下次 `initBookMarketProxy` 启动时还会再试一次。
    if (key === 'bookMarketProxy') {
      void applyBookMarketProxy(typeof value === 'string' ? value : '').catch(() => { /* 见上 */ })
    }
    // Debounce write to disk — coalesce rapid setSetting calls into one write
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(flushSettingsToDisk, 500)
    // 跨窗口同步（v3.67.0）：设置窗口 / 主窗口都靠这条通道即时合并 key/value，
    // 不整量重拉（避免拖动滑块 / 拖布局时抖动）。放在写缓存与副作用之后、return true 之前。
    broadcast(BROADCAST_CHANNEL.settingsChanged, { key, value })
    return true
  })

  // ===== 独立设置窗口（v3.67.0）=====
  // 打开 / 聚焦设置窗口。detail 由主进程归一化（非法载荷拒绝，避免渲染层注入任意 page）。
  ipcMain.handle('settings-window:open', (e, detail: unknown) => {
    const normalized = validateSettingsOpenDetail(detail)
    if (!normalized) return false
    openSettingsWindow(normalized, winForEvent(e))
    return true
  })
  // 设置窗口 → 主窗口的跨模块动作（更新说明 / 新手引导 / 打开某 Tab）：
  // 设置窗口没有主窗口的 App 状态，动作统一转回 main:command，由 App 的 onMainCommand 消费。
  ipcMain.on('settings-window:main-command', (_e, payload: unknown) => {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return
    if (typeof (payload as { type?: unknown }).type !== 'string') return
    const win = mainWindow
    if (!win || win.isDestroyed()) return
    win.webContents.send('main:command', payload)
  })

  // 清空所有数据（P7 对齐 D6）：已登记仓库整体进 OS 回收站（可还原，替代旧 rmSync 直删）+ 全局重置 → 回首启引导
  ipcMain.handle('db:clearAllData', async () => {
    try {
      // 1) 全部已登记仓库 → 回收站并移除注册（护栏校验失败的仓库跳过并中止，绝不半途强删）
      const { trashed, errors } = await trashAllRegisteredVaults()
      console.log(`[clearAllData] ${trashed} vault(s) moved to trash${errors.length ? '; errors: ' + errors.join('; ') : ''}`)
      if (errors.length > 0 && trashed === 0) {
        return { success: false, error: errors[0] }
      }

      // 2) 仓库登记表清空（回首启引导）+ 当前仓库内存态/持久化一并清
      try { clearVaultRegistry() } catch { /* ignore */ }
      setCurrentVault(null)

      // 3) settings 恢复默认
      settingsCache = {}
      applyAiTeachIndexExclude()
      setUiZoom(SETTINGS.zoom.default)
      if (saveTimer) { clearTimeout(saveTimer); saveTimer = null }
      flushSettingsToDisk()

      return { success: true }
    } catch (err: unknown) {
      return { success: false, error: (err as Error).message || String(err) }
    }
  })

  // 选择目录对话框
  ipcMain.handle('dialog:openDir', async () => {
    if (!mainWindow) return null
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '选择回收站文件导出目录',
      properties: ['openDirectory', 'createDirectory'],
    })
    return result.canceled ? null : result.filePaths[0]
  })
}

// ===== 应用生命周期 =====
app.whenReady().then(async () => {
  // Windows 系统通知需要 AppUserModelId，否则不进操作中心（日程 DDL 提醒依赖系统通知通道）
  app.setAppUserModelId('com.local.knowbase.programmer')

  // Initialize settings cache once at startup
  settingsCache = loadSettingsFromDisk()
  // AI教学产物根 = 软件生成区：索引读层整棵排除（必须在任何索引读取之前灌入）
  applyAiTeachIndexExclude()

  // 界面缩放（v3.13.2）：窗口态基础档默认 100%，窗口最大化 / 全屏时自动再乘 1.3（用户实测：
  // 1280 窗口下 ~100% 舒服、1920 最大化下 ~130% 舒服；两者逻辑宽度差 1.5 倍，单一系数无法兼顾）。
  // 旧实现下的 120% 只放大了留白（字号是绝对 px，不动），老配置一次性归位到 100%。
  // notice 由 App 首挂弹一次后清空；★ 无论是否命中迁移值都立刻置位标记 ——
  // 否则用户以后手动改回旧值，下次启动又会被改一次。
  try {
    if (!settingsCache['uiZoomMigrated']) {
      if (Number(settingsCache['zoom']) === 1.2) {
        settingsCache['zoom'] = 1.0
        settingsCache['uiZoomNotice'] = '1.0'
      }
      settingsCache['uiZoomMigrated'] = true
      if (saveTimer) clearTimeout(saveTimer)
      saveTimer = setTimeout(flushSettingsToDisk, 500)
    }
  } catch { /* 迁移失败不阻断启动 */ }
  setUiZoom(settingsCache['zoom'])
  // 「是否乘最大化倍数」的判定交给主进程：只有主窗、设置开关开着、且真的最大化/全屏时才放大。
  // 日程小窗与密码悬浮窗不参与（它们本来就小，放大只会更挤）。
  setUiZoomBoostResolver((win) =>
    win === mainWindow
    && settingsCache['uiZoomMaximizedBoost'] !== false
    // 几何兜底：本机 X11 实测存在「铺满工作区但 isMaximized() = false」的窗口（用户看到的就是最大化），
    // 只认 WM 标志会让最大化档永远不生效。三选一即可 —— 铺满工作区 = 用户视角的大屏态。
    && (win.isFullScreen() || isWinMaximized(win) || coversWorkArea(win)),
  )

  // 记账模块（v3.5.x）默认对 AI 读写：老 settings.json 的 aiModulePermissions 早于本模块、
  // 缺 accounting 键时权限层会落到默认 read（AI 录账被拒）；这里一次性补齐为 write。无该键时也建一份
  // （其余模块本就默认 read，与补齐后一致，无回归）。
  try {
    const rawPerm = settingsCache['aiModulePermissions']
    const objPerm: Record<string, unknown> = typeof rawPerm === 'string' && rawPerm.trim()
      ? (JSON.parse(rawPerm) as Record<string, unknown>)
      : {}
    if (objPerm && typeof objPerm === 'object' && !Array.isArray(objPerm) && !('accounting' in objPerm)) {
      objPerm.accounting = 'write'
      settingsCache['aiModulePermissions'] = JSON.stringify(objPerm)
      if (saveTimer) clearTimeout(saveTimer)
      saveTimer = setTimeout(flushSettingsToDisk, 500)
    }
  } catch { /* 坏 JSON 交给权限层兜底（按 read） */ }

  // F-12：用量指示设置提为通用键（AI 教学与 AI 对话共用）——旧键值一次性迁移到新键。
  try {
    const renameMap: Array<[string, string]> = [['aiTeachUsageDetail', 'ctxUsageDetail'], ['aiTeachCtxWindow', 'ctxWindow']]
    let renamed = false
    for (const [oldKey, newKey] of renameMap) {
      if (oldKey in settingsCache && !(newKey in settingsCache)) { settingsCache[newKey] = settingsCache[oldKey]; renamed = true }
    }
    if (renamed) { if (saveTimer) clearTimeout(saveTimer); saveTimer = setTimeout(flushSettingsToDisk, 500) }
  } catch { /* 迁移失败不阻断启动 */ }

  // 加密自检：确认 safeStorage 密文格式与 secretBox 的假设一致（只告警不阻断，见 secretBox.ts）
  // 目的：把「密文格式变化 / 被误改」这类问题暴露在启动期，而非用户发现「密码全空」时
  try {
    // 后端名一并打出来：Linux 上 basic_text = 没有系统钥匙串（弱保护），
    // 是排障「密钥到底存在哪、为什么换个系统解不开」的第一手线索
    console.log('[secretBox] 加密后端 =', secretStorageBackend())
    assertSecretBoxRoundTrip()
  } catch { /* 自检自身异常不应影响启动 */ }

  // 密文平台自检信息（secret:platformInfo）：密码本 / LLM 账户页的「无法解密」提示条
  // 据此说清「本机用什么在加密」，注册点在本文件而非常规 repo —— 两份密文实现不互相引用。
  registerSecretBoxHandlers()

  // 书市代理灌进 bookmarket 分区（方案 §三）。**不 await**：代理连不上不是启动失败的理由，
  // 而 session.setProxy 在某些代理下要跟系统代理配置打交道，await 它会把窗口拖晚。
  void initBookMarketProxy((key) => settingsCache[key]).catch(() => { /* 见上 */ })

  // UI 插件页面协议:plugin://{id}/{file}
  // 安全:CSP 锁死网络(none),只允许插件自身源的内联资源;配合渲染层 iframe sandbox 使用
  const pluginDebugLog = (line: string) => {
    try { appendFileSync(join(app.getPath('userData'), 'plugin-debug.log'), new Date().toISOString().slice(11, 23) + ' ' + line + '\n') } catch { /* ignore */ }
  }
  protocol.handle('plugin', async (request) => {
    pluginDebugLog(`request: ${request.url}`)
    try {
      const url = new URL(request.url)
      const id = url.hostname
      const rel = decodeURIComponent(url.pathname).replace(/^\//, '')
      if (!id || !/^[a-z0-9][a-z0-9._-]*$/.test(id) || !rel) {
        pluginDebugLog(`400 validation failed - hostname=${JSON.stringify(id)} rel=${JSON.stringify(rel)}`)
        return new Response('Bad Request', { status: 400 })
      }
      const dir = join(getPluginsRoot(), id)
      const resolved = resolve(dir, rel)
      if (!resolved.startsWith(dir.endsWith(sep) ? dir : dir + sep)) {
        pluginDebugLog(`403 out-of-bounds - resolved=${resolved}`)
        return new Response('Forbidden', { status: 403 })
      }
      // 内置插件只读兜底（plugin-phase1-design C1）：内置插件首启才播种进插件根目录，
      // 播种前（含启动尾部自检）按插件根查找必然 404——这里按序回落 builtin-plugins 目录，
      // 消解启动时序依赖。逐候选做同样的越界校验，只读不写。
      let file: string | null = existsSync(resolved) && statSync(resolved).isFile() ? resolved : null
      if (!file) {
        const builtinCandidates = app.isPackaged
          ? [join(process.resourcesPath, 'builtin-plugins')]
          : [
              join(app.getAppPath(), 'resources', 'builtin-plugins'),
              resolve(app.getAppPath(), '../..', 'resources', 'builtin-plugins'),
              join(process.cwd(), 'resources', 'builtin-plugins'),
            ]
        for (const builtinDir of builtinCandidates) {
          if (!existsSync(builtinDir)) continue
          const bResolved = resolve(join(builtinDir, id), rel)
          const bRoot = join(builtinDir, id)
          if (!bResolved.startsWith(bRoot.endsWith(sep) ? bRoot : bRoot + sep)) continue
          if (existsSync(bResolved) && statSync(bResolved).isFile()) { file = bResolved; break }
        }
      }
      if (!file) {
        pluginDebugLog(`404 not found - resolved=${resolved}`)
        return new Response('Not Found', { status: 404 })
      }
      const ext = (file.match(/\.(\w+)$/)?.[1] || '').toLowerCase()
      const mimeMap: Record<string, string> = {
        html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css',
        json: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg',
        jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', woff2: 'font/woff2', woff: 'font/woff',
      }
      return new Response(Readable.toWeb(createReadStream(file)) as unknown as BodyInit, {
        headers: {
          'Content-Type': mimeMap[ext] || 'application/octet-stream',
          'Cache-Control': 'no-cache',
          // 插件页面专用 CSP:允许内联脚本/样式与同源自取,断网、禁嵌套、禁表单提交。
          // anims/(内容包分步动画播放器)额外放行 unsafe-eval —— manim-web/MathJax 运行时需要
          'Content-Security-Policy': (rel.startsWith('anims/')
            ? "default-src 'none'; script-src 'self' 'unsafe-inline' 'unsafe-eval' plugin:; style-src 'unsafe-inline' plugin:; img-src data: plugin: blob:; font-src data: plugin:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"
            : "default-src 'none'; script-src 'unsafe-inline' plugin:; style-src 'unsafe-inline' plugin:; img-src data: plugin:; font-src data: plugin:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"),
        },
      })
    } catch (e) {
      pluginDebugLog(`handler error: ${e}`)
      console.error('[plugin://] handler error:', request.url, e)
      return new Response('Bad Request', { status: 400 })
    }
  })

  // 背单词页面协议：vocab://app/{file}（v3.17.0）
  // 服务 qwerty-learner 静态构建产物；与 plugin:// 不同，这里是**内置第一方内容**，
  // 因此 iframe 侧允许 allow-same-origin 以获得独立 origin 的 IndexedDB/localStorage。
  // 安全：路径逐段校验不越出 vocab 根；CSP 只放行自身资源（嵌入模式默认不联网，
  // 发音 / 按键音已关闭）；禁 frame / object / 表单提交；不继承宿主页面的 CSP。
  protocol.handle('vocab', async (request) => {
    try {
      const url = new URL(request.url)
      const rel = decodeURIComponent(url.pathname).replace(/^\//, '') || 'index.html'
      const root = app.isPackaged
        ? join(process.resourcesPath, 'vocab')
        : join(app.getAppPath(), 'resources', 'vocab')
      const rootWithSep = root.endsWith(sep) ? root : root + sep
      let file = resolve(root, rel)
      if (!file.startsWith(rootWithSep)) return new Response('Forbidden', { status: 403 })
      if (!existsSync(file) || !statSync(file).isFile()) {
        // SPA 兜底：无扩展名的路径回 index.html（HashRouter 下通常用不到）
        if (!extname(rel)) {
          file = join(root, 'index.html')
          if (!existsSync(file)) return new Response('Not Found', { status: 404 })
        } else {
          return new Response('Not Found', { status: 404 })
        }
      }
      const ext = extname(file).slice(1).toLowerCase()
      const mimeMap: Record<string, string> = {
        html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css',
        json: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg',
        jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', ico: 'image/x-icon',
        woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', mp3: 'audio/mpeg',
        wav: 'audio/wav', ogg: 'audio/ogg', txt: 'text/plain',
      }
      return new Response(Readable.toWeb(createReadStream(file)) as unknown as BodyInit, {
        headers: {
          'Content-Type': mimeMap[ext] || 'application/octet-stream',
          'Cache-Control': app.isPackaged ? 'public, max-age=3600' : 'no-cache',
          'Content-Security-Policy': [
            "default-src 'self'",
            "script-src 'self' 'unsafe-inline'",
            "style-src 'self' 'unsafe-inline'",
            "img-src 'self' data: blob:",
            "media-src 'self' data:",
            "connect-src 'self'",
            "font-src 'self' data:",
            "frame-src 'none'",
            "object-src 'none'",
            "base-uri 'self'",
            "form-action 'none'",
          ].join('; '),
        },
      })
    } catch (e) {
      console.error('[vocab://] handler error:', request.url, e)
      return new Response('Bad Request', { status: 400 })
    }
  })

  // AI 教学示意图渲染协议 kbview://vault/<rel>.html（工件栏沙箱 iframe；白名单/CSP 见 kbVisualProtocol.ts 头注释）
  registerKbVisualProtocol((key) => settingsCache[key])

  protocol.handle('attachment', async (request) => {
    try {
      const url = new URL(request.url)
      // vault 分支：attachment://vault/<pageId>/<file> —— 页面/仓库移动均不断链
      // （主进程每次按「当前仓库」动态定位，新落盘 .attachments/knowledge_page/<pageId>/<file>，
      //   旧包兼容读取 .knowbase/_attachments/knowledge_page/<pageId>/<file>）
      if (url.hostname === 'vault') {
        const { getCurrentVault } = await import('phrontis-core/kbStore/vaultContext')
        const cur = getCurrentVault()
        if (!cur) return new Response('Not Found', { status: 404 })
        const segs = url.pathname.split('/').filter(Boolean)
        if (segs.length !== 2) return new Response('Not Found', { status: 404 })
        const [pageId, rawFile] = segs
        const file = decodeURIComponent(rawFile)
        // 严格白名单防路径穿越：pageId=UUID；file=文件名（无分隔符、无 ..）
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(pageId)) return new Response('Not Found', { status: 404 })
        if (!/^[A-Za-z0-9._\u4e00-\u9fa5-]{1,160}$/.test(file)) return new Response('Not Found', { status: 404 })
        const candidates = [
          join(cur.rootPath, '.attachments', 'knowledge_page', pageId, file),
          join(cur.rootPath, '.knowbase', '_attachments', 'knowledge_page', pageId, file),
        ]
        const p = candidates.find((c) => existsSync(c))
        if (!p) return new Response('Not Found', { status: 404 })
        const ext = (file.match(/\.(\w+)$/)?.[1] || '').toLowerCase()
        const mimeMap: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml', ico: 'image/x-icon', pdf: 'application/pdf', txt: 'text/plain', md: 'text/markdown', json: 'application/json' }
        return new Response(Readable.toWeb(createReadStream(p)) as unknown as BodyInit, {
          headers: { 'Content-Type': mimeMap[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache' },
        })
      }
      const id = url.hostname
      const thumb = url.searchParams.get('thumb') === '1'
      const p = getAttachmentFilePath(id, thumb)
      if (!p) return new Response('Not Found', { status: 404 })
      const ext = (p.match(/\.(\w+)$/)?.[1] || '').toLowerCase()
        const mimeMap: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml', ico: 'image/x-icon', pdf: 'application/pdf', txt: 'text/plain', md: 'text/markdown', json: 'application/json' }
      return new Response(Readable.toWeb(createReadStream(p)) as unknown as BodyInit, {
        headers: { 'Content-Type': mimeMap[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache' },
      })
    } catch {
      return new Response('Bad Request', { status: 400 })
    }
  })

  ipcMain.handle('app:getAttachmentsPath', () => getVaultAttachmentsRoot() ?? '')
  // 复制图片到系统剪贴板（path 或 dataUrl），供粘贴到其他程序
  // 剪贴板条件清空:仅当剪贴板内容仍为所复制的密码时才清空,不覆盖用户后续复制的内容
  ipcMain.handle('clipboard:clearIfEqual', (_e, text: string) => {
    try { if (typeof text === 'string' && text && clipboard.readText() === text) clipboard.writeText('') } catch { /* ignore */ }
    return true
  })
  // 通用文本复制（AI 消息复制等）；限制单次 1MB 防滥用
  ipcMain.handle('clipboard:writeText', (_e, text: string) => {
    try {
      if (typeof text !== 'string' || text.length > 1024 * 1024) return false
      clipboard.writeText(text)
      return true
    } catch { return false }
  })
  // 通用文本读取（编辑器右键「粘贴 / 以纯文本形式粘贴」）：渲染层不直连 navigator.clipboard，
  // 与 writeText 同口径走主进程代理；上限 1MB 同上
  ipcMain.handle('clipboard:readText', () => {
    try {
      const t = clipboard.readText()
      return typeof t === 'string' && t.length <= 1024 * 1024 ? t : ''
    } catch { return '' }
  })
  /**
   * 读剪贴板里的文件/目录绝对路径（文件树右键「粘贴」与 Ctrl+V 共用）。
   *
   * 2026-11-09（B-51）：应用内文件剪贴板优先（主进程内存里那份，跨模块复制不依赖平台格式），
   * 系统剪贴板用于失效判定与外部来源兜底。解析见 `electron/lib/clipboardFiles.ts`。
   *
   * 为什么不再走渲染层 `paste` 事件：焦点在文件树（非可编辑元素）时 Chromium 不派发
   * paste 事件（Linux 实测），菜单点击更是合成动作、没有事件可挂 —— 两条路都断。
   * 这里只返回路径，落盘仍由 `ws:pasteExternal` 逐条校验（绝对路径 / 非符号链接 / 越界）。
   */
  ipcMain.handle('clipboard:readFilePaths', () => {
    try { return readClipboardFilePaths() } catch { return [] }
  })
  ipcMain.handle('clipboard:copyImage', (_e, src: { path?: string; dataUrl?: string }) => {
    try {
      let img: Electron.NativeImage | null = null
      if (src?.dataUrl) {
        img = nativeImage.createFromDataURL(src.dataUrl)
      } else if (src?.path && existsSync(src.path)) {
        // 用 Node fs 读字节再转 data URL：nativeImage.createFromPath 对含中文路径可能失败
        const buf = readFileSync(src.path)
        const ext = (src.path.match(/\.(\w+)$/)?.[1] || '').toLowerCase()
        const mimeMap: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml' }
        img = nativeImage.createFromDataURL(`data:${mimeMap[ext] || 'image/png'};base64,${buf.toString('base64')}`)
      }
      if (!img || img.isEmpty()) return false
      clipboard.writeImage(img)
      return true
    } catch {
      return false
    }
  })
  /**
   * 向发起窗口补发一次真实粘贴命令（**旧通道**，v3.2.0 条目 ③；2026-10-20 起文件树不再使用）。
   *
   * 历史：右键菜单点击是合成动作、拿不到 clipboardData，于是先聚焦文件树再补发
   * `webContents.paste()` 复用 paste 链路。但 Linux 上焦点在非可编辑元素时 Chromium
   * **不派发 paste 事件**，这条链路本身就会落空 —— 现由 `clipboard:readFilePaths` 取代。
   * 保留本通道给既有调用方；新代码不要再依赖 paste 事件取文件路径。
   */
  ipcMain.handle('clipboard:paste', (e) => {
    try { e.sender.paste() } catch { /* 窗口已销毁等：静默 */ }
    return { ok: true }
  })
  ipcMain.handle('app:openExternal', async (_e, target: string) => {
    if (typeof target !== 'string' || !target) return
    // 网页链接 → 系统浏览器(仅 http/https,拒绝 file:/自定义协议)
    if (/^https?:\/\//i.test(target)) {
      await shell.openExternal(target)
      return
    }
    // 本地路径 → 仅允许打开应用数据目录内的文件(附件等);UNC/任意盘符路径一律拒绝
    const resolved = resolve(target)
    const userDataRoot = resolve(app.getPath('userData'))
    const rootWithSep = userDataRoot.endsWith(sep) ? userDataRoot : userDataRoot + sep
    if (resolved.startsWith(rootWithSep) && existsSync(resolved)) {
      await shell.openPath(resolved)
    } else {
      console.warn('[Security] Blocked opening path outside data dir:', target)
    }
  })
  // 番茄钟状态跨窗口中转：主进程维护快照，渲染层上报 + 接收广播（让 popout 独立窗口也能显示番茄钟状态）
  registerPomodoroBroadcast()
  // AI 测试桥(构建期由 __DEV_BRIDGE__ 消除, 运行期再以 app.isPackaged 兜底)。
  // installCapture 同步安装采集, 必须早于下方各 Repository 注册 handler,
  // 否则 IPC 追踪一个通道都覆盖不到; HTTP 服务改为异步启动, 不阻塞启动流程。
  if (__DEV_BRIDGE__ && !app.isPackaged) {
    const bridge = await import('../devbridge')
    bridge.installCapture()
    void bridge.startBridge({
      getMainWindow: () => mainWindow,
      getSettingValue: (key) => settingsCache[key],
      getDayPanelShortcuts: () => dayPanelShortcutState(),
    })
  }
  // ★ registerWindowHandlers 必须在 createWindow **之后**（2026-10-25 实锤）：
  //   它内部向 mainWindow 挂 maximize/unmaximize/resize/move/blur/closed 事件
  //   （scheduleMaxSync 轮询登记 + 失焦停拖拽兜底），早于此调用时 mainWindow 还是
  //   null，`?.` 全部静默跳过 —— 事件路径从未生效，blur 兜底形同虚设。
  //   其余 ipcMain.handle 与窗口创建无时序依赖，一并后移无影响。
  registerRepoConfigHandlers()
  registerEntryHandlers()
  registerTagHandlers()
  registerScheduleHandlers()
  registerKnowledgeHandlers()
  // F-7 临时真机诊断（2026-11-26）：页面 id 查不到时把索引/磁盘对照落 userData/note-load-debug.log
  registerNoteLoadDiagHandlers()
  registerExportHandlers()
  registerRecycleBinHandlers()
  registerImportHandlers()
  registerUserHandlers()
  registerToolboxHandlers()
  registerPasswordHandlers()
  registerMomentsHandlers()
  registerAttachmentHandlers()
  registerVaultBackupHandlers()
  registerCheckinHandlers()
  // 页面数据（docs/html-page-store.md）：仓库内 html 声明的 `.knowbase/pagesdata/*.json`
  // 读写通道，业务在 lib/pageStore（AI 工具 builtin.pagedata.* 共用同一实现）
  registerPageStoreHandlers()
  registerShareCardHandlers()
  registerBookmarkHandlers()
  registerPetHandlers()
  registerAccountingHandlers()
  registerVocabHandlers()
  // 情报模块（v3.12.0，docs/intel-module-plan.md）：6 通道，业务在 lib/intel/intelStore
  registerIntelHandlers({ getSettingValue: (key) => settingsCache[key] })
  registerSuperviseHandlers()
  registerSummaryHandlers()
  registerBlogSummaryHandlers()
  registerBlogTemplateHandlers()
  registerQuizHandlers({ getSettingValue: (key) => settingsCache[key] })
  // PDF 阅读体验整包（v3.4.0 第 2 项）：进度/书签/封面缓存/导入六通道
  registerPdfReaderHandlers()
  // 阅读状态（书架升级全格式阅读器一期）：txt 进度两通道
  registerReaderStateHandlers()
  registerDashboardHandlers({ getSettingValue: (key) => settingsCache[key] })
  // 用量模块（v3.9.0）：账户级远程额度查询（llm:quota:get）
  registerUsageHandlers()
  // 摘录（阅读器 · 摘录先行批次）：四通道
  registerExcerptHandlers()
  // 右侧查看器 · 网页页签（P4）：主进程 WebContentsView 12 通道（网页只认 http/https）
  registerWebPaneHandlers()
  // 书市（book market）：书源 CRUD + 三态探测 + 聚合检索 + 下载队列（S3）
  registerBookMarketHandlers()
  // 开发者工具(内部对 app.isPackaged 自行守卫,打包版不注册任何 handler)
  registerDevtoolsHandlers()
  registerUpdateHandlers({ getSettingValue: (key) => settingsCache[key] })
  // 更新说明（VS Code 式 tab）：CHANGELOG 生成的清单 + 手写亮点 + 仓库内阅读记录
  registerReleaseNotesHandlers({ getSettingValue: (key) => settingsCache[key] })
  // 设备传输：局域网短时双向互传（工具箱）
  registerLanShareHandlers()
  // 手机伴侣（Phrontis Mobile M1）：局域网常驻同步服务，协议 Phrontis-mobile/docs/design.md §2.1
  registerCompanionHandlers()
  void companionAutoStartIfConfigured((key) => settingsCache[key])
  // 终端模块（terminal-module-design）：pty 会话 + AI 执行命令通道
  registerTerminalHandlers({ getSettingValue: (key) => settingsCache[key] })
  // 编辑器工作区（Vault 仓库）：文件服务 + 授权根管理（getSetting 供 AI教学 产物根沉底名单）
  registerWorkspaceHandlers((key) => settingsCache[key])
  // 整仓归档：导出 zip / 导入（剥壳→校验→冲突逐条决策→登记重建，P6）
  registerVaultArchiveHandlers()
  registerPluginHandlers({ getSettingValue: (key) => settingsCache[key] })
  // AI 工具注册表（M1 地基）：内置只读工具 + 审计 + 月度调用上限
  registerAiToolHandlers({ getSettingValue: (key) => settingsCache[key] })
  registerBuiltinTools()
  // MCP 外部服务器管理面（M2）
  registerMcpHandlers()
  // Skill 提示词资产（M3）：聚合插件贡献并登记进注册表（停用状态读写走设置）
  {
    const getSettingValue = (key: string) => settingsCache[key]
    const setSettingValue = (key: string, value: unknown) => {
      if (typeof key !== 'string' || !(key in SETTINGS)) return false
      if (typeof value !== typeof (SETTINGS as unknown as Record<string, { default: unknown }>)[key].default) return false
      settingsCache[key] = value
      if (saveTimer) clearTimeout(saveTimer)
      saveTimer = setTimeout(flushSettingsToDisk, 500)
      return true
    }
    registerSkillHandlers({ getSettingValue, setSettingValue })
  }
  // 模型网关 + 最小 Agent 循环
  {
    const getSettingValue = (key: string) => settingsCache[key]
    const setSettingValue = (key: string, value: unknown) => {
      if (typeof key !== 'string' || !(key in SETTINGS)) return false
      if (typeof value !== typeof (SETTINGS as unknown as Record<string, { default: unknown }>)[key].default) return false
      settingsCache[key] = value
      if (saveTimer) clearTimeout(saveTimer)
      saveTimer = setTimeout(flushSettingsToDisk, 500)
      return true
    }
    registerLlmHandlers({ getSettingValue, setSettingValue })
    // 模型目录（P3）：条目 CRUD / 迁移 / 删除保护 / 连通性测试；配置侧独立成层，不进请求链路
    registerModelCatalogHandlers({ getSettingValue, setSettingValue })
    registerAgentHandlers()
    // 会话压缩（conversation-compaction-design）：agent:compressSession（/compress 指令 + 自动预检共用）
    registerAgentCompressHandlers()
    // B4 编辑器内联建议：ai:inlineSuggest:run / :cancel（手动触发，独立于对话历史）
    registerInlineSuggestHandlers()
    // 知识语义索引（knowledge-index-design）：设置页状态卡 + 手动重建
    registerSemanticIndexHandlers()
    // 相似笔记（编辑器右栏）检索 handler
    registerKnowledgeSearchHandlers()
    // AI教学 P1：会话 ⇄ 文件夹绑定（aiTeach:* IPC，总纲 §二）
    registerAiTeachingFolderHandlers((key) => settingsCache[key])
    // AI 助手独立要求 + 术语表（N-5/N-7）：.assistant/ 的 ensure 入口（注入在 agentService 直读）
    registerAssistantConstraintsHandlers()
    // P2：自定义斜杠指令（.assistant/commands/）与提示型钩子（.assistant/hooks.json）
    registerAssistantCommandsHandlers()
    registerAssistantHooksHandlers()
    // AI教学 P5：工作区两层（元数据 .knowbase/modules/aiTeaching/workspaces.json，§3.2-6/3-6）
    registerAiTeachingWorkspaceHandlers((key) => settingsCache[key])
    // AI教学 P6：素材库（SOURCES/{对话夹}/SOURCE.md 登记+区间提取，§3.13 结构 v3）
    registerAiTeachingSourceHandlers((key) => settingsCache[key])
    registerAiTeachingSourceRegistryHandlers((key) => settingsCache[key])
    // AI教学 P8：用户画像（全局 userData + 会话 PROFILE.md 两层，§3.14）
    registerAiTeachingProfileHandlers((key) => settingsCache[key])
    // AI教学·课程模式（课程.md 大纲 + progress.json 进度 + AI 生成大纲；docs/ai-teaching-course-mode-plan.md）
    registerAiTeachingCourseHandlers((key) => settingsCache[key])
    // AI教学·结课与资料沉淀（workspaces.endedAt + 结课报告 + 待整理 + deposits.json）
    registerAiTeachingCourseEndHandlers((key) => settingsCache[key])
    // AI教学·左栏「收藏」（favorites.json：钉住活文档随手翻）
    registerAiTeachingFavoriteHandlers((key) => settingsCache[key])
    // 划词翻译:离线词典 + LLM 翻译/AI 精讲
    registerTranslateHandlers()
    // PDF 工具箱:合并/页面重组/导出
    registerPdfHandlers()
    // 文档读取（界面阅读 PPT 等）
    registerDocsReadHandlers()
  }

  ipcMain.handle('app:getVersion', () => app.getVersion())

  // 启动自测:验证 plugin:// 管线(仅内置插件存在时),结果写 userData/plugin-debug.log
  {
    const builtinDirDev = join(app.getAppPath(), 'resources', 'builtin-plugins')
    const builtinDir = app.isPackaged ? join(process.resourcesPath, 'builtin-plugins') : builtinDirDev
    try {
      if (existsSync(builtinDir)) {
        const dirs = readdirSync(builtinDir, { withFileTypes: true }).filter(d => d.isDirectory())
        /* ★ 只挑**真有 UI 入口**（`index.html`）的内置插件做自测（2026-10-13，F-4）。
           原来是无条件取第一个目录去 fetch `index.html` —— 而两个内置插件都没有它：
           `knowbase-skill-pack` 是 `type: 'declarative'` 的纯技能包（只贡献 skills），
           `themes-collection` 只有 icon.svg + plugin.json ⇒ 每次启动都打一行 **恒 404 的假报错**
           （开发者反馈「控制台有报错」）。没有 UI 入口就**跳过并说明**，不再报一个不存在的错。 */
        const first = dirs.find(d => existsSync(join(builtinDir, d.name, 'index.html')))
        if (first) {
          // 注意:插件 id 以 manifest 为准,可能与目录名不同
          let manifestId = first.name
          try {
            const mf = JSON.parse(readFileSync(join(builtinDir, first.name, 'plugin.json'), 'utf-8'))
            if (typeof mf.id === 'string' && mf.id) manifestId = mf.id
          } catch { /* 用目录名兜底 */ }
          const testUrl = `plugin://${manifestId}/index.html`
          pluginDebugLog(`self-test start: ${testUrl}`)
          net.fetch(testUrl)
            .then(async r => {
              const body = r.ok ? await r.text() : ''
              pluginDebugLog(`self-test result: HTTP ${r.status}${r.ok ? `, body ${body.length} bytes, head=${JSON.stringify(body.slice(0, 50))}` : ''}`)
              console.log(`[plugin://] self-test: ${manifestId}/index.html -> HTTP ${r.status}`)
            })
            .catch(e => { pluginDebugLog(`self-test failed: ${e}`); console.error('[plugin://] self-test failed:', e) })
        } else {
          // 没有 UI 入口的内置插件：跳过并说明（一行，不再是一条恒 404 的"报错"）
          pluginDebugLog(`self-test skipped: 内置插件都没有 index.html（${dirs.map(d => d.name).join('、') || '目录为空'}）`)
          console.log('[plugin://] self-test skipped: 内置插件均无 UI 入口（declarative / 主题包）')
        }
      } else {
        pluginDebugLog(`self-test skipped: builtin dir missing ${builtinDir}`)
      }
    } catch (e) { pluginDebugLog(`self-test init error: ${e}`) }
  }

  // ===== 单文件阅读器（v3.66.0）=====
  // reader:* 已在文件顶部注册（second-instance 竞态）。
  // 窗口 IPC 先注册再建窗：阅读器冷启动时 window:isMaximized / settings:* 必须在首帧前就绪；
  // 主窗口事件由 mainWindowEventBinder 在 createWindow 末尾挂接。
  registerWindowHandlers()
  const startupReaderFiles = parseReaderFileArgs(process.argv, {
    isPackaged: app.isPackaged,
    cwd: process.cwd(),
  })
  if (startupReaderFiles.length > 0 && !mainWindowEverCreated) {
    // 冷启动只开阅读器：不建主窗口、不建托盘；最后一个阅读器销毁后进程退出
    readerOnlyMode = true
    for (const file of startupReaderFiles) openReaderWindow(file)
    if (!hasOpenReaderWindows()) {
      // 全部打开失败（文件刚被删 / 权限）→ 回落到主窗口，避免留下一个看不见的进程
      readerOnlyMode = false
      createWindow()
    }
  } else {
    if (startupReaderFiles.length > 0) {
      // 已有主窗口的 second-instance 场景（理论由 second-instance 处理，这里兜启动期竞态）
      for (const file of startupReaderFiles) openReaderWindow(file)
    }
    createWindow()
  }

  // 远程监督：每日汇总定时器 + 免打扰补发
  startSuperviseScheduler()

  // 情报自动抓取（v3.12.0）：5min tick 检查间隔设置，到点抓一轮
  startIntelScheduler((key) => settingsCache[key])

  // 日程 DDL 提醒：接线设置读取器与外部通道；实际检查挂在上面那个 30s tick 里（复用调度器，不新建）
  initScheduleReminders({
    getSetting: (key) => settingsCache[key],
    pushExternal: enqueueExternalPush,
  })

  // MCP：恢复上次启用状态的外部服务器连接（异步，不阻断首帧）
  void restoreMcpConnections().catch((e) => console.warn('[MCP] Startup connection restore error (non-blocking):', (e as Error)?.message || e))

  // Init password auto-fill popup (global shortcut)
  initPasswordFiller()

  // 跨窗口数据变更总线（data:notify → kb:data-changed），先于任何窗口能力注册
  registerWindowBus()

  // 主进程 → 渲染层的用户可见告警队列（app:takeNotices）：启动期降级事实（快捷键没注册上 /
  // 文件监听配额不足 / 回收站不可用）原先只有终端能看到，装包后用户看不到终端 ⇒ 走 Toast。
  // 投递策略（队列 + 广播 + 渲染层按 id 去重）见 lib/appNotice.ts 头注释。
  registerAppNoticeHandlers()

  // 应用使用时长采集（看板「今日使用」卡与半年使用热力图的数据源，2026-09-27 净新增）。
  // 记账条件 = 前台 且 未锁屏未休眠。用 app 级 focus/blur 而不是单窗口事件，
  // 这样多窗口之间来回切不会被误判成「离开应用」。
  app.on('browser-window-focus', () => noteFocus(true))
  app.on('browser-window-blur', () => noteFocus(false))
  powerMonitor.on('suspend', () => noteSuspended(true))
  powerMonitor.on('resume', () => noteSuspended(false))
  powerMonitor.on('lock-screen', () => noteSuspended(true))
  powerMonitor.on('unlock-screen', () => noteSuspended(false))
  startAppUsageCollector()

  // 日程与打卡侧边栏（WeChat 模式：内嵌 + 可脱离；桌面互动模式见 dayPanelWindow.ts）
  initDayPanel({
    getMainWindow: () => mainWindow,
    rendererUrl: () => process.env.ELECTRON_RENDERER_URL ?? null,
    getSetting: (key) => settingsCache[key],
    setSetting: (key, value) => {
      settingsCache[key] = value
      if (saveTimer) clearTimeout(saveTimer)
      saveTimer = setTimeout(flushSettingsToDisk, 500)
    },
  })

  // 启动期降级自检（Linux，阶段 1）：回收站目录不可写时**当场说清楚**，
  // 别等用户删东西失败才发现（判据与覆盖面见 lib/linuxDesktop.ts 头注释 ②）。
  if (process.platform === 'linux') {
    const t = checkXdgTrash()
    if (!t.ok) {
      console.warn(`[Linux] 回收站自检未通过：${t.reason ?? '未知原因'}（${t.dir}）`)
      pushAppNotice({
        type: 'warning',
        message: '回收站不可用：删除的文件可能无法移入回收站',
        detail: `${t.reason ?? t.dir}。请修好该目录的写权限后再试。`,
      })
    }
  }

  // 阅读器专用冷启动不建托盘（关掉最后一个阅读器即退出；托盘会把它变成后台常驻）
  if (!readerOnlyMode) void createTray()

  // 桌面集成（阶段 1）：D-Bus 服务 + 数据变更 → Changed。
  // 放在托盘之后 —— 名字注册得越晚，D-Bus 激活的调用方拿到窗口时窗口越「熟」。
  void initDesktopBridge({ packaged: app.isPackaged, showWindow: showMainWindow })

  // Web 剪藏服务（工具箱「网页剪藏」入口的数据面；127.0.0.1 常驻，随应用启停）
  registerClipperHandlers({
    getSetting: (key) => settingsCache[key],
    setSetting: (key, value) => {
      settingsCache[key] = value
      if (saveTimer) clearTimeout(saveTimer)
      saveTimer = setTimeout(flushSettingsToDisk, 500)
      return true
    },
  })
  startClipperServer()

  app.on('activate', () => {
    // macOS: 点击 dock 图标时重建窗口
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// 用户尝试打开第二个实例：带文件参数 → 开阅读器（不强行唤起主窗）；否则激活已有主窗口
app.on('second-instance', (_event, argv, workingDirectory) => {
  const handle = (): void => {
    const files = parseReaderFileArgs(argv, {
      isPackaged: app.isPackaged,
      cwd: workingDirectory || process.cwd(),
    })
    if (files.length > 0) {
      for (const file of files) openReaderWindow(file)
      return
    }
    // 阅读器专用冷启动后，用户又从开始菜单/快捷方式启动 → 进入正常模式（补主窗 + 托盘）
    if (readerOnlyMode) {
      readerOnlyMode = false
      if (!tray) void createTray()
    }
    // 与托盘 / 任务栏唤起共用同一入口：崩溃态要先恢复，不能直接 show() 死窗口（F-1）
    showMainWindow()
  }
  if (app.isReady()) handle()
  else void app.whenReady().then(handle)
})

app.on('window-all-closed', () => {
  // 托盘常驻：主窗口隐藏（未销毁）时不会走到这里；真到全窗口关闭时，
  // 若还在托盘常驻期（未触发退出）则保持后台（任务栏 popout 可能存活），否则退出。
  if (isQuitting) {
    if (process.platform !== 'darwin') app.quit()
    return
  }
  // 阅读器专用冷启动：没有托盘/主窗，最后一个阅读器销毁即退出（必须彻底释放，不挂后台）
  if (readerOnlyMode) {
    app.quit()
    return
  }
  if (!tray && !isPopoutOpen()) app.quit()
})

// 退出前先让阅读器 flush（渲染层 1s 防抖的最后一拍），再执行既有清理。
// 两段式：第一次 before-quit 只 preventDefault 去 flush；flush 完成后再 app.quit() 走第二遍清理。
let readerQuitFlushed = false
let readerQuitFlushInFlight = false
app.on('before-quit', (e) => {
  if (!readerQuitFlushed) {
    if (readerQuitFlushInFlight) {
      e.preventDefault()
      return
    }
    if (hasOpenReaderWindows()) {
      e.preventDefault()
      readerQuitFlushInFlight = true
      void flushAllReaders(2000).finally(() => {
        readerQuitFlushInFlight = false
        readerQuitFlushed = true
        app.quit()
      })
      return
    }
    readerQuitFlushed = true
  }

  isQuitting = true
  // 外部文件阅读进度：防抖队列里的最后一拍必须落盘（放在清理最前面，后续任一清理抛错也不丢进度）
  flushReaderExternalStateNow()
  tray?.destroy()
  tray = null
  destroyPasswordFiller()
  stopSuperviseScheduler()
  stopIntelScheduler()
  disposeDayPanel()
  stopClipperServer()
  // 阅读器会话：watcher/timer 一并释放（窗口已由 flushAllReaders 销毁）
  disposeAllReaderSessions()
  // 右侧查看器原生视图：随主进程一起收，别留无主的 webContents
  disposeAllWebPanes()
  // P1-3：后台 AI 命令不能活过主进程（Windows 子进程默认会继续跑）
  killAllAiJobs()
  // v3.2.0 条目 ④：关掉仓库文件监听（防句柄泄漏、防 dev 重启后重复挂载）
  closeVaultWatcher()
  // Flush pending settings writes
  if (saveTimer) { clearTimeout(saveTimer); flushSettingsToDisk() }
  // 应用使用时长：把最后一段结算进日桶并落盘（不能靠 debounce，进程马上就没了）
  flushAppUsageNow()
})

// 兜底：before-quit 之外再挂一次同步 flush（幂等；进程退出前不丢外部阅读进度）
app.on('will-quit', () => { flushReaderExternalStateNow() })

// 安全：禁止 webview
app.on('web-contents-created', (_e, contents) => {
  contents.on('will-attach-webview', (_ev, _wp, _params) => _ev.preventDefault())
})

// dev-watch tick 180146

// dev-watch tick 180459
