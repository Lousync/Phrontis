import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { SettingsChangedPayload, SettingsOpenDetail, SettingsWindowCommand } from '../../src/types'

const isFillPopup = process.argv.includes('--fill-popup-window')
const fillTheme = isFillPopup
  ? (process.argv.find(a => a.startsWith('--theme=')) || '--theme=dark').split('=')[1]
  : 'dark'

/** 日程与打卡小窗：主进程创建面板窗口时通过 additionalArguments 注入 */
const isDayPanel = process.argv.includes('--day-panel-window')

// 单文件阅读器（v3.66.0）：窗口标记 + 会话 id 由主进程 additionalArguments 注入。
// sessionId 只存在于 preload 闭包，渲染层拿不到其它窗口的会话（也不传 sessionId 参数）。
const isReaderWindow = process.argv.includes('--reader-window')
const readerSessionArg = process.argv.find(a => a.startsWith('--reader-session='))
const readerSessionId = readerSessionArg ? readerSessionArg.slice('--reader-session='.length) : ''

// 独立设置窗口（v3.67.0）：真正的分流靠这个标记；URL 里的 #/settings 只是形态。
const isSettingsWindow = process.argv.includes('--settings-window')

// ── `settings:navigate` 预缓冲（v3.67.0）────────────────────────────────────
// 主进程在 `dom-ready` 就把导航目标发过来，而渲染层要等 SettingsWindowApp 挂载后
// 才订阅 —— 直接 `ipcRenderer.on` + 回调会丢掉这一拍（表象：从「AI 未配模型」进设置
// 窗口落在外观页）。preload 在页面脚本之前执行，这里先接住、订阅时再回放。
const settingsNavigateBuffer: SettingsOpenDetail[] = []
const settingsNavigateSubs = new Set<(detail: SettingsOpenDetail) => void>()
let settingsNavigateWired = false
function wireSettingsNavigate(): void {
  if (settingsNavigateWired) return
  settingsNavigateWired = true
  ipcRenderer.on('settings:navigate', (_e, detail: SettingsOpenDetail | undefined) => {
    const payload: SettingsOpenDetail = detail && typeof detail === 'object' ? detail : {}
    if (settingsNavigateSubs.size === 0) {
      settingsNavigateBuffer.push(payload)
      // 只保留最近几条：正常只会有一条；防主进程异常重复推送时无界增长
      if (settingsNavigateBuffer.length > 8) settingsNavigateBuffer.shift()
      return
    }
    for (const cb of [...settingsNavigateSubs]) {
      try { cb(payload) } catch { /* 单个订阅者出错不影响其余 */ }
    }
  })
}
if (isSettingsWindow) wireSettingsNavigate()

// ── `kb:data-changed` 单点扇出（B-20，2026-09-22）──────────────────────────────
// 改前：`onDataChanged` 每调一次就 `ipcRenderer.on(...)` 一次 ⇒ **订阅者数 = 同屏挂载的
// useDataChanged 组件数**。全仓 38 个调用点（工作台左右栏 / 各 widget / 阅读器 / 书架 / 知识库面板…），
// 同屏十几个是正常稳态，而沙箱里 ipcRenderer 的默认上限是 10 ⇒ 每次会话必刷一条
// `MaxListenersExceededWarning: 11 kb:data-changed listeners added`。
// 危害不在噪声本身，而在它把两种情形混成同一条消息：①同屏订阅者多（正常）
// ②某处订了不复位（**真泄漏**）—— 噪声长期在场后，真泄漏来了没人认得出。
// 现在：无论多少订阅者，ipcRenderer 上永远只有 1 个监听者，广播也只在入口解一次。
const dataChangedSubs = new Set<(payload: { scope: string }) => void>()
let dataChangedWired = false
let dataChangedLeakWarned = false
/** 稳态观测值十几个（全仓 38 个调用点，实际同屏不可能全挂上）；越过它才提示，避免又变成常态噪声 */
const DATA_CHANGED_SUB_SOFT_MAX = 50
function wireDataChanged() {
  if (dataChangedWired) return
  dataChangedWired = true
  ipcRenderer.on('kb:data-changed', (_e, payload: { scope: string }) => {
    // 遍历副本：某个订阅者在回调里退订（组件恰好此刻卸载）不该让后面的订阅者漏掉这一拍
    for (const cb of [...dataChangedSubs]) {
      try { cb(payload) } catch { /* 单个订阅者出错不影响其余 */ }
    }
  })
}

const api = {
  /**
   * 宿主平台（2026-10-19 · Linux 平台化阶段 2）。渲染层据此隐藏平台不支持的能力 ——
   * 目前只有一处：Linux 不提供应用内更新（决策 #6，主进程侧也已硬拒，见 electron/lib/updateService.ts）。
   * 用 process.platform 而不是 navigator.platform：后者在 Electron 里给的是渲染进程视角的
   * 粗粒度值（Linux 上也可能报 "Linux x86_64"，且会随 UA 伪造漂移），主进程口径才是判据本身。
   */
  platform: process.platform,
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
  // 文件树「粘贴」：主进程直接读系统剪贴板里的文件 URI 列表（Linux 非可编辑焦点下
  // Chromium 不派发 paste 事件，右键菜单也没有事件，故不能再依赖 clipboardData.files）
  readClipboardFilePaths: () => ipcRenderer.invoke('clipboard:readFilePaths'),
  // 旧通道（webContents.paste 补发）；2026-10-20 起文件树不再使用，保留给既有调用方
  pasteFromClipboard: () => ipcRenderer.invoke('clipboard:paste'),
  copyImage: (src: { path?: string; dataUrl?: string }) => ipcRenderer.invoke('clipboard:copyImage', src),
  clearClipboardIfEqual: (text: string) => ipcRenderer.invoke('clipboard:clearIfEqual', text),
  copyText: (text: string) => ipcRenderer.invoke('clipboard:writeText', text),
  readClipboardText: () => ipcRenderer.invoke('clipboard:readText'),
  minimize: () => ipcRenderer.invoke('window:minimize'),
  maximize: () => ipcRenderer.invoke('window:maximize'),
  close: () => ipcRenderer.invoke('window:close'),
  isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
  resizeForSidebar: (width: number, animate?: boolean) => ipcRenderer.invoke('window:resizeForSidebar', width, animate),
  onMaximizeChange: (cb: (v: boolean) => void) => {
    ipcRenderer.on('window:maximizeChange', (_e, v) => cb(v))
  },
  setFullscreen: (flag: boolean) => ipcRenderer.invoke('window:set-fullscreen', flag),
  onFullscreenChange: (cb: (v: boolean) => void) => {
    ipcRenderer.on('window:fullscreenChange', (_e, v) => cb(v))
  },
  setAlwaysOnTop: (onTop: boolean) => ipcRenderer.invoke('window:setAlwaysOnTop', onTop),
  // UI 优化条目1.7：最大化边缘拖拽恢复（渲染层热区 mousedown 启动 / window mouseup 收尾）
  edgeResizeStart: (edge: string) => ipcRenderer.invoke('window:edgeResizeStart', edge),
  edgeResizeEnd: () => ipcRenderer.invoke('window:edgeResizeEnd'),
  isAlwaysOnTop: () => ipcRenderer.invoke('window:isAlwaysOnTop'),
  reloadWindow: () => ipcRenderer.invoke('window:reload'),
  // ===== 独立设置窗口（v3.67.0）=====
  isSettingsWindow,
  openSettingsWindow: (detail?: SettingsOpenDetail) => ipcRenderer.invoke('settings-window:open', detail),
  onSettingsNavigate: (cb: (detail: SettingsOpenDetail) => void) => {
    wireSettingsNavigate()
    settingsNavigateSubs.add(cb)
    if (settingsNavigateBuffer.length > 0) {
      const pending = settingsNavigateBuffer.splice(0, settingsNavigateBuffer.length)
      for (const detail of pending) {
        try { cb(detail) } catch { /* 单个订阅者出错不影响其余 */ }
      }
    }
    return () => { settingsNavigateSubs.delete(cb) }
  },
  onSettingsChanged: (cb: (p: SettingsChangedPayload) => void) => {
    const handler = (_e: unknown, p: SettingsChangedPayload) => cb(p)
    ipcRenderer.on('settings:changed', handler)
    return () => { ipcRenderer.removeListener('settings:changed', handler) }
  },
  sendMainCommand: (payload: SettingsWindowCommand) => {
    ipcRenderer.send('settings-window:main-command', payload)
  },
  getSetting: (key: string) => ipcRenderer.invoke('settings:get', key),
  getAllSettings: () => ipcRenderer.invoke('settings:getAll'),
  setSetting: (key: string, value: unknown) => ipcRenderer.invoke('settings:set', key, value),
  openDirDialog: () => ipcRenderer.invoke('dialog:openDir'),
  clearAllData: () => ipcRenderer.invoke('db:clearAllData'),
  getEntries: (filter: unknown) => ipcRenderer.invoke('db:getEntries', filter),
  getEntryById: (id: string) => ipcRenderer.invoke('db:getEntryById', id),
  createEntry: (data: unknown) => ipcRenderer.invoke('db:createEntry', data),
  updateEntry: (id: string, data: unknown) => ipcRenderer.invoke('db:updateEntry', id, data),
  deleteEntry: (id: string) => ipcRenderer.invoke('db:deleteEntry', id),
  toggleEntryStar: (id: string) => ipcRenderer.invoke('db:toggleEntryStar', id),
  searchEntries: (query: string) => ipcRenderer.invoke('db:searchEntries', query),
  getTags: () => ipcRenderer.invoke('db:getTags'),
  createTag: (name: string, color?: string) => ipcRenderer.invoke('db:createTag', name, color),
  deleteTag: (id: string) => ipcRenderer.invoke('db:deleteTag', id),

  // schedule
  getScheduleTodos: (date: string) => ipcRenderer.invoke('schedule:getTodos', date),
  getScheduleDates: (yearMonth: string) => ipcRenderer.invoke('schedule:getDatesWithTodos', yearMonth),
  getScheduleMonthTodos: (yearMonth: string) => ipcRenderer.invoke('schedule:getMonthTodos', yearMonth),
  getScheduleOverdue: (today: string) => ipcRenderer.invoke('schedule:getOverdue', today),
  getScheduleDeadlineCounts: (yearMonth: string) => ipcRenderer.invoke('schedule:getDeadlineCounts', yearMonth),
  getScheduleSubtasks: (parentId: string) => ipcRenderer.invoke('schedule:getSubtasks', parentId),
  getScheduleUnscheduledTodos: () => ipcRenderer.invoke('schedule:getUnscheduledTodos'),
  getScheduleWeekTodos: (weekStart: string, weekEnd: string) => ipcRenderer.invoke('schedule:getWeekTodos', weekStart, weekEnd),
  getAllScheduleTodos: () => ipcRenderer.invoke('schedule:getAllTodos'),
  createScheduleTodo: (data: unknown) => ipcRenderer.invoke('schedule:createTodo', data),
  updateScheduleTodo: (id: string, data: unknown) => ipcRenderer.invoke('schedule:updateTodo', id, data),
  deleteScheduleTodo: (id: string) => ipcRenderer.invoke('schedule:deleteTodo', id),
  getScheduleTags: () => ipcRenderer.invoke('schedule:getTags'),
  createScheduleTag: (name: string, color?: string) => ipcRenderer.invoke('schedule:createTag', name, color),
  deleteScheduleTag: (id: string) => ipcRenderer.invoke('schedule:deleteTag', id),
  listScheduleWorkflows: () => ipcRenderer.invoke('schedule:listWorkflows'),
  getScheduleWorkflow: (id: string) => ipcRenderer.invoke('schedule:getWorkflow', id),
  getScheduleWorkflowByTask: (taskId: string) => ipcRenderer.invoke('schedule:getWorkflowByTask', taskId),
  createScheduleWorkflow: (data: unknown) => ipcRenderer.invoke('schedule:createWorkflow', data),
  updateScheduleWorkflow: (id: string, data: unknown, expectedUpdatedAt?: string) => ipcRenderer.invoke('schedule:updateWorkflow', id, data, expectedUpdatedAt),
  restoreScheduleWorkflow: (snapshot: unknown) => ipcRenderer.invoke('schedule:restoreWorkflow', snapshot),
  deleteScheduleWorkflow: (id: string) => ipcRenderer.invoke('schedule:deleteWorkflow', id),
  addScheduleWorkflowStage: (workflowId: string, data: unknown) => ipcRenderer.invoke('schedule:addWorkflowStage', workflowId, data),
  updateScheduleWorkflowStage: (workflowId: string, stageId: string, data: unknown, expectedUpdatedAt?: string) => ipcRenderer.invoke('schedule:updateWorkflowStage', workflowId, stageId, data, expectedUpdatedAt),
  deleteScheduleWorkflowStage: (workflowId: string, stageId: string) => ipcRenderer.invoke('schedule:deleteWorkflowStage', workflowId, stageId),
  reorderScheduleWorkflowStages: (workflowId: string, orderedIds: string[]) => ipcRenderer.invoke('schedule:reorderWorkflowStages', workflowId, orderedIds),
  addScheduleWorkflowCheckpoint: (workflowId: string, stageId: string, data: unknown) => ipcRenderer.invoke('schedule:addWorkflowCheckpoint', workflowId, stageId, data),
  updateScheduleWorkflowCheckpoint: (workflowId: string, stageId: string, checkpointId: string, data: unknown) => ipcRenderer.invoke('schedule:updateWorkflowCheckpoint', workflowId, stageId, checkpointId, data),
  deleteScheduleWorkflowCheckpoint: (workflowId: string, stageId: string, checkpointId: string) => ipcRenderer.invoke('schedule:deleteWorkflowCheckpoint', workflowId, stageId, checkpointId),
  scheduleRecurringList: () => ipcRenderer.invoke('schedule:recurringList'),
  scheduleRecurringCreate: (input: unknown) => ipcRenderer.invoke('schedule:recurringCreate', input),
  scheduleRecurringUpdate: (id: string, patch: unknown) => ipcRenderer.invoke('schedule:recurringUpdate', id, patch),
  scheduleRecurringDelete: (id: string) => ipcRenderer.invoke('schedule:recurringDelete', id),
  scheduleRecurringSettle: () => ipcRenderer.invoke('schedule:recurringSettle'),
  scheduleRecurringUndoSettle: (todoIds: string[], restore: unknown) => ipcRenderer.invoke('schedule:recurringUndoSettle', todoIds, restore),
  /** 日程截止提醒的系统通知被点击 → 主窗口切到日程模块（主进程 scheduleReminder.ts 发出） */
  onScheduleReminderClick: (cb: () => void) => {
    const handler = () => cb()
    ipcRenderer.on('schedule:reminderClick', handler)
    return () => { ipcRenderer.removeListener('schedule:reminderClick', handler) }
  },

  // intel（v3.12.0 情报模块；业务转发 lib/intel/intelStore）
  intelGetItems: () => ipcRenderer.invoke('intel:getItems'),
  intelRefresh: (source?: string) => ipcRenderer.invoke('intel:refresh', source),
  intelTranslate: (ids: string[]) => ipcRenderer.invoke('intel:translate', ids),
  intelToggleFav: (id: string) => ipcRenderer.invoke('intel:toggleFav', id),
  intelGetArticle: (id: string) => ipcRenderer.invoke('intel:getArticle', id),
  intelSetAiRec: (rec: unknown) => ipcRenderer.invoke('intel:setAiRec', rec),
  intelClearAiRec: () => ipcRenderer.invoke('intel:clearAiRec'),
  intelSetFilter: (filter: unknown) => ipcRenderer.invoke('intel:setFilter', filter),
  intelSaveAsNote: (id: string) => ipcRenderer.invoke('intel:saveAsNote', id),
  intelListCustomSources: () => ipcRenderer.invoke('intel:listCustomSources'),
  intelAddCustomSource: (d: unknown) => ipcRenderer.invoke('intel:addCustomSource', d),
  intelRemoveCustomSource: (id: string) => ipcRenderer.invoke('intel:removeCustomSource', id),
  intelToggleCustomSource: (id: string) => ipcRenderer.invoke('intel:toggleCustomSource', id),

  // knowledge (Scheme A)
  getKnowledgeCategories: () => ipcRenderer.invoke('knowledge:getCategories'),
  createKnowledgeCategory: (data: unknown) => ipcRenderer.invoke('knowledge:createCategory', data),
  updateKnowledgeCategory: (id: string, data: unknown) => ipcRenderer.invoke('knowledge:updateCategory', id, data),
  deleteKnowledgeCategory: (id: string) => ipcRenderer.invoke('knowledge:deleteCategory', id),
  getKnowledgePages: (categoryId?: string | null) => ipcRenderer.invoke('knowledge:getPages', categoryId),
  knowledgeFindByRel: (relPath: string) => ipcRenderer.invoke('knowledge:findByRel', relPath),
  // 索引 warnings（.ignore 坏行/规则未命中）：知识库 UI 消费（2026-09-08 §10.1）
  getKnowledgeIndexWarnings: () => ipcRenderer.invoke('knowledge:getIndexWarnings'),
  // F-7 临时真机诊断（2026-11-26）：页面 id 查不到时把索引/磁盘对照写进 userData/note-load-debug.log
  logNoteLoadMiss: (input: unknown) => ipcRenderer.invoke('debug:noteLoadMiss', input),
  // 虚拟主题（2026-11-14）：只读写 topics.json，不碰页面文件
  getKnowledgeTopics: () => ipcRenderer.invoke('knowledge:topics:list'),
  createKnowledgeTopic: (data: unknown) => ipcRenderer.invoke('knowledge:topics:create', data),
  updateKnowledgeTopic: (id: string, patch: unknown) => ipcRenderer.invoke('knowledge:topics:update', id, patch),
  deleteKnowledgeTopic: (id: string) => ipcRenderer.invoke('knowledge:topics:delete', id),
  patchKnowledgeTopicMembers: (id: string, patch: unknown) => ipcRenderer.invoke('knowledge:topics:members', id, patch),
  getKnowledgePageById: (id: string) => ipcRenderer.invoke('knowledge:getPageById', id),
  createKnowledgePage: (data: unknown) => ipcRenderer.invoke('knowledge:createPage', data),
  updateKnowledgePage: (id: string, data: unknown) => ipcRenderer.invoke('knowledge:updatePage', id, data),
  deleteKnowledgePage: (id: string) => ipcRenderer.invoke('knowledge:deletePage', id),
  searchKnowledgePages: (q: string) => ipcRenderer.invoke('knowledge:searchPages', q),
  getKnowledgeBacklinks: (pageId: string) => ipcRenderer.invoke('knowledge:getBacklinks', pageId),
  getKnowledgeBacklinkContext: (pageId: string) => ipcRenderer.invoke('knowledge:getBacklinkContext', pageId),
  getKnowledgeSimilarPages: (pageId: string) => ipcRenderer.invoke('knowledge:similarPages', pageId),
  /** 语义索引状态（B2 感知模式弱提示用：configured=false → 只走关键词路） */
  getSemanticStatus: () => ipcRenderer.invoke('knowledge:semanticStatus'),
  getKnowledgeManualLinks: (pageId: string) => ipcRenderer.invoke('knowledge:getManualLinks', pageId),
  addKnowledgeManualLink: (pageId: string, targetId: string) => ipcRenderer.invoke('knowledge:addManualLink', pageId, targetId),
  removeKnowledgeManualLink: (a: string, b: string) => ipcRenderer.invoke('knowledge:removeManualLink', a, b),
  updateKnowledgeLinks: (pageId: string, linkedTitles: string[]) => ipcRenderer.invoke('knowledge:updateLinks', pageId, linkedTitles),
  getKnowledgeTags: () => ipcRenderer.invoke('knowledge:getTags'),
  getKnowledgeGraph: () => ipcRenderer.invoke('knowledge:getGraph'),
  getGraphViewConfig: () => ipcRenderer.invoke('graphView:getConfig'),
  updateGraphViewConfig: (patch: Record<string, unknown>) => ipcRenderer.invoke('graphView:updateConfig', patch),
  createKnowledgeTag: (n: string, c?: string) => ipcRenderer.invoke('knowledge:createTag', n, c),
  deleteKnowledgeTag: (id: string) => ipcRenderer.invoke('knowledge:deleteTag', id),
  toggleKnowledgeStar: (id: string) => ipcRenderer.invoke('knowledge:toggleStar', id),
  getKnowledgeStarredPages: () => ipcRenderer.invoke('knowledge:getStarredPages'),
  moveKnowledgePage: (id: string, direction: string) => ipcRenderer.invoke('knowledge:movePage', id, direction),
  reorderKnowledgePage: (id: string, targetIndex: number) => ipcRenderer.invoke('knowledge:reorderPage', id, targetIndex),
  moveKnowledgeCategory: (id: string, direction: string) => ipcRenderer.invoke('knowledge:moveCategory', id, direction),
  duplicateKnowledgePage: (data: unknown) => ipcRenderer.invoke('knowledge:duplicatePage', data),
  duplicateKnowledgeCategory: (data: unknown) => ipcRenderer.invoke('knowledge:duplicateCategory', data),

  // import
  showImportOpenDialog: () => ipcRenderer.invoke('import:showOpenDialog'),
  readImportFiles: (paths: string[]) => ipcRenderer.invoke('import:readFiles', paths),
  importPdf: (base64: string, fileName: string) => ipcRenderer.invoke('import:importPdf', base64, fileName),
  importPdfFile: (filePath: string) => ipcRenderer.invoke('import:importPdfFile', filePath),
  importBinary: (base64: string, fileName: string, fileType: string) => ipcRenderer.invoke('import:importBinary', base64, fileName, fileType),
  importBinaryFile: (filePath: string, fileType: string) => ipcRenderer.invoke('import:importBinaryFile', filePath, fileType),
  showFolderDialog: () => ipcRenderer.invoke('import:showFolderDialog'),
  importFolder: (folderPath: string, parentCategoryId: string | null) => ipcRenderer.invoke('import:importFolder', folderPath, parentCategoryId),
  openExternal: (filePath: string) => ipcRenderer.invoke('app:openExternal', filePath),
  getAppVersion: () => ipcRenderer.invoke('app:getVersion'),
  checkForUpdate: () => ipcRenderer.invoke('update:check'),
  downloadUpdate: (url: string, name: string, size?: number) => ipcRenderer.invoke('update:download', url, name, size),
  installUpdate: (filePath: string) => ipcRenderer.invoke('update:install', filePath),
  updatePauseDownload: () => ipcRenderer.invoke('update:pauseDownload'),
  updateCancelDownload: () => ipcRenderer.invoke('update:cancelDownload'),
  onUpdateDownloadProgress: (cb: (p: { percent: number; receivedBytes: number; totalBytes: number }) => void) => {
    const handler = (_e: unknown, p: { percent: number; receivedBytes: number; totalBytes: number }) => cb(p)
    ipcRenderer.on('update:download-progress', handler)
    return () => { ipcRenderer.removeListener('update:download-progress', handler) }
  },
  onUpdateDownloadStage: (cb: (p: { stage: 'downloading' | 'verifying' | 'switching' }) => void) => {
    const handler = (_e: unknown, p: { stage: 'downloading' | 'verifying' | 'switching' }) => cb(p)
    ipcRenderer.on('update:download-stage', handler)
    return () => { ipcRenderer.removeListener('update:download-stage', handler) }
  },
  // 更新说明（VS Code 式 tab）：清单来自 CHANGELOG，阅读记录落仓库 .knowbase/modules/release-notes/
  getReleaseNotesState: () => ipcRenderer.invoke('releaseNotes:getState'),
  markReleaseNotesShown: (version: string) => ipcRenderer.invoke('releaseNotes:markShown', version),
  getReleaseNote: (version: string) => ipcRenderer.invoke('releaseNotes:get', version),
  listReleaseNotes: () => ipcRenderer.invoke('releaseNotes:list'),
  pluginFetchRegistry: () => ipcRenderer.invoke('plugin:fetchRegistry'),
  pluginInstall: (url: string, grantedCapabilities?: string[]) => ipcRenderer.invoke('plugin:install', url, grantedCapabilities),
  onPluginDownloadProgress: (cb: (p: { key: string; received: number; total: number; percent: number; host?: string }) => void) => {
    const handler = (_e: unknown, p: { key: string; received: number; total: number; percent: number; host?: string }) => cb(p)
    ipcRenderer.on('plugin:download-progress', handler)
    return () => { ipcRenderer.removeListener('plugin:download-progress', handler) }
  },
  /** 插件集合变化（安装/卸载/启停/内置落位）——后台 code 宿主与插件页监听 */
  onPluginInstalledChanged: (cb: () => void) => {
    const handler = () => cb()
    ipcRenderer.on('plugin:installed-changed', handler)
    return () => { ipcRenderer.removeListener('plugin:installed-changed', handler) }
  },
  /** AI vault 写工具落盘后的外部变更通知（编辑器正打开该文件时弹三选），payload {relPath, mtimeMs} */
  onWsExternalChange: (cb: (p: { relPath: string; mtimeMs?: number }) => void) => {
    const handler = (_e: unknown, p: { relPath: string; mtimeMs?: number }) => cb(p)
    ipcRenderer.on('ws:external-change', handler)
    return () => { ipcRenderer.removeListener('ws:external-change', handler) }
  },
  /** v3.2.0 条目 ④：仓库目录的文件系统变更（外部改动触发，主进程 fsWatcher 广播）。
   *  relPaths = 本次变更涉及的仓库内 posix 相对路径（拼不出时为空数组 = 「可能有任意变化」）；
   *  watcherError 仅在监听降级（仓库被删 / 网络盘）时出现一次。 */
  onWsFsChanged: (cb: (p: { relPaths: string[]; watcherError?: string }) => void) => {
    const handler = (_e: unknown, p: { relPaths: string[]; watcherError?: string }) => cb(p)
    ipcRenderer.on('ws:fs-changed', handler)
    return () => { ipcRenderer.removeListener('ws:fs-changed', handler) }
  },
  pluginInstallFromFile: (grantedCapabilities?: string[]) => ipcRenderer.invoke('plugin:installFromFile', grantedCapabilities),
  pluginInstallBundledSample: (filename: string, grantedCapabilities?: string[]) => ipcRenderer.invoke('plugin:installBundledSample', filename, grantedCapabilities),
  pluginListInstalled: () => ipcRenderer.invoke('plugin:listInstalled'),
  pluginSetEnabled: (id: string, enabled: boolean) => ipcRenderer.invoke('plugin:setEnabled', id, enabled),
  pluginUninstall: (id: string) => ipcRenderer.invoke('plugin:uninstall', id),
  pluginGetContribution: (id: string, key: string) => ipcRenderer.invoke('plugin:getContribution', id, key),
  pluginListViews: (slot: unknown) => ipcRenderer.invoke('plugin:listViews', slot),
  pluginListPets: () => ipcRenderer.invoke('plugin:listPets'),
  pluginListMascots: () => ipcRenderer.invoke('plugin:listMascots'),
  pluginListDashboardWidgets: () => ipcRenderer.invoke('plugin:listDashboardWidgets'),
  pluginListCommands: () => ipcRenderer.invoke('plugin:listCommands'),
  pluginListRenderers: () => ipcRenderer.invoke('plugin:listRenderers'),
  pluginGetSettingsSchema: (id: string) => ipcRenderer.invoke('plugin:getSettingsSchema', id),
  pluginGetSettingValues: (id: string) => ipcRenderer.invoke('plugin:getSettingValues', id),
  pluginSetSettingValue: (id: string, key: string, value: unknown) => ipcRenderer.invoke('plugin:setSettingValue', id, key, value),
  /** 宿主事件推送（plugin-phase1-design C4）：主进程已按订阅过滤，这里按 pluginId 转发给常驻 Worker */
  onPluginEvent: (cb: (p: { pluginId: string; event: string; payload: unknown; dropped?: number }) => void) => {
    const handler = (_e: unknown, p: { pluginId: string; event: string; payload: unknown; dropped?: number }) => cb(p)
    ipcRenderer.on('plugin:event', handler)
    return () => { ipcRenderer.removeListener('plugin:event', handler) }
  },
  pluginListDeleteFxSkins: () => ipcRenderer.invoke('plugin:listDeleteFxSkins'),
  // C 级模块插件:自有数据表读写(结构化 CRUD,主进程校验 data 能力)
  pluginDataQuery: (pluginId: string, table: string, opts: unknown) => ipcRenderer.invoke('pluginData:query', pluginId, table, opts),
  pluginDataInsert: (pluginId: string, table: string, row: unknown) => ipcRenderer.invoke('pluginData:insert', pluginId, table, row),
  pluginDataUpdate: (pluginId: string, table: string, rowId: string | number, patch: unknown) => ipcRenderer.invoke('pluginData:update', pluginId, table, rowId, patch),
  pluginDataDelete: (pluginId: string, table: string, rowId: string | number) => ipcRenderer.invoke('pluginData:delete', pluginId, table, rowId),
  // v2 协议: Plugin Host Gateway（token 会话 + 主进程单点裁决；PluginFrame 转发）
  hostBridgeOpen: (pluginId: string) => ipcRenderer.invoke('host:bridge-open', pluginId),
  hostBridgeClose: (token: string) => ipcRenderer.invoke('host:bridge-close', token),
  hostRpc: (msg: { token: string; id: string; method: string; params?: unknown }) => ipcRenderer.invoke('host:rpc', msg),
  // AI tools (ToolRegistry)
  aiToolsList: () => ipcRenderer.invoke('aiTools:list'),
  aiToolsInvoke: (name: string, args?: unknown) => ipcRenderer.invoke('aiTools:invoke', name, args),
  aiToolsGetUsage: () => ipcRenderer.invoke('aiTools:getUsage'),
  aiToolsGetRecentAudit: (limit?: number) => ipcRenderer.invoke('aiTools:getRecentAudit', limit),
  // 工作区信任 + AI 文件策略（P0-A/B）
  aiTrustGet: () => ipcRenderer.invoke('aiTrust:get'),
  aiTrustSet: (patch: unknown) => ipcRenderer.invoke('aiTrust:set', patch),
  aiTrustRevoke: () => ipcRenderer.invoke('aiTrust:revoke'),
  aiPolicyGet: () => ipcRenderer.invoke('aiPolicy:get'),
  aiPolicySet: (patch: unknown) => ipcRenderer.invoke('aiPolicy:set', patch),
  aiPermissionGet: () => ipcRenderer.invoke('aiPermission:get'),
  // MCP servers
  mcpListServers: () => ipcRenderer.invoke('mcp:listServers'),
  mcpAddServer: (draft: unknown) => ipcRenderer.invoke('mcp:addServer', draft),
  mcpUpdateServer: (id: string, patch: unknown) => ipcRenderer.invoke('mcp:updateServer', id, patch),
  mcpRemoveServer: (id: string) => ipcRenderer.invoke('mcp:removeServer', id),
  mcpToggleServer: (id: string, enabled: boolean) => ipcRenderer.invoke('mcp:toggleServer', id, enabled),
  mcpListTools: (id: string) => ipcRenderer.invoke('mcp:listTools', id),
  mcpRefreshTools: (id: string) => ipcRenderer.invoke('mcp:refreshTools', id),
  mcpTestConnection: (draft: unknown) => ipcRenderer.invoke('mcp:testConnection', draft),
  // Skills
  aiToolsListSkills: () => ipcRenderer.invoke('aiTools:listSkills'),
  aiToolsCopySkillPrompt: (pluginId: string, skillId: string) => ipcRenderer.invoke('aiTools:copySkillPrompt', pluginId, skillId),
  aiToolsInstallSkill: (data: Uint8Array, fileName?: string) => ipcRenderer.invoke('aiTools:installSkill', data, fileName),
  aiToolsInstallSkillFromFile: () => ipcRenderer.invoke('aiTools:installSkillFromFile'),
  aiToolsInstallSkillFromFolder: () => ipcRenderer.invoke('aiTools:installSkillFromFolder'),
  aiToolsUninstallSkill: (id: string) => ipcRenderer.invoke('aiTools:uninstallSkill', id),
  aiToolsToggleSkill: (registryName: string, enabled: boolean) => ipcRenderer.invoke('aiTools:toggleSkill', registryName, enabled),
  // 右侧查看器 · 网页页签（P4）：真实网页跑在主进程 WebContentsView 里，网页只认 http/https
  webPaneCreate: (payload: unknown) => ipcRenderer.invoke('webPane:create', payload),
  webPaneSetUrl: (id: string, url: string) => ipcRenderer.invoke('webPane:setUrl', id, url),
  webPaneSetBounds: (id: string, bounds: unknown) => ipcRenderer.invoke('webPane:setBounds', id, bounds),
  webPaneSetVisible: (id: string, visible: boolean) => ipcRenderer.invoke('webPane:setVisible', id, visible),
  webPaneHideAll: () => ipcRenderer.invoke('webPane:hideAll'),
  webPaneBack: (id: string) => ipcRenderer.invoke('webPane:back', id),
  webPaneForward: (id: string) => ipcRenderer.invoke('webPane:forward', id),
  webPaneReload: (id: string) => ipcRenderer.invoke('webPane:reload', id),
  webPaneClose: (id: string) => ipcRenderer.invoke('webPane:close', id),
  webPaneState: (id: string) => ipcRenderer.invoke('webPane:state', id),
  webPaneClearData: () => ipcRenderer.invoke('webPane:clearData'),
  webPaneDisposeAll: () => ipcRenderer.invoke('webPane:disposeAll'),
  onWebPaneChanged: (cb: (p: unknown) => void) => {
    const handler = (_e: unknown, p: unknown) => cb(p)
    ipcRenderer.on('webPane:changed', handler)
    return () => { ipcRenderer.removeListener('webPane:changed', handler) }
  },
  // Model gateway + agent
  llmListProviders: () => ipcRenderer.invoke('llm:listProviders'),
  llmSaveProvider: (draft: unknown) => ipcRenderer.invoke('llm:saveProvider', draft),
  llmRemoveProvider: (id: string) => ipcRenderer.invoke('llm:removeProvider', id),
  llmToggleProvider: (id: string, enabled: boolean) => ipcRenderer.invoke('llm:toggleProvider', id, enabled),
  llmTestConnection: (draft: unknown) => ipcRenderer.invoke('llm:testConnection', draft),
  // 模型条目（P3）：配置侧独立于请求链路；不含 Key
  llmCatalogList: () => ipcRenderer.invoke('llm:catalog:list'),
  llmCatalogMigrate: (recentSpecs?: string[]) => ipcRenderer.invoke('llm:catalog:migrate', recentSpecs),
  llmCatalogSave: (input: unknown) => ipcRenderer.invoke('llm:catalog:save', input),
  llmCatalogRemove: (id: string) => ipcRenderer.invoke('llm:catalog:remove', id),
  llmCatalogAdoptRefs: (from: string, to: string) => ipcRenderer.invoke('llm:catalog:adoptRefs', from, to),
  llmCatalogTest: (id: string) => ipcRenderer.invoke('llm:catalog:test', id),
  llmCatalogSetDefault: (id: string | null) => ipcRenderer.invoke('llm:catalog:setDefault', id),
  llmCatalogSetWorkspace: (wsId: string, patch: unknown) => ipcRenderer.invoke('llm:catalog:setWorkspace', wsId, patch),
  // 账号（端点内部的第二层，2026-10-13）：同一端点换一把 Key，地址/协议/请求头/模型清单全复用
  llmAddAccount: (payload: unknown) => ipcRenderer.invoke('llm:addAccount', payload),
  llmSetActiveAccount: (providerId: string, accountId: string) => ipcRenderer.invoke('llm:setActiveAccount', providerId, accountId),
  llmUpdateAccount: (payload: unknown) => ipcRenderer.invoke('llm:updateAccount', payload),
  llmRemoveAccount: (providerId: string, accountId: string) => ipcRenderer.invoke('llm:removeAccount', providerId, accountId),
  llmTestAccount: (providerId: string, accountId: string) => ipcRenderer.invoke('llm:testAccount', providerId, accountId),
  llmRefreshModels: (id: string) => ipcRenderer.invoke('llm:refreshModels', id),
  llmAddModel: (id: string, model: string) => ipcRenderer.invoke('llm:addModel', id, model),
  llmSetDefaultModel: (value: string) => ipcRenderer.invoke('llm:setDefaultModel', value),
  llmVisionModels: () => ipcRenderer.invoke('llm:visionModels'),
  llmVisionChatCapable: (spec?: string) => ipcRenderer.invoke('llm:visionChatCapable', spec),
  llmTestModel: (providerId: string, model: string) => ipcRenderer.invoke('llm:testModel', { providerId, model }),
  llmGetUsage: () => ipcRenderer.invoke('llm:getUsage'),
  llmReasoningCapable: (model: string) => ipcRenderer.invoke('llm:reasoningCapable', model),
  // 划词翻译 / 离线词典
  dictLookup: (word: string) => ipcRenderer.invoke('dict:lookup', word),
  dictStatus: () => ipcRenderer.invoke('dict:status'),
  translateInvoke: (req: unknown) => ipcRenderer.invoke('translate:invoke', req),
  // PDF 工具箱
  pdfMerge: (files: Array<{ name: string; data: Uint8Array }>) => ipcRenderer.invoke('pdf:merge', files),
  pdfOrganize: (payload: { data: Uint8Array; pages: number[]; rotations?: Record<string, number> }) => ipcRenderer.invoke('pdf:organize', payload),
  pdfExport: (payload: { data: Uint8Array; defaultName: string; kind?: 'pdf' | 'txt' }) => ipcRenderer.invoke('pdf:export', payload),
  docsPptxPages: (relPath: string) => ipcRenderer.invoke('docs:pptxPages', relPath),
  agentChat: (req: { sessionId: string; message: string; context?: unknown; chatId?: string; source?: string; modelId?: string; effort?: string; skillName?: string; teachMode?: string; reading?: unknown }) => ipcRenderer.invoke('agent:chat', req),
  agentRegenerate: (req: { sessionId: string; context?: unknown; chatId?: string; effort?: string }) => ipcRenderer.invoke('agent:regenerate', req),
  // A 方案：从断点续跑（中断卡上的「继续」）；不追加用户消息，现场由主进程一次性 claim
  agentResume: (req: { sessionId: string; context?: unknown; chatId?: string; source?: string; modelId?: string; effort?: string }) => ipcRenderer.invoke('agent:resume', req),
  agentStartScene: (req: { sessionId: string; context?: unknown; chatId?: string; source?: string; modelId?: string }) => ipcRenderer.invoke('agent:startScene', req),
  agentEditMessage: (req: { sessionId: string; messageId: string; message: string; context?: unknown; chatId?: string; effort?: string }) => ipcRenderer.invoke('agent:editMessage', req),
  agentDeleteMessage: (sessionId: string, messageId: string) => ipcRenderer.invoke('agent:deleteMessage', { sessionId, messageId }),
  /** 会话压缩（/compress 指令 + 自动预检共用）：折叠检查点后旧轮为纪要并推进检查点 */
  agentCompressSession: (req: { sessionId: string; modelId?: string; providerId?: string; effort?: string }) => ipcRenderer.invoke('agent:compressSession', req),
  agentAbort: (chatId: string) => ipcRenderer.invoke('agent:abort', chatId),
  // N-3 多对话并行：按会话停止 + 会话运行态广播（assistant:runstate，全窗口）
  agentAbortSession: (sessionId: string) => ipcRenderer.invoke('agent:abortSession', sessionId),
  onAssistantRunState: (cb: (p: unknown) => void) => {
    const handler = (_e: unknown, p: unknown) => cb(p)
    ipcRenderer.on('assistant:runstate', handler)
    return () => { ipcRenderer.removeListener('assistant:runstate', handler) }
  },
  /** B4 编辑器内联建议：手动触发一次续写建议（独立于对话历史，不进 prompt cache 前缀） */
  aiInlineSuggestRun: (req: { requestId: string; text: string; offset: number; relPath?: string; modelId?: string; providerId?: string; effort?: string }) => ipcRenderer.invoke('ai:inlineSuggest:run', req),
  /** B4 取消在途建议请求（切文档 / 编辑器卸载 / 新请求顶替） */
  aiInlineSuggestCancel: (requestId: string) => ipcRenderer.invoke('ai:inlineSuggest:cancel', requestId),
  /** AgentRunner 实时过程步骤（chatId 过滤后驱动前端活动气泡；sessionId 供渲染层按会话分桶） */
  onAgentStep: (cb: (p: { chatId: string; sessionId: string; step: unknown }) => void) => {
    const handler = (_e: unknown, p: { chatId: string; sessionId: string; step: unknown }) => cb(p)
    ipcRenderer.on('agent:step', handler)
    return () => { ipcRenderer.removeListener('agent:step', handler) }
  },
  /** 流式增量（思考链 / 正文 / 工具进行中；主进程已按 40ms·64 字符合批） */
  onAgentStream: (cb: (p: { chatId: string; sessionId: string; event: unknown }) => void) => {
    const handler = (_e: unknown, p: { chatId: string; sessionId: string; event: unknown }) => cb(p)
    ipcRenderer.on('agent:stream', handler)
    return () => { ipcRenderer.removeListener('agent:stream', handler) }
  },
  agentSessions: () => ipcRenderer.invoke('agent:sessions'),
  agentNewSession: (title?: string, source?: string) => ipcRenderer.invoke('agent:newSession', title, source),
  agentMessages: (sessionId: string) => ipcRenderer.invoke('agent:messages', sessionId),
  // 存量会话认领的一次性告知（会话随仓库走）；取走即删
  agentTakeAdoptNotice: () => ipcRenderer.invoke('agent:takeAdoptNotice'),
  // AI 用量 / 会话文件改动（v3.4.0 批次5）：右栏 token 面板只读
  agentUsageGet: () => ipcRenderer.invoke('agent:usage:get'),
  agentUsageModels: () => ipcRenderer.invoke('agent:usage:models'),
  // 账户级远程额度（v3.9.0 用量模块）：llm:quota:get
  llmGetQuota: (opts?: { providerId?: string; accountIds?: string[]; force?: boolean }) => ipcRenderer.invoke('llm:quota:get', opts),
  // 用量看板聚合（v3.9.0 用量模块）：usage:dashboard
  usageDashboard: (win: 30 | 90 | 365 | 'all') => ipcRenderer.invoke('usage:dashboard', win),
  agentSessionChanges: (sessionId?: string) => ipcRenderer.invoke('agent:sessionChanges:get', sessionId),
  // AI助手变更方案（v3.9.0）：预览 / 应用 / 丢弃 / 整任务回滚
  aiAssistantPlanGet: (sessionId: string) => ipcRenderer.invoke('aiAssistant:plan:get', sessionId),
  aiAssistantPlanApply: (sessionId: string, acceptedIds: string[]) => ipcRenderer.invoke('aiAssistant:plan:apply', sessionId, acceptedIds),
  aiAssistantPlanReject: (sessionId: string) => ipcRenderer.invoke('aiAssistant:plan:reject', sessionId),
  aiAssistantTaskRollback: (sessionId: string) => ipcRenderer.invoke('aiAssistant:task:rollback', sessionId),
  aiJournalUndo: (runId: string) => ipcRenderer.invoke('aiJournal:undo', runId),
  aiAssistantTasks: () => ipcRenderer.invoke('aiAssistant:tasks'),
  aiAssistantScopeSuggest: (query: string, limit?: number) => ipcRenderer.invoke('aiAssistant:scope:suggest', query, limit),
  agentRenameSession: (id: string, title: string) => ipcRenderer.invoke('agent:renameSession', id, title),
  agentSetSessionScope: (id: string, scope: string[], scopeAll?: boolean) => ipcRenderer.invoke('agent:setSessionScope', id, scope, scopeAll),
  agentSetSessionPrefs: (id: string, patch: { writeMode?: 'direct' | 'confirm' | 'plan'; modelId?: string; effort?: 'off' | 'low' | 'medium' | 'high' }) => ipcRenderer.invoke('agent:setSessionPrefs', id, patch),
  agentSetSessionInstructions: (id: string, instructions: string) => ipcRenderer.invoke('agent:setSessionInstructions', id, instructions),
  agentDeleteSession: (id: string) => ipcRenderer.invoke('agent:deleteSession', id),
  agentSetSessionPinned: (id: string, pinned: boolean) => ipcRenderer.invoke('agent:setSessionPinned', id, pinned),
  // v3.1.2 条目11：支线旁问（sidetrack）。createSideLane 只装上下文、不调 LLM
  // 两种形态：位置参数 `(parentSessionId, branchFromMessageId, sideScope?, title?)`（2026-11-22 契约）
  // 与旧 payload 对象 `{ parentSessionId, anchorMessageId, contextTurns }`（原样转发，主进程侧兼容）
  agentCreateSideLane: (first: unknown, branchFromMessageId?: unknown, sideScope?: unknown, title?: unknown) =>
    ipcRenderer.invoke('agent:createSideLane', first, branchFromMessageId, sideScope, title),
  agentListSideLanes: (parentSessionId: string) => ipcRenderer.invoke('agent:listSideLanes', parentSessionId),
  /** 跨对话旁问列表（右栏「旁问」历史）：只取教学支线，updatedAt 倒序 */
  agentListAllSideLanes: () => ipcRenderer.invoke('agent:listAllSideLanes'),
  agentPromoteSideLane: (laneSessionId: string) => ipcRenderer.invoke('agent:promoteSideLane', laneSessionId),
  agentMarkSideLaneRead: (laneId: string) => ipcRenderer.invoke('agent:markSideLaneRead', laneId),
  // AI教学 P1：会话 ⇄ 文件夹绑定
  /** 「对话」模式：新建 tutor 会话 + 建夹（标题空 = 新对话） */
  aiTeachTutorCreate: (title?: string) => ipcRenderer.invoke('aiTeach:tutor:create', title),
  aiTeachEnsureSessionFolder: (id: string) => ipcRenderer.invoke('aiTeach:ensureSessionFolder', id),
  aiTeachSessionFolder: (id: string) => ipcRenderer.invoke('aiTeach:sessionFolder', id),
  aiTeachRenameSessionFolder: (id: string, title: string) => ipcRenderer.invoke('aiTeach:renameSessionFolder', id, title),
  aiTeachDeleteSessionFolder: (id: string) => ipcRenderer.invoke('aiTeach:deleteSessionFolder', id),
  aiTeachReadConstraints: (id: string) => ipcRenderer.invoke('aiTeach:readConstraints', id),
  /** 查看器「笔记」页签的编辑入口：懒建目录 + 空 CONSTRAINTS.md（已存在只读返回） */
  aiTeachEnsureConstraints: (id: string) => ipcRenderer.invoke('aiTeach:ensureConstraints', id),
  /** 全局约束文档（AI教学产物根 CONSTRAINTS.md）：ensure 落骨架并返回 relPath 跳编辑区打开 */
  aiTeachGlobalEnsureConstraints: () => ipcRenderer.invoke('aiTeachGlobal:ensureConstraints'),
  /** v3.1.2 条目6：工作区约束文档（{工作区}/CONSTRAINTS.md）：ensure 落骨架并返回 relPath 跳编辑区打开 */
  aiTeachWorkspaceEnsureConstraints: (wsId: string) => ipcRenderer.invoke('aiTeachWorkspace:ensureConstraints', wsId),
  aiTeachWriteConstraints: (id: string, text: string, opts?: { expectedMtimeMs?: number }) => ipcRenderer.invoke('aiTeach:writeConstraints', id, text, opts),
  // N-5/N-7：助手独立要求 + 术语表（.assistant/）——ensure 落文件并返回 relPath 跳知识库打开；
  // 写入走编辑器既有 ws:writeFile，主进程 agentService 每轮直读注入
  assistantConstraintsEnsureGlobal: () => ipcRenderer.invoke('assistantConstraints:ensureGlobal'),
  assistantConstraintsEnsureSession: (id: string) => ipcRenderer.invoke('assistantConstraints:ensureSession', id),
  assistantConstraintsEnsureGlossary: () => ipcRenderer.invoke('assistantConstraints:ensureGlossary'),
  // P2：自定义斜杠指令 + 提示型钩子（.assistant/commands、.assistant/hooks.json）
  assistantCommandsList: () => ipcRenderer.invoke('assistantCommands:list'),
  assistantCommandsRead: (name: string, args?: string) => ipcRenderer.invoke('assistantCommands:read', name, args),
  assistantCommandsCreate: (name: string) => ipcRenderer.invoke('assistantCommands:create', name),
  assistantCommandsEnsureDir: () => ipcRenderer.invoke('assistantCommands:ensureDir'),
  assistantHooksEnsure: () => ipcRenderer.invoke('assistantHooks:ensure'),
  aiTeachOrganizeDoc: (id: string, title: string, content: string, prefix?: string) => ipcRenderer.invoke('aiTeach:organizeDoc', id, title, content, prefix),
  // AI教学 P5：工作区两层（§3.2-6）
  aiTeachListWorkspaces: () => ipcRenderer.invoke('aiTeach:listWorkspaces'),
  aiTeachCreateWorkspace: (name: string) => ipcRenderer.invoke('aiTeach:createWorkspace', name),
  aiTeachRenameWorkspace: (id: string, name: string) => ipcRenderer.invoke('aiTeach:renameWorkspace', id, name),
  aiTeachDeleteWorkspace: (id: string) => ipcRenderer.invoke('aiTeach:deleteWorkspace', id),
  aiTeachAssignSession: (id: string, wsId: string) => ipcRenderer.invoke('aiTeach:assignSession', id, wsId),
  aiTeachUnassignSession: (id: string) => ipcRenderer.invoke('aiTeach:unassignSession', id),
  aiTeachSetLastWorkspace: (wsId: null | string) => ipcRenderer.invoke('aiTeach:setLastWorkspace', wsId),
  // AI教学·结课与资料沉淀（workspaces.endedAt + 结课报告 + 待整理 + deposits.json）
  aiTeachCourseGetEndState: (wsId: string) => ipcRenderer.invoke('aiTeachCourse:getEndState', wsId),
  aiTeachCourseListEndArtifacts: (wsId: string) => ipcRenderer.invoke('aiTeachCourse:listEndArtifacts', wsId),
  aiTeachCourseCollectEndArtifacts: (wsId: string, rels: string[]) => ipcRenderer.invoke('aiTeachCourse:collectEndArtifacts', wsId, rels),
  aiTeachCourseGetEndStaging: (wsId: string) => ipcRenderer.invoke('aiTeachCourse:getEndStaging', wsId),
  aiTeachCourseDepositEndArtifacts: (wsId: string, ids: string[], target: unknown) => ipcRenderer.invoke('aiTeachCourse:depositEndArtifacts', wsId, ids, target),
  aiTeachCourseEndCourse: (wsId: string) => ipcRenderer.invoke('aiTeachCourse:endCourse', wsId),
  aiTeachCourseReopenCourse: (wsId: string) => ipcRenderer.invoke('aiTeachCourse:reopenCourse', wsId),
  aiTeachCourseGetEndReport: (wsId: string) => ipcRenderer.invoke('aiTeachCourse:getEndReport', wsId),
  aiTeachCourseGetDepositTargets: (wsId: string) => ipcRenderer.invoke('aiTeachCourse:getDepositTargets', wsId),
  // AI教学·课程模式（课程.md 大纲 + progress.json 进度 + AI 生成大纲）
  aiTeachCourseGetState: (wsId: string) => ipcRenderer.invoke('aiTeachCourse:getState', wsId),
  aiTeachCourseSetEnabled: (wsId: string, enabled: boolean) =>
    ipcRenderer.invoke('aiTeachCourse:setEnabled', wsId, enabled),
  aiTeachCourseWriteOutlineDraft: (wsId: string, draft: unknown) =>
    ipcRenderer.invoke('aiTeachCourse:writeOutlineDraft', wsId, draft),
  aiTeachCourseRemoveUnit: (wsId: string, unit: string) =>
    ipcRenderer.invoke('aiTeachCourse:removeUnit', wsId, unit),
  aiTeachCourseMoveUnit: (wsId: string, unitId: string, targetChapterId: string, beforeUnitId: string | null) =>
    ipcRenderer.invoke('aiTeachCourse:moveUnit', wsId, unitId, targetChapterId, beforeUnitId),
  aiTeachCourseSetUnitProgress: (wsId: string, unitId: string, patch: unknown) => ipcRenderer.invoke('aiTeachCourse:setUnitProgress', wsId, unitId, patch),
  // 3.14 段模型
  aiTeachCourseOpenSegment: (wsId: string, unitIds: string[], sources: unknown[]) => ipcRenderer.invoke('aiTeachCourse:openSegment', wsId, unitIds, sources),
  aiTeachCourseSetActiveUnit: (sessionId: string, unitId: string) => ipcRenderer.invoke('aiTeachCourse:setActiveUnit', sessionId, unitId),
  aiTeachCourseEndSegment: (sessionId: string) => ipcRenderer.invoke('aiTeachCourse:endSegment', sessionId),
  aiTeachCourseFinalizeSegment: (sessionId: string) => ipcRenderer.invoke('aiTeachCourse:finalizeSegment', sessionId),
  // 3.14 素材注册表
  aiTeachCourseGetSources: (wsId: string) => ipcRenderer.invoke('aiTeachCourse:getSources', wsId),
  aiTeachCourseRegisterSources: (wsId: string, items: unknown[]) => ipcRenderer.invoke('aiTeachCourse:registerSources', wsId, items),
  aiTeachCourseAssignSources: (wsId: string, chapterId: string, items: unknown[]) => ipcRenderer.invoke('aiTeachCourse:assignSources', wsId, chapterId, items),
  aiTeachCourseRemoveSource: (wsId: string, sourceId: string) => ipcRenderer.invoke('aiTeachCourse:removeSource', wsId, sourceId),
  aiTeachCourseRemoveAssignment: (wsId: string, chapterId: string, sourceId: string) => ipcRenderer.invoke('aiTeachCourse:removeAssignment', wsId, chapterId, sourceId),
  aiTeachCourseExtractSource: (wsId: string, sourceId: string, anchor: unknown) => ipcRenderer.invoke('aiTeachCourse:extractSource', wsId, sourceId, anchor),
  // 网页素材（url）：探测目录/单文章/门户候选 → 批量抓取（进度走 onAiTeachWebProgress）→ 取消
  aiTeachCourseWebProbe: (wsId: string, sourceId: string, anchorUrl?: string) => ipcRenderer.invoke('aiTeachCourse:webProbe', wsId, sourceId, anchorUrl),
  aiTeachCourseWebCrawl: (wsId: string, sourceId: string, chapters: Array<{ url: string; title?: string }>) => ipcRenderer.invoke('aiTeachCourse:webCrawl', wsId, sourceId, chapters),
  aiTeachCourseWebCancel: (wsId: string, sourceId: string) => ipcRenderer.invoke('aiTeachCourse:webCancel', wsId, sourceId),
  aiTeachCourseOpenUnit: (wsId: string, unitId: string, kind?: string) => ipcRenderer.invoke('aiTeachCourse:openUnit', wsId, unitId, kind),
  aiTeachCourseEndLesson: (sessionId: string) => ipcRenderer.invoke('aiTeachCourse:endLesson', sessionId),
  aiTeachCourseFinalizeLesson: (sessionId: string) => ipcRenderer.invoke('aiTeachCourse:finalizeLesson', sessionId),
  aiTeachCourseFinishUnit: (wsId: string, unitId: string, score?: { correct: number; total: number }) => ipcRenderer.invoke('aiTeachCourse:finishUnit', wsId, unitId, score),
  aiTeachCourseReadPrevHandoff: (sessionId: string) => ipcRenderer.invoke('aiTeachCourse:readPrevHandoff', sessionId),
  aiTeachCourseMakeUnitQuiz: (wsId: string, unitId: string) => ipcRenderer.invoke('aiTeachCourse:makeUnitQuiz', wsId, unitId),
  aiTeachCourseOpenAssistant: (wsId: string) => ipcRenderer.invoke('aiTeachCourse:openAssistant', wsId),
  aiTeachCourseOpenChapterReview: (wsId: string, chapterId: string) => ipcRenderer.invoke('aiTeachCourse:openChapterReview', wsId, chapterId),
  /** AI教学·课程模式：大纲/进度变化（课程主页据此重拉），载荷 `{ wsId }` */
  onAiTeachCourseRefresh: (cb: (p: { wsId: string }) => void) => {
    const handler = (_e: unknown, p: { wsId: string }) => cb(p)
    ipcRenderer.on('aiTeach:course-refresh', handler)
    return () => { ipcRenderer.removeListener('aiTeach:course-refresh', handler) }
  },
  aiTeachSrcRead: (id: string) => ipcRenderer.invoke('aiTeachSrc:read', id),
  aiTeachSrcAdd: (id: string, input: unknown) => ipcRenderer.invoke('aiTeachSrc:add', id, input),
  // ===== AI教学·分层要求与分层素材（方案 §三-2/§三-3，2026-10-17）=====
  // 只传 { wsId, level, unitId }，绝对路径不出主进程（铁律 3）；写盘后复用既有广播（无新通道）
  aiTeachScopeRead: (ref: { wsId: string; level: string; unitId?: string | null }) => ipcRenderer.invoke('aiTeachScope:read', ref),
  aiTeachScopeWriteText: (ref: { wsId: string; level: string; unitId?: string | null }, text: string) => ipcRenderer.invoke('aiTeachScope:writeText', ref, text),
  aiTeachScopeEnsure: (ref: { wsId: string; level: string; unitId?: string | null }) => ipcRenderer.invoke('aiTeachScope:ensure', ref),
  aiTeachScopeCounts: (wsId: string) => ipcRenderer.invoke('aiTeachScope:counts', wsId),
  aiTeachSourcesReadScoped: (wsId: string, unitId?: string | null) => ipcRenderer.invoke('aiTeachSources:readScoped', wsId, unitId ?? null),
  aiTeachSourceAddScoped: (wsId: string, unitId: string | null, input: unknown) => ipcRenderer.invoke('aiTeachSource:addScoped', wsId, unitId ?? null, input),
  aiTeachSrcRemove: (id: string, no: number) => ipcRenderer.invoke('aiTeachSrc:remove', id, no),
  aiTeachSrcExtract: (id: string, no: number) => ipcRenderer.invoke('aiTeachSrc:extract', id, no),
  aiTeachSrcPick: () => ipcRenderer.invoke('aiTeachSrc:pick'),
  aiTeachSrcPickDir: () => ipcRenderer.invoke('aiTeachSrc:pickDir'),
  aiTeachSrcVisionCheck: () => ipcRenderer.invoke('aiTeachSrc:visionCheck'),
  aiTeachSrcSofficeProbe: (settingPath?: string) => ipcRenderer.invoke('aiTeachSrc:sofficeProbe', settingPath),
  aiTeachSrcPdfBytes: (id: string, no: number) => ipcRenderer.invoke('aiTeachSrc:pdfBytes', id, no),
  aiTeachSrcTranscribe: (id: string, no: number, pages: { n: number; dataUrl: string }[], modelSpec?: string) => ipcRenderer.invoke('aiTeachSrc:transcribe', id, no, pages, modelSpec),
  aiTeachSrcPromote: (id: string, nos?: number[]) => ipcRenderer.invoke('aiTeachSrc:promote', id, nos),
  aiTeachFavList: (wsId: string) => ipcRenderer.invoke('aiTeachFav:list', wsId),
  aiTeachFavAdd: (wsId: string, rel: string, name: string) => ipcRenderer.invoke('aiTeachFav:add', wsId, rel, name),
  aiTeachFavRemove: (wsId: string, rel: string) => ipcRenderer.invoke('aiTeachFav:remove', wsId, rel),
  aiTeachProfileReadGlobal: () => ipcRenderer.invoke('aiTeachProfile:readGlobal'),
  aiTeachProfileWriteGlobal: (text: string) => ipcRenderer.invoke('aiTeachProfile:writeGlobal', text),
  aiTeachProfileReadSession: (id: string) => ipcRenderer.invoke('aiTeachProfile:readSession', id),
  aiTeachProfileWriteSession: (id: string, text: string, opts?: { expectedMtimeMs?: number }) => ipcRenderer.invoke('aiTeachProfile:writeSession', id, text, opts),
  aiTeachProfileReadWorkspace: (id: string) => ipcRenderer.invoke('aiTeachProfile:readWorkspace', id),
  aiTeachProfileWriteWorkspace: (id: string, text: string) => ipcRenderer.invoke('aiTeachProfile:writeWorkspace', id, text),
  aiTeachProfileEnsureGlobal: () => ipcRenderer.invoke('aiTeachProfile:ensureGlobal'),
  aiTeachProfileEnsureSession: (id: string) => ipcRenderer.invoke('aiTeachProfile:ensureSession', id),
  aiTeachProfileEnsureWorkspace: (id: string) => ipcRenderer.invoke('aiTeachProfile:ensureWorkspace', id),
  /** v3.2.0 第 20 项：画像「变化条目」合并写入（上层只接受追加） */
  aiTeachProfileApplyPatch: (layer: string, id: string | null, entries: unknown) => ipcRenderer.invoke('aiTeachProfile:applyPatch', layer, id, entries),
  /** AI教学会话文件夹落盘/改名/删除后的编辑区文件树刷新提示 */
  onAiTeachTreeRefresh: (cb: (p: { dirRel: string }) => void) => {
    const handler = (_e: unknown, p: { dirRel: string }) => cb(p)
    ipcRenderer.on('aiTeach:tree-refresh', handler)
    return () => { ipcRenderer.removeListener('aiTeach:tree-refresh', handler) }
  },
  /** 网页抓取进度（AI教学素材库；按 wsId + sourceId 认领，同一素材同时只允许一条抓取） */
  onAiTeachWebProgress: (cb: (p: { wsId: string; sourceId: string; done: number; total: number; current: string }) => void) => {
    const handler = (_e: unknown, p: { wsId: string; sourceId: string; done: number; total: number; current: string }) => cb(p)
    ipcRenderer.on('aiTeach:web-crawl-progress', handler)
    return () => { ipcRenderer.removeListener('aiTeach:web-crawl-progress', handler) }
  },
  /** AI教学主进程侧不可静默的提示（根目录迁移失败等） */
  onAiTeachNotice: (cb: (msg: string) => void) => {
    const handler = (_e: unknown, msg: string) => cb(msg)
    ipcRenderer.on('aiTeach:notice', handler)
    return () => { ipcRenderer.removeListener('aiTeach:notice', handler) }
  },
  /** N-1 手册通道：助手侧提示（手册→通用助手升格 Toast 等），载荷 `{ sessionId, message }` */
  onAssistantNotice: (cb: (p: { sessionId: string; message: string }) => void) => {
    const handler = (_e: unknown, p: { sessionId: string; message: string }) => cb(p)
    ipcRenderer.on('assistant:notice', handler)
    return () => { ipcRenderer.removeListener('assistant:notice', handler) }
  },
  /**
   * 主进程侧**用户可见告警**（启动期降级事实：快捷键没注册上 / 文件监听配额不足 / 回收站不可用）。
   * 投递策略是「队列 + 广播」：实时的那一份走这里，启动期积压的那一份走 takeAppNotices()，
   * 两边按 `id` 去重（见 electron/lib/appNotice.ts 头注释）。
   */
  onAppNotice: (cb: (n: { id: string; type: 'info' | 'warning' | 'error'; message: string; detail?: string }) => void) => {
    const handler = (_e: unknown, n: { id: string; type: 'info' | 'warning' | 'error'; message: string; detail?: string }) => cb(n)
    ipcRenderer.on('app:notice', handler)
    return () => { ipcRenderer.removeListener('app:notice', handler) }
  },
  /** 取走启动期积压的告警（**取走即删**；同时把渲染层标记为已就绪，此后主进程只走广播） */
  takeAppNotices: () => ipcRenderer.invoke('app:takeNotices'),
  /** 密文机制的平台自检信息（密码本 / LLM 账户页的「无法解密」提示条据此说清本机后端） */
  secretPlatformInfo: () => ipcRenderer.invoke('secret:platformInfo'),
  llmCcSwitchList: () => ipcRenderer.invoke('llm:ccswitch:list'),
  llmCcSwitchImport: (ids: string[]) => ipcRenderer.invoke('llm:ccswitch:import', ids),
  // 插件安全分级 + 内容包导入
  pluginSetGranted: (id: string, caps: string[]) => ipcRenderer.invoke('plugin:setGranted', id, caps),
  pluginAuditList: (id?: string) => ipcRenderer.invoke('plugin:auditList', id),
  pluginAuditClear: (id?: string) => ipcRenderer.invoke('plugin:auditClear', id),
  pluginAuditWrite: (id: string, action: string, detail?: unknown) => ipcRenderer.invoke('plugin:auditWrite', id, action, detail),
  pluginGetAllowedLevels: () => ipcRenderer.invoke('plugin:getAllowedLevels'),
  pluginSetAllowedLevels: (levels: unknown) => ipcRenderer.invoke('plugin:setAllowedLevels', levels),
  knowledgePackGetState: (pluginId: string) => ipcRenderer.invoke('knowledgePack:getImportState', pluginId),
  knowledgePackImport: (pluginId: string, overwriteModified: boolean, forceExternalIds?: string[]) => ipcRenderer.invoke('knowledgePack:importPack', pluginId, overwriteModified, forceExternalIds ?? []),
  onKnowledgePackProgress: (cb: (p: { pluginId: string; current: number; total: number; title: string }) => void) => {
    const handler = (_e: unknown, p: { pluginId: string; current: number; total: number; title: string }) => cb(p)
    ipcRenderer.on('knowledgePack:progress', handler)
    return () => { ipcRenderer.removeListener('knowledgePack:progress', handler) }
  },
  showImportDataDialog: () => ipcRenderer.invoke('import:showDataDialog'),
  readImportFile: (filePath: string) => ipcRenderer.invoke('import:readFile', filePath),
  executeImport: (data: unknown) => ipcRenderer.invoke('import:executeImport', data),
  importDb: (srcPath: string) => ipcRenderer.invoke('import:importDb', srcPath),
  previewUserFromDb: (filePath: string) => ipcRenderer.invoke('import:previewUserFromDb', filePath),
  getAttachmentsPath: () => ipcRenderer.invoke('app:getAttachmentsPath'),

  // recycle bin
  getRecycleBinItems: () => ipcRenderer.invoke('recycleBin:getItems'),
  getRecycleBinCount: () => ipcRenderer.invoke('recycleBin:count'),
  restoreRecycleBinItem: (id: string) => ipcRenderer.invoke('recycleBin:restoreItem', id),
  restoreRecycleBinPartial: (id: string, path: string) => ipcRenderer.invoke('recycleBin:restorePartial', id, path),
  trashRecycleBinItem: (id: string) => ipcRenderer.invoke('recycleBin:trashToOS', id),
  permanentlyDeleteRecycleBinItem: (id: string) => ipcRenderer.invoke('recycleBin:permanentlyDelete', id),
  trashAllRecycleBin: () => ipcRenderer.invoke('recycleBin:trashAllToOS'),
  trashRecycleBinPartial: (id: string, path: string) => ipcRenderer.invoke('recycleBin:trashPartialToOS', id, path),
  emptyRecycleBin: () => ipcRenderer.invoke('recycleBin:emptyAll'),
  purgeExpiredRecycleBinItems: () => ipcRenderer.invoke('recycleBin:purgeExpired'),

  // user
  getUserProfile: () => ipcRenderer.invoke('user:getProfile'),
  setUserUsername: (username: string) => ipcRenderer.invoke('user:setUsername', username),
  setUserPassword: (password: string) => ipcRenderer.invoke('user:setPassword', password),
  verifyUserPassword: (password: string) => ipcRenderer.invoke('user:verifyPassword', password),
  verifyImportPassword: (password: string, storedHash: string) => ipcRenderer.invoke('user:verifyImportPassword', password, storedHash),
  hasUserPassword: () => ipcRenderer.invoke('user:hasPassword'),
  changeUserPassword: (oldPassword: string, newPassword: string) => ipcRenderer.invoke('user:changePassword', oldPassword, newPassword),
  clearUserPassword: (password: string) => ipcRenderer.invoke('user:clearPassword', password),
  pickAvatarFile: () => ipcRenderer.invoke('user:pickAvatar'),
  saveAvatar: (sourcePath: string) => ipcRenderer.invoke('user:saveAvatar', sourcePath),
  getAvatarBase64: () => ipcRenderer.invoke('user:getAvatarBase64'),
  getUserStats: () => ipcRenderer.invoke('user:getStats'),
  getUserExportData: () => ipcRenderer.invoke('user:getExportData'),
  restoreUserFromImport: (data: unknown) => ipcRenderer.invoke('user:restoreFromImport', data),

  // export
  showExportSaveDialog: (opts: unknown) => ipcRenderer.invoke('export:showSaveDialog', opts),
  writeExportTextFile: (filePath: string, content: string, encoding?: string) => ipcRenderer.invoke('export:writeTextFile', filePath, content, encoding),
  writeExportPdf: (filePath: string) => ipcRenderer.invoke('export:writePdf', filePath),

  // toolbox - scripts CRUD
  getToolboxScripts: () => ipcRenderer.invoke('toolbox:getScripts'),
  getToolboxScriptById: (id: string) => ipcRenderer.invoke('toolbox:getScriptById', id),
  createToolboxScript: (data: unknown) => ipcRenderer.invoke('toolbox:createScript', data),
  updateToolboxScript: (id: string, data: unknown) => ipcRenderer.invoke('toolbox:updateScript', id, data),
  deleteToolboxScript: (id: string) => ipcRenderer.invoke('toolbox:deleteScript', id),
  reorderToolboxScripts: (ids: string[]) => ipcRenderer.invoke('toolbox:reorderScripts', ids),

  // password vault
  getPasswordEntries: () => ipcRenderer.invoke('passwordVault:getAll'),
  getPasswordEntryById: (id: string) => ipcRenderer.invoke('passwordVault:getById', id),
  createPasswordEntry: (data: unknown) => ipcRenderer.invoke('passwordVault:create', data),
  updatePasswordEntry: (id: string, data: unknown) => ipcRenderer.invoke('passwordVault:update', id, data),
  deletePasswordEntry: (id: string) => ipcRenderer.invoke('passwordVault:delete', id),

  // moments
  getMomentsPosts: () => ipcRenderer.invoke('moments:getAll'),
  getMomentsPostById: (id: string) => ipcRenderer.invoke('moments:getById', id),
  createMomentsPost: (data: unknown) => ipcRenderer.invoke('moments:create', data),
  updateMomentsPost: (id: string, data: unknown) => ipcRenderer.invoke('moments:update', id, data),
  deleteMomentsPost: (id: string) => ipcRenderer.invoke('moments:delete', id),
  toggleMomentsPin: (id: string) => ipcRenderer.invoke('moments:togglePin', id),
  getMomentsAlbums: () => ipcRenderer.invoke('moments:getAlbums'),
  createMomentsAlbum: (name: string) => ipcRenderer.invoke('moments:createAlbum', name),
  renameMomentsAlbum: (id: string, name: string) => ipcRenderer.invoke('moments:renameAlbum', id, name),
  deleteMomentsAlbum: (id: string) => ipcRenderer.invoke('moments:deleteAlbum', id),
  setMomentsPostAlbum: (postId: string, albumId: string) => ipcRenderer.invoke('moments:setPostAlbum', postId, albumId),
  setMomentsAlbumCover: (albumId: string, postId: string, index: number) => ipcRenderer.invoke('moments:setAlbumCover', albumId, postId, index),
  // attachments
  uploadAttachments: (data: unknown) => ipcRenderer.invoke('attachment:uploadMany', data),
  uploadAttachmentFromPath: (data: unknown) => ipcRenderer.invoke('attachment:uploadFromPath', data),
  getAttachmentsByOwner: (ownerType: string, ownerId: string) => ipcRenderer.invoke('attachment:getByOwner', ownerType, ownerId),
  deleteAttachment: (id: string) => ipcRenderer.invoke('attachment:delete', id),
  getAttachmentPath: (id: string) => ipcRenderer.invoke('attachment:getPath', id),
  resolveAttachmentRel: (rel: string) => ipcRenderer.invoke('attachment:resolveRel', rel),
  readAttachmentBase64: (id: string) => ipcRenderer.invoke('attachment:readBase64', id),
  readAttachmentBase64ByFileName: (fileName: string) => ipcRenderer.invoke('attachment:readBase64ByFileName', fileName),
  cleanupOrphanAttachments: () => ipcRenderer.invoke('attachment:cleanupOrphans'),
  importBackupPackage: (srcPath: string) => ipcRenderer.invoke('import:importBackupPackage', srcPath),
  vaultBackupExportToZip: (zipPath: string) => ipcRenderer.invoke('vaultBackup:exportToZip', zipPath),
  vaultBackupPickArchive: () => ipcRenderer.invoke('vaultBackup:pickArchive'),
  vaultBackupRestoreArchive: (archivePath: string) => ipcRenderer.invoke('vaultBackup:restoreArchive', archivePath),
  // checkin
  habitGetAll: () => ipcRenderer.invoke('habit:getAll'),
  // 分享卡片：数字一次取全（主进程聚合，见 database/repositories/shareCardRepo.ts）
  shareCardGet: () => ipcRenderer.invoke('shareCard:get'),
  shareCardSavePng: (data: Uint8Array, defaultName: string) => ipcRenderer.invoke('shareCard:savePng', { data, defaultName }),
  // 看板：一次取全部卡片数据（主进程聚合，见 database/repositories/dashboardRepo.ts）
  dashboardGetSnapshot: () => ipcRenderer.invoke('dashboard:getSnapshot'),
  dashboardGetMonth: (month: string) => ipcRenderer.invoke('dashboard:getMonth', month),
  createHabit: (data: unknown) => ipcRenderer.invoke('habit:create', data),
  updateHabit: (id: string, data: unknown) => ipcRenderer.invoke('habit:update', id, data),
  deleteHabit: (id: string) => ipcRenderer.invoke('habit:delete', id),
  toggleHabitCheck: (habitId: string, date: string) => ipcRenderer.invoke('habit:toggleCheck', habitId, date),
  reorderHabits: (orderedIds: string[]) => ipcRenderer.invoke('habit:reorder', orderedIds),
  // bookmark nav
  bookmarkGetAll: () => ipcRenderer.invoke('bookmark:getAll'),
  // pet（桌宠，docs/pet-design.md）
  petGet: () => ipcRenderer.invoke('pet:get'),
  petFeed: () => ipcRenderer.invoke('pet:feed'),
  petPetTouch: () => ipcRenderer.invoke('pet:petTouch'),
  petRename: (name: string) => ipcRenderer.invoke('pet:rename', { name }),
  petReset: (species: string) => ipcRenderer.invoke('pet:reset', { species }),
  petSwitchSpecies: (species: string) => ipcRenderer.invoke('pet:switchSpecies', { species }),
  // 背单词（vocab，v3.17.0）
  vocabGetDay: (date: string) => ipcRenderer.invoke('vocab:getDay', date),
  vocabRecordSession: (input: unknown) => ipcRenderer.invoke('vocab:recordSession', input),
  vocabReviewWords: (opts?: unknown) => ipcRenderer.invoke('vocab:reviewWords', opts),

  // 记账（accounting）
  accountingGetAll: () => ipcRenderer.invoke('accounting:getAll'),
  accountingParseJson: (text: string) => ipcRenderer.invoke('accounting:parseJson', text),
  accountingImportJson: (text: string) => ipcRenderer.invoke('accounting:importJson', text),
  accountingCreate: (input: unknown) => ipcRenderer.invoke('accounting:create', input),
  accountingUpdate: (id: string, patch: unknown) => ipcRenderer.invoke('accounting:update', id, patch),
  accountingDelete: (id: string) => ipcRenderer.invoke('accounting:delete', id),
  accountingSetAccountBalance: (id: string, initialBalance: number) => ipcRenderer.invoke('accounting:setAccountBalance', id, initialBalance),
  accountingCreateAccount: (name: string, initialBalance: number) =>
    ipcRenderer.invoke('accounting:createAccount', name, initialBalance),
  accountingRecurringCreate: (input: unknown) => ipcRenderer.invoke('accounting:recurringCreate', input),
  accountingRecurringUpdate: (id: string, patch: unknown) => ipcRenderer.invoke('accounting:recurringUpdate', id, patch),
  accountingRecurringDelete: (id: string) => ipcRenderer.invoke('accounting:recurringDelete', id),
  accountingRecurringPost: (id: string) => ipcRenderer.invoke('accounting:recurringPost', id),
  accountingRecurringSettle: () => ipcRenderer.invoke('accounting:recurringSettle'),
  createBookmarkCategory: (data: unknown) => ipcRenderer.invoke('bookmark:createCategory', data),
  updateBookmarkCategory: (id: string, data: unknown) => ipcRenderer.invoke('bookmark:updateCategory', id, data),
  deleteBookmarkCategory: (id: string) => ipcRenderer.invoke('bookmark:deleteCategory', id),
  reorderBookmarkCategories: (orderedIds: string[]) => ipcRenderer.invoke('bookmark:reorderCategories', orderedIds),
  createBookmarkItem: (data: unknown) => ipcRenderer.invoke('bookmark:createBookmark', data),
  updateBookmarkItem: (id: string, data: unknown) => ipcRenderer.invoke('bookmark:updateBookmark', id, data),
  deleteBookmarkItem: (id: string) => ipcRenderer.invoke('bookmark:deleteBookmark', id),
  openBookmarkUrl: (url: string) => ipcRenderer.invoke('bookmark:openUrl', url),
  pickBookmarkImportFile: () => ipcRenderer.invoke('bookmark:pickImportFile'),
  // remote supervise
  superviseGetConfig: () => ipcRenderer.invoke('supervise:getConfig'),
  superviseSaveConfig: (partial: unknown) => ipcRenderer.invoke('supervise:saveConfig', partial),
  superviseTest: () => ipcRenderer.invoke('supervise:test'),
  superviseGetHistory: (limit?: number) => ipcRenderer.invoke('supervise:getHistory', limit),
  superviseRetry: (id: number) => ipcRenderer.invoke('supervise:retry', id),
  superviseRetryAllFailed: () => ipcRenderer.invoke('supervise:retryAllFailed'),
  superviseSendDailyNow: () => ipcRenderer.invoke('supervise:sendDailyNow'),
  superviseClearHistory: () => ipcRenderer.invoke('supervise:clearHistory'),
  // period summary (weekly / monthly)
  createPomodoroSession: (input: unknown) => ipcRenderer.invoke('pomodoro:createSession', input),
  updatePomodoroSession: (id: string, patch: unknown) => ipcRenderer.invoke('pomodoro:updateSession', id, patch),
  listPomodoroSessions: () => ipcRenderer.invoke('pomodoro:listSessions'),
  getBlogPeriodStats: (start: string, end: string) => ipcRenderer.invoke('blog:periodStats', start, end),
  // 层级总结文件（周 / 月 / 年，.knowbase/blog/summaries/）
  listSummaries: () => ipcRenderer.invoke('blog:listSummaries'),
  getSummaryById: (id: string) => ipcRenderer.invoke('blog:getSummaryById', id),
  ensureSummary: (kind: string, start: string, end: string) => ipcRenderer.invoke('blog:ensureSummary', kind, start, end),
  saveSummary: (id: string, contentMd: string) => ipcRenderer.invoke('blog:saveSummary', id, contentMd),
  // blog templates
  listBlogTemplates: () => ipcRenderer.invoke('blogTpl:list'),
  createBlogTemplate: (d: unknown) => ipcRenderer.invoke('blogTpl:create', d),
  updateBlogTemplate: (id: string, d: unknown) => ipcRenderer.invoke('blogTpl:update', id, d),
  deleteBlogTemplate: (id: string) => ipcRenderer.invoke('blogTpl:delete', id),

  // quiz records (收藏 + 错题本，全知识包通用)
  quizRecordGetByPage: (pageId: string) => ipcRenderer.invoke('quizRecord:getByPage', pageId),
  quizRecordReport: (pageId: string, quizNo: number, correct: boolean, meta: unknown) => ipcRenderer.invoke('quizRecord:report', pageId, quizNo, correct, meta),
  quizRecordSaveDraft: (pageId: string, quizNo: number, patch: unknown, meta: unknown) => ipcRenderer.invoke('quizRecord:saveDraft', pageId, quizNo, patch, meta),
  quizRecordMigratePageId: (oldPageId: string, newPageId: string) => ipcRenderer.invoke('quizRecord:migratePageId', oldPageId, newPageId),
  quizRecordToggleFavorite: (pageId: string, quizNo: number, meta: unknown) => ipcRenderer.invoke('quizRecord:toggleFavorite', pageId, quizNo, meta),
  quizRecordList: (opts: unknown) => ipcRenderer.invoke('quizRecord:list', opts),
  quizRecordRemove: (pageId: string, quizNo: number) => ipcRenderer.invoke('quizRecord:remove', pageId, quizNo),
  quizRecordSetCollections: (recordId: string, collectionIds: string[]) => ipcRenderer.invoke('quizRecord:setCollections', recordId, collectionIds),
  quizRecordSetNote: (recordId: string, note: string) => ipcRenderer.invoke('quizRecord:setNote', recordId, note),
  quizRecordSetTags: (recordId: string, tagIds: string[]) => ipcRenderer.invoke('quizRecord:setTags', recordId, tagIds),
  quizRecordAddTags: (recordIds: string[], tagIds: string[]) => ipcRenderer.invoke('quizRecord:addTags', recordIds, tagIds),
  quizRecordStats: (opts: unknown) => ipcRenderer.invoke('quizRecord:stats', opts),
  quizTagList: () => ipcRenderer.invoke('quizTag:list'),
  quizTagCreate: (name: string, kind: unknown) => ipcRenderer.invoke('quizTag:create', name, kind),
  quizTagDelete: (tagId: string) => ipcRenderer.invoke('quizTag:delete', tagId),
  quizCollectionList: () => ipcRenderer.invoke('quizCollection:list'),
  quizCollectionCreate: (name: string) => ipcRenderer.invoke('quizCollection:create', name),
  quizCollectionRename: (id: string, name: string) => ipcRenderer.invoke('quizCollection:rename', id, name),
  quizCollectionDelete: (id: string) => ipcRenderer.invoke('quizCollection:delete', id),
  // quiz vault data（「数据」面板：概览统计 / 导出备份 / 清空已掌握 / 清空全部）
  quizDataStats: (opts: unknown) => ipcRenderer.invoke('quizData:stats', opts),
  quizDataExport: (opts: unknown) => ipcRenderer.invoke('quizData:export', opts),
  quizDataClearMastered: (opts: unknown) => ipcRenderer.invoke('quizData:clearMastered', opts),
  quizDataClearAll: (opts: unknown) => ipcRenderer.invoke('quizData:clearAll', opts),
  // fill popup
  isFillPopup,
  isDayPanel,
  // ===== 单文件阅读器（v3.66.0）=====
  // 只在阅读器窗口有 sessionId；主窗口为空串，调用会被主进程 owner 校验拒绝。
  isReaderWindow,
  readerSessionId,
  readerGetMeta: () => ipcRenderer.invoke('reader:getMeta', readerSessionId),
  readerRead: () => ipcRenderer.invoke('reader:read', readerSessionId),
  readerWrite: (content: string, expectedMtimeMs?: number) => ipcRenderer.invoke('reader:write', readerSessionId, content, expectedMtimeMs),
  readerReadRange: (offset: number, length: number) => ipcRenderer.invoke('reader:readRange', readerSessionId, offset, length),
  readerReadRangeBytes: (offset: number, length: number) => ipcRenderer.invoke('reader:readRangeBytes', readerSessionId, offset, length),
  readerListSiblings: () => ipcRenderer.invoke('reader:listSiblings', readerSessionId),
  readerSwitchTo: (siblingId: string) => ipcRenderer.invoke('reader:switchTo', readerSessionId, siblingId),
  // ★ 命名冲突：vault 书架已有 readerStateGet/Patch(rootId, relPath)；外部会话进度改用
  //   readerExternalState*（底层 IPC 通道仍是 reader:stateGet / reader:statePatch）。
  readerExternalStateGet: () => ipcRenderer.invoke('reader:stateGet', readerSessionId),
  readerExternalStatePatch: (patch: unknown, expectedUpdatedAt?: string) => ipcRenderer.invoke('reader:statePatch', readerSessionId, patch, expectedUpdatedAt),
  readerShowInFolder: () => ipcRenderer.invoke('reader:showInFolder', readerSessionId),
  readerCloseNow: () => ipcRenderer.invoke('reader:closeNow', readerSessionId),
  onReaderCloseRequested: (cb: () => void) => {
    const handler = () => cb()
    ipcRenderer.on('reader:close-requested', handler)
    return () => { ipcRenderer.removeListener('reader:close-requested', handler) }
  },
  onReaderExternalChange: (cb: (p: { mtimeMs: number; size: number; missing?: boolean }) => void) => {
    const handler = (_e: unknown, p: { mtimeMs: number; size: number; missing?: boolean }) => cb(p)
    ipcRenderer.on('reader:external-change', handler)
    return () => { ipcRenderer.removeListener('reader:external-change', handler) }
  },
  // 日程与打卡侧边栏（内嵌面板 + 可脱离独立漂浮窗口）
  // - 内嵌→脱离：创建独立窗口（与主窗口共用 #/day-panel 路由）
  dayPanelPopout: () => ipcRenderer.invoke('daypanel:popout') as Promise<boolean>,
  // - 脱离→内嵌：销毁独立窗口
  dayPanelDockBack: () => ipcRenderer.invoke('daypanel:dock-back') as Promise<boolean>,
  // - 切换（内嵌则隐藏；脱离则吸附回来）
  dayPanelToggle: () => ipcRenderer.invoke('daypanel:toggle') as Promise<boolean>,
  // 渲染层报告 document 所需尺寸（用于独立窗口高度自适应）
  dayPanelReportContentSize: (width: number, height: number) => { ipcRenderer.send('daypanel:content-size', { width, height }) },
  // - 跨窗口 detached 状态推送
  onDayPanelStateChanged: (cb: (s: { detached: boolean }) => void) => {
    const handler = (_e: unknown, s: { detached: boolean }) => cb(s)
    ipcRenderer.on('daypanel:state-changed', handler)
    return () => { ipcRenderer.removeListener('daypanel:state-changed', handler) }
  },
  // - 快捷键 toggle 通知（让主窗口切内嵌可见性）
  onDayPanelToggleVisibility: (cb: () => void) => {
    const handler = () => cb()
    ipcRenderer.on('daypanel:toggle-visibility', handler)
    return () => { ipcRenderer.removeListener('daypanel:toggle-visibility', handler) }
  },
  // - 主窗口全屏弹窗遮罩开合上报（主窗口渲染层发起 → 主进程广播 main:modal-dim-broadcast）
  //   dock 是独立 OS 窗口，主窗页内遮罩照不到它 → dock 端据 此 自绘压暗层（lib/mainDimSync.ts）
  mainModalDimNotify: (dim: boolean) => { ipcRenderer.send('main:modal-dim', { dim }) },
  // - 订阅弹窗遮罩开合（dock 端消费；主窗口自身忽略）
  onMainModalDim: (cb: (dim: boolean) => void) => {
    const handler = (_e: unknown, p: { dim?: boolean }) => cb(!!(p && p.dim))
    ipcRenderer.on('main:modal-dim-broadcast', handler)
    return () => { ipcRenderer.removeListener('main:modal-dim-broadcast', handler) }
  },
  // - 小窗内唤起主窗口并切 Tab（tool 可选：目标模块内的子工具深链，如 toolbox 的 bookmark-nav）
  dayPanelOpenInMain: (tab: string, tool?: string) => ipcRenderer.send('daypanel:open-in-main', tab, tool),
  // 主窗口接收小窗指令（如切换模块 Tab）
  onMainCommand: (cb: (payload: { type: string; tab?: string; tool?: string }) => void) => {
    const handler = (_e: unknown, p: { type: string; tab?: string; tool?: string }) => cb(p)
    ipcRenderer.on('main:command', handler)
    return () => { ipcRenderer.removeListener('main:command', handler) }
  },
  // 跨窗口数据同步：本窗口数据变更后上报 → 主进程广播给其它窗口（kb:data-changed）
  dataNotify: (payload: { scope: string }) => ipcRenderer.send('data:notify', payload),
  // 单点扇出（B-20）：只挂一个 ipc 监听者，订阅者进 Set（见文件上方 dataChangedSubs）
  onDataChanged: (cb: (payload: { scope: string }) => void) => {
    wireDataChanged()
    dataChangedSubs.add(cb)
    // 越过软上限只提示一次：这是「订了不复位」的信号，别再让真泄漏淹没在同一条告警里
    if (!dataChangedLeakWarned && dataChangedSubs.size > DATA_CHANGED_SUB_SOFT_MAX) {
      dataChangedLeakWarned = true
      console.warn(
        `[数据同步] onDataChanged 订阅者达 ${dataChangedSubs.size} 个（稳态应十几个）。` +
        '多半有组件没在 effect cleanup 里调用返回的退订函数 —— 查 src/lib/dataChanged.ts 的 useDataChanged。',
      )
    }
    return () => { dataChangedSubs.delete(cb) }
  },
  fillPopupTheme: fillTheme,
  fillPopupGetEntries: () => ipcRenderer.invoke('fillPopup:getEntries'),
  fillPopupCopy: (field: string, value: string) => ipcRenderer.invoke('fillPopup:copy', field, value),
  fillPopupHide: () => ipcRenderer.invoke('fillPopup:hide'),
  fillPopupCreateEntry: (data: { title?: string; url?: string; username?: string; account?: string; password?: string; notes?: string }) =>
    ipcRenderer.invoke('fillPopup:createEntry', data),
  fillPopupSetAlwaysOnTop: (on: boolean) => ipcRenderer.invoke('fillPopup:setAlwaysOnTop', on),
  onFillPopupRefresh: (cb: () => void) => {
    const handler = () => cb()
    ipcRenderer.on('fillPopup:refresh', handler)
    return () => ipcRenderer.removeListener('fillPopup:refresh', handler)
  },
  // 番茄钟状态跨窗口同步：主进程维护快照，渲染层上报 + 接收广播
  pomodoroUpdateState: (snapshot: { visible: boolean; display: string; running: boolean; phase: string; done: boolean; expanded: boolean; progress: number }) => {
    ipcRenderer.send('pomodoro:state-update', snapshot)
  },
  pomodoroGetState: () => ipcRenderer.invoke('pomodoro:get-state') as Promise<{ visible: boolean; display: string; running: boolean; phase: string; done: boolean; expanded: boolean; progress: number }>,
  onPomodoroState: (cb: (snapshot: { visible: boolean; display: string; running: boolean; phase: string; done: boolean; expanded: boolean; progress: number }) => void) => {
    const handler = (_e: Electron.IpcRendererEvent, snapshot: { visible: boolean; display: string; running: boolean; phase: string; done: boolean; expanded: boolean; progress: number }) => cb(snapshot)
    ipcRenderer.on('pomodoro:state-broadcast', handler)
    return () => ipcRenderer.removeListener('pomodoro:state-broadcast', handler)
  },
  // 设备传输（工具箱）：局域网短时双向互传
  lanShareStart: (opts?: { port?: number; autoStopMinutes?: number }) => ipcRenderer.invoke('lanShare:start', opts),
  lanShareStop: () => ipcRenderer.invoke('lanShare:stop'),
  lanShareStatus: () => ipcRenderer.invoke('lanShare:status'),
  lanShareLanAddresses: () => ipcRenderer.invoke('lanShare:lanAddresses'),
  lanShareQr: (text: string) => ipcRenderer.invoke('lanShare:qr', text),
  lanShareListInbox: () => ipcRenderer.invoke('lanShare:listInbox'),
  lanShareListOutbox: () => ipcRenderer.invoke('lanShare:listOutbox'),
  lanShareRemoveInbox: (name: string) => ipcRenderer.invoke('lanShare:removeInbox', name),
  lanShareRemoveOutbox: (name: string) => ipcRenderer.invoke('lanShare:removeOutbox', name),
  lanShareAddToOutbox: (data: { path: string }) => ipcRenderer.invoke('lanShare:addToOutbox', data),
  lanShareClearOutbox: () => ipcRenderer.invoke('lanShare:clearOutbox'),
  // 手机伴侣（工具箱）：局域网常驻同步服务
  companionStart: (opts?: { port?: number }) => ipcRenderer.invoke('companion:start', opts),
  companionStop: () => ipcRenderer.invoke('companion:stop'),
  companionStatus: () => ipcRenderer.invoke('companion:status'),
  companionNewPairCode: () => ipcRenderer.invoke('companion:newPairCode'),
  companionQr: (text: string) => ipcRenderer.invoke('companion:qr', text),
  companionRevoke: (deviceId: string) => ipcRenderer.invoke('companion:revoke', deviceId),
  companionApprovePair: (requestId: string) => ipcRenderer.invoke('companion:approvePair', requestId),
  companionRejectPair: (requestId: string) => ipcRenderer.invoke('companion:rejectPair', requestId),
  /** 手机发起配对请求（主进程 companion:pairRequest 广播）——全局壳层 toast 用，面板不在前台也能看到 */
  onCompanionPairRequest: (cb: (view: { requestId: string; code: string; deviceName: string; ip: string; createdAt: number; expiresAt: number }) => void) => {
    const handler = (_e: unknown, view: { requestId: string; code: string; deviceName: string; ip: string; createdAt: number; expiresAt: number }) => cb(view)
    ipcRenderer.on('companion:pairRequest', handler)
    return () => { ipcRenderer.removeListener('companion:pairRequest', handler) }
  },
  // 编辑器工作区（Vault 仓库）：文件服务
  workspaceOpenDir: () => ipcRenderer.invoke('ws:openDir'),
  workspaceInitPendingVault: (accept: boolean) => ipcRenderer.invoke('ws:initPendingVault', accept),
  workspaceCreateVault: (name: string, parentPath?: string) => ipcRenderer.invoke('ws:createVault', name, parentPath),
  workspaceListDir: (rootId: string, relPath?: string) => ipcRenderer.invoke('ws:listDir', rootId, relPath ?? ''),
  workspaceReadFile: (rootId: string, relPath: string) => ipcRenderer.invoke('ws:readFile', rootId, relPath),
  workspaceReadImage: (rootId: string, relPath: string) => ipcRenderer.invoke('ws:readImage', rootId, relPath),
  workspacePickImages: (rootId: string) => ipcRenderer.invoke('ws:pickImagesToAttachments', rootId),
  workspaceSaveImage: (rootId: string, payload: { fileName: string; dataBase64: string }) => ipcRenderer.invoke('ws:saveImageToAttachments', rootId, payload),
  workspaceReadRange: (rootId: string, relPath: string, offset: number, length: number) => ipcRenderer.invoke('ws:readRange', rootId, relPath, offset, length),
  // 字节版本（B-16）：foliate 系阅读器整本取字节用（免渲染侧 base64 解码）；白名单与防穿越同 ws:readRange
  workspaceReadRangeBytes: (rootId: string, relPath: string, offset: number, length: number) => ipcRenderer.invoke('ws:readRangeBytes', rootId, relPath, offset, length),
  // PDF 阅读体验整包（v3.4.0 第 2 项）：进度/书签/封面缓存/导入
  pdfReaderListBooks: () => ipcRenderer.invoke('pdfReader:listBooks'),
  pdfReaderGet: (rootId: string, relPath: string) => ipcRenderer.invoke('pdfReader:get', rootId, relPath),
  pdfReaderPatch: (rootId: string, relPath: string, patch: unknown, expectedUpdatedAt?: string) => ipcRenderer.invoke('pdfReader:patch', rootId, relPath, patch, expectedUpdatedAt),
  pdfReaderCoverList: () => ipcRenderer.invoke('pdfReader:coverList'),
  pdfReaderCoverGet: (rootId: string, relPath: string) => ipcRenderer.invoke('pdfReader:coverGet', rootId, relPath),
  pdfReaderCoverSave: (rootId: string, relPath: string, dataUrl: string, expectedMtimeMs: number) => ipcRenderer.invoke('pdfReader:coverSave', rootId, relPath, dataUrl, expectedMtimeMs),
  // 阅读状态（书架升级全格式阅读器一期）：txt 进度
  readerStateGet: (rootId: string, relPath: string) => ipcRenderer.invoke('readerState:get', rootId, relPath),
  readerStatePatch: (rootId: string, relPath: string, patch: unknown, expectedUpdatedAt?: string) => ipcRenderer.invoke('readerState:patch', rootId, relPath, patch, expectedUpdatedAt),
  // 摘录（阅读器 · 摘录先行批次）
  excerptList: (rootId: string, relPath: string) => ipcRenderer.invoke('excerpt:list', rootId, relPath),
  excerptCreate: (rootId: string, relPath: string, payload: unknown) => ipcRenderer.invoke('excerpt:create', rootId, relPath, payload),
  excerptPatch: (rootId: string, relPath: string, id: string, patch: unknown, expectedUpdatedAt?: string) => ipcRenderer.invoke('excerpt:patch', rootId, relPath, id, patch, expectedUpdatedAt),
  excerptDelete: (rootId: string, relPath: string, id: string) => ipcRenderer.invoke('excerpt:delete', rootId, relPath, id),
  excerptExportEntry: (rootId: string, relPath: string) => ipcRenderer.invoke('excerpt:exportEntry', rootId, relPath),
  excerptExportNote: (rootId: string, relPath: string) => ipcRenderer.invoke('excerpt:exportNote', rootId, relPath),
  // 书市（book market）：书源 CRUD + 三态探测 + 聚合检索 + 下载队列
  bookMarketListSources: (rootId: string) => ipcRenderer.invoke('bookMarket:listSources', rootId),
  bookMarketUpsertSource: (rootId: string, patch: unknown, id?: string) => ipcRenderer.invoke('bookMarket:upsertSource', rootId, patch, id),
  bookMarketRemoveSource: (rootId: string, id: string) => ipcRenderer.invoke('bookMarket:removeSource', rootId, id),
  bookMarketSetSourceEnabled: (rootId: string, id: string, enabled: boolean) => ipcRenderer.invoke('bookMarket:setSourceEnabled', rootId, id, enabled),
  // credential 传 null / 缺省 = 清空（不必另开一个「清凭据」通道）
  bookMarketSaveCredential: (rootId: string, id: string, credential: unknown) => ipcRenderer.invoke('bookMarket:saveCredential', rootId, id, credential),
  bookMarketProbeSource: (rootId: string, id: string, query?: string) => ipcRenderer.invoke('bookMarket:probeSource', rootId, id, query),
  bookMarketSearch: (rootId: string, query: string, opts?: unknown) => ipcRenderer.invoke('bookMarket:search', rootId, query, opts),
  // conflict 缺省 = 「先问用户」：主进程返 conflict 且**不入队**，渲染层弹「覆盖 / 另存副本」后带决定再调一次
  bookMarketDownload: (rootId: string, payload: unknown, conflict?: 'overwrite' | 'copy') => ipcRenderer.invoke('bookMarket:download', rootId, payload, conflict),
  bookMarketDownloadControl: (rootId: string, id: string, action: string) => ipcRenderer.invoke('bookMarket:downloadControl', rootId, id, action),
  bookMarketListQueue: (rootId: string) => ipcRenderer.invoke('bookMarket:listQueue', rootId),
  /** 封面只读（S4 拍板 ①）：越权/缺失/超限一律 dataUrl=null，渲染层回落纯色书卡 */
  bookMarketCoverGet: (rootId: string, coverRel: string) => ipcRenderer.invoke('bookMarket:coverGet', rootId, coverRel),
  /** 彻底删书：书文件→系统回收站 + 清 meta/封面/进度/书签/摘录/导出映射（best-effort，errors 非空即部分失败） */
  bookMarketDeleteBook: (rootId: string, relPath: string) => ipcRenderer.invoke('bookMarket:deleteBook', rootId, relPath),
  // 下载队列快照（载荷 = 整个队列，渲染层直接整体替换，不做增量合并）
  onBookMarketDownloadProgress: (cb: (p: { rootId: string; tasks: unknown[] }) => void) => {
    const handler = (_e: unknown, p: { rootId: string; tasks: unknown[] }) => cb(p)
    ipcRenderer.on('bookMarket:download-progress', handler)
    return () => { ipcRenderer.removeListener('bookMarket:download-progress', handler) }
  },
  // AI 起草的书源草案（S5）：主进程 broadcast 推给所有窗口，渲染层切到书市并预填表单。
  // 与上面的下载进度同款「订阅即返回退订函数」，不做 invoke（草案单向、无回执）
  onBookMarketSourceDraft: (cb: (p: { draft: unknown }) => void) => {
    const handler = (_e: unknown, p: { draft: unknown }) => cb(p)
    ipcRenderer.on('bookMarket:source-draft', handler)
    return () => { ipcRenderer.removeListener('bookMarket:source-draft', handler) }
  },
  workspaceWriteFile: (rootId: string, relPath: string, content: string, expectedMtimeMs?: number) => ipcRenderer.invoke('ws:writeFile', rootId, relPath, content, expectedMtimeMs),
  // 页面数据（docs/html-page-store.md）：仓库内 html 的 `.knowbase/pagesdata/*.json` 读写。
  // 只给 kbview:// 渲染宿主用（src/lib/pageStoreBridge.ts），不接受任意路径 —— 主进程按
  // pageStorePath.ts 校验命名空间 / 扩展名 / 大小，AI 工具走同一实现。
  pageStoreRead: (relPath: string) => ipcRenderer.invoke('pageStore:read', relPath),
  pageStoreWrite: (relPath: string, data: unknown, expectedRev?: string) => ipcRenderer.invoke('pageStore:write', relPath, data, expectedRev),
  pageStoreList: () => ipcRenderer.invoke('pageStore:list'),
  // 归档三条通道（ws:setMdStatus / ws:setArchiveStatus / ws:getArchiveEntries）已于 2026-09-20 随归档退役删除
  workspaceCreateFile: (rootId: string, relPath: string, content?: string) => ipcRenderer.invoke("ws:createFile", rootId, relPath, content),
  workspaceCopyFile: (rootId: string, srcRel: string, dstRel: string) => ipcRenderer.invoke("ws:copy", rootId, srcRel, dstRel),
  // 复制仓库内文件/目录到系统 + 应用内文件剪贴板（B-51）：渲染层只传仓库相对路径
  workspaceCopyPathsToClipboard: (rootId: string, relPaths: string[]) => ipcRenderer.invoke('ws:copyPathsToClipboard', rootId, relPaths),
  workspaceMkdir: (rootId: string, relPath: string) => ipcRenderer.invoke('ws:mkdir', rootId, relPath),
  // 粘贴系统剪贴板里的外部文件/目录：srcPaths 由主进程 clipboard:readFilePaths 读取
  // （渲染层不接触绝对路径；解析见 electron/lib/clipboardFiles.ts）
  workspacePasteExternal: (rootId: string, relDir: string, srcPaths: string[]) => ipcRenderer.invoke('ws:pasteExternal', rootId, relDir, srcPaths),
  workspaceRename: (rootId: string, oldRel: string, newRel: string) => ipcRenderer.invoke('ws:rename', rootId, oldRel, newRel),
  workspaceTrash: (rootId: string, relPath: string) => ipcRenderer.invoke('ws:trash', rootId, relPath),
  workspaceStat: (rootId: string, relPath: string) => ipcRenderer.invoke('ws:stat', rootId, relPath),
  workspaceGetRecent: () => ipcRenderer.invoke('ws:getRecent'),
  workspaceOpenById: (rootId: string) => ipcRenderer.invoke('ws:openById', rootId),
  workspaceGetCurrent: () => ipcRenderer.invoke('ws:getCurrent'),
  // 在系统文件管理器中打开当前仓库文件夹（标题栏仓库菜单）
  workspaceRevealVault: () => ipcRenderer.invoke('ws:revealVault'),
  // 用系统默认程序打开仓库内文件 / 在资源管理器中定位它（B-3）
  workspaceOpenInSystem: (rootId: string, relPath: string, reveal?: boolean) => ipcRenderer.invoke('ws:openInSystem', rootId, relPath, reveal),
  // 设置 → 新手引导：把《欢迎》导览页（HTML）导入仓库根并收录进知识库（force=true 覆盖已有同名文件）
  workspaceImportWelcomeDoc: (force?: boolean) => ipcRenderer.invoke('ws:importWelcomeDoc', force === true),
  // P8（D8）：重命名当前仓库（展示名同步 登记表/meta/最近列表，不改文件夹名）
  workspaceRenameVault: (name: string) => ipcRenderer.invoke('ws:renameVault', name),
  workspaceForget: (rootId: string) => ipcRenderer.invoke('ws:forget', rootId),
  // P7（D6）：删除仓库 = 整仓进 OS 回收站（主进程护栏校验；无提醒弹窗）
  workspaceDeleteVault: (rootId: string) => ipcRenderer.invoke('ws:deleteVault', rootId),
  workspaceClearCurrentVault: () => ipcRenderer.invoke('ws:clearCurrentVault'),
  /** v3.2.0 条目 ④ 保底：手动「刷新资源管理器」（口径 b 全量 = 知识索引/图谱失效 + 归档清单 prune；
   *  文件树重扫由渲染层自己做，主进程侧 ws:listDir 无缓存） */
  workspaceRefreshVault: () => ipcRenderer.invoke('ws:refreshVault') as Promise<{ ok: boolean; pruned?: number; error?: string }>,
  // P6：整仓导出 / 导入（冲突逐条决策：覆盖/跳过/重命名）
  vaultArchiveExport: () => ipcRenderer.invoke('va:export'),
  vaultArchiveImportStart: () => ipcRenderer.invoke('va:importStart'),
  vaultArchiveImportDecide: (decisions: Array<{ relPath: string; action: 'overwrite' | 'skip' | 'rename' }>) => ipcRenderer.invoke('va:importDecide', decisions),
  vaultArchiveImportCancel: () => ipcRenderer.invoke('va:importCancel'),
  // Web 剪藏（工具箱入口；服务在主进程，面板只做状态展示与配对管理）
  clipperStatus: () => ipcRenderer.invoke('clipper:status'),
  clipperResetToken: () => ipcRenderer.invoke('clipper:resetToken'),
  clipperOpenFolder: () => ipcRenderer.invoke('clipper:openFolder'),
  clipperSelfPing: () => ipcRenderer.invoke('clipper:selfPing'),
  clipperCheckToken: (candidate: string) => ipcRenderer.invoke('clipper:checkToken', candidate),
  // ===== 终端模块（terminal-module-design）：pty 通道。写/resize 用 send（高频免回执），其余 invoke =====
  termCreate: (opts: { cols?: number; rows?: number; shellPref?: string }) => ipcRenderer.invoke('term:create', opts),
  termAttach: (id: string) => ipcRenderer.invoke('term:attach', id),
  termWrite: (id: string, data: string) => { ipcRenderer.send('term:write', id, data) },
  termResize: (id: string, cols: number, rows: number) => { ipcRenderer.send('term:resize', id, cols, rows) },
  termKill: (id: string) => ipcRenderer.invoke('term:kill', id),
  termList: () => ipcRenderer.invoke('term:list'),
  termDefaultShell: () => ipcRenderer.invoke('term:defaultShell'),
  termAiRecords: () => ipcRenderer.invoke('term:aiRecords'),
  termAiRespond: (reqId: string, approved: boolean) => ipcRenderer.invoke('term:aiRespond', reqId, approved),
  onTermData: (cb: (p: { id: string; data: string }) => void) => {
    const handler = (_e: unknown, p: { id: string; data: string }) => cb(p)
    ipcRenderer.on('term:data', handler)
    return () => { ipcRenderer.removeListener('term:data', handler) }
  },
  onTermExit: (cb: (p: { id: string; exitCode: number | null }) => void) => {
    const handler = (_e: unknown, p: { id: string; exitCode: number | null }) => cb(p)
    ipcRenderer.on('term:exit', handler)
    return () => { ipcRenderer.removeListener('term:exit', handler) }
  },
  onTermAiRecord: (cb: (p: { record: unknown }) => void) => {
    const handler = (_e: unknown, p: { record: unknown }) => cb(p)
    ipcRenderer.on('term:ai-record', handler)
    return () => { ipcRenderer.removeListener('term:ai-record', handler) }
  },
}

contextBridge.exposeInMainWorld('api', api)

// 开发者工具(仅 DEV):主进程侧对 app.isPackaged 守卫,打包版 handler 不存在,调用必然被拒
const devtoolsApi = {
  helpDocsList: () => ipcRenderer.invoke('devtools:helpDocs:list'),
  helpDocsRead: (fileName: string) => ipcRenderer.invoke('devtools:helpDocs:read', fileName),
  helpDocsWrite: (doc: { fileName: string; title: string; category: string; icon: string; body: string }) =>
    ipcRenderer.invoke('devtools:helpDocs:write', doc),
  helpDocsDelete: (fileName: string) => ipcRenderer.invoke('devtools:helpDocs:delete', fileName),
}
contextBridge.exposeInMainWorld('devtoolsApi', devtoolsApi)

// AI 测试桥上报通道(仅 DEV):与 devtoolsApi 同款约定 —— 打包版主进程侧
// 不注册 handler(app.isPackaged 守卫),调用必然被拒,不影响生产行为。
const devbridgeApi = {
  report: (payload: unknown) => ipcRenderer.invoke('devbridge:report', payload),
}
contextBridge.exposeInMainWorld('devbridgeApi', devbridgeApi)
