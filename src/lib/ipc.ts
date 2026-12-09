import type { ElectronAPI, Entry, EntryFilter, CreateEntryDTO, UpdateEntryDTO, Tag, CreateScheduleTodoDTO, UpdateScheduleTodoDTO, ScheduleRecurring, CreateScheduleRecurringDTO, ScheduleRecurringSettleResult, PomodoroSession, CreatePomodoroSessionInput, UpdatePomodoroSessionPatch, CreateKnowledgeCategoryDTO, UpdateKnowledgeCategoryDTO, CreateKnowledgePageDTO, UpdateKnowledgePageDTO, KnowledgeTag, CreateKnowledgeTopicDTO, UpdateKnowledgeTopicDTO, PatchKnowledgeTopicMembersDTO, ExportFileResult, UserProfile, UserStats, UserExportData, UserImportData, MomentsPost, CreateMomentsPostDTO, UpdateMomentsPostDTO, MomentsAlbum, AttachmentMeta, CreateHabitDTO, UpdateHabitDTO, HabitPeriodStat, SuperviseConfig, AiToolsListResult, AiToolInvokeResult, AiToolUsage, AuditEntryInfo, AiWorkspaceTrust, AiWorkspaceTrustState, AiPolicyState, AiPolicyOverride, AiPermissionState, McpServerInfo, McpServerDraft, McpToolPreview, McpTestResult, SkillInfo, SkillInstallResult, LlmProviderInfo, LlmProviderDraft, LlmProviderType, LlmModelFamily, LlmTestResultInfo, LlmModelTestResultInfo, LlmUsageInfo, AgentChatMessage, AgentChatResult, AgentRunUndoResult, AgentCompressResult, AgentContextInfo, AgentRunStateEvent, AgentSessionInfo, AgentSessionSource, AgentSideLaneCreateResult, AgentSideLaneInfo, AgentStoredMessage, AgentImageInput, AgentTraceStep, AgentStreamEvent, AiUsageDay, AiUsageModelBucket, SessionFileChange, AiChangePlan, AiTaskSummary, AiScopeSuggestion, CcSwitchScanResult, CcSwitchImportResult, QuizSnapshotDto, QuizRecordDto, QuizCollectionDto, QuizStatsDto, QuizTagDto, PluginViewContribution, PluginDashboardWidget, PluginCommandInfo, PluginSettingItem, PluginRendererInfo, QuizDataStats, DictLookupResult, DictStatus, TranslateInvokeRequest, TranslateInvokeResult, PdfOpResult, PdfExportResult, AiTeachSourceInput, AiTeachProfileEntry, AiTeachCourseState, AiTeachCourseUnitProgress, AiTeachSegmentSource, AiTeachSourcesPayload, AiTeachSource, AiTeachSourceAnchor, AiTeachScopeRef, AiTeachScopeTextResult, AiTeachScopeCountsResult, AiTeachScopedSourcesResult, AiTeachEndArtifact, AiTeachEndTarget, AiTeachDepositTargets, AiTeachDepositResult, AiTeachEndState, CreatePasswordEntryDTO, UpdatePasswordEntryDTO, PdfBookState, PdfBookPatch, BookListItem, ReaderBookState, ReaderStatePatch, ExcerptItem, ExcerptCreatePayload, ExcerptPatch, ExcerptExportEntry, WorkspaceRangeBytesResult, BookSourceInfo, AiTeachFavorite, BookSourcePatch, BookSourceCredentialInput, BookSourceConnectivity, BookMarketSearchResponse, BookDownloadRequest, BookDownloadStartResult, BookDownloadTask, BookDownloadAction, PetSpecies, PluginPetInfo, PluginMascotInfo, TerminalSessionInfo, TerminalCreateResult, TerminalShellInfo, TerminalAiRecord, AppNoticeInfo, SecretPlatformInfo, LlmCatalogSnapshot, LlmCatalogSaveInput, LlmModelEntry, WebPaneBounds, WebPaneState, WebProbeResult, WebCrawlResult, TutorTurnMode, TutorReadingContext } from '../types'
import type { SettingsKey, SettingsValue, AppSettings } from './settings'
import { SETTINGS_DEFAULTS } from './settings'
import type { AccountingTransaction, AccountingCategory, AccountingAccount, AccountingRecurring, AccountingParseOutcome, AccountingImportOutcome, CreateAccountingInput, CreateAccountingRecurringInput, AccountingRecurringSettleResult } from '../types'
import type { VocabDayRecord, VocabReviewOptions, VocabReviewResult, VocabSessionInput } from '../types'
import type { ProviderQuotaView } from '../types'
import type { UsageWindow, UsageDashboardView } from '../types'
import type { CreateScheduleWorkflowDTO, ScheduleWorkflowCheckpointInput, ScheduleWorkflowStageInput, UpdateScheduleWorkflowDTO } from '../types'
import type { ReaderFileMeta, ReaderReadResult, ReaderWriteResult, ReaderRangeResult, ReaderRangeBytesResult, ReaderSibling, ReaderExternalState, ReaderExternalChangePayload } from '../types'
import type { SettingsChangedPayload, SettingsOpenDetail, SettingsWindowCommand } from '../types'
const a = () => { if (!window.api) throw new Error('Electron API not available.'); return window.api }

export const getPathForFile = (file: File): string => a().getPathForFile(file)
/** 读剪贴板里的文件/目录绝对路径（应用内文件剪贴板优先；空数组 = 不是文件） */
export const readClipboardFilePaths = (): Promise<string[]> => a().readClipboardFilePaths()
/** 请主进程对本窗口补发一次真实 paste（旧通道；文件树自 2026-10-20 起改用 readClipboardFilePaths） */
export const pasteFromClipboard = (): Promise<{ ok: boolean }> => a().pasteFromClipboard()
export const copyImage = (src: { path?: string; dataUrl?: string }): Promise<boolean> => a().copyImage(src)
export const copyText = (text: string): Promise<boolean> => a().copyText(text)
/** 读剪贴板文本（编辑器右键「粘贴 / 以纯文本形式粘贴」；与 copyText 同走主进程代理） */
export const readClipboardText = (): Promise<string> => a().readClipboardText()

// ===== Typed settings =====

/** Get a typed setting value, with its default as fallback */
export async function getSetting<K extends SettingsKey>(key: K): Promise<SettingsValue<K>> {
  const raw = await a().getSetting(String(key))
  return (raw ?? SETTINGS_DEFAULTS[key]) as SettingsValue<K>
}

/** Set a typed setting value — key and value type are linked */
export async function setSetting<K extends SettingsKey>(key: K, value: SettingsValue<K>): Promise<void> {
  await a().setSetting(String(key), value)
}

/** Get all settings at once, with defaults filled for any missing keys */
export async function getAllSettings(): Promise<AppSettings> {
  const s = await a().getAllSettings()
  return { ...SETTINGS_DEFAULTS, ...s } as AppSettings
}

// Raw variants for dynamic-key use cases (e.g. sidebar width keys)
export const getSettingRaw = (k: string) => a().getSetting(k)
export const setSettingRaw = (k: string, v: unknown) => a().setSetting(k, v)

// ===== Window control =====
export const minimize = () => a().minimize()
export const maximize = () => a().maximize()
export const close = () => a().close()
export const isMaximized = () => a().isMaximized()
/** 抽屉式日程面板：上报面板期望宽度（0 = 收回），主进程以打开时刻基准宽为锚点调整窗口 */
export const resizeForSidebar = (width: number, animate?: boolean) => a().resizeForSidebar(width, animate)
export const onMaximizeChange = (cb: (v: boolean) => void) => a().onMaximizeChange(cb)
/** UI 优化条目1.7：最大化边缘拖拽恢复（热区 mousedown 启动 / mouseup 收尾） */
export const edgeResizeStart = (edge: string) => a().edgeResizeStart(edge)
export const edgeResizeEnd = () => a().edgeResizeEnd()
export const openDirDialog = () => a().openDirDialog()

// ===== 独立设置窗口（v3.67.0）=====
export const openSettingsWindow = (detail?: SettingsOpenDetail): Promise<boolean> => a().openSettingsWindow(detail)
export const onSettingsNavigate = (cb: (detail: SettingsOpenDetail) => void): (() => void) => a().onSettingsNavigate(cb)
export const onSettingsChanged = (cb: (p: SettingsChangedPayload) => void): (() => void) => a().onSettingsChanged(cb)
export const sendMainCommand = (payload: SettingsWindowCommand): void => a().sendMainCommand(payload)

// ===== 单文件阅读器（v3.66.0）=====
// 只做转发；sessionId 由 preload 闭包注入，渲染层不传，也拿不到绝对路径。
export const getReaderSessionId = (): string => window.api?.readerSessionId ?? ''
export const readerGetMeta = (): Promise<ReaderFileMeta | null> => a().readerGetMeta()
export const readerRead = (): Promise<ReaderReadResult> => a().readerRead()
export const readerWrite = (content: string, expectedMtimeMs?: number): Promise<ReaderWriteResult> => a().readerWrite(content, expectedMtimeMs)
export const readerReadRange = (offset: number, length: number): Promise<ReaderRangeResult> => a().readerReadRange(offset, length)
export const readerReadRangeBytes = (offset: number, length: number): Promise<ReaderRangeBytesResult> => a().readerReadRangeBytes(offset, length)
export const readerListSiblings = (): Promise<ReaderSibling[]> => a().readerListSiblings()
export const readerSwitchTo = (siblingId: string): Promise<ReaderFileMeta | null> => a().readerSwitchTo(siblingId)
// ★ 命名说明：本文件已有同名的 vault 进度包装 `readerStateGet/Patch(rootId, relPath)`
//   （书架 / AI 教学 / 知识库在用）。外部阅读会话的进度包装与 preload 方法统一加 `External`
//   前缀；底层 IPC 通道仍是方案约定的 reader:stateGet / reader:statePatch。
export const readerExternalStateGet = (): Promise<ReaderExternalState | null> => a().readerExternalStateGet()
export const readerExternalStatePatch = (
  patch: Partial<Omit<ReaderExternalState, 'updatedAt'>>,
  expectedUpdatedAt?: string,
): Promise<{ ok: boolean; state?: ReaderExternalState | null; conflict?: boolean; error?: string }> =>
  a().readerExternalStatePatch(patch, expectedUpdatedAt)
export const readerShowInFolder = (): Promise<void> => a().readerShowInFolder()
export const readerCloseNow = (): Promise<void> => a().readerCloseNow()
export const onReaderCloseRequested = (cb: () => void): (() => void) => a().onReaderCloseRequested(cb)
export const onReaderExternalChange = (cb: (p: ReaderExternalChangePayload) => void): (() => void) => a().onReaderExternalChange(cb)

// ===== Data =====
export const clearAllData = (): Promise<{ success: boolean; error?: string }> => a().clearAllData()
export const reloadWindow = () => a().reloadWindow()

// ===== Blog =====
export const getEntries = (f: EntryFilter = {}) => a().getEntries(f)
export const getEntryById = (id: string) => a().getEntryById(id)
export const createEntry = (d: CreateEntryDTO) => a().createEntry(d)
export const updateEntry = (id: string, d: UpdateEntryDTO) => a().updateEntry(id, d)
export const deleteEntry = (id: string) => a().deleteEntry(id)
export const toggleEntryStar = (id: string) => a().toggleEntryStar(id)
export const searchEntries = (q: string) => a().searchEntries(q)
export const getTags = () => a().getTags()
export const createTag = (n: string, c?: string) => a().createTag(n, c)
export const deleteTag = (id: string) => a().deleteTag(id)

// intel（v3.12.0 情报模块）
export const intelGetItems = () => a().intelGetItems()
export const intelRefresh = (source?: string) => a().intelRefresh(source)
export const intelTranslate = (ids: string[]) => a().intelTranslate(ids)
export const intelToggleFav = (id: string) => a().intelToggleFav(id)
export const intelGetArticle = (id: string) => a().intelGetArticle(id)
export const intelSetAiRec = (rec: import('../types').IntelAiRec) => a().intelSetAiRec(rec)
export const intelClearAiRec = () => a().intelClearAiRec()
export const intelSetFilter = (filter: { kind: 'paper' | 'chinese' | ''; kw: string }) => a().intelSetFilter(filter)
export const intelSaveAsNote = (id: string) => a().intelSaveAsNote(id)
export const intelListCustomSources = () => a().intelListCustomSources()
export const intelAddCustomSource = (d: { name: string; url: string; section: import('../types').IntelSection }) => a().intelAddCustomSource(d)
export const intelRemoveCustomSource = (id: string) => a().intelRemoveCustomSource(id)
export const intelToggleCustomSource = (id: string) => a().intelToggleCustomSource(id)

// schedule
export const getScheduleTodos = (date: string) => a().getScheduleTodos(date)
export const getScheduleDates = (yearMonth: string) => a().getScheduleDates(yearMonth)
export const getScheduleMonthTodos = (yearMonth: string) => a().getScheduleMonthTodos(yearMonth)
export const getScheduleOverdue = (today: string) => a().getScheduleOverdue(today)
export const getScheduleDeadlineCounts = (yearMonth: string) => a().getScheduleDeadlineCounts(yearMonth)
export const getScheduleSubtasks = (parentId: string) => a().getScheduleSubtasks(parentId)
/** 日程表「待安排」栏：全部未排期（无排期时段）的顶层未完成任务，不限月份 */
export const getScheduleUnscheduledTodos = () => a().getScheduleUnscheduledTodos()
/** 日程表：某一周（含首尾）的任务，附带区间之前「已排期未完成」的延后候选 */
export const getScheduleWeekTodos = (weekStart: string, weekEnd: string) => a().getScheduleWeekTodos(weekStart, weekEnd)
/** 日程大列表：一次读取全部顶层任务（收集箱 / 即将 / 已完成共用） */
export const getAllScheduleTodos = () => a().getAllScheduleTodos()
export const createScheduleTodo = (d: CreateScheduleTodoDTO) => a().createScheduleTodo(d)
export const updateScheduleTodo = (id: string, d: UpdateScheduleTodoDTO) => a().updateScheduleTodo(id, d)
export const deleteScheduleTodo = (id: string) => a().deleteScheduleTodo(id)
export const getScheduleTags = () => a().getScheduleTags()
export const createScheduleTag = (n: string, c?: string) => a().createScheduleTag(n, c)
export const deleteScheduleTag = (id: string) => a().deleteScheduleTag(id)
export const listScheduleWorkflows = () => a().listScheduleWorkflows()
export const getScheduleWorkflow = (id: string) => a().getScheduleWorkflow(id)
export const getScheduleWorkflowByTask = (taskId: string) => a().getScheduleWorkflowByTask(taskId)
export const createScheduleWorkflow = (d: CreateScheduleWorkflowDTO) => a().createScheduleWorkflow(d)
export const updateScheduleWorkflow = (id: string, d: UpdateScheduleWorkflowDTO, expectedUpdatedAt?: string) => a().updateScheduleWorkflow(id, d, expectedUpdatedAt)
export const restoreScheduleWorkflow = (snapshot: import('../types').ScheduleWorkflow) => a().restoreScheduleWorkflow(snapshot)
export const deleteScheduleWorkflow = (id: string) => a().deleteScheduleWorkflow(id)
export const addScheduleWorkflowStage = (workflowId: string, stage: ScheduleWorkflowStageInput) => a().addScheduleWorkflowStage(workflowId, stage)
export const updateScheduleWorkflowStage = (workflowId: string, stageId: string, patch: ScheduleWorkflowStageInput, expectedUpdatedAt?: string) => a().updateScheduleWorkflowStage(workflowId, stageId, patch, expectedUpdatedAt)
export const deleteScheduleWorkflowStage = (workflowId: string, stageId: string) => a().deleteScheduleWorkflowStage(workflowId, stageId)
export const reorderScheduleWorkflowStages = (workflowId: string, orderedIds: string[]) => a().reorderScheduleWorkflowStages(workflowId, orderedIds)
export const addScheduleWorkflowCheckpoint = (workflowId: string, stageId: string, checkpoint: ScheduleWorkflowCheckpointInput) => a().addScheduleWorkflowCheckpoint(workflowId, stageId, checkpoint)
export const updateScheduleWorkflowCheckpoint = (workflowId: string, stageId: string, checkpointId: string, patch: ScheduleWorkflowCheckpointInput) => a().updateScheduleWorkflowCheckpoint(workflowId, stageId, checkpointId, patch)
export const deleteScheduleWorkflowCheckpoint = (workflowId: string, stageId: string, checkpointId: string) => a().deleteScheduleWorkflowCheckpoint(workflowId, stageId, checkpointId)
// 固定日程（重复任务）
export const scheduleRecurringList = () => a().scheduleRecurringList()
export const scheduleRecurringCreate = (d: CreateScheduleRecurringDTO) => a().scheduleRecurringCreate(d)
export const scheduleRecurringUpdate = (id: string, patch: Partial<ScheduleRecurring>) => a().scheduleRecurringUpdate(id, patch)
export const scheduleRecurringDelete = (id: string) => a().scheduleRecurringDelete(id)
export const scheduleRecurringSettle = () => a().scheduleRecurringSettle()
export const scheduleRecurringUndoSettle = (todoIds: string[], restore: Array<{ ruleId: string; lastPostedDate: string }>) => a().scheduleRecurringUndoSettle(todoIds, restore)

// knowledge (Scheme A)
/**
 * 知识库落盘写操作成功 → 广播 vault:tree-refresh：空间/笔记本/页 = 仓库内真实目录与 md 文件，
 * 编辑器文件树的 dirCache 是懒加载缓存（根节点无折叠入口），不重拉会一直看不到新建目录（2026-09-09 修复）。
 */
function notifyKnowledgeTreeChanged(): void {
  window.dispatchEvent(new Event('vault:tree-refresh'))
}
export const getKnowledgeCategories = () => a().getKnowledgeCategories()
export const createKnowledgeCategory = async (d: CreateKnowledgeCategoryDTO) => { const r = await a().createKnowledgeCategory(d); notifyKnowledgeTreeChanged(); return r }
export const updateKnowledgeCategory = async (id: string, d: UpdateKnowledgeCategoryDTO) => { const r = await a().updateKnowledgeCategory(id, d); notifyKnowledgeTreeChanged(); return r }
export const deleteKnowledgeCategory = async (id: string) => { const r = await a().deleteKnowledgeCategory(id); notifyKnowledgeTreeChanged(); return r }
export const getKnowledgePages = (categoryId?: string | null) => a().getKnowledgePages(categoryId)
/** 按仓库相对路径反查知识页（题单 store 在只有 relPath 时解析 pageId） */
export const knowledgeFindByRel = (relPath: string) => a().knowledgeFindByRel(relPath)
/** 知识索引 warnings（.ignore 坏行/规则未命中磁盘条目）：知识库模块激活时检查透出 */
export const getKnowledgeIndexWarnings = () => a().getKnowledgeIndexWarnings()
/**
 * F-7 临时真机诊断（2026-11-26）：页面 id 查不到时把索引/磁盘对照写进
 * userData/note-load-debug.log，并返回快照。只读，不改变装载行为；根因确认后删除。
 */
export const logNoteLoadMiss = (input: {
  pageId: string
  tabTitle?: string
  staleListEntry?: { id: string; path: string; title: string } | null
}) => a().logNoteLoadMiss(input)
// ---- 虚拟主题（2026-11-14）：主进程写盘后会广播 'knowledge'，渲染层用 useDataChanged 收即可 ----
export const getKnowledgeTopics = () => a().getKnowledgeTopics()
export const createKnowledgeTopic = (d: CreateKnowledgeTopicDTO) => a().createKnowledgeTopic(d)
export const updateKnowledgeTopic = (id: string, d: UpdateKnowledgeTopicDTO) => a().updateKnowledgeTopic(id, d)
export const deleteKnowledgeTopic = (id: string) => a().deleteKnowledgeTopic(id)
export const patchKnowledgeTopicMembers = (id: string, p: PatchKnowledgeTopicMembersDTO) => a().patchKnowledgeTopicMembers(id, p)
export const getKnowledgePageById = (id: string) => a().getKnowledgePageById(id)
export const createKnowledgePage = async (d: CreateKnowledgePageDTO) => { const r = await a().createKnowledgePage(d); notifyKnowledgeTreeChanged(); return r }
export const updateKnowledgePage = async (id: string, d: UpdateKnowledgePageDTO) => { const r = await a().updateKnowledgePage(id, d); notifyKnowledgeTreeChanged(); return r }
export const deleteKnowledgePage = async (id: string) => { const r = await a().deleteKnowledgePage(id); notifyKnowledgeTreeChanged(); return r }
export const searchKnowledgePages = (q: string) => a().searchKnowledgePages(q)
export const getKnowledgeBacklinks = (pageId: string) => a().getKnowledgeBacklinks(pageId)
export const getKnowledgeBacklinkContext = (pageId: string) => a().getKnowledgeBacklinkContext(pageId)
export const getKnowledgeSimilarPages = (pageId: string) => a().getKnowledgeSimilarPages(pageId)
/** 语义索引状态（B2 感知模式弱提示） */
export const getSemanticStatus = () => a().getSemanticStatus()
export const getKnowledgeManualLinks = (pageId: string) => a().getKnowledgeManualLinks(pageId)
export const addKnowledgeManualLink = (pageId: string, targetId: string) => a().addKnowledgeManualLink(pageId, targetId)
export const removeKnowledgeManualLink = (pageIdA: string, pageIdB: string) => a().removeKnowledgeManualLink(pageIdA, pageIdB)
export const updateKnowledgeLinks = (pageId: string, linkedTitles: string[]) => a().updateKnowledgeLinks(pageId, linkedTitles)
export const getKnowledgeTags = () => a().getKnowledgeTags()
export const getKnowledgeGraph = () => a().getKnowledgeGraph()
export const getGraphViewConfig = () => a().getGraphViewConfig()
export const updateGraphViewConfig = (patch: Partial<import('./graphTypes').GraphViewConfig>) => a().updateGraphViewConfig(patch)
export const createKnowledgeTag = (n: string, c?: string) => a().createKnowledgeTag(n, c)
export const deleteKnowledgeTag = (id: string) => a().deleteKnowledgeTag(id)
export const toggleKnowledgeStar = (id: string) => a().toggleKnowledgeStar(id)
export const getKnowledgeStarredPages = () => a().getKnowledgeStarredPages()
export const moveKnowledgePage = (id: string, direction: 'up' | 'down') => a().moveKnowledgePage(id, direction)
export const reorderKnowledgePage = (id: string, targetIndex: number) => a().reorderKnowledgePage(id, targetIndex)
export const moveKnowledgeCategory = (id: string, direction: 'up' | 'down') => a().moveKnowledgeCategory(id, direction)
export const duplicateKnowledgePage = (data: { pageId: string; targetCategoryId?: string | null }) => a().duplicateKnowledgePage(data)
export const duplicateKnowledgeCategory = (data: { categoryId: string; targetParentId?: string | null }) => a().duplicateKnowledgeCategory(data)

// export
export const showExportSaveDialog = (opts: { defaultName: string; filters: { name: string; extensions: string[] }[] }) => a().showExportSaveDialog(opts)
export const writeExportTextFile = (filePath: string, content: string, encoding?: string): Promise<ExportFileResult> => a().writeExportTextFile(filePath, content, encoding)
/** 页面导出 PDF（批 3）：先 `showExportSaveDialog` 拿授权路径，再让主进程把当前窗口打成 PDF —— 字节不经过渲染层 */
export const writeExportPdf = (filePath: string) => a().writeExportPdf(filePath)
// 全仓导出/导入（R6 去库化：纯 .knowbase 仓库目录 zip，无 sqlite 快照）
export const vaultBackupExportToZip = (zipPath: string) => a().vaultBackupExportToZip(zipPath)
export const vaultBackupPickArchive = () => a().vaultBackupPickArchive()
export const vaultBackupRestoreArchive = (archivePath: string) => a().vaultBackupRestoreArchive(archivePath)

// import
export const showImportOpenDialog = () => a().showImportOpenDialog()
export const readImportFiles = (paths: string[]) => a().readImportFiles(paths)
export const importPdf = (base64: string, fileName: string) => a().importPdf(base64, fileName)
export const importPdfFile = (filePath: string) => a().importPdfFile(filePath)
export const importBinary = (base64: string, fileName: string, fileType: string) => a().importBinary(base64, fileName, fileType)
export const importBinaryFile = (filePath: string, fileType: string) => a().importBinaryFile(filePath, fileType)
export const showFolderDialog = () => a().showFolderDialog()
export const importFolder = (folderPath: string, parentCategoryId: string | null) => a().importFolder(folderPath, parentCategoryId)
export const openExternal = (filePath: string) => a().openExternal(filePath)
export const getAppVersion = () => a().getAppVersion()
export const checkForUpdate = () => a().checkForUpdate()
export const downloadUpdate = (url: string, name: string, size?: number) => a().downloadUpdate(url, name, size)
export const installUpdate = (filePath: string) => a().installUpdate(filePath)
export const updatePauseDownload = () => a().updatePauseDownload()
export const updateCancelDownload = () => a().updateCancelDownload()
export const onUpdateDownloadProgress = (cb: (p: { percent: number; receivedBytes: number; totalBytes: number }) => void) => a().onUpdateDownloadProgress(cb)
export const onUpdateDownloadStage = (cb: (p: { stage: 'downloading' | 'verifying' | 'switching' }) => void) => a().onUpdateDownloadStage(cb)
// 更新说明（VS Code 式 tab）
export const getReleaseNotesState = () => a().getReleaseNotesState()
export const markReleaseNotesShown = (version: string) => a().markReleaseNotesShown(version)
export const getReleaseNote = (version: string) => a().getReleaseNote(version)
export const listReleaseNotes = () => a().listReleaseNotes()
export const pluginFetchRegistry = () => a().pluginFetchRegistry()
export const pluginInstall = (url: string, grantedCapabilities?: string[]) => a().pluginInstall(url, grantedCapabilities)
/** 插件集合变化（安装/卸载/启停/内置落位）——后台 code 宿主与插件页监听 */
export const onPluginInstalledChanged = (cb: () => void) => a().onPluginInstalledChanged(cb)
/** AI vault 写工具落盘后的外部变更通知 */
export const onWsExternalChange = (cb: (p: { relPath: string; mtimeMs?: number }) => void) => a().onWsExternalChange(cb)
/** v3.2.0 条目 ④：仓库目录发生文件系统变更（外部改动 / watcher 降级告知） */
export const onWsFsChanged = (cb: (p: { relPaths: string[]; watcherError?: string }) => void) => a().onWsFsChanged(cb)
export const pluginInstallFromFile = (grantedCapabilities?: string[]) => a().pluginInstallFromFile(grantedCapabilities)
/** 一键安装内置示例插件（开发期从工作区 samples/ 读，prod 后续用 extraResources 预置） */
export const pluginInstallBundledSample = (filename: string, grantedCapabilities?: string[]) => a().pluginInstallBundledSample(filename, grantedCapabilities)
export const pluginListInstalled = () => a().pluginListInstalled()
export const pluginSetEnabled = (id: string, enabled: boolean) => a().pluginSetEnabled(id, enabled)
export const pluginUninstall = (id: string) => a().pluginUninstall(id)
export const pluginGetContribution = (id: string, key: string) => a().pluginGetContribution(id, key)
/** 列出已启用插件声明的视图挂载点（可按 slot 过滤） */
export const pluginListViews = (slot?: string): Promise<PluginViewContribution[]> => a().pluginListViews(slot)
/** 列出已启用插件声明的看板控件（2026-09-28；全局控件 id = `<pluginId>:<wid>`，渲染层拼） */
export const pluginListDashboardWidgets = (): Promise<PluginDashboardWidget[]> => a().pluginListDashboardWidgets()
export const pluginListPets = (): Promise<PluginPetInfo[]> => a().pluginListPets()
export const pluginListMascots = (): Promise<PluginMascotInfo[]> => a().pluginListMascots()
/** 列出已启用插件声明的命令（plugin-phase1-design C3；附首个 view 槽位供导航激活） */
export const pluginListCommands = (): Promise<PluginCommandInfo[]> => a().pluginListCommands()
/** 已启用插件声明的 fenced-code 渲染器（plugin-phase1-design C6） */
export const pluginListRenderers = (): Promise<PluginRendererInfo[]> => a().pluginListRenderers()
/** 声明式设置（plugin-phase1-design C5）：schema / 当前值（默认值合并）/ 写值（落 kb.store settings.*） */
export const pluginGetSettingsSchema = (id: string): Promise<{ schema: PluginSettingItem[] }> => a().pluginGetSettingsSchema(id)
export const pluginGetSettingValues = (id: string): Promise<{ values: Record<string, unknown> }> => a().pluginGetSettingValues(id)
export const pluginSetSettingValue = (id: string, key: string, value: unknown): Promise<{ ok: boolean; error?: string }> => a().pluginSetSettingValue(id, key, value)
/** 宿主事件推送（plugin-phase1-design C4）：主进程已按订阅过滤，按 pluginId 转发常驻 Worker */
export const onPluginEvent = (cb: (p: { pluginId: string; event: string; payload: unknown; dropped?: number }) => void): (() => void) => a().onPluginEvent(cb)
/** C 级模块插件：自有数据表读写（主进程校验 data 能力后执行，禁止任意 SQL） */
export const pluginDataQuery = (pluginId: string, table: string, opts?: { where?: Array<{ column: string; op?: string; value: unknown }>; orderBy?: string; desc?: boolean; limit?: number }): Promise<Record<string, unknown>[]> => a().pluginDataQuery(pluginId, table, opts)
export const pluginDataInsert = (pluginId: string, table: string, row: Record<string, unknown>): Promise<{ ok: boolean; id?: string; error?: string }> => a().pluginDataInsert(pluginId, table, row)
export const pluginDataUpdate = (pluginId: string, table: string, rowId: string | number, patch: Record<string, unknown>): Promise<{ ok: boolean; error?: string }> => a().pluginDataUpdate(pluginId, table, rowId, patch)
export const pluginDataDelete = (pluginId: string, table: string, rowId: string | number): Promise<{ ok: boolean; error?: string }> => a().pluginDataDelete(pluginId, table, rowId)
export const pluginListDeleteFxSkins = () => a().pluginListDeleteFxSkins()
// v2 协议: Plugin Host Gateway（token 会话 + 主进程单点裁决）
export const hostBridgeOpen = (pluginId: string) => a().hostBridgeOpen(pluginId)
export const hostBridgeClose = (token: string) => a().hostBridgeClose(token)
export const hostRpc = (msg: { token: string; id: string; method: string; params?: unknown }) => a().hostRpc(msg)
export const pluginSetGranted = (id: string, caps: string[]) => a().pluginSetGranted(id, caps)
export const pluginAuditList = (id?: string) => a().pluginAuditList(id)
export const pluginAuditClear = (id?: string) => a().pluginAuditClear(id)
export const pluginAuditWrite = (id: string, action: string, detail?: unknown) => a().pluginAuditWrite(id, action, detail)
export const pluginGetAllowedLevels = (): Promise<string[]> => a().pluginGetAllowedLevels()
export const pluginSetAllowedLevels = (levels: string[]): Promise<{ success: boolean; message?: string }> => a().pluginSetAllowedLevels(levels)
export const knowledgePackGetState = (pluginId: string) => a().knowledgePackGetState(pluginId)
export const knowledgePackImport = (pluginId: string, overwriteModified: boolean, forceExternalIds?: string[]) => a().knowledgePackImport(pluginId, overwriteModified, forceExternalIds)
export const onKnowledgePackProgress = (cb: (p: { pluginId: string; current: number; total: number; title: string }) => void) => a().onKnowledgePackProgress(cb)
export const getAttachmentsPath = () => a().getAttachmentsPath()
export const showImportDataDialog = () => a().showImportDataDialog()
export const readImportFile = (filePath: string) => a().readImportFile(filePath)
export const executeImport = (data: object) => a().executeImport(data)
export const importDb = (srcPath: string) => a().importDb(srcPath)
export const previewUserFromDb = (filePath: string) => a().previewUserFromDb(filePath)

// recycle bin
export const getRecycleBinItems = () => a().getRecycleBinItems()
export const getRecycleBinCount = () => a().getRecycleBinCount()
export const restoreRecycleBinItem = (id: string) => a().restoreRecycleBinItem(id)
export const restoreRecycleBinPartial = (id: string, path: string) => a().restoreRecycleBinPartial(id, path)
export const trashRecycleBinItem = (id: string) => a().trashRecycleBinItem(id)
export const permanentlyDeleteRecycleBinItem = (id: string) => a().permanentlyDeleteRecycleBinItem(id)
export const trashAllRecycleBin = () => a().trashAllRecycleBin()
export const trashRecycleBinPartial = (id: string, path: string) => a().trashRecycleBinPartial(id, path)
export const emptyRecycleBin = () => a().emptyRecycleBin()
export const purgeExpiredRecycleBinItems = () => a().purgeExpiredRecycleBinItems()

// ===== User =====
export const getUserProfile = (): Promise<UserProfile | null> => a().getUserProfile()
export const setUserUsername = (username: string) => a().setUserUsername(username)
export const setUserPassword = (password: string) => a().setUserPassword(password)
export const verifyUserPassword = (password: string): Promise<boolean> => a().verifyUserPassword(password)
export const verifyImportPassword = (password: string, storedHash: string): Promise<boolean> => a().verifyImportPassword(password, storedHash)
export const hasUserPassword = (): Promise<boolean> => a().hasUserPassword()
export const changeUserPassword = (oldPassword: string, newPassword: string) => a().changeUserPassword(oldPassword, newPassword)
export const clearUserPassword = (password: string) => a().clearUserPassword(password)
export const pickAvatarFile = (): Promise<string | null> => a().pickAvatarFile()
export const saveAvatar = (sourcePath: string) => a().saveAvatar(sourcePath)
export const getAvatarBase64 = (): Promise<string | null> => a().getAvatarBase64()
export const getUserStats = (): Promise<UserStats> => a().getUserStats()
export const getUserExportData = (): Promise<UserExportData | null> => a().getUserExportData()
export const restoreUserFromImport = (data: UserImportData) => a().restoreUserFromImport(data)

// ===== Toolbox =====
export const getToolboxScripts = () => a().getToolboxScripts()
export const getToolboxScriptById = (id: string) => a().getToolboxScriptById(id)
export const createToolboxScript = (d: { name?: string; description?: string; content?: string; language?: string }) => a().createToolboxScript(d)
export const updateToolboxScript = (id: string, d: { name?: string; description?: string; content?: string; language?: string; sortOrder?: number }) => a().updateToolboxScript(id, d)
export const deleteToolboxScript = (id: string) => a().deleteToolboxScript(id)
export const reorderToolboxScripts = (ids: string[]) => a().reorderToolboxScripts(ids)

// ===== Password Vault =====
export const getPasswordEntries = () => a().getPasswordEntries()
export const getPasswordEntryById = (id: string) => a().getPasswordEntryById(id)
export const createPasswordEntry = (d: CreatePasswordEntryDTO) => a().createPasswordEntry(d)
export const updatePasswordEntry = (id: string, d: UpdatePasswordEntryDTO) => a().updatePasswordEntry(id, d)
export const deletePasswordEntry = (id: string) => a().deletePasswordEntry(id)

// moments
export const getMomentsPosts = () => a().getMomentsPosts()
export const getMomentsPostById = (id: string) => a().getMomentsPostById(id)
export const createMomentsPost = (d: CreateMomentsPostDTO) => a().createMomentsPost(d)
export const updateMomentsPost = (id: string, d: UpdateMomentsPostDTO) => a().updateMomentsPost(id, d)
export const deleteMomentsPost = (id: string) => a().deleteMomentsPost(id)
export const toggleMomentsPin = (id: string) => a().toggleMomentsPin(id)
export const getMomentsAlbums = (): Promise<MomentsAlbum[]> => a().getMomentsAlbums()
export const createMomentsAlbum = (name: string) => a().createMomentsAlbum(name)
export const renameMomentsAlbum = (id: string, name: string) => a().renameMomentsAlbum(id, name)
export const deleteMomentsAlbum = (id: string) => a().deleteMomentsAlbum(id)
export const setMomentsPostAlbum = (postId: string, albumId: string) => a().setMomentsPostAlbum(postId, albumId)
export const setMomentsAlbumCover = (albumId: string, postId: string, index: number) => a().setMomentsAlbumCover(albumId, postId, index)
// attachments
export const uploadAttachments = (data: { ownerType?: string; ownerId?: string; files: { name?: string; mime?: string; dataUrl?: string; base64?: string; thumbDataUrl?: string }[] }) => a().uploadAttachments(data)
export const uploadAttachmentFromPath = (data: { ownerType?: string; ownerId?: string; filePath: string }) => a().uploadAttachmentFromPath(data)

// ===== 设备传输 (lanShare，工具箱) =====
export const lanShareStart = (opts?: { port?: number; autoStopMinutes?: number }) => a().lanShareStart(opts)
export const lanShareStop = () => a().lanShareStop()
export const lanShareStatus = () => a().lanShareStatus()
export const lanShareLanAddresses = () => a().lanShareLanAddresses()
export const lanShareQr = (text: string) => a().lanShareQr(text)
export const lanShareListInbox = () => a().lanShareListInbox()
export const lanShareListOutbox = () => a().lanShareListOutbox()
export const lanShareRemoveInbox = (name: string) => a().lanShareRemoveInbox(name)
export const lanShareRemoveOutbox = (name: string) => a().lanShareRemoveOutbox(name)
export const lanShareAddToOutbox = (data: { path: string }) => a().lanShareAddToOutbox(data)
export const lanShareClearOutbox = () => a().lanShareClearOutbox()

// ===== 手机伴侣（工具箱）：局域网常驻同步服务 =====
export const companionStart = (opts?: { port?: number }) => a().companionStart(opts)
export const companionStop = () => a().companionStop()
export const companionStatus = () => a().companionStatus()
export const companionNewPairCode = () => a().companionNewPairCode()
export const companionQr = (text: string) => a().companionQr(text)
export const companionRevoke = (deviceId: string) => a().companionRevoke(deviceId)
export const companionApprovePair = (requestId: string) => a().companionApprovePair(requestId)
export const companionRejectPair = (requestId: string) => a().companionRejectPair(requestId)

// ===== 编辑器工作区（Vault 仓库）文件服务 =====
export const workspaceOpenDir = () => a().workspaceOpenDir()
export const workspaceInitPendingVault = (accept: boolean) => a().workspaceInitPendingVault(accept)
export const workspaceCreateVault = (name: string, parentPath?: string) => a().workspaceCreateVault(name, parentPath)
export const workspaceListDir = (rootId: string, relPath?: string) => a().workspaceListDir(rootId, relPath)
export const workspaceReadImage = (rootId: string, relPath: string) => a().workspaceReadImage(rootId, relPath)
export const workspacePickImages = (rootId: string) => a().workspacePickImages(rootId)
export const workspaceSaveImage = (rootId: string, payload: { fileName: string; dataBase64: string }) => a().workspaceSaveImage(rootId, payload)
export const workspaceReadFile = (rootId: string, relPath: string) => a().workspaceReadFile(rootId, relPath)
export const workspaceReadRange = (rootId: string, relPath: string, offset: number, length: number) => a().workspaceReadRange(rootId, relPath, offset, length)
/** 范围读取的**字节**版本（B-16）：foliate 系阅读器整本取字节用，免渲染侧 base64 解码。
 *  结果形状 = `WorkspaceRangeBytesResult & { error? }`（失败时**只有** error 字段，成功时没有它）。 */
export const workspaceReadRangeBytes = (rootId: string, relPath: string, offset: number, length: number): Promise<WorkspaceRangeBytesResult & { error?: string }> =>
  a().workspaceReadRangeBytes(rootId, relPath, offset, length)
// ===== PDF 阅读体验整包（v3.4.0 第 2 项）：进度/书签/封面缓存/导入 =====
export const pdfReaderListBooks = (): Promise<{ ok: boolean; books?: BookListItem[]; error?: string }> => a().pdfReaderListBooks()
export const pdfReaderGet = (rootId: string, relPath: string): Promise<{ ok: boolean; state?: PdfBookState | null; error?: string }> => a().pdfReaderGet(rootId, relPath)
export const pdfReaderPatch = (rootId: string, relPath: string, patch: PdfBookPatch, expectedUpdatedAt?: string): Promise<{ ok: boolean; state?: PdfBookState; conflict?: boolean; error?: string }> =>
  a().pdfReaderPatch(rootId, relPath, patch, expectedUpdatedAt)
export const pdfReaderCoverList = (): Promise<{ ok: boolean; covers?: Record<string, { mtimeMs: number; file: string }>; error?: string }> => a().pdfReaderCoverList()
export const pdfReaderCoverGet = (rootId: string, relPath: string): Promise<{ ok: boolean; dataUrl?: string | null; error?: string }> => a().pdfReaderCoverGet(rootId, relPath)
export const pdfReaderCoverSave = (rootId: string, relPath: string, dataUrl: string, expectedMtimeMs: number): Promise<{ ok: boolean; error?: string }> =>
  a().pdfReaderCoverSave(rootId, relPath, dataUrl, expectedMtimeMs)
// ===== 阅读状态（书架升级全格式阅读器一期）：txt 进度 =====
export const readerStateGet = (rootId: string, relPath: string): Promise<{ ok: boolean; state?: ReaderBookState | null; error?: string }> => a().readerStateGet(rootId, relPath)
export const readerStatePatch = (rootId: string, relPath: string, patch: ReaderStatePatch, expectedUpdatedAt?: string): Promise<{ ok: boolean; state?: ReaderBookState; conflict?: boolean; error?: string }> =>
  a().readerStatePatch(rootId, relPath, patch, expectedUpdatedAt)
// ===== 书市（book market）=====
/** 书源清单（**只报 hasCredential 布尔**，永不回传凭据本体） */
export const bookMarketListSources = (rootId: string): Promise<{ ok: boolean; sources?: BookSourceInfo[]; error?: string }> => a().bookMarketListSources(rootId)
export const bookMarketUpsertSource = (rootId: string, patch: BookSourcePatch, id?: string): Promise<{ ok: boolean; source?: BookSourceInfo; error?: string }> =>
  a().bookMarketUpsertSource(rootId, patch, id)
export const bookMarketRemoveSource = (rootId: string, id: string): Promise<{ ok: boolean; error?: string }> => a().bookMarketRemoveSource(rootId, id)
export const bookMarketSetSourceEnabled = (rootId: string, id: string, enabled: boolean): Promise<{ ok: boolean; source?: BookSourceInfo; error?: string }> =>
  a().bookMarketSetSourceEnabled(rootId, id, enabled)
/** 存凭据；`null` = 清空 */
export const bookMarketSaveCredential = (rootId: string, id: string, credential: BookSourceCredentialInput | null): Promise<{ ok: boolean; error?: string }> =>
  a().bookMarketSaveCredential(rootId, id, credential)
export const bookMarketProbeSource = (rootId: string, id: string, query?: string): Promise<{ ok: boolean; state: BookSourceConnectivity; error?: string }> =>
  a().bookMarketProbeSource(rootId, id, query)
/** 聚合检索（部分源失败只进 failed[]，不整页报错） */
export const bookMarketSearch = (rootId: string, query: string, opts?: { sourceIds?: string[]; page?: number }): Promise<BookMarketSearchResponse> =>
  a().bookMarketSearch(rootId, query, opts)
/** 入队下载；`conflict` 缺省 = 先问用户 */
export const bookMarketDownload = (rootId: string, payload: BookDownloadRequest, conflict?: 'overwrite' | 'copy'): Promise<BookDownloadStartResult> =>
  a().bookMarketDownload(rootId, payload, conflict)
export const bookMarketDownloadControl = (rootId: string, id: string, action: BookDownloadAction): Promise<{ ok: boolean; error?: string }> =>
  a().bookMarketDownloadControl(rootId, id, action)
export const bookMarketListQueue = (rootId: string): Promise<{ ok: boolean; tasks?: BookDownloadTask[]; error?: string }> => a().bookMarketListQueue(rootId)
/** 封面只读（S4 拍板 ①）：取不到返回 `dataUrl: null`，调用方回落纯色书卡即可，不必当错误处理 */
export const bookMarketCoverGet = (rootId: string, coverRel: string): Promise<{ ok: boolean; dataUrl: string | null; error?: string }> =>
  a().bookMarketCoverGet(rootId, coverRel)
/** 彻底删书（书架右键）：书文件→系统回收站 + 清 meta/封面/进度/书签/摘录/导出映射 */
export const bookMarketDeleteBook = (rootId: string, relPath: string): Promise<{ ok: boolean; errors: string[] }> =>
  a().bookMarketDeleteBook(rootId, relPath)
/** 下载队列快照推送（载荷 = **整个队列**，直接整体替换，不做增量合并） */
export const onBookMarketDownloadProgress = (cb: (p: { rootId: string; tasks: BookDownloadTask[] }) => void): (() => void) =>
  a().onBookMarketDownloadProgress(cb)
// ===== 摘录（阅读器 · 摘录先行批次） =====
export const excerptList = (rootId: string, relPath: string): Promise<{ ok: boolean; excerpts?: ExcerptItem[]; error?: string }> => a().excerptList(rootId, relPath)
export const excerptCreate = (rootId: string, relPath: string, payload: ExcerptCreatePayload): Promise<{ ok: boolean; excerpt?: ExcerptItem; error?: string }> =>
  a().excerptCreate(rootId, relPath, payload)
export const excerptPatch = (rootId: string, relPath: string, id: string, patch: ExcerptPatch, expectedUpdatedAt?: string): Promise<{ ok: boolean; excerpt?: ExcerptItem; conflict?: boolean; error?: string }> =>
  a().excerptPatch(rootId, relPath, id, patch, expectedUpdatedAt)
export const excerptDelete = (rootId: string, relPath: string, id: string): Promise<{ ok: boolean; error?: string }> => a().excerptDelete(rootId, relPath, id)
/** 查某书的导出映射（右栏书卡头显示「已导出 · N 条」用） */
export const excerptExportEntry = (rootId: string, relPath: string): Promise<{ ok: boolean; entry?: ExcerptExportEntry | null; error?: string }> => a().excerptExportEntry(rootId, relPath)
/** 导出为知识库「读书笔记」页（每本书一篇，重复导出覆盖重写同一篇） */
export const excerptExportNote = (rootId: string, relPath: string): Promise<{ ok: boolean; pageId?: string; pagePath?: string; created?: boolean; count?: number; error?: string }> => a().excerptExportNote(rootId, relPath)
/** UI 优化条目5.3：应用内文件落盘后广播 `kb:file-saved`，供按需回读的消费方（AI教学右栏素材库 /
 *  会话要求弹层）即时同步。主进程程序写入另发 `aiTeach:tree-refresh`；应用外编辑由消费方在激活/聚焦时回读。 */
export const workspaceWriteFile = (rootId: string, relPath: string, content: string, expectedMtimeMs?: number) =>
  a().workspaceWriteFile(rootId, relPath, content, expectedMtimeMs).then((r) => {
    if (r?.ok) window.dispatchEvent(new CustomEvent('kb:file-saved', { detail: { relPath } }))
    return r
  })
export const workspaceCreateFile = (rootId: string, relPath: string, content?: string) => a().workspaceCreateFile(rootId, relPath, content)
/** 页面数据（docs/html-page-store.md）：仓库内 html 的 `.knowbase/pagesdata/*.json`。
 *  只有 `src/lib/pageStoreBridge.ts` 用；路径与内容校验全在主进程 lib/pageStore.ts */
export const pageStoreRead = (relPath: string) => a().pageStoreRead(relPath)
export const pageStoreWrite = (relPath: string, data: unknown, expectedRev?: string) => a().pageStoreWrite(relPath, data, expectedRev)
/** 创建副本：按字节复制仓库内文件（文本/二进制通吃）；重名主进程自动加后缀 */
export const workspaceCopyFile = (rootId: string, srcRel: string, dstRel: string): Promise<{ ok: boolean; relPath?: string; renamed?: boolean; error?: string }> => a().workspaceCopyFile(rootId, srcRel, dstRel)
/** 复制仓库内文件/目录到系统 + 应用内文件剪贴板（B-51）；渲染层只传相对路径 */
export const workspaceCopyPathsToClipboard = (rootId: string, relPaths: string[]): Promise<{ ok: boolean; error?: string; count?: number }> => a().workspaceCopyPathsToClipboard(rootId, relPaths)
export const workspaceMkdir = (rootId: string, relPath: string) => a().workspaceMkdir(rootId, relPath)
/** 粘贴剪贴板里的外部文件/目录到 relDir（srcPaths 由主进程 clipboard:readFilePaths 读取） */
export const workspacePasteExternal = (rootId: string, relDir: string, srcPaths: string[]) => a().workspacePasteExternal(rootId, relDir, srcPaths)
export const workspaceRename = (rootId: string, oldRel: string, newRel: string) => a().workspaceRename(rootId, oldRel, newRel)
export const workspaceTrash = (rootId: string, relPath: string) => a().workspaceTrash(rootId, relPath)
/** 用系统默认程序打开仓库内文件 / reveal=true 时在资源管理器中定位它（B-3 归档元信息卡） */
export const workspaceOpenInSystem = (rootId: string, relPath: string, reveal = false) => a().workspaceOpenInSystem(rootId, relPath, reveal)
export const workspaceStat = (rootId: string, relPath: string) => a().workspaceStat(rootId, relPath)
export const workspaceGetRecent = () => a().workspaceGetRecent()
export const workspaceOpenById = (rootId: string) => a().workspaceOpenById(rootId)
// P8（D8）：重命名当前仓库（只改展示名，不动文件夹名）
export const workspaceRenameVault = (name: string): Promise<{ ok?: boolean; name?: string; error?: string }> => a().workspaceRenameVault(name)
export const workspaceGetCurrent = () => a().workspaceGetCurrent()
// 在系统文件管理器中打开当前仓库文件夹（标题栏仓库菜单）
export const workspaceRevealVault = (): Promise<{ ok: boolean; error?: string }> => a().workspaceRevealVault()
// 设置 → 新手引导：把《欢迎》导览页（HTML）导入仓库根并收录进知识库。
// exists=true 表示已有同名文件未写盘（需用户确认后再以 force=true 调用覆盖）
export const workspaceImportWelcomeDoc = (force?: boolean): Promise<{
  ok: boolean; created?: boolean; exists?: boolean; hasLegacyMd?: boolean; relPath?: string; error?: string
}> => a().workspaceImportWelcomeDoc(force)
export const workspaceForget = (rootId: string) => a().workspaceForget(rootId)
// P7（D6）：删除当前仓库 = 整仓进 OS 回收站（不弹提醒窗，回收站可还原兜底）
export const workspaceDeleteVault = (rootId: string): Promise<{ ok?: boolean; deletedCurrent?: boolean; error?: string }> => a().workspaceDeleteVault(rootId)
export const workspaceClearCurrentVault = () => a().workspaceClearCurrentVault()
/** v3.2.0 条目 ④ 保底：手动刷新（口径 b 全量：知识索引/图谱失效 + 归档清单 prune） */
export const workspaceRefreshVault = () => a().workspaceRefreshVault()
// P6：整仓归档（导出 zip / 导入 + 冲突逐条决策）
export const vaultArchiveExport = () => a().vaultArchiveExport()
export const vaultArchiveImportStart = () => a().vaultArchiveImportStart()
export const vaultArchiveImportDecide = (decisions: Array<{ relPath: string; action: 'overwrite' | 'skip' | 'rename' }>) => a().vaultArchiveImportDecide(decisions)
export const vaultArchiveImportCancel = () => a().vaultArchiveImportCancel()
// Web 剪藏（主进程 127.0.0.1 服务；面板读状态 + token 配对管理）
export const clipperStatus = () => a().clipperStatus()
export const clipperResetToken = () => a().clipperResetToken()
export const clipperOpenFolder = () => a().clipperOpenFolder()
export const clipperSelfPing = () => a().clipperSelfPing()
export const clipperCheckToken = (candidate: string) => a().clipperCheckToken(candidate)
export const getAttachmentsByOwner = (ownerType: string, ownerId: string): Promise<AttachmentMeta[]> => a().getAttachmentsByOwner(ownerType, ownerId)
export const deleteAttachment = (id: string) => a().deleteAttachment(id)
export const getAttachmentPath = (id: string): Promise<string | null> => a().getAttachmentPath(id)
export const resolveAttachmentRel = (rel: string): Promise<string | null> => a().resolveAttachmentRel(rel)
export const readAttachmentBase64 = (id: string): Promise<string | null> => a().readAttachmentBase64(id)
export const readAttachmentBase64ByFileName = (fileName: string): Promise<string | null> => a().readAttachmentBase64ByFileName(fileName)
export const cleanupOrphanAttachments = () => a().cleanupOrphanAttachments()

/** 把应用内的图片 URL（attachment:// 或 data:）复制到系统剪贴板 */
export async function copyImageUrlToClipboard(url: string): Promise<boolean> {
  if (!url) return false
  if (url.startsWith('attachment://')) {
    const m = /attachment:\/\/([^/?#]+)/.exec(url)
    if (!m) return false
    const path = await getAttachmentPath(m[1])
    return path ? copyImage({ path }) : false
  }
  if (url.startsWith('data:')) return copyImage({ dataUrl: url })
  return false
}
export const importBackupPackage = (srcPath: string) => a().importBackupPackage(srcPath)

// ===== Checkin =====
export const habitGetAll = () => a().habitGetAll()
export const createHabit = (d: CreateHabitDTO) => a().createHabit(d)
export const updateHabit = (id: string, d: UpdateHabitDTO) => a().updateHabit(id, d)
export const deleteHabit = (id: string) => a().deleteHabit(id)
export const toggleHabitCheck = (habitId: string, date: string) => a().toggleHabitCheck(habitId, date)
export const reorderHabits = (orderedIds: string[]) => a().reorderHabits(orderedIds)

// ===== 分享卡片（右栏第三态）=====
/** 卡片数字 + 二维码一次取全（主进程聚合，文案不在此 —— 文案是渲染层设置） */
export const shareCardGet = () => a().shareCardGet()
/** 另存 PNG：主进程弹保存对话框 → 落盘 → 资源管理器定位 */
export const shareCardSavePng = (data: Uint8Array, defaultName: string) => a().shareCardSavePng(data, defaultName)

// ===== 看板 =====
/** 一次取全部卡片数据（主进程聚合，见数据库层 dashboardRepo.ts） */
export const dashboardGetSnapshot = () => a().dashboardGetSnapshot()
/** 月历翻月：任意一个月的每日计数（'YYYY-MM'；主进程侧校验格式） */
export const dashboardGetMonth = (month: string) => a().dashboardGetMonth(month)

// ===== Bookmark Nav =====
export const bookmarkGetAll = () => a().bookmarkGetAll()

// ===== Pet（桌宠）=====
export const petGet = () => a().petGet()
export const petFeed = () => a().petFeed()
export const petPetTouch = () => a().petPetTouch()
export const petRename = (name: string) => a().petRename(name)
export const petReset = (species: PetSpecies) => a().petReset(species)
export const petSwitchSpecies = (species: PetSpecies) => a().petSwitchSpecies(species)
export const createBookmarkCategory = (d: { name: string; color?: string }) => a().createBookmarkCategory(d)
export const updateBookmarkCategory = (id: string, d: { name?: string; color?: string }) => a().updateBookmarkCategory(id, d)
export const deleteBookmarkCategory = (id: string) => a().deleteBookmarkCategory(id)
export const reorderBookmarkCategories = (orderedIds: string[]) => a().reorderBookmarkCategories(orderedIds)
export const createBookmarkItem = (d: { title: string; url: string; description?: string; categoryId?: string }) => a().createBookmarkItem(d)
export const updateBookmarkItem = (id: string, d: { title?: string; url?: string; description?: string; categoryId?: string | null; starred?: boolean }) => a().updateBookmarkItem(id, d)
export const deleteBookmarkItem = (id: string) => a().deleteBookmarkItem(id)
export const openBookmarkUrl = (url: string) => a().openBookmarkUrl(url)
export const pickBookmarkImportFile = () => a().pickBookmarkImportFile()

// ===== Remote Supervise =====
export const superviseGetConfig = (): Promise<SuperviseConfig> => a().superviseGetConfig()
export const superviseSaveConfig = (partial: Partial<SuperviseConfig>): Promise<SuperviseConfig> => a().superviseSaveConfig(partial)
export const superviseTest = (): Promise<{ ok: boolean; error?: string }> => a().superviseTest()
export const superviseGetHistory = (limit?: number) => a().superviseGetHistory(limit)
export const superviseRetry = (id: number) => a().superviseRetry(id)
export const superviseRetryAllFailed = (): Promise<{ total: number; ok: number }> => a().superviseRetryAllFailed()
export const superviseSendDailyNow = (): Promise<{ ok: boolean; skipped?: string; error?: string }> => a().superviseSendDailyNow()
export const superviseClearHistory = (): Promise<void> => a().superviseClearHistory()

// ===== Period Summary (weekly / monthly) =====
export const createPomodoroSession = (input: CreatePomodoroSessionInput | number): Promise<PomodoroSession | null> => a().createPomodoroSession(input)
export const updatePomodoroSession = (id: string, patch: UpdatePomodoroSessionPatch): Promise<PomodoroSession | null> => a().updatePomodoroSession(id, patch)
export const listPomodoroSessions = (): Promise<PomodoroSession[]> => a().listPomodoroSessions()
export interface PeriodStats {
  checkins: number
  blogEntries: number
  knowledgePages: number
  pomodoroMinutes: number
  scheduleDone: number
  /** 记账窗口内收入 / 支出（复盘统计块用） */
  accountingIncome: number
  accountingExpense: number
  /** 每习惯明细（次数 / 完成率 / 最长连续）；v3.2.0 条目 13 起提供 */
  habitDetails: HabitPeriodStat[]
}
export const getBlogPeriodStats = (start: string, end: string): Promise<PeriodStats> => a().getBlogPeriodStats(start, end)

// ===== 背单词（vocab，v3.17.0） =====
export const vocabGetDay = (date: string): Promise<VocabDayRecord | null> => a().vocabGetDay(date)
export const vocabRecordSession = (input: VocabSessionInput): Promise<VocabDayRecord> => a().vocabRecordSession(input)
export const vocabReviewWords = (opts?: VocabReviewOptions): Promise<VocabReviewResult> => a().vocabReviewWords(opts)

// ===== 记账（accounting） =====
export const accountingGetAll = (): Promise<{ transactions: AccountingTransaction[]; categories: AccountingCategory[]; accounts: AccountingAccount[]; recurring: AccountingRecurring[] }> => a().accountingGetAll()
export const accountingParseJson = (text: string): Promise<AccountingParseOutcome> => a().accountingParseJson(text)
export const accountingImportJson = (text: string): Promise<AccountingImportOutcome> => a().accountingImportJson(text)
export const accountingCreate = (input: CreateAccountingInput): Promise<AccountingTransaction> => a().accountingCreate(input)
export const accountingUpdate = (id: string, patch: Partial<AccountingTransaction>): Promise<AccountingTransaction | null> => a().accountingUpdate(id, patch)
export const accountingDelete = (id: string): Promise<boolean> => a().accountingDelete(id)
export const accountingSetAccountBalance = (id: string, initialBalance: number): Promise<AccountingAccount | null> => a().accountingSetAccountBalance(id, initialBalance)
export const accountingCreateAccount = (name: string, initialBalance: number): Promise<AccountingAccount> => a().accountingCreateAccount(name, initialBalance)
export const accountingRecurringCreate = (input: CreateAccountingRecurringInput): Promise<AccountingRecurring> => a().accountingRecurringCreate(input)
export const accountingRecurringUpdate = (id: string, patch: Partial<AccountingRecurring>): Promise<AccountingRecurring | null> => a().accountingRecurringUpdate(id, patch)
export const accountingRecurringDelete = (id: string): Promise<boolean> => a().accountingRecurringDelete(id)
export const accountingRecurringPost = (id: string): Promise<{ ok: boolean; error?: string; due?: string }> => a().accountingRecurringPost(id)
export const accountingRecurringSettle = (): Promise<AccountingRecurringSettleResult> => a().accountingRecurringSettle()

// ===== 层级总结文件（周 / 月 / 年）—— 窗口口径见 lib/summary.ts =====
export const listSummaries = () => a().listSummaries()
export const getSummaryById = (id: string) => a().getSummaryById(id)
export const ensureSummary = (kind: 'week' | 'month' | 'year', start: string, end: string) => a().ensureSummary(kind, start, end)
export const saveSummary = (id: string, contentMd: string) => a().saveSummary(id, contentMd)

// ===== Blog Templates =====
export const listBlogTemplates = () => a().listBlogTemplates()
export const createBlogTemplate = (d: { name: string; contentMd?: string }) => a().createBlogTemplate(d)
export const updateBlogTemplate = (id: string, d: { name?: string; contentMd?: string }) => a().updateBlogTemplate(id, d)
export const deleteBlogTemplate = (id: string) => a().deleteBlogTemplate(id)

// ===== Quiz records (收藏 + 错题本) =====
export const quizRecordGetByPage = (pageId: string): Promise<QuizRecordDto[]> => a().quizRecordGetByPage(pageId)
export const quizRecordReport = (pageId: string, quizNo: number, correct: boolean, meta: { pageTitle?: string; snapshot?: QuizSnapshotDto; picked?: string }): Promise<QuizRecordDto | null> => a().quizRecordReport(pageId, quizNo, correct, meta)
export const quizRecordSaveDraft = (pageId: string, quizNo: number, patch: { picked?: string | null; text?: string; revealed?: boolean; assessedText?: string | null }, meta: { pageTitle?: string; snapshot?: QuizSnapshotDto }): Promise<QuizRecordDto> => a().quizRecordSaveDraft(pageId, quizNo, patch, meta)
export const quizRecordMigratePageId = (oldPageId: string, newPageId: string): Promise<{ moved: number; merged: number }> => a().quizRecordMigratePageId(oldPageId, newPageId)
export const quizRecordToggleFavorite = (pageId: string, quizNo: number, meta: { pageTitle?: string; snapshot?: QuizSnapshotDto }): Promise<QuizRecordDto> => a().quizRecordToggleFavorite(pageId, quizNo, meta)
export const quizRecordList = (opts?: { kind?: 'favorite' | 'wrong' | 'all'; sourceSpace?: string; collectionId?: string }): Promise<QuizRecordDto[]> => a().quizRecordList(opts)
export const quizRecordRemove = (pageId: string, quizNo: number): Promise<void> => a().quizRecordRemove(pageId, quizNo)
export const quizRecordSetCollections = (recordId: string, collectionIds: string[]): Promise<void> => a().quizRecordSetCollections(recordId, collectionIds)
export const quizRecordSetNote = (recordId: string, note: string): Promise<void> => a().quizRecordSetNote(recordId, note)
export const quizRecordSetTags = (recordId: string, tagIds: string[]): Promise<void> => a().quizRecordSetTags(recordId, tagIds)
export const quizRecordAddTags = (recordIds: string[], tagIds: string[]): Promise<void> => a().quizRecordAddTags(recordIds, tagIds)
export const quizRecordStats = (opts?: { sourceSpace?: string }): Promise<QuizStatsDto> => a().quizRecordStats(opts)
export const quizTagList = (): Promise<QuizTagDto[]> => a().quizTagList()
export const quizTagCreate = (name: string, kind?: string): Promise<QuizTagDto> => a().quizTagCreate(name, kind)
export const quizTagDelete = (tagId: string): Promise<void> => a().quizTagDelete(tagId)
export const quizCollectionList = (): Promise<QuizCollectionDto[]> => a().quizCollectionList()
export const quizCollectionCreate = (name: string): Promise<QuizCollectionDto> => a().quizCollectionCreate(name)
export const quizCollectionRename = (id: string, name: string): Promise<QuizCollectionDto> => a().quizCollectionRename(id, name)
export const quizCollectionDelete = (id: string): Promise<void> => a().quizCollectionDelete(id)
// ===== 错题本插件数据通道（JSON 版） =====
export const quizDataStats = (opts?: { sourceSpace?: string }): Promise<QuizDataStats> => a().quizDataStats(opts)
export const quizDataExport = (opts?: { sourceSpace?: string }): Promise<{ ok: boolean; path?: string; count?: number; error?: string }> => a().quizDataExport(opts)
export const quizDataClearMastered = (opts?: { sourceSpace?: string }): Promise<{ ok: boolean; removed: number; error?: string }> => a().quizDataClearMastered(opts)
export const quizDataClearAll = (opts?: { sourceSpace?: string }): Promise<{ ok: boolean; removed: number; error?: string }> => a().quizDataClearAll(opts)

// ===== AI Tools (ToolRegistry) =====
export const aiToolsList = (): Promise<AiToolsListResult> => a().aiToolsList()
export const aiToolsInvoke = (name: string, args?: unknown): Promise<AiToolInvokeResult> => a().aiToolsInvoke(name, args)
export const aiToolsGetUsage = (): Promise<AiToolUsage> => a().aiToolsGetUsage()
export const aiToolsGetRecentAudit = (limit?: number): Promise<AuditEntryInfo[]> => a().aiToolsGetRecentAudit(limit)

// ===== 工作区信任 + AI 文件策略（P0-A/B） =====
export const aiTrustGet = (): Promise<AiWorkspaceTrustState> => a().aiTrustGet()
export const aiTrustSet = (patch: Partial<AiWorkspaceTrust>): Promise<AiWorkspaceTrustState> => a().aiTrustSet(patch)
export const aiTrustRevoke = (): Promise<AiWorkspaceTrustState> => a().aiTrustRevoke()
export const aiPolicyGet = (): Promise<AiPolicyState> => a().aiPolicyGet()
export const aiPolicySet = (patch: AiPolicyOverride | null): Promise<AiPolicyState> => a().aiPolicySet(patch)
export const aiPermissionGet = (): Promise<AiPermissionState> => a().aiPermissionGet()

// ===== MCP Servers =====
export const mcpListServers = (): Promise<McpServerInfo[]> => a().mcpListServers()
export const mcpAddServer = (draft: McpServerDraft): Promise<McpServerInfo> => a().mcpAddServer(draft)
export const mcpUpdateServer = (id: string, patch: Partial<McpServerDraft>): Promise<McpServerInfo | null> => a().mcpUpdateServer(id, patch)
export const mcpRemoveServer = (id: string): Promise<boolean> => a().mcpRemoveServer(id)
export const mcpToggleServer = (id: string, enabled: boolean): Promise<{ ok: boolean; error?: string } & Partial<McpServerInfo>> => a().mcpToggleServer(id, enabled)
export const mcpListTools = (id: string): Promise<{ tools: McpToolPreview[] }> => a().mcpListTools(id)
export const mcpRefreshTools = (id: string): Promise<{ ok: boolean; error?: string; tools: McpToolPreview[] }> => a().mcpRefreshTools(id)
export const mcpTestConnection = (draft: McpServerDraft): Promise<McpTestResult> => a().mcpTestConnection(draft)

// ===== Skills =====
export const aiToolsListSkills = (): Promise<{ skills: SkillInfo[] }> => a().aiToolsListSkills()
export const aiToolsCopySkillPrompt = (pluginId: string, skillId: string): Promise<boolean> => a().aiToolsCopySkillPrompt(pluginId, skillId)
export const aiToolsInstallSkill = (data: Uint8Array, fileName?: string): Promise<SkillInstallResult> => a().aiToolsInstallSkill(data, fileName)
export const aiToolsInstallSkillFromFile = (): Promise<SkillInstallResult> => a().aiToolsInstallSkillFromFile()
export const aiToolsInstallSkillFromFolder = (): Promise<SkillInstallResult> => a().aiToolsInstallSkillFromFolder()
export const aiToolsUninstallSkill = (id: string): Promise<SkillInstallResult> => a().aiToolsUninstallSkill(id)
export const aiToolsToggleSkill = (registryName: string, enabled: boolean): Promise<SkillInstallResult & { disabled?: boolean }> => a().aiToolsToggleSkill(registryName, enabled)

// ===== Model Gateway + AI 对话 =====
export const llmListProviders = (): Promise<{ providers: LlmProviderInfo[]; defaultChatModel: string }> => a().llmListProviders()
export const llmSaveProvider = (d: LlmProviderDraft): Promise<{ ok: boolean; id?: string; error?: string }> => a().llmSaveProvider(d)
export const llmRemoveProvider = (id: string): Promise<{ ok: boolean }> => a().llmRemoveProvider(id)
export const llmToggleProvider = (id: string, enabled: boolean): Promise<{ ok: boolean }> => a().llmToggleProvider(id, enabled)
export const llmTestConnection = (d: { type: LlmProviderType; baseUrl: string; apiKey?: string; id?: string; headers?: Record<string, string>; accountId?: string }): Promise<LlmTestResultInfo> => a().llmTestConnection(d)
// ===== 模型条目（P3）=====
export const llmCatalogList = (): Promise<LlmCatalogSnapshot> => a().llmCatalogList()
export const llmCatalogMigrate = (recentSpecs?: string[]): Promise<{ created: number; total: number }> => a().llmCatalogMigrate(recentSpecs)
export const llmCatalogSave = (input: LlmCatalogSaveInput): Promise<{ ok: boolean; entry?: LlmModelEntry; error?: string }> => a().llmCatalogSave(input)
export const llmCatalogRemove = (id: string): Promise<{ ok: boolean; refs?: Array<{ entryId: string; where: string }>; error?: string }> => a().llmCatalogRemove(id)
export const llmCatalogAdoptRefs = (from: string, to: string): Promise<{ ok: boolean; changed: number; error?: string }> => a().llmCatalogAdoptRefs(from, to)
export const llmCatalogTest = (id: string): Promise<{ ok: boolean; latencyMs?: number; error?: string }> => a().llmCatalogTest(id)
export const llmCatalogSetDefault = (id: string | null): Promise<{ ok: boolean }> => a().llmCatalogSetDefault(id)
export const llmCatalogSetWorkspace = (wsId: string, patch: { modelEntryId?: string | null; curatedEntryIds?: string[] | null }): Promise<{ ok: boolean }> => a().llmCatalogSetWorkspace(wsId, patch)

// ===== 右侧查看器 · 网页页签（P4）=====
// 原生视图永远盖在 DOM 上：渲染层负责在「切页签 / 关面板 / 关页签」时显式 hide。
export const webPaneCreate = (payload: { id: string; url: string }): Promise<{ ok: boolean; error?: string }> => a().webPaneCreate(payload)
export const webPaneSetUrl = (id: string, url: string): Promise<{ ok: boolean; error?: string }> => a().webPaneSetUrl(id, url)
export const webPaneSetBounds = (id: string, bounds: WebPaneBounds): Promise<{ ok: boolean }> => a().webPaneSetBounds(id, bounds)
export const webPaneSetVisible = (id: string, visible: boolean): Promise<{ ok: boolean }> => a().webPaneSetVisible(id, visible)
export const webPaneHideAll = (): Promise<{ ok: boolean }> => a().webPaneHideAll()
export const webPaneBack = (id: string): Promise<{ ok: boolean }> => a().webPaneBack(id)
export const webPaneForward = (id: string): Promise<{ ok: boolean }> => a().webPaneForward(id)
export const webPaneReload = (id: string): Promise<{ ok: boolean }> => a().webPaneReload(id)
export const webPaneClose = (id: string): Promise<{ ok: boolean }> => a().webPaneClose(id)
export const webPaneState = (id: string): Promise<WebPaneState | null> => a().webPaneState(id)
export const webPaneClearData = (): Promise<{ ok: boolean }> => a().webPaneClearData()
export const webPaneDisposeAll = (): Promise<{ ok: boolean }> => a().webPaneDisposeAll()
export const onWebPaneChanged = (cb: (p: { id: string; state: WebPaneState }) => void): (() => void) => a().onWebPaneChanged(cb as (p: unknown) => void)
// 账号（端点内部的第二层，2026-10-13）：同一端点换一把 Key，地址/协议/请求头/模型清单全复用
export const llmAddAccount = (payload: { providerId: string; name?: string; apiKey?: string }) => a().llmAddAccount(payload)
export const llmSetActiveAccount = (providerId: string, accountId: string) => a().llmSetActiveAccount(providerId, accountId)
export const llmUpdateAccount = (payload: { providerId: string; accountId: string; name?: string; apiKey?: string; enabled?: boolean }) => a().llmUpdateAccount(payload)
export const llmRemoveAccount = (providerId: string, accountId: string) => a().llmRemoveAccount(providerId, accountId)
export const llmTestAccount = (providerId: string, accountId: string) => a().llmTestAccount(providerId, accountId)
export const llmVisionModels = () => a().llmVisionModels()
/** P2 多模态：当前模型（空 = 全局默认）是否可用于图片输入 */
export const llmVisionChatCapable = (spec?: string): Promise<boolean> => a().llmVisionChatCapable(spec)
export const llmRefreshModels = (id: string): Promise<{ ok: boolean; models: string[]; error?: string }> => a().llmRefreshModels(id)
export const llmSetModelFamily = (id: string, model: string, family: LlmModelFamily | ''): Promise<{ ok: boolean; modelFamilies?: Record<string, LlmModelFamily>; error?: string }> => a().llmSetModelFamily(id, model, family)
export const llmAddModel = (id: string, model: string): Promise<{ ok: boolean; models: string[]; error?: string }> => a().llmAddModel(id, model)
export const llmSetDefaultModel = (value: string): Promise<{ ok: boolean }> => a().llmSetDefaultModel(value)
export const llmTestModel = (providerId: string, model: string): Promise<LlmModelTestResultInfo> => a().llmTestModel(providerId, model)
export const llmGetUsage = (): Promise<LlmUsageInfo> => a().llmGetUsage()

// ===== 划词翻译 / 离线词典 =====
export const dictLookup = (word: string): Promise<DictLookupResult> => a().dictLookup(word)
export const dictStatus = (): Promise<DictStatus> => a().dictStatus()
export const translateInvoke = (req: TranslateInvokeRequest): Promise<TranslateInvokeResult> => a().translateInvoke(req)

// ===== PDF 工具箱 =====
export const pdfMerge = (files: Array<{ name: string; data: Uint8Array }>): Promise<PdfOpResult> => a().pdfMerge(files)
export const pdfOrganize = (payload: { data: Uint8Array; pages: number[]; rotations?: Record<string, number> }): Promise<PdfOpResult> => a().pdfOrganize(payload)
export const pdfExport = (payload: { data: Uint8Array; defaultName: string; kind?: 'pdf' | 'txt' }): Promise<PdfExportResult> => a().pdfExport(payload)
/** 界面逐页阅读：当前仓库内 .pptx → [{n,text}] */
export const docsPptxPages = (relPath: string): Promise<{ ok: boolean; pages?: Array<{ n: number; text: string }>; total?: number; error?: string }> => a().docsPptxPages(relPath)

export const agentChat = (sessionId: string, message: string, context?: AgentContextInfo, chatId?: string, source?: string, modelId?: string, effort?: 'off' | 'low' | 'medium' | 'high', skillName?: string, images?: AgentImageInput[], teachMode?: TutorTurnMode, reading?: TutorReadingContext): Promise<AgentChatResult> => a().agentChat({ sessionId, message, context, chatId, source, modelId, effort, skillName, images, teachMode, reading })
export const agentRegenerate = (sessionId: string, context?: AgentContextInfo, chatId?: string, effort?: 'off' | 'low' | 'medium' | 'high'): Promise<AgentChatResult> => a().agentRegenerate({ sessionId, context, chatId, effort })
/** A 方案（断点续跑）：从中断卡的断点继续，不追加用户消息、不新建会话 */
export const agentResume = (sessionId: string, context?: AgentContextInfo, chatId?: string, source?: AgentSessionSource, modelId?: string, effort?: 'off' | 'low' | 'medium' | 'high'): Promise<AgentChatResult> => a().agentResume({ sessionId, context, chatId, source, modelId, effort })
/** 场景/模板启动：不落任何用户消息，用虚拟首轮触发（聊天区第一条即 AI 回复） */
export const agentStartScene = (sessionId: string, chatId?: string, source?: string, modelId?: string): Promise<AgentChatResult> => a().agentStartScene({ sessionId, chatId, source, modelId })
export const agentEditMessage = (sessionId: string, messageId: string, message: string, context?: AgentContextInfo, chatId?: string, effort?: 'off' | 'low' | 'medium' | 'high'): Promise<AgentChatResult> => a().agentEditMessage({ sessionId, messageId, message, context, chatId, effort })
export const agentDeleteMessage = (sessionId: string, messageId: string): Promise<boolean> => a().agentDeleteMessage(sessionId, messageId)
/** 会话压缩（conversation-compaction-design）：/compress 指令触发；自动预检在主进程内不走此通道 */
export const agentCompressSession = (req: { sessionId: string; modelId?: string; providerId?: string; effort?: 'off' | 'low' | 'medium' | 'high' }): Promise<AgentCompressResult> => a().agentCompressSession(req)

/** B4 编辑器内联建议：手动触发一次续写（独立于对话历史，不进 prompt cache 前缀） */
export const aiInlineSuggestRun = (req: { requestId: string; text: string; offset: number; relPath?: string; modelId?: string; providerId?: string; effort?: 'off' | 'low' | 'medium' | 'high' }): Promise<{ ok: boolean; text?: string; aborted?: boolean; error?: string }> => a().aiInlineSuggestRun(req)
/** B4 取消在途建议请求 */
export const aiInlineSuggestCancel = (requestId: string): Promise<{ ok: boolean }> => a().aiInlineSuggestCancel(requestId)
export const agentAbort = (chatId: string): Promise<boolean> => a().agentAbort(chatId)
/** N-3 多对话并行：按会话停止（该会话全部在跑调用一并中止） */
export const agentAbortSession = (sessionId: string): Promise<boolean> => a().agentAbortSession(sessionId)
/** 保存/清除会话级全局要求（仅该会话后续轮次生效，空串=清除） */
export const agentSetSessionInstructions = (id: string, instructions: string): Promise<{ ok: boolean; error?: string }> => a().agentSetSessionInstructions(id, instructions)
/** AgentRunner 实时过程步骤（chatId 过滤用；渲染层据此驱动活动气泡） */
export const onAgentStep = (cb: (p: { chatId: string; sessionId: string; step: AgentTraceStep }) => void) => a().onAgentStep(cb)
/** 流式增量（思考链 / 正文 / 工具进行中）：与 onAgentStep 合起来才是完整过程时间线 */
export const onAgentStream = (cb: (p: { chatId: string; sessionId: string; event: AgentStreamEvent }) => void) => a().onAgentStream(cb)
/** N-3 多对话并行：助手会话运行态（running 快照 + 单次 ended 结果），三宿主共享订阅（assistantRunStore 单例） */
export const onAssistantRunState = (cb: (p: AgentRunStateEvent) => void) => a().onAssistantRunState(cb)
export const agentSessions = (): Promise<AgentSessionInfo[]> => a().agentSessions()
export const agentNewSession = (title?: string, source?: AgentSessionSource): Promise<AgentSessionInfo> => a().agentNewSession(title, source)
export const agentMessages = (sessionId: string): Promise<AgentStoredMessage[]> => a().agentMessages(sessionId)
/**
 * 存量会话认领的一次性告知（会话随仓库走，2026-10-13）：取走即删，无则 null。
 * 为什么要「取」而不是等主进程广播：切仓库的收尾是整窗重载，当场广播的 Toast 会被抹掉。
 */
export const agentTakeAdoptNotice = (): Promise<{ sessions: number; messages: number; vaultName: string; at: string } | null> =>
  a().agentTakeAdoptNotice()
/** AI token 用量（按日聚合；右栏 token 面板「今日消耗 / 会话 TOP」数据源） */
export const agentUsageGet = (): Promise<{ days: Record<string, AiUsageDay> }> => a().agentUsageGet()
export const agentUsageModels = (): Promise<Record<string, AiUsageModelBucket>> => a().agentUsageModels()
/** 账户级远程额度（v3.9.0 用量模块）；不传 accountIds = 每个供应商只查激活账户 */
export const llmGetQuota = (opts?: { providerId?: string; accountIds?: string[]; force?: boolean }): Promise<ProviderQuotaView[]> =>
  a().llmGetQuota(opts)
/** 用量看板聚合（v3.9.0 用量模块） */
export const usageDashboard = (win: UsageWindow): Promise<UsageDashboardView> => a().usageDashboard(win)
/** 会话文件改动审计（不传 sessionId = 本次运行全部，按时间倒序） */
export const agentSessionChanges = (sessionId?: string): Promise<SessionFileChange[]> => a().agentSessionChanges(sessionId)
// ===== AI助手变更方案（v3.9.0）=====
export const aiAssistantPlanGet = (sessionId: string): Promise<AiChangePlan | null> => a().aiAssistantPlanGet(sessionId)
export const aiAssistantPlanApply = (sessionId: string, acceptedIds: string[]): Promise<{
  applied: number
  opIds: string[]
  failures: Array<{ id: string; tool?: string; summary?: string; error: string }>
}> => a().aiAssistantPlanApply(sessionId, acceptedIds)
export const aiAssistantPlanReject = (sessionId: string): Promise<boolean> => a().aiAssistantPlanReject(sessionId)
export const aiAssistantTaskRollback = (sessionId: string): Promise<{ reverted: number; skipped?: number; failed?: number; errors?: string[] }> => a().aiAssistantTaskRollback(sessionId)
// P1-1：撤销本次运行（直接执行模式的文件改动）
export const aiJournalUndo = (runId: string): Promise<AgentRunUndoResult> => a().aiJournalUndo(runId)
export const aiAssistantTasks = (): Promise<AiTaskSummary[]> => a().aiAssistantTasks()
export const aiAssistantScopeSuggest = (query: string, limit?: number): Promise<AiScopeSuggestion[]> => a().aiAssistantScopeSuggest(query, limit)
export const agentRenameSession = (id: string, title: string): Promise<boolean> => a().agentRenameSession(id, title)
export const agentSetSessionScope = (id: string, scope: string[], scopeAll?: boolean): Promise<{ ok: boolean; error?: string }> => a().agentSetSessionScope(id, scope, scopeAll)
export const agentSetSessionPrefs = (id: string, patch: { writeMode?: 'direct' | 'confirm' | 'plan'; modelId?: string; effort?: 'off' | 'low' | 'medium' | 'high' }): Promise<{ ok: boolean; error?: string }> => a().agentSetSessionPrefs(id, patch)
export const agentDeleteSession = (id: string): Promise<boolean> => a().agentDeleteSession(id)
export const agentSetSessionPinned = (id: string, pinned: boolean): Promise<boolean> => a().agentSetSessionPinned(id, pinned)
// ===== v3.1.2 条目11：支线旁问（sidetrack）=====
/** 建支线：只装上下文快照、不调 LLM（点按钮/装载阶段零请求） */
/** 新形态（2026-11-22 契约）：传父会话 id + 分叉消息 id（null/空 = 整段对话），可选作用域与标题 */
export function agentCreateSideLane(
  parentSessionId: string,
  branchFromMessageId?: string | null,
  sideScope?: 'conversation' | 'anchor' | 'selection',
  title?: string,
): Promise<AgentSideLaneCreateResult>
/** 旧形态（存量调用点）：payload 对象，行为完全不变 */
export function agentCreateSideLane(
  payload: { parentSessionId: string; anchorMessageId: string; contextTurns?: number },
): Promise<AgentSideLaneCreateResult>
export function agentCreateSideLane(
  first: string | { parentSessionId: string; anchorMessageId: string; contextTurns?: number },
  branchFromMessageId?: string | null,
  sideScope?: 'conversation' | 'anchor' | 'selection',
  title?: string,
): Promise<AgentSideLaneCreateResult> {
  return typeof first === 'string'
    ? a().agentCreateSideLane(first, branchFromMessageId, sideScope, title)
    : a().agentCreateSideLane(first)
}
/** 列某主线下的支线（含已升格）；带派生字段（unread/laneStatus/excerpt），右栏支线中心与删除前计数共用 */
export const agentListSideLanes = (parentSessionId: string): Promise<AgentSideLaneInfo[]> => a().agentListSideLanes(parentSessionId)
/** 跨对话旁问列表（右栏「旁问」历史）：只取教学支线（lane='side' && source='aiTeaching'），updatedAt 倒序 */
export const agentListAllSideLanes = (): Promise<AgentSideLaneInfo[]> => a().agentListAllSideLanes()
/** 升格支线为正式会话（单向，不可降级） */
export const agentPromoteSideLane = (laneSessionId: string): Promise<boolean> => a().agentPromoteSideLane(laneSessionId)
/** 打开支线详情即已读（写 lane_seen_at）；返回是否命中 */
export const agentMarkSideLaneRead = (laneId: string): Promise<boolean> => a().agentMarkSideLaneRead(laneId)
// ===== AI教学 P1：会话 ⇄ 文件夹绑定 =====
export interface AiTeachFolderResult { ok: boolean; relPath?: string | null; error?: string }
/** AI 教学「对话」模式：新建 tutor 会话 + 建夹的结果（建夹失败仍带 sessionId） */
export interface AiTeachTutorCreateResult { ok: boolean; sessionId?: string; relPath?: string | null; error?: string }
/** 新建「对话」模式会话（`AI教学/对话/{MM-DD 标题}/`；标题空 → 新对话） */
export const aiTeachTutorCreate = (title?: string): Promise<AiTeachTutorCreateResult> => a().aiTeachTutorCreate(title)
/** 幂等确保会话文件夹存在（新建对话确认 / P3 产物落盘懒创建共用） */
export const aiTeachEnsureSessionFolder = (id: string): Promise<AiTeachFolderResult> => a().aiTeachEnsureSessionFolder(id)
/** 查询会话文件夹相对路径（无则 relPath=null；删除确认前探测用） */
export const aiTeachSessionFolder = (id: string): Promise<AiTeachFolderResult> => a().aiTeachSessionFolder(id)
/** 会话重命名 → 文件夹同步重命名（无文件夹则不动，懒创建时生效） */
export const aiTeachRenameSessionFolder = (id: string, title: string): Promise<AiTeachFolderResult> => a().aiTeachRenameSessionFolder(id, title)
/** 会话文件夹移入系统回收站 */
export const aiTeachDeleteSessionFolder = (id: string): Promise<AiTeachFolderResult> => a().aiTeachDeleteSessionFolder(id)
// ===== AI教学 P2：会话约束文件 CONSTRAINTS.md =====
/** 读：`mtimeMs` 是下一次写的冲突基线 */
export interface AiTeachConstraintsResult { ok: boolean; text?: string; relPath?: string | null; mtimeMs?: number; error?: string }
/** 写：`conflict=true` 时未写盘，`diskText` / `mtimeMs` 是磁盘现状 */
export interface AiTeachConstraintsWriteResult extends AiTeachConstraintsResult { conflict?: boolean; diskText?: string }
/** 读会话 CONSTRAINTS.md（无文件夹/无文件 → text 空串） */
export const aiTeachReadConstraints = (id: string): Promise<AiTeachConstraintsResult> => a().aiTeachReadConstraints(id)
/** 保证会话 CONSTRAINTS.md 存在（懒建目录 + 空文件；已存在只读返回，created=false） */
export const aiTeachEnsureConstraints = (id: string): Promise<{ ok: boolean; relPath?: string | null; created?: boolean; error?: string }> => a().aiTeachEnsureConstraints(id)
/** 写会话 CONSTRAINTS.md（懒建文件夹；不再写 DB sessionInstructions）；不传 opts = 旧行为（无条件覆盖） */
export const aiTeachWriteConstraints = (id: string, text: string, opts?: { expectedMtimeMs?: number }): Promise<AiTeachConstraintsWriteResult> => a().aiTeachWriteConstraints(id, text, opts)
/** 全局约束文档（AI教学产物根 CONSTRAINTS.md）：ensure 落骨架并返回 relPath 跳编辑区；跨会话每轮注入 */
export const aiTeachGlobalEnsureConstraints = (): Promise<AiTeachConstraintsResult & { created?: boolean }> => a().aiTeachGlobalEnsureConstraints()
/** v3.1.2 条目6：工作区约束文档（{工作区}/CONSTRAINTS.md）：ensure 落骨架并返回 relPath 跳编辑区；本工作区会话每轮注入 */
export const aiTeachWorkspaceEnsureConstraints = (wsId: string): Promise<AiTeachConstraintsResult & { created?: boolean }> => a().aiTeachWorkspaceEnsureConstraints(wsId)
/** P3b：整理成文档——回答 md 落盘会话文件夹（懒建夹 + 幂等），返回产物相对路径 */
export const aiTeachOrganizeDoc = (id: string, title: string, content: string, prefix?: string): Promise<AiTeachFolderResult> => a().aiTeachOrganizeDoc(id, title, content, prefix)
// ===== N-5/N-7：助手独立要求 + 术语表（.assistant/） =====
// ensure 落文件并返回仓库相对路径（渲染层派 kb-open-note 跳知识库 draft 页签）；写入走编辑器 ws:writeFile
export interface AssistantFileResult { ok: boolean; relPath?: string; created?: boolean; error?: string }
/** 全局要求 `.assistant/CONSTRAINTS.md`（空文件，不预填骨架 —— N-5 拍板 H） */
export const assistantConstraintsEnsureGlobal = (): Promise<AssistantFileResult> => a().assistantConstraintsEnsureGlobal()
/** 会话要求 `.assistant/{会话id}/CONSTRAINTS.md`（按需升格；仅当前对话生效） */
export const assistantConstraintsEnsureSession = (id: string): Promise<AssistantFileResult> => a().assistantConstraintsEnsureSession(id)
/** 术语表 `.assistant/glossary.json`（预填骨架、可改 —— N-7 拍板） */
export const assistantConstraintsEnsureGlossary = (): Promise<AssistantFileResult> => a().assistantConstraintsEnsureGlossary()
// P2：自定义斜杠指令 + 提示型钩子（.assistant/commands、.assistant/hooks.json）
export interface AssistantCommandInfo { name: string; description: string }
export interface AssistantCommandDetail extends AssistantCommandInfo { prompt: string }
export const assistantCommandsList = (): Promise<{ ok: boolean; commands: AssistantCommandInfo[]; error?: string }> => a().assistantCommandsList()
export const assistantCommandsRead = (name: string, args?: string): Promise<{ ok: boolean; command?: AssistantCommandDetail; error?: string }> => a().assistantCommandsRead(name, args)
export const assistantCommandsCreate = (name: string): Promise<AssistantFileResult> => a().assistantCommandsCreate(name)
export const assistantCommandsEnsureDir = (): Promise<AssistantFileResult> => a().assistantCommandsEnsureDir()
export const assistantHooksEnsure = (): Promise<AssistantFileResult> => a().assistantHooksEnsure()
// P5 工作区两层（§3.2-6）
export const aiTeachListWorkspaces = () => a().aiTeachListWorkspaces()
export const aiTeachCreateWorkspace = (name: string) => a().aiTeachCreateWorkspace(name)
export const aiTeachRenameWorkspace = (id: string, name: string) => a().aiTeachRenameWorkspace(id, name)
export const aiTeachDeleteWorkspace = (id: string) => a().aiTeachDeleteWorkspace(id)
export const aiTeachAssignSession = (id: string, wsId: string) => a().aiTeachAssignSession(id, wsId)
export const aiTeachUnassignSession = (id: string) => a().aiTeachUnassignSession(id)
export const aiTeachSetLastWorkspace = (wsId: string | null) => a().aiTeachSetLastWorkspace(wsId)
// AI教学·结课与资料沉淀
export const aiTeachCourseGetEndState = (wsId: string): Promise<AiTeachEndState | null> => a().aiTeachCourseGetEndState(wsId)
export const aiTeachCourseListEndArtifacts = (wsId: string): Promise<AiTeachEndArtifact[]> => a().aiTeachCourseListEndArtifacts(wsId)
export const aiTeachCourseCollectEndArtifacts = (wsId: string, rels: string[]): Promise<{ ok: boolean; count: number; error?: string }> => a().aiTeachCourseCollectEndArtifacts(wsId, rels)
export const aiTeachCourseGetEndStaging = (wsId: string): Promise<AiTeachEndArtifact[]> => a().aiTeachCourseGetEndStaging(wsId)
export const aiTeachCourseDepositEndArtifacts = (wsId: string, ids: string[], target: AiTeachEndTarget): Promise<AiTeachDepositResult> => a().aiTeachCourseDepositEndArtifacts(wsId, ids, target)
export const aiTeachCourseEndCourse = (wsId: string): Promise<{ ok: boolean; endedAt?: string; reportRel?: string; error?: string }> => a().aiTeachCourseEndCourse(wsId)
export const aiTeachCourseReopenCourse = (wsId: string): Promise<{ ok: boolean; error?: string }> => a().aiTeachCourseReopenCourse(wsId)
export const aiTeachCourseGetEndReport = (wsId: string): Promise<{ relInWs: string; markdown: string; summary: string } | null> => a().aiTeachCourseGetEndReport(wsId)
export const aiTeachCourseGetDepositTargets = (wsId: string): Promise<AiTeachDepositTargets> => a().aiTeachCourseGetDepositTargets(wsId)
// AI教学·课程模式（课程.md 大纲 + progress.json 进度 + AI 生成大纲；docs/ai-teaching-course-mode-plan.md）
export const aiTeachCourseGetState = (wsId: string): Promise<AiTeachCourseState> => a().aiTeachCourseGetState(wsId)
export const aiTeachCourseSetEnabled = (wsId: string, enabled: boolean): Promise<{ ok: boolean; error?: string }> => a().aiTeachCourseSetEnabled(wsId, enabled)
export const aiTeachCourseWriteOutlineDraft = (wsId: string, draft: unknown): Promise<{ ok: boolean; mode?: string; added?: number; chapters?: number; relPath?: string; error?: string }> => a().aiTeachCourseWriteOutlineDraft(wsId, draft)
export const aiTeachCourseRemoveUnit = (wsId: string, unit: string): Promise<{ ok: boolean; removed?: string; needOrganize?: boolean; unitId?: string; unitName?: string; status?: string; error?: string }> => a().aiTeachCourseRemoveUnit(wsId, unit)
export const aiTeachCourseMoveUnit = (wsId: string, unitId: string, targetChapterId: string, beforeUnitId: string | null): Promise<{ ok: boolean; error?: string }> => a().aiTeachCourseMoveUnit(wsId, unitId, targetChapterId, beforeUnitId)
export const aiTeachCourseSetUnitProgress = (wsId: string, unitId: string, patch: Partial<AiTeachCourseUnitProgress>): Promise<{ ok: boolean; error?: string }> => a().aiTeachCourseSetUnitProgress(wsId, unitId, patch)
// 3.14 段模型
export const aiTeachCourseOpenSegment = (wsId: string, unitIds: string[], sources: AiTeachSegmentSource[]) => a().aiTeachCourseOpenSegment(wsId, unitIds, sources)
export const aiTeachCourseSetActiveUnit = (sessionId: string, unitId: string) => a().aiTeachCourseSetActiveUnit(sessionId, unitId)
export const aiTeachCourseEndSegment = (sessionId: string) => a().aiTeachCourseEndSegment(sessionId)
export const aiTeachCourseFinalizeSegment = (sessionId: string) => a().aiTeachCourseFinalizeSegment(sessionId)
// 3.14 素材注册表
export const aiTeachCourseGetSources = (wsId: string): Promise<AiTeachSourcesPayload> => a().aiTeachCourseGetSources(wsId)
export const aiTeachCourseRegisterSources = (wsId: string, items: Array<{ path: string; title?: string; type?: string }>): Promise<{ ok: boolean; sources: AiTeachSource[]; errors: Array<{ path: string; error: string }>; error?: string }> => a().aiTeachCourseRegisterSources(wsId, items)
export const aiTeachCourseAssignSources = (wsId: string, chapterId: string, items: Array<{ sourceId?: string; source?: string; label?: string; anchor?: AiTeachSourceAnchor }>): Promise<{ ok: boolean; assigned: number; errors: string[]; error?: string }> => a().aiTeachCourseAssignSources(wsId, chapterId, items)
export const aiTeachCourseRemoveSource = (wsId: string, sourceId: string) => a().aiTeachCourseRemoveSource(wsId, sourceId)
export const aiTeachCourseRemoveAssignment = (wsId: string, chapterId: string, sourceId: string) => a().aiTeachCourseRemoveAssignment(wsId, chapterId, sourceId)
export const aiTeachCourseExtractSource = (wsId: string, sourceId: string, anchor: AiTeachSourceAnchor) => a().aiTeachCourseExtractSource(wsId, sourceId, anchor)
// 网页素材（url）目录展开与批量抓取（web-crawl P2 → 现役 sources.json 链路）
export const aiTeachCourseWebProbe = (wsId: string, sourceId: string, anchorUrl?: string): Promise<WebProbeResult> => a().aiTeachCourseWebProbe(wsId, sourceId, anchorUrl)
export const aiTeachCourseWebCrawl = (wsId: string, sourceId: string, chapters: Array<{ url: string; title?: string }>): Promise<WebCrawlResult> => a().aiTeachCourseWebCrawl(wsId, sourceId, chapters)
export const aiTeachCourseWebCancel = (wsId: string, sourceId: string) => a().aiTeachCourseWebCancel(wsId, sourceId)
export const aiTeachCourseOpenUnit = (wsId: string, unitId: string, kind?: string) => a().aiTeachCourseOpenUnit(wsId, unitId, kind)
export const aiTeachCourseEndLesson = (sessionId: string) => a().aiTeachCourseEndLesson(sessionId)
export const aiTeachCourseFinalizeLesson = (sessionId: string) => a().aiTeachCourseFinalizeLesson(sessionId)
export const aiTeachCourseFinishUnit = (wsId: string, unitId: string, score?: { correct: number; total: number }) => a().aiTeachCourseFinishUnit(wsId, unitId, score)
export const aiTeachCourseReadPrevHandoff = (sessionId: string) => a().aiTeachCourseReadPrevHandoff(sessionId)
export const aiTeachCourseMakeUnitQuiz = (wsId: string, unitId: string) => a().aiTeachCourseMakeUnitQuiz(wsId, unitId)
export const aiTeachCourseOpenAssistant = (wsId: string) => a().aiTeachCourseOpenAssistant(wsId)
export const aiTeachCourseOpenChapterReview = (wsId: string, chapterId: string) => a().aiTeachCourseOpenChapterReview(wsId, chapterId)
export const onAiTeachCourseRefresh = (cb: (p: { wsId: string }) => void) => a().onAiTeachCourseRefresh(cb)
// P6 素材库（§3.13 结构 v3）
export const aiTeachSrcRead = (id: string) => a().aiTeachSrcRead(id)
export const aiTeachSrcAdd = (id: string, input: AiTeachSourceInput) => a().aiTeachSrcAdd(id, input)
// ===== AI教学·分层要求与分层素材（方案 ai-teaching-flow-v2-impl.md §三-2/§三-3，2026-10-17）=====
/** 读某层要求（global / workspace / unit；chapter 恒返回 `{ ok:false, error:'章层本层未启用' }`） */
export const aiTeachScopeRead = (ref: AiTeachScopeRef): Promise<AiTeachScopeTextResult> => a().aiTeachScopeRead(ref)
/** 写某层要求（写盘后主进程复用既有广播：tree-refresh + course-refresh，无新通道） */
export const aiTeachScopeWriteText = (ref: AiTeachScopeRef, text: string): Promise<AiTeachScopeTextResult> => a().aiTeachScopeWriteText(ref, text)
/** ensure 某层要求文件（缺失落骨架；global/workspace 走既有 ensure，unit 为本次新增层） */
export const aiTeachScopeEnsure = (ref: AiTeachScopeRef): Promise<AiTeachScopeTextResult> => a().aiTeachScopeEnsure(ref)
/** 全部知识点的要求/素材条数（只读不建文件；画布卡片「信息两级」用） */
export const aiTeachScopeCounts = (wsId: string): Promise<AiTeachScopeCountsResult> => a().aiTeachScopeCounts(wsId)
/** 分层读素材（工作区层 + 本知识点层分组；unitId 缺省/null 只读工作区层） */
export const aiTeachSourcesReadScoped = (wsId: string, unitId?: string | null): Promise<AiTeachScopedSourcesResult> => a().aiTeachSourcesReadScoped(wsId, unitId ?? null)
/** 分层登记素材：unitId 空/null = 工作区主库（旧口径）；否则落本知识点补充库 */
export const aiTeachSourceAddScoped = (wsId: string, unitId: string | null, input: AiTeachSourceInput) => a().aiTeachSourceAddScoped(wsId, unitId, input)
export const aiTeachSrcRemove = (id: string, no: number) => a().aiTeachSrcRemove(id, no)
export const aiTeachSrcExtract = (id: string, no: number) => a().aiTeachSrcExtract(id, no)
export const aiTeachSrcPick = () => a().aiTeachSrcPick()
export const aiTeachSrcPickDir = () => a().aiTeachSrcPickDir()
export const aiTeachSrcVisionCheck = () => a().aiTeachSrcVisionCheck()
export const aiTeachSrcSofficeProbe = (settingPath?: string) => a().aiTeachSrcSofficeProbe(settingPath)
// 3-21 视觉转写（手动档）
export const aiTeachSrcPdfBytes = (id: string, no: number) => a().aiTeachSrcPdfBytes(id, no)
export const aiTeachSrcTranscribe = (id: string, no: number, pages: { n: number; dataUrl: string }[], modelSpec?: string) => a().aiTeachSrcTranscribe(id, no, pages, modelSpec)
// 网页素材目录展开与批量抓取（已迁到现役注册表：aiTeachCourse:*；旧 aiTeachSrc:* 三个入口退役）
/** v3.1.1：对话级登记上收到工作区主库（原件/提取稿一并复制，对话夹保留） */
export const aiTeachSrcPromote = (id: string, nos?: number[]) => a().aiTeachSrcPromote(id, nos)
export const aiTeachFavList = (wsId: string): Promise<AiTeachFavorite[]> => a().aiTeachFavList(wsId)
export const aiTeachFavAdd = (wsId: string, rel: string, name: string): Promise<AiTeachFavorite[]> => a().aiTeachFavAdd(wsId, rel, name)
export const aiTeachFavRemove = (wsId: string, rel: string): Promise<AiTeachFavorite[]> => a().aiTeachFavRemove(wsId, rel)
export const onAiTeachWebProgress = (cb: (p: { wsId: string; sourceId: string; done: number; total: number; current: string }) => void) => window.api.onAiTeachWebProgress(cb)
// P8 用户画像（§3.14 两层 PROFILE.md）；UI 优化条目8.2.2 加工作区第三层（全局/工作区/会话）
export const aiTeachProfileReadGlobal = () => a().aiTeachProfileReadGlobal()
export const aiTeachProfileWriteGlobal = (text: string) => a().aiTeachProfileWriteGlobal(text)
export const aiTeachProfileReadSession = (id: string) => a().aiTeachProfileReadSession(id)
/** 写会话画像；不传 opts = 旧行为（无条件覆盖），传 expectedMtimeMs 时冲突即拒写并回磁盘内容 */
export const aiTeachProfileWriteSession = (id: string, text: string, opts?: { expectedMtimeMs?: number }) => a().aiTeachProfileWriteSession(id, text, opts)
export const aiTeachProfileReadWorkspace = (id: string) => a().aiTeachProfileReadWorkspace(id)
export const aiTeachProfileWriteWorkspace = (id: string, text: string) => a().aiTeachProfileWriteWorkspace(id, text)
export const aiTeachProfileEnsureGlobal = () => a().aiTeachProfileEnsureGlobal()
export const aiTeachProfileEnsureSession = (id: string) => a().aiTeachProfileEnsureSession(id)
export const aiTeachProfileEnsureWorkspace = (id: string) => a().aiTeachProfileEnsureWorkspace(id)
/** v3.2.0 第 20 项：按「变化条目」合并写入画像（session 可整段替换；workspace / global 仅追加） */
export const aiTeachProfileApplyPatch = (layer: 'global' | 'workspace' | 'session', id: string | null, entries: AiTeachProfileEntry[]) =>
  a().aiTeachProfileApplyPatch(layer, id, entries)
/** P3b：模型是否支持思考强度（主进程单一真相源正则） */
export const llmReasoningCapable = (model: string): Promise<boolean> => a().llmReasoningCapable(model)
export const onAiTeachTreeRefresh = (cb: (p: { dirRel: string }) => void) => a().onAiTeachTreeRefresh(cb)
export const onAiTeachNotice = (cb: (msg: string) => void) => a().onAiTeachNotice(cb)
/** N-1 手册通道：助手侧提示（升格 Toast 等），载荷 `{ sessionId, message }` */
export const onAssistantNotice = (cb: (p: { sessionId: string; message: string }) => void) => a().onAssistantNotice(cb)
/**
 * 主进程侧**用户可见告警**（启动期降级事实：快捷键没注册上 / 文件监听配额不足 / 回收站不可用）。
 * 与 `takeAppNotices()` 并用：先订阅、再补取启动期积压的那一份，按 `id` 去重
 * （投递策略见 electron/lib/appNotice.ts 头注释）。
 */
export const onAppNotice = (cb: (n: AppNoticeInfo) => void) => a().onAppNotice(cb)
/** 取走启动期积压的告警（取走即删；同时把渲染层标记为已就绪，此后主进程只走广播） */
export const takeAppNotices = (): Promise<AppNoticeInfo[]> => a().takeAppNotices()
/** 密文机制的平台自检信息（密码本 / LLM 账户页的「无法解密」提示条据此说清本机后端） */
export const secretPlatformInfo = (): Promise<SecretPlatformInfo> => a().secretPlatformInfo()
export const llmCcSwitchList = (): Promise<CcSwitchScanResult> => a().llmCcSwitchList()
export const llmCcSwitchImport = (ids: string[]): Promise<CcSwitchImportResult> => a().llmCcSwitchImport(ids)

// ===== Terminal（terminal-module-design） =====
export const termCreate = (opts: { cols?: number; rows?: number; shellPref?: string }): Promise<TerminalCreateResult> => a().termCreate(opts)
export const termAttach = (id: string): Promise<{ backlog: string } | null> => a().termAttach(id)
export const termWrite = (id: string, data: string): void => a().termWrite(id, data)
export const termResize = (id: string, cols: number, rows: number): void => a().termResize(id, cols, rows)
export const termKill = (id: string): Promise<{ ok: boolean }> => a().termKill(id)
export const termList = (): Promise<{ sessions: TerminalSessionInfo[] }> => a().termList()
export const termDefaultShell = (): Promise<TerminalShellInfo> => a().termDefaultShell()
export const termAiRecords = (): Promise<{ records: TerminalAiRecord[] }> => a().termAiRecords()
export const termAiRespond = (reqId: string, approved: boolean): Promise<{ ok: boolean }> => a().termAiRespond(reqId, approved)
export const onTermData = (cb: (p: { id: string; data: string }) => void) => a().onTermData(cb)
export const onTermExit = (cb: (p: { id: string; exitCode: number | null }) => void) => a().onTermExit(cb)
export const onTermAiRecord = (cb: (p: { record: TerminalAiRecord }) => void) => a().onTermAiRecord(cb)
