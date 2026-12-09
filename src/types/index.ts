// ===== 共享类型 =====

import type { DictLookupResult, DictStatus, DictWordEntry, DictExchange, TranslateMode, TranslateInvokeRequest, TranslateInvokeResult } from '../lib/translateTypes'
import type { GraphIndexData, GraphViewConfig } from '../lib/graphTypes'
import type { SummaryKind } from '../lib/summary'
import type { AiTab, SettingsSection } from '../lib/settings'
import type { ScheduleRecurring, ScheduleStageStatus, ScheduleWorkflow, ScheduleWorkflowStage, ScheduleWorkflowCheckpoint, ScheduleWorkflowCheckpointInput, ScheduleWorkflowStageInput, CreateScheduleWorkflowDTO, UpdateScheduleWorkflowDTO } from 'phrontis-core/types/schedule'
import type { AccountingAccount, AccountingRecurring, AccountingType, AccountingRecurringMode, AccountingTransaction, AccountingTxType } from 'phrontis-core/types/accounting'
import type { VocabDayRecord, VocabReviewOptions, VocabReviewResult, VocabSessionInput } from 'phrontis-core/kbStore/vocabVaultRepo'
import type { PomoSessionRow, PomoSessionInput, PomoSessionPatch } from 'phrontis-core/kbStore/pomoVaultRepo'
export type { ScheduleRecurring, ScheduleStageStatus, ScheduleWorkflow, ScheduleWorkflowStage, ScheduleWorkflowCheckpoint, ScheduleWorkflowCheckpointInput, ScheduleWorkflowStageInput, CreateScheduleWorkflowDTO, UpdateScheduleWorkflowDTO } from 'phrontis-core/types/schedule'
export type { AccountingAccount, AccountingRecurring, AccountingType, AccountingRecurringMode, AccountingTransaction, AccountingTxType } from 'phrontis-core/types/accounting'
export type { VocabDayRecord, VocabReviewOptions, VocabReviewResult, VocabSessionInput } from 'phrontis-core/kbStore/vocabVaultRepo'

/** 番茄钟场次（唯一形状源 = phrontis-core/kbStore/pomoVaultRepo） */
export type PomodoroSession = PomoSessionRow
export type CreatePomodoroSessionInput = PomoSessionInput
export type UpdatePomodoroSessionPatch = PomoSessionPatch


export type { DictLookupResult, DictStatus, DictWordEntry, DictExchange, TranslateMode, TranslateInvokeRequest, TranslateInvokeResult }

/**
 * 层级总结（周 / 月 / 年）文件 —— `.knowbase/blog/summaries/summary-<kind>-<start>_<end>.md`。
 *
 * 窗口口径是**日历口径**（自然周 / 自然月 / 自然年），与桌面上日历逐格对齐；
 * 与 `getSummaryWindow`（总结日 −6 天，只做提醒与徽章）是两套，别混用 —— 见 `src/lib/summary.ts` 头部说明。
 */
export interface SummaryRecord {
  id: string
  kind: SummaryKind
  start: string
  end: string
  title: string
  contentMd: string
  createdAt: string
  updatedAt: string
}

export interface Entry {
  id: string; title: string; contentMd: string; contentHtml: string
  date: string; createdAt: string; updatedAt: string
  isPinned: boolean; isStarred: boolean; wordCount: number; tags?: Tag[]
  states: string
}
export interface EntryFilter { date?: string; tagId?: string; pinnedOnly?: boolean; starredOnly?: boolean; limit?: number; offset?: number }
export interface CreateEntryDTO { title?: string; contentMd?: string; contentHtml?: string; date: string; tags?: string[]; states?: string }
export interface UpdateEntryDTO { title?: string; contentMd?: string; contentHtml?: string; date?: string; isPinned?: boolean; isStarred?: boolean; tags?: string[]; states?: string }
export interface Tag { id: string; name: string; color: string }
export type TabName = 'blog' | 'schedule' | 'knowledge' | 'moments' | 'recycle' | 'settings' | 'help' | 'toolbox' | 'plugins' | 'devtools' | 'aiTeaching' | 'aiAssistant' | 'releaseNotes' | 'bookshelf' | 'aiChat' | 'graph' | 'bookMarket' | 'dashboard' | 'terminal' | 'accounting' | 'usage' | 'intel' | 'vocab'

export interface AccountingCategory {
  id: string
  name: string
  color: string
  kind: AccountingType | 'both'
  builtin: boolean
}
export interface CreateAccountingRecurringInput {
  name: string
  type: AccountingType
  amount: number
  category?: string
  payment?: string
  merchant?: string
  note?: string
  mode: AccountingRecurringMode
  day?: number | null
  intervalDays?: number | null
  /** 上次扣费日（建规则时填，决定下次与补记起点） */
  lastPostedDate: string
  endDate?: string
  enabled?: boolean
  autoPost?: boolean
}
/** 结算结果：本次自动记入的流水（撤销时按 id 删除） */
export interface AccountingRecurringSettleResult {
  added: number
  total: number
  items: Array<{ id: string; ruleId: string; name: string; amount: number; due: string }>
}
export interface CreateAccountingInput {
  date?: string
  time?: string
  type: AccountingTxType
  amount: number
  category?: string
  payment?: string
  /** 转账专用：转入账户 */
  toPayment?: string
  merchant?: string
  note?: string
  source?: string
}
export interface AccountingParseItem {
  invalid: boolean
  reason?: string
  dup: boolean
  date: string
  time: string
  type: AccountingTxType
  amount: number
  category: string
  payment: string
  /** 转账专用：转入账户 */
  toPayment?: string
  merchant: string
  note: string
}
export interface AccountingParseOutcome { error?: string; items: AccountingParseItem[]; ok: number; dup: number; bad: number }
export interface AccountingImportOutcome { error?: string; added: number; skipped: number; invalid: number }

// ===== 终端模块（terminal-module-design）=====
// 主进程侧同形状声明见 electron/lib/terminalService.ts（跨线各侧各声明一次的仓规）
export interface TerminalSessionInfo {
  id: string
  shell: string
  cwd: string
  pid: number
  /** 创建时的列/行数（渲染层据此免掉同尺寸的启动期 resize） */
  cols: number
  rows: number
  exited: boolean
  exitCode: number | null
}
export interface TerminalCreateResult extends TerminalSessionInfo { backlog: string }
export type TerminalAiStatus = 'pending' | 'running' | 'ok' | 'denied' | 'timeout' | 'error'
export interface TerminalAiRecord {
  reqId: string
  cmd: string
  cwd: string
  risky: boolean
  status: TerminalAiStatus
  exitCode: number | null
  durationMs: number | null
  outputPreview: string
  time: string
}
export interface TerminalShellInfo { file: string; label: string; windowsBuildNumber?: number }

// ===== 更新说明（release notes）=====
// 主进程侧的同一份契约见 electron/lib/releaseNotes/types.ts
// （两个 tsconfig 互不可见，沿用本仓「跨线类型各侧各声明一次」的做法）

export type ReleaseNoteKind = 'feature' | 'ux' | 'fix' | 'internal' | 'other'

export interface ReleaseNoteItem {
  /** `- **标题**：正文` 里的粗体标题；没有粗体前缀时为空串 */
  lead: string
  /** 条目正文（已剥掉 Markdown 粗体标记，反引号保留给渲染层做行内 code） */
  rest: string
  /** 缩进子项（已拍平为纯文本） */
  sub: string[]
}

export interface ReleaseNoteGroup {
  title: string
  kind: ReleaseNoteKind
  items: ReleaseNoteItem[]
}

export interface ReleaseNote {
  /** 不带前导 v，如 `3.0.0` */
  version: string
  /** CHANGELOG 原文里的日期，缺省为空串（老版本多数没写） */
  date: string
  summary: string
  groups: ReleaseNoteGroup[]
}

/** 与 electron/lib/releaseNotes/types.ts 镜像（跨线各声明一次的既有做法）。 */
export interface ReleaseHighlightLink {
  label: string
  href?: string
}

/** 右侧动效演示区（可重播；只动 transform/opacity） */
export type ReleaseHighlightDemo =
  | { kind: 'notify'; title: string; message: string; caption?: string }
  | { kind: 'compare'; caption?: string; rows: { label: string; display: string; width: number; after?: boolean }[] }
  | { kind: 'dist'; caption?: string; rows: { label: string; display: string; width: number }[] }
  | { kind: 'mini-list'; caption?: string; items: { text: string; done?: boolean }[] }

export interface ReleaseNoteHighlight {
  version: string
  /** 分节名（日程 / AI 助手 / 错题本 / 界面…） */
  section: string
  title: string
  desc: string
  detail?: string
  /** 顶部摘要行（粗体引导词 + 短句）；缺省不进摘要行 */
  briefLead?: string
  briefRest?: string
  /** 标题旁的小标签（如「新增」） */
  tag?: string
  links?: ReleaseHighlightLink[]
  /** 卡片内可折叠的「全部改动（N 条）」 */
  changes?: string[]
  demo?: ReleaseHighlightDemo
}

export interface ReleaseNoteListEntry {
  version: string
  date: string
  summary: string
  itemCount: number
}

export interface ReleaseNotesState {
  currentVersion: string
  hasNotes: boolean
  /** 有当前版本说明且基线 major.minor 变了 = 未读（看板据此出入口；开关由渲染层判断） */
  unread: boolean
}

// toolbox
export interface ToolboxScript {
  id: string; name: string; description: string; content: string
  language: string; sortOrder: number
  createdAt: string; updatedAt: string
}
// blog template
export interface BlogTemplate {
  id: string; name: string; contentMd: string
  sortOrder: number; createdAt: string; updatedAt: string
}

// quiz records (收藏 + 错题本，全知识包通用)
export interface QuizOptionDto { key: string; text: string }
export interface QuizSnapshotDto {
  no: number
  question: string
  options: QuizOptionDto[]
  answer: string
  explanation: string
  /** 新：题型；旧快照缺省 = choice */
  type?: 'choice' | 'short'
  /** 新：简答题参考答案 */
  referenceAnswer?: string
}
/** 作答痕迹（只在 draft_json 里；不影响错题计数） */
export interface QuizDraftDto {
  picked: string | null
  text: string
  revealed: boolean
  assessedText: string | null
  updatedAt: string | null
}
export interface QuizRecordDto {
  id: string
  pageId: string
  quizNo: number
  pageTitle: string
  isFavorite: boolean
  wrongCount: number
  correctCount: number
  lastResult: number | null
  /** 连续答对次数：>= 2 视为已掌握（从错题本列表移出） */
  streakCorrect: number
  /** 个人备注（卡片展开区可编辑） */
  note: string
  snapshot: QuizSnapshotDto | null
  sourceSpace: string
  sourceNotebook: string
  /** 题目所在页面的章节路径（笔记本以下 folder 层级，如"树 › 遍历"） */
  sourceChapter: string
  collectionIds: string[]
  tagIds: string[]
  /** 作答痕迹；旧记录为 null */
  draft: QuizDraftDto | null
  createdAt: string
  updatedAt: string
}
/** 题目标签：kind = topic 考点 / type 题型 / difficulty 难度 / custom 关键词 */
export interface QuizTagDto {
  id: string
  name: string
  kind: string
  color: string
  sortOrder: number
  createdAt: string
  count: number
}
export interface QuizStatsDto {
  wrong: number
  mastered: number
  todayWrong: number
  correctRate: number
}
/** 错题本插件数据通道（JSON 版）状态；主表迁移语义已随 sql.js 退役 */
export interface QuizBookStat {
  /** 书 = 来源笔记本（空间内按知识点分书） */
  name: string
  total: number
  wrong: number
  mastered: number
  favorite: number
}
export interface QuizDataStats {
  /** 统计范围：'' = 全部知识空间；否则为空间名 */
  scope: string
  /** 当前仓库根路径（面板展示"存在哪"） */
  vaultRoot: string
  total: number
  wrong: number
  mastered: number
  favorite: number
  notes: number
  todayWrong: number
  correctRate: number
  tags: number
  collections: number
  byBook: QuizBookStat[]
  byBand: Array<{ key: string; label: string; count: number }>
}
export interface QuizCollectionDto {
  id: string
  name: string
  sortOrder: number
  createdAt: string
  count: number
}
export interface CreateToolboxScriptDTO { name?: string; description?: string; content?: string; language?: string }
export interface UpdateToolboxScriptDTO { name?: string; description?: string; content?: string; language?: string; sortOrder?: number }

// password vault
export interface PasswordEntry {
  id: string; title: string; url: string; username: string; account: string; password: string; notes: string
  sortOrder: number; createdAt: string; updatedAt: string
  /** 收藏（总览页置顶常用条目） */
  favorite: boolean
  /** 分组名（总览页折叠展示）；空 = 未分组 */
  group: string
  /**
   * 密文在本机**解不开**（多来自其他系统 —— 密钥在各自机器的系统钥匙串里，跨系统必然解不开）。
   * true 时 `password` 必为空串：界面必须显示「无法解密」而不是一个空密码
   * （机制见 electron/lib/secretBox.ts 头注释「跨平台不可解密」段）。缺省 / 旧后端不返回时按 false。
   */
  passwordUndecryptable?: boolean
}
export interface CreatePasswordEntryDTO { title?: string; url?: string; username?: string; account?: string; password?: string; notes?: string; favorite?: boolean; group?: string }
export interface UpdatePasswordEntryDTO {
  title?: string; url?: string; username?: string; account?: string; password?: string; notes?: string
  sortOrder?: number; favorite?: boolean; group?: string
  /**
   * 乐观锁：客户端持有的 updatedAt 版本。传入且与磁盘不一致时后端拒写（抛 PASSWORD_CONFLICT）。
   * 不传 = 不做校验（局部更新如「收藏」用）。
   */
  expectedUpdatedAt?: string
}

// moments
export interface MomentsAlbum {
  id: string
  name: string
  photoCount: number
  cover: string
  coverPostId: string
  coverIndex: number
  createdAt: string
  updatedAt: string
}
export interface AttachmentMeta {
  id: string
  name: string
  url: string
  thumbUrl: string
  mime: string
  size: number
  position: number
}
export interface CreateMomentsPostDTO { contentMd?: string; contentHtml?: string; imageDataUrls?: string[]; attachmentIds?: string[]; tags?: string[]; albumId?: string; isPinned?: boolean; showInTimeline?: boolean }
export interface UpdateMomentsPostDTO { contentMd?: string; contentHtml?: string; imageDataUrls?: string[]; attachmentIds?: string[]; tags?: string[]; albumId?: string; isPinned?: boolean; showInTimeline?: boolean }

export interface MomentsPost {
  id: string
  contentMd: string
  contentHtml: string
  imageDataUrls: string[]
  attachmentIds: string[]
  attachments: AttachmentMeta[]
  tags: string[]
  albumId: string
  isPinned: boolean
  /** false = 仅归档到相册，不在时间线显示 */
  showInTimeline: boolean
  createdAt: string
  updatedAt: string
}
// ---- 打卡模块 ----
export type HabitRuleType = 'daily' | 'weekdays' | 'flexible'
// v3.2.0 条目 14：「习惯跨模块联动自动打卡」整条拔线 —— 原先这里的
// HabitLinkSource / HabitLink 两个类型、以及下方 Habit 的 link 字段已随功能移除。
export interface Habit {
  id: string
  name: string
  color: string
  ruleType: HabitRuleType
  /** weekdays 规则的计划日，JS getDay() 数字，0=周日 */
  ruleDays: number[]
  /** flexible 规则的每周目标次数 */
  weeklyTarget: number
  sortOrder: number
  archived: boolean
  createdAt: string
}
/** source 保留 'auto' 仅用于兼容历史自动打卡记录（条目 14 之后不再产生新值，界面也不区分来源） */
export interface HabitRecord { id: string; habitId: string; date: string; source?: 'manual' | 'auto' }
/**
 * 周 / 月 / 年总结面板的「每习惯打卡明细」（v3.2.0 条目 13）。
 * 判定策略（统计谁、按什么分母算）在主进程纯函数 `phrontis-core/src/kbStore/habitStats.ts`，
 * 这里只作跨线共享的形状声明 —— 两边改字段必须同步。
 */
export interface HabitPeriodStat {
  id: string
  name: string
  color: string
  ruleType: string
  weeklyTarget: number
  /** 窗口内打卡次数 */
  count: number
  /** 窗口内计划日天数（flexible 恒为 0 —— 它不以计划日作分母） */
  planned: number
  /** 完成率百分比；null = 无可用分母（未设计划日 / 空窗口），界面显示占位而非 0% */
  rate: number | null
  /** 窗口内最长连续打卡天数 */
  longest: number
}
export interface CreateHabitDTO {
  name: string; color?: string; ruleType?: HabitRuleType
  ruleDays?: number[]; weeklyTarget?: number; sortOrder?: number
}
export interface UpdateHabitDTO {
  name?: string; color?: string; ruleType?: HabitRuleType
  ruleDays?: number[]; weeklyTarget?: number
  sortOrder?: number; archived?: boolean
}

// ---- 网址导航 ----
export interface BookmarkCategory { id: string; name: string; color: string; sortOrder: number; createdAt: string }
export interface BookmarkItem {
  id: string
  /** '' = 未分类 */
  categoryId: string
  title: string
  url: string
  description: string
  sortOrder: number
  createdAt: string
  /** 星标收藏（2026-09-28：右栏快捷导航只显示 starred 条目）；缺省 = false */
  starred?: boolean
}

// ---- 桌宠（docs/pet-design.md）----
/** 品种 = 内置（dog/cat）+ 启用中插件贡献的品种（petSpeciesRegistry 动态判定；插件卸载自动回落 dog） */
export type PetSpecies = string
export interface PetState {
  version: number
  /** 当前品种的名字（= names[species]） */
  name: string
  /** 每品种各记一个名字（名字跟着宠物走，狗猫各记各的） */
  names: Record<PetSpecies, string>
  species: PetSpecies
  /** 0=幼年 1=成年 */
  stage: number
  exp: number
  hunger: number
  mood: number
  ts: number
}
export interface PetSnapshot extends PetState {
  /** 活跃度 0-1（轻联动加成系数） */
  activity: number
  usageTodayMinutes: number
  streak: number
  notesToday: number
  aiCallsToday: number
  /** 本次操作是否跨过升级阈值（仅喂食/摸头返回） */
  stageUp?: boolean
}
/** 插件贡献宠物品种（contributes.pets；立绘经 plugin:// 协议由宿主按需提供） */
export interface PluginPetInfo {
  pluginId: string
  speciesId: string
  name: string
  /** 键 = `${stage}-${pose}`（baby/adult × base/hungry/lie/pet/eat），值 = plugin:// 立绘 URL */
  sprites: Record<string, string>
}

/** 插件贡献的 AI 输入区吉祥物（contributes.mascot；帧图经 plugin:// 供给，见 .claude/plans/ai-composer-mascot.md） */
export interface PluginMascotInfo {
  pluginId: string
  id: string
  name: string
  /** 每帧毫秒（缺省 80） */
  frameMs: number
  /** 逻辑格 × 每格像素（缺省 2px；默认 52×36 格） */
  grid: { cell: number; w: number; h: number }
  /** 站位（本版仅 'composer'） */
  anchor: string
  /** 状态 → 动画名（键落在 sheets 内）；缺省用动画名本身 */
  states: Record<string, string>
  /** 动画表：动画名 → { 本体 / 墨色遮罩（plugin:// URL）+ 帧数 / 裁切框 / 静止帧 } */
  sheets: Record<string, { body: string; ink: string | null; frames: number; box: number[]; still: number }>
  /** 空闲小节目（动画名数组） */
  idleExtras: string[]
  /** 点击反应（动画名；点左半 / 右半 / 连点 ≥4 次）——缺省则点击无反应 */
  tapLeft?: string
  tapRight?: string
  tapFlail?: string
  /** 工作分档：忙 1 / 2 / ≥3 个会话各演哪个动画（缺省只用 states.working） */
  workingTiers?: string[]
  /** 空闲多少毫秒后入睡（需 sheets 有 'sleeping'/'waking'；缺省 60000） */
  sleepAfterMs?: number
}

// ---- 远程监督 ----
export type SupervisePlatform = 'serverchan' | 'wecom' | 'dingtalk' | 'custom'
export interface SuperviseConfig {
  enabled: boolean
  platform: SupervisePlatform
  /** serverchan 存 SendKey，其余存完整 webhook 地址 */
  webhookUrl: string
  /** 仅钉钉加签 */
  secret: string
  instantPush: boolean
  dailyPush: boolean
  /** HH:mm */
  dailyTime: string
  /** 免打扰起止 HH:mm，空 = 不启用 */
  quietStart: string
  quietEnd: string
}
export interface SuperviseLog {
  id: number
  pushType: 'instant' | 'daily'
  habitId: string | null
  title: string
  content: string
  status: 'success' | 'failed' | 'pending'
  retryCount: number
  errorMessage: string | null
  createdAt: string
  pushedAt: string | null
}

// user
export interface UserProfile {
  username: string
  avatarPath: string
  hasPassword: boolean
  createdAt: string
  updatedAt: string
}
export interface UserStats {
  blogCount: number
  knowledgePages: number
  scheduleTodos: number
  blogTags: number
  knowledgeTags: number
  scheduleTags: number
  consecutiveDays: number
  totalWords: number
  totalCategories: number
}
export interface UserExportData {
  username: string
  avatarPath: string
  avatarBase64: string | null
  passwordHash: string
}
export interface UserImportData {
  username?: string
  avatarPath?: string
  avatarBase64?: string | null
  passwordHash?: string
}
export type { AppSettings, SettingsKey, SettingsValue, SettingsSection, AiTab } from '../lib/settings'

// schedule
export interface ScheduleTodo {
  id: string; title: string; description: string; date: string
  time: string | null; quadrant: number
  taskType: 'deadline' | 'plan' | 'daily'; tagId: string | null
  status: 'pending' | 'done'; sortOrder: number
  endCriteria: string; parentId: string | null
  /**
   * 日程表排期时段（当天分钟数，540 = 09:00；null = 未排期）。
   * 与 `time`（截止时刻，仅 deadline 类）语义分离 —— 一个是「排到哪个时段」，一个是「几点前必须完成」。
   */
  scheduledStart: number | null
  scheduledEnd: number | null
  /**
   * 提醒「稍后」（snooze）：在此时间之前不再提醒该任务，ISO 字符串（'YYYY-MM-DD HH:mm'）。
   * 缺省 / null = 未打盹。本轮日程改造新增的唯一字段。
   */
  snoozeUntil?: string | null
  /** 固定日程（重复任务）生成的待办：来源规则 id + 本次日期 */
  recurringId?: string | null
  recurringDue?: string | null
  estimateMin?: number | null
  createdAt: string; updatedAt: string
  tag?: ScheduleTag | null
  subtasks?: ScheduleTodo[]
}
export interface ScheduleTag { id: string; name: string; color: string }
export interface CreateScheduleTodoDTO {
  title: string; description?: string; date: string; time?: string
  quadrant?: number; taskType?: 'deadline' | 'plan' | 'daily'; tagId?: string
  endCriteria?: string; parentId?: string
  scheduledStart?: number | null; scheduledEnd?: number | null
  estimateMin?: number | null
}
export interface UpdateScheduleTodoDTO {
  title?: string; description?: string; date?: string; time?: string | null
  quadrant?: number; taskType?: 'deadline' | 'plan' | 'daily'; tagId?: string | null
  status?: string; endCriteria?: string; parentId?: string | null
  scheduledStart?: number | null; scheduledEnd?: number | null
  estimateMin?: number | null
  expectedUpdatedAt?: string
  /** 提醒「稍后」目标时间；传 null 表示清除打盹 */
  snoozeUntil?: string | null
}

export interface CreateScheduleRecurringDTO {
  title: string
  freq: 'weekly' | 'monthly' | 'interval'
  weekdays?: number[]
  day?: number | null
  intervalDays?: number | null
  startMin: number
  endMin?: number | null
  taskType?: 'plan' | 'deadline' | 'daily'
  quadrant?: number
  tagId?: string | null
  enabled?: boolean
  endDate?: string
  lastPostedDate?: string
}
export interface ScheduleRecurringSettleResult {
  added: number
  items: Array<{ id: string; ruleId: string; title: string; due: string }>
  restore: Array<{ ruleId: string; lastPostedDate: string }>
}

// knowledge
export interface KnowledgeCategory {
  id: string; name: string; parentId: string | null; sortOrder: number
  categoryType: 'notebook' | 'folder' | 'space'
  createdAt: string; updatedAt: string
  /** vault 读源：仓库内相对目录路径（如 学习空间/C++教学）——图谱目录 scope 用 */
  path?: string
  children?: KnowledgeCategory[]
}
export interface KnowledgePage {
  id: string; title: string; contentMd: string; contentHtml: string
  annotationMd?: string
  categoryId: string | null; isStarred: boolean; sortOrder: number
  fileType: string
  attachmentId: string
  createdAt: string; updatedAt: string
  tags?: KnowledgeTag[]
  backlinks?: KnowledgePage[]
  /** 搜索命中摘录（仅 searchPages 结果携带）；列表场景为正文前 120 字摘要 */
  excerpt?: string
  /** vault 读源模式：仓库内相对路径（「在编辑器中打开」跳转用，仅 vault 模式携带） */
  path?: string
  /** frontmatter attachments：仓库内相对路径数组（附件面板/路由阅读器用） */
  attachments?: string[]
  /** 条目种类：file=仓库内的非 md 文件（元信息卡/沙箱渲染，不参与正文/双链）；缺省=md 知识页 */
  entryKind?: 'doc' | 'file'
  /** 文件大小（字节；元信息卡展示） */
  sizeBytes?: number
}

/** 主题调色板键（渲染层映射成主题感知 CSS 变量；不存 hex，亮/暗主题各自可读） */
export type KnowledgeTopicColor = 'blue' | 'teal' | 'gold' | 'purple' | 'red' | 'sky'
export interface KnowledgeTopicMember {
  /** 稳定 pageId；`auto:<relPath>` 临时身份由主进程读取时修复为真 id */
  pageId: string
  /** auto 身份的兜底路径（仓库相对路径） */
  path?: string
  addedAt: string
  source: 'manual' | 'ai'
}
/** 虚拟主题：跨空间 / 跨目录的笔记集合（只记成员，不移动文件） */
export interface KnowledgeTopic {
  id: string
  name: string
  desc: string
  color: KnowledgeTopicColor
  members: KnowledgeTopicMember[]
  createdAt: string
  updatedAt: string
}
export interface CreateKnowledgeTopicDTO { name: string; desc?: string; color?: KnowledgeTopicColor }
export interface UpdateKnowledgeTopicDTO { name?: string; desc?: string; color?: KnowledgeTopicColor }
export interface PatchKnowledgeTopicMembersDTO { add?: string[]; remove?: string[] }

/** 反链条目（带引用上下文摘录） */export interface KnowledgeBacklinkItem {
  id: string; title: string; fileType: string
  updatedAt: string
  excerpt: string
  /** 源页里命中本页的 `[[…]]` 原文（别名取 `|` 前段）——正文定位高亮用 */
  linkText?: string
  /** 源页仓库相对路径——跨页定位匹配用 */
  path?: string
}
/** 相似笔记条目（编辑器右栏「相关笔记」，A3-3；via=命中方式 keyword/semantic/hybrid） */
export interface SimilarPageHit {
  pageId: string; title: string; path: string
  excerpt: string
  via: 'keyword' | 'semantic' | 'hybrid'
  score: number
}
export interface KnowledgeTag { id: string; name: string; color: string }
export interface CreateKnowledgeCategoryDTO { name: string; parentId?: string | null; categoryType?: 'notebook' | 'folder' | 'space' }
export interface UpdateKnowledgeCategoryDTO { name?: string; parentId?: string | null; sortOrder?: number; categoryType?: 'notebook' | 'folder' | 'space' }
export interface CreateKnowledgePageDTO { title?: string; contentMd?: string; contentHtml?: string; categoryId?: string | null; fileType?: string; filePath?: string; tags?: string[] }
export interface UpdateKnowledgePageDTO { title?: string; contentMd?: string; contentHtml?: string; annotationMd?: string; categoryId?: string | null; fileType?: string; filePath?: string; tags?: string[] }

// import
export interface ImportFileResult {
  path: string
  baseName: string
  content: string
  fileType: string
  error?: string
}

// recycle bin
export interface RecycleBinItem {
  id: string
  originalId: string
  module: 'blog' | 'knowledge' | 'knowledge_category' | 'passwordVault' | 'moments'
  title: string
  data: any
  deletedAt: string
}

// export
export interface BlogExportData { entries: (Entry & { tags: Tag[] })[]; tags: Tag[] }
export interface ScheduleExportData { todos: (ScheduleTodo & { tag: ScheduleTag | null })[]; tags: ScheduleTag[]; workflows: ScheduleWorkflow[] }
export interface KnowledgeExportData { categories: KnowledgeCategory[]; pages: (KnowledgePage & { tags: KnowledgeTag[]; backlinks: string[] })[]; tags: KnowledgeTag[] }
export interface PasswordVaultExportData { entries: PasswordEntry[] }
export interface MomentsExportData { posts: MomentsPost[]; albums: MomentsAlbum[] }
export interface HabitExport {
  id: string; name: string; color: string; icon: string
  ruleType: HabitRuleType; ruleDays: number[]; weeklyTarget: number
  sortOrder: number; archived: boolean; createdAt: string; updatedAt: string
}
export interface HabitRecordExport { id: string; habitId: string; date: string; source?: 'manual' | 'auto' }
// v3.2.0 条目 14 起：导出数据不再含联动规则（原 HabitLinkExport 与 links 字段已移除，
// 旧备份文件里的 links 字段导入时会被忽略 —— 不做迁移，历史记录原样保留）
export interface CheckinExportData { habits: HabitExport[]; records: HabitRecordExport[] }
export interface BookmarkNavExportData { categories: BookmarkCategory[]; bookmarks: BookmarkItem[] }

export interface ExportFileResult { filePath: string; size: number }
export interface ExportMarkdownProgress { current: number; total: number; currentFile: string; phase: string }

export interface PluginRegistryEntry {
  id: string
  name: string
  version: string
  description?: string
  author?: string
  downloadUrl: string
  iconUrl?: string
  category?: string
  riskLevel?: PluginRiskLevel
  contributions?: string[]
  capabilities?: string[]
  size?: number
  checksum?: string
  updatedAt?: string
  /** 适配的应用版本要求（形如 ">=3.5.0"）——市场列表/详情展示用；真正的安装门禁在插件清单的 engineVersion */
  engineVersion?: string
}

export type PluginRiskLevel = 'S' | 'A' | 'B' | 'C'

/** 删除动画皮肤（插件 contributes.deleteFx，纯数据） */
export interface DeleteFxSkin {
  pluginId?: string
  id?: string
  name?: string
  /** SVG 片段（注入 <svg> 内，禁脚本/事件） */
  dragonSvg?: string
  /** 粒子颜色（#RRGGBB 等） */
  particleColors?: string[]
  /** 吞噬遮罩颜色 */
  wipeColor?: string
  /** 动画时长 ms（300-2000） */
  durationMs?: number
}

/** 插件视图挂载点贡献（C 级模块插件 contributes.views） */
export interface PluginViewContribution {
  pluginId: string
  name: string
  entry: string
  /** 挂载槽位，如 knowledge.sidebar */
  slot: string
  title: string
  /** fullscreen 覆盖层 / panel 面板 */
  mode: string
  icon?: string
  granted: string[]
}

/** 插件看板控件贡献（contributes.dashboardWidgets，2026-09-28 栅格化 w/h 版）：仅 UI 插件；全局控件 id = `<pluginId>:<wid>` */
export interface PluginDashboardWidget {
  pluginId: string
  /** 插件内控件 id；全局名 = `<pluginId>:<wid>` */
  wid: string
  title: string
  /** 格子比例：宽 2-6 列 × 高 1-4 行（缺省 2×2） */
  w: number
  h: number
  entry: string
  granted: string[]
}

/** 插件命令（plugin-phase1-design C3；plugin:listCommands 行结构） */
export interface PluginCommandInfo {
  pluginId: string
  name: string
  /** 插件内命令 id；全局名 = `<pluginId>.<id>` */
  id: string
  title: string
  desc?: string
  /** 插件首个 view 的槽位（ui 插件才有）：宿主执行时切模块并激活该视图 */
  viewSlot?: string
  type: 'declarative' | 'ui' | 'code'
}

/** 插件声明式设置项（plugin-phase1-design C5；contributes.settings 条目） */
export interface PluginSettingItem {
  key: string
  label: string
  type: 'boolean' | 'number' | 'string' | 'select'
  default?: unknown
  /** select 专供：{value,label} 或字符串数组 */
  options?: Array<Record<string, unknown> | string>
  desc?: string
}

/** 插件 fenced-code 渲染器（plugin-phase1-design C6；plugin:listRenderers 行结构） */
export interface PluginRendererInfo {
  pluginId: string
  name: string
  lang: string
  entry: string
  height?: number
  title?: string
}

export interface PluginSummary {
  id: string
  name: string
  version: string
  engineVersion?: string
  author?: string
  description?: string
  type: string
  entry?: string
  icon?: string
  category?: string
  riskLevel: PluginRiskLevel
  capabilities: string[]
  grantedCapabilities: string[]
  legacyGrant?: boolean
  enabled: boolean
  installedAt: string
  builtin?: boolean
  contributions: string[]
  broken?: boolean
}

// ===== AI 工具（ToolRegistry，方案见 .claude/plans/agent-tools-foundation.md） =====

export interface AgentToolInfo {
  /** 全局唯一：builtin.knowledge.search / mcp.<serverId>.<toolName> / skill.<id>.<name> */
  name: string
  title: string
  description: string
  inputSchema: {
    type: 'object'
    properties?: Record<string, {
      type: 'string' | 'number' | 'boolean'
      description?: string
      minimum?: number
      maximum?: number
      enum?: string[]
    }>
    required?: string[]
  }
  source: 'builtin' | 'mcp' | 'skill'
  enabled: boolean
  readOnly: boolean
  /** 所属业务模块（按模块控制 AI 权限） */
  module?: string
  /** 调用所需最低权限 */
  requires?: 'read' | 'write'
}

export interface AiToolUsage {
  used: number
  /** 0 = 不限 */
  limit: number
}

export type AiToolErrorCode =
  | 'TOOL_NOT_FOUND'
  | 'TOOL_DISABLED'
  | 'INVALID_ARGS'
  | 'LIMIT_EXCEEDED'
  | 'EXEC_ERROR'

export type AiToolInvokeResult = {
  ok: true
  data: unknown
} | {
  ok: false
  code: AiToolErrorCode
  message: string
}

export interface AiToolsListResult {
  tools: AgentToolInfo[]
  usage: AiToolUsage
}

// ===== 工作区信任 + 仓库 AI 文件策略（P0-A/B，v3.31.0） =====

export type AiTrustLevel = 'allow' | 'deny' | null

export interface AiWorkspaceTrust {
  fileWrite: AiTrustLevel
  shellExec: AiTrustLevel
}

export interface AiWorkspaceTrustState {
  rootId: string | null
  trust: AiWorkspaceTrust
  updatedAt: string | null
}

export type AiFilePreset = 'notes' | 'notes+code' | 'all-text' | 'custom'
export interface AiFilePolicy {
  preset: AiFilePreset
  writeExts: string[]
  denyPaths: string[]
  allowDotDirs: string[]
  maxReadBytes: number
  maxWriteBytes: number
}

export interface AiPolicyOverride {
  preset?: AiFilePreset
  writeExts?: string[]
  denyPaths?: string[]
  allowDotDirs?: string[]
  maxReadBytes?: number
  maxWriteBytes?: number
}

export interface AiPolicyState {
  effective: AiFilePolicy
  overrides: AiPolicyOverride | null
  defaults: AiFilePolicy
}

/** 三层权限的合成结果（面板一次性卡 / 设置页「当前工作区」用） */
export interface AiPermissionState {
  rootId: string | null
  fileRead: boolean
  fileWrite: boolean
  exec: boolean
  writeToolsVisible: boolean
  execToolsVisible: boolean
  needsTrustPrompt: boolean
  /** 写文件 / 执行命令 是否仍待表态（一次性卡按它决定按钮动作） */
  pendingFileTrust: boolean
  pendingExecTrust: boolean
  readOnlyMarked: boolean
  globalFilePerm: 'off' | 'read' | 'write'
  globalExec: boolean
  /** 本工作区的原始授权值（null = 未表态） */
  trust: AiWorkspaceTrust
  policy: AiPolicyState
}

export interface AuditEntryInfo {
  id: string
  pluginId: string
  action: string
  detail: string
  createdAt: string
}

/** 插件审计条目（与 AI 工具审计同构，别名导出供插件模块消费） */
export type PluginAuditEntry = AuditEntryInfo

// ===== MCP 外部服务器（M2） =====

export interface McpToolPreview {
  name: string
  description: string
}

export interface McpServerInfo {
  id: string
  name: string
  transport: 'stdio' | 'sse' | 'http'
  /** stdio=命令行拼接预览 / sse·http=URL */
  endpointPreview: string
  /** 环境变量键名列表（值永不回传渲染层） */
  envKeys: string[]
  enabled: boolean
  status: 'untested' | 'ok' | 'error'
  lastError: string
  toolCount: number
  maxConnections: number
}

/** 添加/编辑/连通性测试共用草稿 */
export interface McpServerDraft {
  name: string
  transport: 'stdio' | 'sse' | 'http'
  command?: string
  commandArgs?: string[]
  url?: string
  env?: Record<string, string>
  /** stdio 双重确认：未确认时主进程拒绝保存与测试 */
  confirmCommand?: boolean
}

export interface McpTestResult {
  ok: boolean
  latencyMs: number
  tools: McpToolPreview[]
  error?: string
}

// ===== Skill 提示词资产（M3） =====

export interface SkillInfo {
  /** 来源：插件贡献 / 独立安装（设置页拖入 zip） */
  source: 'plugin' | 'standalone'
  pluginId: string
  pluginName: string
  /** 注册表内名称 skill.<pluginId>.<skillId> 或 skill.standalone.<id> */
  registryName: string
  id: string
  title: string
  description: string
  variables: string[]
  /** 声明依赖的工具（展示用途） */
  tools: string[]
  /** 用户是否在设置页停用了该 Skill（停用后 AI 工具列表不可见，文件保留） */
  disabled: boolean
}

export interface SkillInstallResult {
  success: boolean
  message?: string
  skill?: SkillInfo
}

// ===== 模型网关 + AI 对话 =====

export type LlmProviderType = 'openai-compatible' | 'ollama' | 'anthropic' | 'openai-responses'

/**
 * 模型级协议归属。同一端点下的模型可能分属不同 API 族（opencode Go 官方口径：
 * "Each model is served by one API family"），所以协议要能按模型逐条覆盖。
 * 未在 provider.modelFamilies 里列出的模型，跟随供应商 type。
 */
export type LlmModelFamily = 'chat' | 'messages' | 'responses'

/**
 * 端点内的一个账号（2026-10-13，按原型 tmp/ai-settings-proto 的「账号列表」落地）。
 * 同一 baseUrl / 协议 / 请求头 / 模型清单，只有 Key 各自独立加密 —— 所以换账号
 * 不用重输地址与协议，也不会把上一个账号的 Key 覆盖掉。
 * **密文永不回传**：渲染层只拿得到 hasKey。
 */
export interface LlmAccountInfo {
  id: string
  name: string
  enabled: boolean
  hasKey: boolean
  /**
   * 该账号**有 Key 但本机解不开**（密文来自其他系统；密钥在各自机器的系统钥匙串里）——
   * 界面必须显示「Key 无法解密」而不是「已配置 Key」，否则用户只会看到请求 401 而不知为什么。
   * 见 electron/lib/secretBox.ts 头注释「跨平台不可解密」段。
   */
  keyUnreadable: boolean
  /** 最近一次「测试这个账号」的往返耗时与时间点 */
  lastLatencyMs?: number
  lastTestedAt?: string
}

/** 脱敏后的供应商信息（Key 相关字段永不回传） */
export interface LlmProviderInfo {
  id: string
  name: string
  type: LlmProviderType
  baseUrl: string
  enabled: boolean
  /** 当前账号是否已配 Key（旧口径；账号级看 accounts[].hasKey） */
  hasKey: boolean
  models: string[]
  /** 端点内的账号（switch activeAccountId 不改变任何模型 spec） */
  accounts: LlmAccountInfo[]
  /** 当前生效账号 id（空 = 无账号） */
  activeAccountId: string
  /** 端点整体可用 = 端点启用 且 至少一个账号可用；不可用端点的模型不进模型选择器 */
  usable: boolean
  /** 逐模型协议覆盖（空对象 = 全部跟随 type） */
  modelFamilies?: Record<string, LlmModelFamily>
  headers?: Record<string, string>
  /** 嵌入模型名（空串=未配置；知识语义检索用） */
  embeddingModel: string
  isDefault: boolean
}

export interface LlmVisionModelInfo { spec: string; providerName: string; model: string }

/* ============================== 右侧查看器 · 网页页签（P4） ============================== */

export interface WebPaneBounds {
  x: number
  y: number
  width: number
  height: number
}

/** 主进程回传的网页页签状态；渲染层只把它当"护照"，真实像素由原生视图承担 */
export interface WebPaneState {
  id: string
  url: string
  title: string
  canGoBack: boolean
  canGoForward: boolean
  loading: boolean
  /** did-fail-load 的 errorDescription；成功导航后清空 */
  error?: string
}

/* ============================== 模型条目（P3 · B1–B8） ============================== */

export type LlmCapabilityState = 'auto' | 'yes' | 'no'
export type LlmCapabilityKey = 'tools' | 'vision' | 'json' | 'imageGeneration' | 'imageEdit' | 'reasoning'

/** 场景槽位（键名与设置项一致） */
export type LlmCatalogSlotKey =
  | 'defaultChatModel' | 'assistantModelId' | 'aiAssistantInlineSuggestModelId'
  | 'aiTranslateModelId' | 'agentCompressModelId' | 'aiTeachVisionModel'
  | 'aiImageModel' | 'aiImageEditModel'

/** 一条可命名的模型配置；不含 API Key（Key 仍在供应商账号里加密存储） */
export interface LlmModelEntry {
  id: string
  /** 用户看到的名称 */
  name: string
  providerId: string
  accountId?: string
  /** 上游真实 model id */
  modelId: string
  contextWindow?: number
  maxOutputTokens?: number
  /**
   * 思考（推理）能力判定以 `capabilities.reasoning` 为准；`supported` 仅兼容旧数据，
   * 保存时由 `capabilities.reasoning === 'yes'` 派生写入（不要再作为判定来源）。
   */
  reasoning: { supported: boolean; default: 'off' | 'low' | 'medium' | 'high' }
  capabilities: Partial<Record<LlmCapabilityKey, LlmCapabilityState>>
  /** 是否进入日常选择器 */
  curated: boolean
  tags?: string[]
  free?: boolean
  source: 'auto' | 'user'
  sortOrder?: number
  /** 最近一次连通性测试结果（只在用户点「测试」后写） */
  lastTest?: { ok: boolean; latencyMs?: number; at: string; error?: string }
  createdAt: string
  updatedAt: string
}

export interface LlmCatalogSnapshot {
  catalog: LlmModelEntry[]
  defaultEntryId: string
  workspaceEntry: Record<string, { modelEntryId?: string; curatedEntryIds?: string[] }>
  /** 8 个槽位当前值（可能是条目 id 或旧 providerId:modelId） */
  slots: Record<string, string>
  /** 引用清点：哪个条目被哪一处引用（删除保护用） */
  refs: Array<{ entryId: string; where: string }>
}

export interface LlmCatalogSaveInput {
  id?: string
  name?: string
  providerId: string
  accountId?: string
  modelId: string
  contextWindow?: number | null
  /** @deprecated 判定以 `capabilities.reasoning` 为准；保留仅为兼容旧调用点（保存时会被派生覆盖） */
  reasoningSupported?: boolean
  reasoningDefault?: 'off' | 'low' | 'medium' | 'high'
  capabilities?: Partial<Record<LlmCapabilityKey, LlmCapabilityState>>
  curated?: boolean
  tags?: string[]
  free?: boolean
}

export interface LlmProviderDraft {
  id?: string
  name: string
  type: LlmProviderType
  baseUrl: string
  /** 仅新增/更换时传入；编辑留空保留旧密文 */
  apiKey?: string
  enabled?: boolean
  /** 自定义请求头（opencode 等网关要求 x-opencode-session 之类路由头时在此配置）。
   *  这里填的值是常量；实际请求会按对话覆盖成真实会话 ID（见主进程 withSessionHeaders）。 */
  headers?: Record<string, string>
  /** 逐模型协议覆盖（键=模型 ID，值=chat/messages/responses） */
  modelFamilies?: Record<string, LlmModelFamily>
  /** 嵌入模型名（知识语义索引用）；不配 = 该供应商不参与嵌入 */
  embeddingModel?: string
}

export interface LlmTestResultInfo {
  ok: boolean
  latencyMs: number
  models?: string[]
  error?: string
}

// 模型级可用性测试结果(真实最小补全,区别于供应商探活)
export interface LlmModelTestResultInfo {
  ok: boolean
  latencyMs: number
  replyPreview?: string
  error?: string
}

export interface LlmUsageInfo {
  monthTokens: number
  /** 本月输入 tokens（↑）——与 monthTokens 同源审计聚合，供用量 UI 展示拆分 */
  monthPromptTokens?: number
  /** 本月输出 tokens（↓） */
  monthCompletionTokens?: number
/** 今日（本地自然日）聚合（2026-10-15 用量仪表盘，与细分同口径：llm.invoke 且 ok） */
  todayTokens?: number
  todayPromptTokens?: number
  todayCompletionTokens?: number
  todayCalls?: number
  /** 月度预算上限（已随 faf1b0f 移除限额概念；可选保留兼容沉浸面板） */
  budget?: number
  /** 视觉转写月度 tokens（与回答模型分开统计，2026-09-08） */
  visionMonthTokens?: number
  /** 视觉转写月度页数 */
  visionPages?: number
}

// ===== CC Switch 一键导入 =====

export interface CcSwitchItem {
  id: string
  name: string
  type: LlmProviderType
  baseUrl: string
  /** 打码预览（前6+***+后4），明文永不离开主进程 */
  keyPreview: string
}

export interface CcSwitchScanResult {
  found: boolean
  source: string
  items: CcSwitchItem[]
}

export interface CcSwitchImportResult {
  imported: number
  skipped: number
  errors: string[]
}

/** 通用任务清单项（P1-4；`builtin.plan.todo` 提交，对话框渲染） */
export interface AgentTodoItem {
  text: string
  status: 'todo' | 'doing' | 'done'
}

export interface AgentTraceStep {
  kind: 'llm' | 'tool'
  name?: string
  ok: boolean
  durationMs: number
  tokens?: number
  /** 拆分用量（llm step；prompt=本次上下文输入，completion=本次生成） */
  promptTokens?: number
  completionTokens?: number
  /** 命中提示缓存的输入 token 数（观测用，已含在 promptTokens 内） */
  cachedTokens?: number
  /** 本轮估算费用（USD；llm step，主进程按 `modelPricing` 折算）。无价目 / 失败 → null */
  costUsd?: number | null
  summary?: string
  /** visual.html / image「生成中」实时事件（agent:step 专用，不落库）：{slug,title} / {prompt,aspect,ref,slug} */
  args?: Record<string, unknown>
  /** 产物工具（visual.html / mindmap / image / artifact.edit）成功产物（落库随消息 trace）：对话流工件卡数据源。
   *  ★ 本字段与 electron/lib/agentService.ts 的 AgentTraceStep.artifact **互为镜像**，改一处必须改两处。 */
  artifact?: {
    rel: string
    title: string
    slug: string
    /** visual.html 行数；image 没有"行"这个概念，恒缺省（故可选） */
    lines?: number
    kind?: 'html' | 'mindmap' | 'image' | 'md'
    nodes?: number
    /** image：像素尺寸 / 字节数 / 生图描述 / 参考图 / 模型 / 耗时（卡上元信息 + 版本切换用） */
    w?: number
    h?: number
    bytes?: number
    prompt?: string
    ref?: string
    model?: string
    elapsedMs?: number
    /** image：改图槽未配置时退化为「按描述重画」（卡上据此标注，不静默降级） */
    downgraded?: boolean
    /** 原地更新已有产物（不是新生成）：页签原地刷新，不新开 */
    updated?: boolean
  }
  /** 过程旁白（落库）：带工具轮次里模型输出的说明文本，历史回看用 */
  processText?: string
  /** 思考耗时 ms（落库；reasoning 全文不落库） */
  thinkingMs?: number
  /** P1-4：`builtin.plan.todo` 的完整清单快照（同一运行多次调用时取最后一条） */
  todo?: AgentTodoItem[]
}

/**
 * 中断归因（归因 P0，2026-10-14）：**唯一真源是 `electron/lib/llmFailurePure.ts`**。
 * 渲染层拿不到主进程类型，故按仓库惯例镜像一份；★ 码清单必须与真源逐字一致 ——
 * 契约 `.AGENT/scripts/llm-adapters/verify-llm-attribution.mjs` 按源码文本比对两份清单。
 */
export type InterruptCode =
  | 'USER_ABORTED' | 'AGENT_ROUND_CAP' | 'AGENT_TOKEN_BUDGET' | 'AGENT_SUMMARY_FAILED' | 'AGENT_WRITE_CAP'
  | 'LLM_AUTH' | 'LLM_QUOTA_EXHAUSTED' | 'LLM_RATE_LIMIT' | 'LLM_MODEL_NOT_FOUND' | 'LLM_PROTOCOL_MISMATCH'
  | 'LLM_CONTEXT_OVERFLOW' | 'LLM_BAD_REQUEST' | 'LLM_OUTPUT_TRUNCATED'
  | 'LLM_UPSTREAM_5XX' | 'LLM_OVERLOADED' | 'LLM_PROVIDER_ERROR_FRAME'
  | 'LLM_CONNECT_FAILED' | 'LLM_CONNECT_TIMEOUT' | 'LLM_NET_RESET' | 'LLM_DNS_FAILED'
  | 'LLM_FIRST_BYTE_TIMEOUT' | 'LLM_IDLE_TIMEOUT' | 'LLM_STREAM_TRUNCATED' | 'LLM_UNKNOWN'
  | 'INTERNAL_EXCEPTION'

/** 证据强度：决定「能不能写因果」（timing / inferred 的文案禁用因果词，契约负向断言） */
export type InterruptionEvidence = 'provider-body' | 'http-status' | 'transport-error' | 'timing' | 'inferred'

/** 建议动作（UI 据此出按钮 / 文案） */
export type InterruptionAction =
  | 'resume' | 'retry' | 'switch-model' | 'check-key' | 'top-up' | 'wait'
  | 'shrink-context' | 'new-session' | 'report-bug' | 'none'

export interface Interruption {
  code: InterruptCode
  evidence: InterruptionEvidence
  /** 可续跑？（A 的「继续」按钮据它出不出） */
  resumable: boolean
  /** 可重试？（B 的重试判定唯一真源） */
  retryable: boolean
  action: InterruptionAction
  /** 归一码的判据来源（诊断块用） */
  matched: string
}

/** 诊断细节（「复制诊断信息」的数据源；**不含正文、不含 Key**） */
export interface InterruptionDetail {
  /** 原始错误串（截 300；诊断块用） */
  raw: string
  httpStatus?: number
  upstreamCode?: string
  upstreamMessage?: string
  /** 收到几段数据（截断场景未知，故可缺省） */
  receivedChunks?: number
  partialChars: number
  /** 空闲超时阈值（ms，仅 LLM_IDLE_TIMEOUT 有值；卡片文案跟随实际配置） */
  idleTimeoutMs?: number
  sawTerminator: boolean
  stopReason?: string
  round?: number
  runTokens?: number
  attempts?: number
  providerId?: string
  model?: string
  elapsedMs: number
}

/**
 * 流式增量事件（agent:stream，与 agent:step 分工）：
 * step 承载「步骤完成」（落库），stream 承载「增量与进行中」（不落库）。两者合起来才是完整过程时间线。
 */
export type AgentStreamEvent =
  | { kind: 'round-start'; round: number }
  | { kind: 'thinking'; delta: string }
  | { kind: 'text'; delta: string }
  | { kind: 'tool-start'; name: string; label: string; target?: string }

/** N-3 多对话并行：助手会话运行态广播（assistant:runstate，全窗口）。
 *  running = 在跑会话 id 集快照（每次开始/结束都发全量，渲染层整体替换）；
 *  ended = 结束那一次附带的单次运行结果（ok=false 且 code≠ABORTED → 失败 Toast + 红标） */
export interface AgentRunStateEvent {
  running: string[]
  ended?: { sessionId: string; chatId: string; ok: boolean; code?: string; error?: string }
}

export interface AgentChatMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface AgentContextInfo {
  type: string
  label: string
  data?: Record<string, unknown>
}

/** 会话来源：把「通用 AI 助手」（侧栏 / AI 学堂）与「AI 教学」的会话列表互相隔离。
 *  二者同表存储、同一套 AgentRunner，仅列表展示分流。与主进程 agentSessionRepo 同构。 */
export type AgentSessionSource = 'assistant' | 'aiTeaching' | 'schedule' | 'aiAssistant' | 'intel'

/** AI 教学「对话」模式 · 每轮辅导方式（'auto' 只在渲染层存在，主进程只认这四种）。 */
export type TutorTurnMode = 'chat' | 'read' | 'solve' | 'ask'

/** AI 教学「对话」模式 · 当前资料（渲染层截到 ≤3000 字后随请求发送；主进程再截一次）。 */
export interface TutorReadingContext {
  relPath: string
  kind: 'pdf' | 'epub' | 'txt' | 'md' | 'fb2' | 'fbz' | 'cbz'
  /** PDF 页码（1-based） */
  page?: number
  /** 章节 / 小节名 */
  label?: string
  text: string
}

export interface AgentSessionInfo {
  id: string
  title: string
  /** 来源（缺省=assistant） */
  source?: AgentSessionSource
  /** AI 教学「对话」模式会话标记：'tutor' = 对话会话（不归工作区）；缺省 = 课程会话 */
  aiTeachMode?: 'tutor'
  /** 通道（N-1 手册通道）：'manual'=使用帮助；缺省/'agent'=通用助手 */
  mode?: 'manual' | 'agent'
  /** 会话级全局要求（仅本会话生效；空串/缺省=无） */
  instructions?: string
  /** 统一 AI 助手文件作用域（仓库相对前缀数组；scopeAll=false 时严格按它限制） */
  scope?: string[]
  /** true=整个仓库；false=严格按 scope（空数组 = 不读取仓库文件） */
  scopeAll?: boolean
  /** 写入策略：direct=立即执行；confirm=先进入变更方案 */
  writeMode?: 'direct' | 'confirm' | 'plan'
  /** 会话级模型（空 = 跟随全局设置） */
  modelId?: string
  /** 会话级思考强度（空 = 跟随全局设置） */
  effort?: 'off' | 'low' | 'medium' | 'high'
  createdAt: string
  updatedAt: string
  /** 钉住时间（「★ 收藏」分区）：有值 = 已钉住（值用于收藏内排序）；缺省 / null = 未钉住 */
  pinnedAt?: string | null
  /** 支线旁问（v3.1.2 条目11）：挂靠的主线会话 id（缺省=非支线）。与主线物理隔离 */
  parentSessionId?: string
  /** 支线旁问：分叉点的主线消息 id */
  branchFromMessageId?: string
  /** 支线旁问：'side' 默认不进左栏列表；缺省/'main' 可见（升格后置 'main'） */
  lane?: 'main' | 'side'
  /** 支线旁问：固化上下文快照（分叉回答 + 主线前 K 轮） */
  sideContext?: string
  /**
   * A 方案（断点续跑）：最近一次中断留下的可续现场摘要（缺省 / null = 无可续点）。
   * ★ 真源在主进程会话行 `AgentSessionRow.resume`，出口经 toResumeInfo 裁剪 —— **这里没有 carry 正文**
   * （6k 字符的现场只在续跑时由主进程注入，绝不发给渲染层）。
   */
  resumeInfo?: ResumeInfo | null
}

/** 中断续跑现场摘要（主进程 agentInterruptPure.toResumeInfo 的镜像；结构上就不含 carry） */
export interface ResumeInfo {
  /** 中断时刻（本地时间串） */
  at: string
  /** 中断记录那条 assistant 消息 id —— 「继续」按钮挂在它上面 */
  messageId: string
  /** 原因串（白话，直接展示） */
  reason: string
  /** 用户主动停止 */
  aborted: boolean
  /** 本次 run 的工具调用次数 */
  toolCalls: number
  /** 已完成的写改动（与 AgentChange 同形，供卡片/hover 展示） */
  changes: Array<{ action: string; target: string; file?: string }>
}

/** 建支线结果（agent:createSideLane）：只装上下文不调 LLM */
export interface AgentSideLaneCreateResult {
  ok: boolean
  /** 新支线 id（与 laneSessionId 同值；契约别名，新调用方可用） */
  id?: string
  laneSessionId?: string
  title?: string
  /** 就地装载并展示给用户核对的上下文快照 */
  snapshotText?: string
  /** 实际采用的轮数（1/3/5 夹取后） */
  turns?: number
  error?: string
}

/** 支线清单项（agent:listSideLanes）：会话行 + 派生字段，供右栏「支线中心」（见 plan §4.5） */
export interface AgentSideLaneInfo extends AgentSessionInfo {
  /** 运行态：进行中 / 已答 / 已中断 */
  laneStatus?: 'run' | 'done' | 'cut'
  /** 上次打开（已读）时间；null/缺省 = 从未打开 */
  laneSeenAt?: string | null
  /** 最近一条 AI 回答时间（未读判定基准） */
  lastAssistantAt?: string
  /** 是否有未读（后台来了新回答 / 从未打开） */
  unread?: boolean
  /** 正文摘要（前 200 字，供本会话内搜索） */
  excerpt?: string
  /** 来源回答标题（分叉点主线回答首行，供列表展示与搜索） */
  anchorTitle?: string
  /** 父会话标题（跨对话旁问列表用；父会话已删则缺省） */
  parentTitle?: string
  /** 旁问作用域（C8/C11 已拍板）：整段对话 / 锚定某条回答 / 锚定选区。旧支线一律按 anchor 读 */
  sideScope?: 'conversation' | 'anchor' | 'selection'
  /** 锚定的是主线第几条 AI 回答（从 1 起）；sideScope='conversation' 时缺省 */
  anchorOrdinal?: number
}

/** 选择页预览用：最近 2 条对话（只读摘要） */
export interface AiTeachRecentSession {
  id: string
  title: string
  updatedAt: string
}

/** P5 工作区（AI教学两层结构；主进程 aiTeachingWorkspaces.ts 同构） */
export interface AiTeachWorkspaceInfo {
  id: string
  name: string
  createdAt: string
  sessionCount: number
  docCount: number
  folderRel: string
  lastActive: string | null
  /** 最近活跃的 2 条对话（按 updated_at 倒序；无对话为空数组） */
  recentSessions: AiTeachRecentSession[]
  /** 结课时间；null = 进行中 */
  endedAt: string | null
  /** 课程摘要；没有课程大纲的主题工作区为 null */
  course: AiTeachCourseSummary | null
}

/** 课程摘要（选择页分组 / 预览 / 结课判定共用） */
export interface AiTeachCourseSummary {
  chapters: number
  total: number
  learned: number
  reviewsDone: number
  /** 全部知识点学完且每章复习讲义已生成（空章不计入） */
  ready: boolean
}

/** 结课候选产物（五类可沉淀资料） */
export type AiTeachEndArtifactGroup = 'review' | 'lecture' | 'summary' | 'mindmap' | 'visual'
export interface AiTeachEndArtifact {
  /** 课程内工作区相对路径（同时用作去重键） */
  id: string
  group: AiTeachEndArtifactGroup
  title: string
  relInWs: string
  chapterRel: string | null
  kind: 'md' | 'json' | 'html'
  sizeBytes: number
}

/** 暂存区条目（`.manifest.json` 同构） */
export interface AiTeachEndStagingEntry {
  id: string
  group: AiTeachEndArtifactGroup
  title: string
  sourceRelInWs: string
  stageRelInWs: string
  chapterRel: string | null
  kind: 'md' | 'json' | 'html'
  size: number
}

/** 沉淀目标（只传名称，绝对路径由主进程解析） */
export interface AiTeachEndTarget {
  space: string
  notebook: string
  subfolder: string
  keepChapter: boolean
}

export interface AiTeachDepositSpaceNode {
  id: string
  name: string
  path: string
  notebooks: Array<{ id: string; name: string; path: string }>
}

export interface AiTeachDepositTargets {
  spaces: AiTeachDepositSpaceNode[]
  lastTarget: AiTeachEndTarget | null
  defaults: AiTeachEndTarget
}

export interface AiTeachDepositResult {
  ok: boolean
  deposited: number
  skipped: number
  failed: number
  targetRel: string | null
  error?: string
}

export interface AiTeachEndState {
  wsId: string
  name: string
  endedAt: string | null
  startedAt: string
  completion: AiTeachCourseSummary | null
  segments: { segments: number; ended: number; open: number }
  quiz: { quizzes: number; avgScore: number; wrong: number; topTags: string[] } | null
  quizDocCount: number
  artifacts: AiTeachEndArtifact[]
  staging: AiTeachEndArtifact[]
  deposit: { count: number; target: AiTeachEndTarget | null }
  targets: AiTeachDepositTargets
  report: { relInWs: string; summary: string } | null
  assistantSessionId: string | null
  totals: { artifacts: number; kept: number }
}

/** AI教学·课程模式（主进程 aiTeachingCourse.ts 同构；3.14 段模型） */
export type AiTeachCourseUnitStatus = 'todo' | 'learning' | 'check' | 'mastered' | 'review'
/** 知识点类型（与主进程 aiTeachingTypesPure.UnitType 同一联合；缺省 = concept） */
export type AiTeachCourseUnitType = 'memory' | 'concept' | 'procedure' | 'design'
export interface AiTeachCourseUnit {
  id: string
  name: string
  goal: string
  source: string
  /** v2 第 5 列：知识点类型（memory / concept / procedure / design）。参与大纲校验与合并，不参与大纲重排。 */
  type?: AiTeachCourseUnitType
  /** v2 第 6 列：同章先修知识点 id。参与「开段预检默认选点」的章内拓扑序（无先修/有环/缺先修时完全退化为原行序）；不参与大纲重排与 UI 展示。 */
  requires?: string[]
  /** v2 第 7 列及以后的原样文本：仅读写保真，UI 不展示。 */
  extra?: string[]
}
export interface AiTeachCourseChapter {
  id: string
  name: string
  /** 「- 章目标: ...」行（v2 才有）：读写保真用，缺省 = 未写。 */
  objective?: string
  units: AiTeachCourseUnit[]
}
export interface AiTeachCourseOutline { title: string; goal: string; anchor: string; chapters: AiTeachCourseChapter[] }
export interface AiTeachCourseUnitProgress { status: AiTeachCourseUnitStatus; mastery: number; lastCheckedAt: string | null; finished?: boolean; summaryRel?: string | null }
/** 一段（历史键名 lesson）：覆盖同章 1..N 个知识点 */
export interface AiTeachLessonInfo {
  unitIds: string[]
  activeUnitId?: string
  order: number
  status: 'open' | 'ended'
  sources: AiTeachSegmentSource[]
  handoffRel: string | null
  startedAt?: string
  endedAt?: string | null
  /** 3.13 兼容：只读，不再写 */
  unitId?: string
  kind?: string
}
export interface AiTeachChapterReview { sessionId: string; rel: string | null }
export interface AiTeachUnitQuizQuestion { q: string; options: string[]; answer: number; explanation: string }
export interface AiTeachSourceCounts { total: number; assigned: number; unassigned: number; byChapter: Record<string, number> }
export interface AiTeachCourseState {
  /** 3.13 兼容：3.14 恒 true */
  enabled: boolean
  /** 结课时间；null = 进行中 */
  endedAt: string | null
  outline: AiTeachCourseOutline | null
  progress: Record<string, AiTeachCourseUnitProgress>
  lessons: Record<string, AiTeachLessonInfo>
  reviews: Record<string, AiTeachChapterReview>
  assistantSessionId?: string | null
  sourceCounts: AiTeachSourceCounts
  /** 长资料模式（自动检测，不持久化）：badge 展示用 */
  longMaterial?: { active: boolean; pages: number; chars: number; profile: 'normal' | 'long-128k' | 'long-1m' }
}

/** 3.14 素材注册表：区间 / 条目 / 章级分配 / 段快照（与 src/lib/aiTeachingSourcesPure.ts 同构） */
export type AiTeachSourceAnchor =
  | { kind: 'whole' }
  | { kind: 'pages'; from: number; to: number }
  | { kind: 'headings'; from: string; to?: string }
  | { kind: 'files'; paths: string[] }
  | { kind: 'lines'; from: number; to: number }
export interface AiTeachSourceIndexEntry { label: string; anchor: AiTeachSourceAnchor; level?: number }
export type AiTeachSourceType = 'md' | 'dir' | 'pdf' | 'pptx' | 'docx' | 'image' | 'url' | 'code' | 'other'
export type AiTeachSourceTextLayer = 'text' | 'empty' | 'partial'
export interface AiTeachSourceExtract {
  rel: string
  anchor: AiTeachSourceAnchor
  pages?: number
  chars?: number
  textLayer: AiTeachSourceTextLayer
  emptyPages?: number[]
  createdAt: string
  sourceMtimeMs?: number
  sourceSize?: number
}
export interface AiTeachSource {
  id: string
  title: string
  type: AiTeachSourceType
  rel?: string
  url?: string
  extractRel?: string | null
  extracts?: AiTeachSourceExtract[]
  pages?: number
  chars?: number
  size?: number
  textLayer?: AiTeachSourceTextLayer
  anchor: AiTeachSourceAnchor
  status: 'ready' | 'needs-extract' | 'needs-vision' | 'error'
  index?: AiTeachSourceIndexEntry[]
  indexUpdatedAt?: string
  note?: string
  createdAt: string
}
export interface AiTeachChapterAssignment { sourceId: string; label: string; anchor: AiTeachSourceAnchor; addedAt: string }
export interface AiTeachSegmentSource { sourceId: string; label: string; anchor: AiTeachSourceAnchor; mode: 'exact' | 'narrow' | 'fallback' }
export interface AiTeachSourcesPayload {
  ok: boolean
  sources: AiTeachSource[]
  assignments: Record<string, AiTeachChapterAssignment[]>
  error?: string
}

/** P6 素材库：SOURCE.md 解析条目（§3.13 模板 v2，字段行与模板一一对应） */
export interface AiTeachSourceEntry {
  no: number
  name: string
  /** url / pptx / pdf / docx / image / md / code / dir / other（3-27 枚举；docx 为 v3.1.2 条目5 新增） */
  type: string
  /** ./文件名（已入库）/ 仓库相对 / 绝对路径 / URL */
  path: string
  /** '12-34' | '12' | '-' */
  range: string
  /** 已入库 | 仅引用（3-22） */
  storage: string
  /** '-' 或 '✓ → 提取稿文件名'（3-26 程序维护） */
  extracted: string
  note: string
  /** v3.1.1：条目所属层 —— workspace=工作区主库（跨对话共用），session=对话私有补充（存量），unit=知识点级补充（2026-10-17 分层） */
  scope?: 'workspace' | 'session' | 'unit'
  /** v3.1.1：条目所属素材夹的仓库相对路径（提取稿/原件都相对它；两层合并后必须逐条目携带） */
  dirRel?: string
  /** v3.1.1：所属 SOURCE.md 内的原始编号（合并视图编号 ≠ 层内编号时，写操作按它定位） */
  origNo?: number
}

/** P6 素材库：登记表单入参（storage=已入库 时 path 为待拷贝原件的来源路径） */
export interface AiTeachSourceInput {
  name: string
  /** 可选：缺省 = 主进程按 URL/扩展名自动检测类型（2026-09-08 用户拍板不再手选）；显式传入用于 AI 登记等 */
  type?: string
  path: string
  rangeFrom?: string
  rangeTo?: string
  storage: '已入库' | '仅引用'
  note?: string
}

export interface AiTeachSourcesResult {
  ok: boolean
  /** 工作区主库 SOURCE.md 的仓库相对路径（登记入口落这里） */
  relPath?: string | null
  entries?: AiTeachSourceEntry[]
  no?: number
  /** v3.1.1：两层各自的文件路径（对话级无文件时为 null） */
  workspaceRel?: string | null
  sessionRel?: string | null
  /** v3.1.1：aiTeachSrcPromote 的结果（上收到主库的条目数） */
  promoted?: number
  /** UI 优化条目5.3：手编/AI 直写 SOURCE.md 的形状异常统计（unnamed=缺编号的小节，dupNo=编号重复被丢弃数） */
  anomalies?: { unnamed: number; dupNo: number }
  error?: string
}

/**
 * AI教学·分层「要求」（方案 ai-teaching-flow-v2-impl.md §三-2，2026-10-17）。
 * 三层可编辑：global（{AI教学产物根}/CONSTRAINTS.md）/ workspace（{工作区}/CONSTRAINTS.md）/
 * unit（{工作区}/{章号}·{知识点}/CONSTRAINTS.md）；**chapter 本层未启用**（主进程一律返回
 * `{ ok: false, error: '章层本层未启用' }`，右栏据此显示「本层未启用」，不做假按钮）。
 * 只传 `{ wsId, level, unitId }`：绝对路径不出主进程（铁律 3），返回值一律仓库相对路径。
 */
export type AiTeachScopeLevel = 'global' | 'workspace' | 'chapter' | 'unit'
export interface AiTeachScopeRef { wsId: string; level: AiTeachScopeLevel; unitId?: string | null }
export interface AiTeachScopeTextResult { ok: boolean; relPath?: string | null; text?: string; created?: boolean; error?: string }
/** 分层素材读（工作区层 + 知识点层分组；组内编号各从 1 起，origNo 为层内原编号） */
export interface AiTeachScopedSourcesResult { ok: boolean; unit: AiTeachSourceEntry[]; workspace: AiTeachSourceEntry[]; unitRel?: string | null; workspaceRel?: string | null; error?: string }
/** 画布卡片「信息两级」用：req=本知识点要求条数，src=本知识点素材条数（缺文件均记 0） */
export interface AiTeachScopeCount { req: number; src: number }
export interface AiTeachScopeCountsResult { ok: boolean; units: Record<string, AiTeachScopeCount>; error?: string }

/** AI教学·左栏「收藏」：钉住的文档（rel = 仓库相对路径；按工作区分组，存 .knowbase/modules/aiTeaching/favorites.json） */
export interface AiTeachFavorite {
  rel: string
  name: string
  addedAt: string
}

/** 网页素材目录展开：章节条目（probe 返回，渲染层勾选） */
export interface WebCrawlChapter {
  no: number
  title: string
  url: string
  group: string
  defaultChecked: boolean
}

/** 网页探测结果：portal=门户需选锚点 / toc=目录含章节 / article=单文章 */
export interface WebProbeResult {
  ok: boolean
  error?: string
  kind?: 'portal' | 'toc' | 'article'
  anchor?: string
  title?: string
  chapters?: WebCrawlChapter[]
  candidates?: Array<{ title: string; url: string }>
  /** 该素材已抓取的目录（仓库相对，带尾斜杠） */
  dirRel?: string
  /** 目录里已有的章节文件名（断点续抓的既有成果） */
  existing?: string[]
}

/** 网页批量抓取结果 */
export interface WebCrawlResult {
  ok: boolean
  dirRel?: string
  done?: number
  failed?: Array<{ url: string; title: string; reason: string }>
  skipped?: number
  error?: string
}

/** 会话内消息（trace 仅 assistant 消息携带） */
export interface AgentStoredMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  /** 用户消息携带的图片（P2 多模态）：仓库相对路径 + 元信息；历史回放与缩略图用 */
  images?: AgentImageRef[]
  /** AI 教学「对话」模式：本轮辅导方式（只写 assistant；旧消息无此字段 = 不显示方式徽标） */
  teachMode?: TutorTurnMode
  /** JSON 字符串（原始行格式），前端自行解析 */
  traceJson?: string | null
  createdAt: string
}

/** 对话图片引用（存消息行；不含 base64） */
export interface AgentImageRef {
  relPath: string
  mime: string
  name?: string
  w?: number
  h?: number
  bytes?: number
  /** 仅渲染层临时预览（乐观消息）；落库消息行不含 */
  dataUrl?: string
}

/** 渲染层待发送的图片（含 data URL；主进程落盘后换成 AgentImageRef） */
export interface AgentImageInput {
  name?: string
  mime: string
  dataUrl: string
  w?: number
  h?: number
  bytes?: number
}

/** 单次请求对用户数据的写改动（UI 改动清单用） */
export interface AgentChange {
  tool: string
  /** 人类可读动作（修改文件/新建知识页…） */
  action: string
  /** 目标：relPath / 标题 / 日期 */
  target: string
  /** 可点击直达编辑器的仓库内文件 relPath（仅 vault 文件写类工具） */
  file?: string
}

// ---- AI助手变更方案（v3.9.0）：先预览、后确认、可整任务回滚 ----

export type AiPlanOpKind = 'write' | 'edit' | 'rename' | 'trash' | 'mkdir' | 'tag' | 'tool' | 'move-batch' | 'write-batch'

export interface AiPlanOp {
  id: string
  kind: AiPlanOpKind
  /** write/edit/trash/tag：目标文件；rename：源 */
  relPath?: string
  /** rename 专用：目标路径 */
  to?: string
  /** 变更前内容（null = 文件原本不存在） */
  prev?: string | null
  /** 变更后内容（rename/trash 无） */
  next?: string | null
  /** kind='tool'：工具注册名 */
  tool?: string
  /** kind='tool'：所属模块 */
  module?: string
  /** kind='tool'：调用参数 */
  args?: Record<string, unknown>
  /** kind='tool'：给用户看的结构化摘要 */
  summary?: string
  /** kind='move-batch'：整批移动条目（已解析成 from/to 文件路径） */
  moves?: Array<{ from: string; to: string }>
  /** kind='write-batch'：整批写入条目（prev=null = 原本不存在） */
  writes?: Array<{ relPath: string; prev: string | null; next: string }>
  /** kind='tool'：应用后工具返回结果 */
  result?: unknown
  /** 应用失败原因（status='failed'） */
  error?: string
  status: 'pending' | 'applied' | 'rejected' | 'failed'
}

export interface AiChangePlan {
  taskId: string
  sessionId: string
  createdAt: string
  updatedAt: string
  ops: AiPlanOp[]
  appliedAt?: string
  rolledBackAt?: string
}

export interface AiTaskSummary {
  taskId: string
  createdAt: string
  updatedAt: string
  appliedAt?: string
  rolledBackAt?: string
  opCount: number
  pendingCount: number
}

/** 「描述圈选」建议出的候选作用域条目（v3.9.0 §3.5） */
export interface AiScopeSuggestion {
  relPath: string
  title: string
  score: number
}

// ---- AI 用量 / 会话文件改动（v3.4.0 批次5，右栏 token 面板数据源） ----

/** 单日 token 用量聚合（主进程 agentUsage 的渲染层镜像） */
export interface AiUsageDay {
  in: number
  out: number
  cache: number
  calls: number
  /** 按会话分桶的当日消耗（title 为记账时快照） */
  sessions: Record<string, { title: string; in: number; out: number }>
  /** 按模型分桶的当日消耗（v3.9.0 追加；旧数据缺失） */
  models?: Record<string, AiUsageModelBucket>
}

/** 按模型分桶的用量（i0=未缓存输入 / ir=缓存读 / iw=缓存写 / out=输出） */
export interface AiUsageModelBucket {
  i0: number
  ir: number
  iw: number
  out: number
  calls: number
}

/** 套餐窗口（额度视图用；percent 0–100，≥100 与 rate-limited 同档显示） */
export interface QuotaWindow {
  key: string
  label: string
  percent: number
  resetsAt?: string
  status: 'ok' | 'rate-limited'
}

/** 账户余额（金额一律字符串精确保留；多币种逐条） */
export interface QuotaMoney {
  currency: string
  total: string
  granted: string
  topped: string
}

export type QuotaFailReason = 'unsupported' | 'unauthorized' | 'not-subscribed' | 'network' | 'shape' | 'no-key'

/** 账户级额度视图（v3.9.0 用量模块；主进程 providerQuota 的渲染层镜像） */
export type ProviderQuotaView =
  | { providerId: string; providerName: string; accountId: string; accountName: string; active: boolean; ok: true; kind: 'money'; available: boolean; balances: QuotaMoney[]; at: string }
  | { providerId: string; providerName: string; accountId: string; accountName: string; active: boolean; ok: true; kind: 'windows'; windows: QuotaWindow[]; at: string }
  | { providerId: string; providerName: string; accountId: string; accountName: string; active: boolean; ok: false; reason: QuotaFailReason; message: string; at: string }

/** 用量看板时间窗（30/90/365 天或全时段） */
export type UsageWindow = 30 | 90 | 365 | 'all'

/** 用量看板按模型聚合行（镜像 usageDashboardPure.UsageModelRow） */
export interface UsageModelRow {
  key: string
  provider: string
  model: string
  i0: number
  ir: number
  iw: number
  out: number
  calls: number
  cost: number | null
  share: number
}

/** 用量看板时间序列点（按日/周/月分桶） */
export interface UsageSeriesPoint {
  key: string
  label: string
  i0: number
  ir: number
  iw: number
  out: number
  calls: number
  cost: number | null
}

/** 用量看板热力图单元（固定回看 365 天） */
export interface UsageHeatCell {
  date: string
  tokens: number
}

/** 用量看板视图（v3.9.0 用量模块；主进程 usageDashboardPure 的渲染层镜像） */
export interface UsageDashboardView {
  window: UsageWindow
  totals: { i0: number; ir: number; iw: number; out: number; calls: number; days: number }
  models: UsageModelRow[]
  series: UsageSeriesPoint[]
  heat: UsageHeatCell[]
  unknownModels: string[]
}


/** 会话内一次 AI 文件写改动的审计条目（右栏「改动文件」行） */
export interface SessionFileChange {
  sessionId: string
  sessionTitle: string
  tool: string
  action: string
  target: string
  file?: string
  /** M=修改 / A=新建 */
  op: 'M' | 'A'
  at: string
}

export interface AgentChatResult {
  ok: boolean
  sessionId?: string
  reply?: string
  error?: string
  code?: string
  trace: AgentTraceStep[]
  /** 本次真实发生的写改动 */
  changes?: AgentChange[]
  /** UI 优化条目9②：AI教学本轮 system 注入分段字符数（上下文构成摘要；其它来源无此字段） */
  injection?: AiTeachInjectionStats
  /** 中断归因（归因 P0）：ok=false 时必有（读 code / action / resumable）；
   *  ok=true 但输出被截断时也有（LLM_OUTPUT_TRUNCATED / LLM_STREAM_TRUNCATED → 提示可续写） */
  interruption?: Interruption
  /** 归因诊断细节（诊断块数据源；不含正文与 Key） */
  interruptDetail?: InterruptionDetail
  /** 触达轮数/token 预算上限：本次回答来自强制总结轮（渲染层可提示） */
  hitCap?: boolean
  /** 本次请求前自动压缩了历史（会话压缩 §6.1；渲染层据此 toast 告知） */
  compressed?: { covered: number; digestChars: number }
  /** P1-1 运行 journal：本次直接执行的文件改动可整体撤销（无文件改动时不出现） */
  journal?: RunJournalSummary
}

/** 一次 AI 运行的 journal 摘要（P1-1；渲染层「撤销本次运行」入口数据源） */
export interface RunJournalSummary {
  runId: string
  ops: number
}

/** 撤销本次运行的回执（P1-1） */
export interface AgentRunUndoResult {
  ok: boolean
  runId: string
  reverted: number
  skipped: number
  failed: number
  errors: string[]
}

/** 会话压缩结果（agent:compressSession；AgentCompressResult 的渲染层镜像） */
export interface AgentCompressResult {
  ok: boolean
  skipped?: 'nothing-to-compress'
  covered?: number
  digestChars?: number
  slices?: number
  error?: string
}

/**
 * AI教学 system 注入分段字符数（基础人设 / CONSTRAINTS / 三层画像 / SOURCE 目录 / 教学规则）。
 *
 * 2026-11-20 扩展（上下文用量明细）：旧 5 字段口径不变；新 7 个 `*Chars` 是 **systemFull 的互斥分区**
 * （口径与聚合实现见 `electron/lib/aiTeachContextUsagePure.ts` 头注）。
 * `messagesChars` / `toolsDefChars` 不在 systemFull 内；主进程类型镜像在 `electron/lib/agentService.ts`。
 */
export interface AiTeachInjectionStats {
  /** 基础人设（`buildSystemPrompt`）字符数 —— 旧字段 / 「系统提示词」行 */
  systemChars: number
  /** 四层 CONSTRAINTS 原始正文合计 —— 旧字段（新分类里归入「工作区」） */
  constraintChars: number
  /** 三层学习者画像 —— 旧字段（新分类里归入「学习画像与课程」） */
  profileChars: number
  /** 素材 / 来源清单 —— 旧字段 / 「来源」行 */
  sourcesChars: number
  /** 教学规则合计 —— 旧字段（新分类里归入「教学协议」） */
  ruleChars: number
  /** 「对话消息」：首轮非 system 消息 JSON 长度（历史 + 纪要 + 首条 user 注入，不含后续 tool 结果） */
  messagesChars?: number
  /** 「内置工具定义」：本轮 tools 载荷 `JSON.stringify` 长度 */
  toolsDefChars?: number
  /** 「工具装载提示」：扩展工具提示（ondemand 工具申请说明）长度 */
  toolsListChars?: number
  /** 「技能」：已配置 Skill 清单 + 显式指定 Skill 提示词长度 */
  skillChars?: number
  /** 「工作区」：四层要求注入 + 仓库规则 + 收藏 + 取材 / 落点纪律长度 */
  workspaceChars?: number
  /** 「学习画像与课程」：三层画像 + 课程 / 复习上下文长度 */
  ledgerChars?: number
  /** 「教学协议」：教学协议 + 权限执行纪律 + 运行期提示长度 */
  capabilityChars?: number
}

// ===== PDF 工具箱 =====
export type PdfOpResult = { ok: true; data: Uint8Array } | { ok: false; error: string; cancelled?: boolean }
export type PdfExportResult = { ok: true; path: string } | { ok: false; error?: string; cancelled?: boolean }

// 设备传输（lanShare，工具箱）
export interface LanShareStatus {
  running: boolean
  port: number
  urls: string[]
  remainingMs: number
  startedAt: number
}
// 手机伴侣（phoneCompanion，工具箱）：局域网常驻同步服务，对端 Phrontis-mobile 仓库
export interface CompanionDevice {
  deviceId: string
  name: string
  pairedAt: number
  lastSeenAt: number
}
export interface CompanionStatus {
  running: boolean
  port: number
  /** 配对链接（含 #配对码），按推荐顺序；无有效配对码时 hash 为空——绝不嵌过期码 */
  urls: string[]
  /** 推荐地址的配对链接（= urls[0]，二维码 / 默认选中用） */
  recommendedUrl: string
  /** 地址明细（接口名 / 虚拟网卡标记 / 推荐标记），「手机可访问的地址」列表数据源 */
  addresses: CompanionAddressInfo[]
  /** 8 位配对码，10 分钟有效、一次配对即作废；过期/未运行为空串 */
  pairCode: string
  pairCodeExpiresAt: number
  devices: CompanionDevice[]
  /** v1.5：手机发起的待确认配对请求（确认框数据源；轮询 status 取，过期项已被过滤） */
  pendingPairs: CompanionPairRequestInfo[]
}

/** 地址明细（手机可访问的地址列表行） */
export interface CompanionAddressInfo {
  ip: string
  iface: string
  /** 虚拟网卡（docker / br- / veth / vmnet / tun …），手机通常不可达 */
  virtual: boolean
  /** 推荐位（排序第一名且服务运行中） */
  recommended: boolean
}

/** v1.5 配对握手：一条待确认请求（4 位码双屏核对，防同网陌生人趁乱点允许） */
export interface CompanionPairRequestInfo {
  requestId: string
  code: string
  deviceName: string
  ip: string
  createdAt: number
  expiresAt: number
}
// Web 剪藏服务状态（工具箱「网页剪藏」面板）
export interface ClipperStatus {
  running: boolean
  port: number
  portDrifted: boolean
  error: string
  token: string
  tokenHint: string
  vault: { name: string; saveDir: string } | null
  extensionDir: string
  clips: { available: boolean; dir: string; items: Array<{ name: string; size: number; mtimeMs: number }> }
}
export interface LanShareInboxFile {
  name: string
  size: number
  path: string
  receivedAt: number
}
export interface LanShareOutboxFile {
  name: string
  size: number
  path: string
  downloaded: boolean
}

// 编辑器工作区（Vault 仓库）
export interface WorkspaceEntry {
  name: string
  type: 'file' | 'dir'
  size: number
  mtime: number
}
export interface WorkspaceReadResult {
  content: string
  binary: boolean
  size: number
  editable: boolean
  truncated: boolean
  /** 磁盘 mtime（保存冲突检测基线） */
  mtimeMs: number
  /** 探测到 PDF 头（%PDF-）——按二进制处理不返回内容，阅读器走 ws:readRange */
  pdf?: boolean
}
/** 二进制范围读取结果（PDF 阅读器懒加载；data 为 base64 段） */
export interface WorkspaceRangeResult {
  data: string
  offset: number
  size: number
  truncated: boolean
}

/** 范围读取的**字节**版本（B-16；foliate 系阅读器整本取字节用，免渲染侧 base64 解码）。
 *  主进程侧真源 = `electron/lib/workspaceManager.ts` 的 `ReadRangeBytesResult`，两处字段一一对应。 */
export interface WorkspaceRangeBytesResult {
  bytes: Uint8Array
  offset: number
  size: number
  truncated: boolean
}

// ===== PDF 阅读体验整包（v3.4.0 第 2 项）=====
/**
 * 阅读模式（六种，v3.66.0 §13.2；真源 = phrontis-core/src/kbStore/pdfReaderSchema.ts 的 PdfViewMode）：
 * 连续滚动系 scroll/hscroll/vduo/hduo，翻页系 single/duo；
 * 跨页（vduo/hduo/duo）需容器 ≥1240px，低于自动降级（vduo→scroll、hduo→hscroll、duo→single）。
 */
export type PdfViewMode = 'scroll' | 'hscroll' | 'vduo' | 'hduo' | 'single' | 'duo'
/** 单本书的阅读状态（vault `.knowbase/modules/pdfReader.json`，键 {rootId}/{relPath}） */
export interface PdfBookState {
  /** 冲突检测基准（pdfReader:patch 带 expectedUpdatedAt） */
  updatedAt: string
  lastPage: number
  /** 总页数（0 = 未知）：阅读器首次打开时登记，书架侧栏进度条分母 */
  totalPages: number
  /** 连续模式（scroll/hscroll/vduo/hduo）当前轴滚动比例 0..1；翻页模式忽略 */
  scrollRatio: number
  mode: PdfViewMode
  zoom: number
  eyeCare: boolean
  bookmarks: Array<{ page: number; note: string; at: string }>
  /** 扫描版探测结论（缺省 = full；阅读器打开时抽样检测并落盘一次） */
  scan?: BookScanMode
  /** 页级降级（A5）：逐页 scanned 布尔；仅 scanMode !== 'full' 时落盘 */
  scanPages?: boolean[]
}
/** pdfReader:patch 白名单载荷（updatedAt 由服务端生成，不接受传入） */
export type PdfBookPatch = Partial<Pick<PdfBookState, 'lastPage' | 'totalPages' | 'scrollRatio' | 'mode' | 'zoom' | 'eyeCare' | 'bookmarks' | 'scan' | 'scanPages'>>
/** 书架清单条目（自动库：扫描 join 进度，不落盘）。一期 kind = pdf | txt；B 段加 epub，
 *  阶段 2a 加 fb2 / fbz（foliate 引擎系，阅读器与左栏零改动复用） */
export interface BookListItem {
  relPath: string
  /**
   * 展示名 —— **上游拼好，渲染层只读**（方案 §3.6 / S4 收口）。
   * 取值：`.books/.meta.json` 的 `title` 优先，缺则退回 `bookDisplayName(relPath)`（去扩展名的文件名）。
   * ★ 渲染层**禁止**再写 `meta?.title || bookDisplayName(...)` 这类兜底 —— 那正是这次要收掉的东西
   *   （同一条规则曾在 5 处各算一遍；契约脚本 verify-book-market-ui.mjs 有零调用点断言）。
   */
  displayName: string
  /** 作者（`.books/.meta.json` 的 `author`；本地导入的书无 meta ⇒ 空串，渲染层按空不显示） */
  author: string
  /** 封面相对引用（`.books/.covers/<hash>.jpg`；无 meta / 未抓到封面 ⇒ 空串）。
   *  渲染层拿它调 `bookMarketCoverGet` 取字节，取不到就回落原有的纯色书卡 / PDF 首页封面。 */
  coverRef: string
  size: number
  /** 文件 mtimeMs（PDF 封面缓存失效判据） */
  mtime: number
  /** 书籍种类（pdf / txt / epub / fb2 / fbz）——唯一真相源 = phrontis-core/src/kbStore/bookFormats.ts 的 BOOK_EXTS，
   *  渲染层侧此字面量由契约脚本 verify-epub-formats.mjs 双向断言同步（tsconfig.web
   *  只含 src/**，不能直接复导出主进程文件） */
  kind: BookKind
  lastPage: number
  /** 总页数（0 = 尚未读过/未登记）——书架侧栏进度条分母（非 pdf 恒 0，用 pct） */
  totalPages: number
  /** 字节/比例阅读进度 0..100（非 pdf 格式有值：txt 按字节、foliate 系按 fraction） */
  pct?: number
  hasProgress: boolean
  updatedAt: string | null
  /** 扫描版探测结论（仅 pdf；缺省 = full，阅读器打开时抽样检测并落盘一次） */
  scan?: BookScanMode
}

/** 书籍种类（渲染层侧镜像；与 phrontis-core/src/kbStore/bookFormats.ts 保持同步，
 *  由 `.AGENT/scripts/pdf-reader/verify-epub-formats.mjs` 双向断言 BOOK_EXTS ↔ 本联合）
 *  B 段加 'epub'；阶段 2a 加 'fb2' / 'fbz'（同为 foliate 引擎）。 */
export type BookKind = 'pdf' | 'txt' | 'epub' | 'fb2' | 'fbz' | 'cbz'

/** 摘录色板 id（渲染层侧镜像；真源 = phrontis-core/src/kbStore/excerptSchema.ts 的 EXCERPT_COLORS，契约脚本断言一致） */
export const EXCERPT_COLOR_IDS = ['y', 'g', 'b', 'p', 'v'] as const
export type ExcerptColor = (typeof EXCERPT_COLOR_IDS)[number]
/** 条目类型（注意：不是 kind —— kind 已被书籍格式 pdf/txt 占用） */
export type ExcerptType = 'highlight' | 'excerpt' | 'idea'
/** 色 id → 中文名（浮条 tooltip / 调试用） */
export const EXCERPT_COLOR_NAMES: Record<ExcerptColor, string> = { y: '黄', g: '绿', b: '蓝', p: '粉', v: '紫' }

/** 扫描版探测结论（渲染层侧镜像；真源 = phrontis-core/src/kbStore/scanDetect.ts，缺省 = full） */
export type BookScanMode = 'full' | 'partial' | 'no'

/**
 * 书签（一套结构 + 按 kind 分支的定位字段；真源 = `phrontis-core/src/kbStore/readerStateSchema.ts` 的
 * `BookBookmark`，此处镜像 —— 改那边记得同步这里）。
 * - txt → `paraIndex`（+ 可选 `start`/`end`）；
 * - epub/fb2/fbz → `cfi`（+ 可选 `chapter`）；
 * - pdf 的书签在 `pdfReader.json`（page），与这里**不同源、不混用**；cbz 不支持。
 */
export interface BookBookmark {
  id: string
  paraIndex?: number
  start?: number
  end?: number
  cfi?: string
  chapter?: string
  label: string
  at: string
}

/** 纸色（书级记忆；档位与 PDF eyeCare 对齐） */
export type ReaderPaper = 'default' | 'sepia' | 'green' | 'dark'

/** readerState:patch 白名单载荷（updatedAt 由服务端生成，不接受传入；pct 可选，书签/字号/纸色可独立写）。
 *  ★ `kind` 刻意不在白名单 —— 它是 relPath 的纯函数，由主进程按路径推导后覆盖写入。 */
export type ReaderStatePatch = {
  pct?: number
  bookmarks?: BookBookmark[]
  fontScale?: number
  paper?: ReaderPaper
  /** 精确回跳载体（epub = foliate CFI；B 段引入，与 pct 双轨） */
  locator?: string
}
/** 单本书阅读状态（readerState.json 经 IPC 透出；一期 txt，B 段起 epub 共用） */
export interface ReaderBookState {
  kind: BookKind
  /** 阅读进度 0..100 整数（A1 起 = 已加载字节 / 文件总字节；epub = foliate fraction） */
  pct: number
  /** 冲突检测基准；patch 时服务端重新生成，客户端只读 */
  updatedAt: string
  /** 精确回跳载体（epub = foliate CFI；与 pct 双轨） */
  locator?: string
  /** 书签（txt 用 paraIndex、foliate 系用 cfi；按 kind 分支，见 `BookBookmark`） */
  bookmarks?: BookBookmark[]
  fontScale?: number
  paper?: ReaderPaper
}

// ===== 单文件阅读器（v3.66.0）=====
// 契约：渲染层只拿 sessionId / fileKey / 文件名 / 目录名 / 扩展名 / opaque sibling id，
// 绝对路径只存在于主进程 ReaderSession。主进程侧镜像定义见
// `electron/lib/readerSession.ts`（类型以本文件为准，主进程 import type 复用）。

/** 单文件阅读器支持的扩展名（不带点；与 electron/lib/readerArgs.ts 的 READER_EXTS 一一对应） */
export type ReaderExt = 'md' | 'markdown' | 'txt' | 'pdf' | 'epub' | 'fb2' | 'fbz' | 'cbz'

/** 同目录零散文件（只回不透明 id，不回路径） */
export interface ReaderSibling {
  id: string
  name: string
  ext: ReaderExt
  mtimeMs: number
  size: number
}

/** 阅读会话的文件元信息（每窗口一份；切换文件后整份替换） */
export interface ReaderFileMeta {
  sessionId: string
  /** sha1(realpath).slice(0, 16) —— 外部进度存储键 */
  fileKey: string
  name: string
  dirName: string
  ext: ReaderExt
  mtimeMs: number
  size: number
  editable: boolean
  /** 文本超过打开上限（>50MB；PDF/EPUB 恒 false，走 range 通道） */
  truncated: boolean
  siblings: ReaderSibling[]
}

export interface ReaderReadResult {
  ok: boolean
  content?: string
  mtimeMs?: number
  size?: number
  editable?: boolean
  truncated?: boolean
  error?: string
}

export interface ReaderWriteResult {
  ok: boolean
  mtimeMs?: number
  size?: number
  conflict?: boolean
  missing?: boolean
  error?: string
}

export interface ReaderRangeResult {
  ok: boolean
  data?: string
  size?: number
  error?: string
}

export interface ReaderRangeBytesResult {
  ok: boolean
  bytes?: Uint8Array
  size?: number
  error?: string
}

/** 外部文件进度（userData 全局域，按 fileKey 存；不进仓库） */
export interface ReaderExternalState {
  updatedAt: string
  page?: number
  zoom?: number
  /** 竖向连续模式（scroll / vduo）的绝对滚动位置 */
  scrollTop?: number
  /** 横向连续模式（hscroll / hduo）的绝对滚动位置 */
  scrollLeft?: number
  /** PDF 阅读模式（六种，见 PdfViewMode）；旧记录缺省按 'scroll' 处理 */
  pdfMode?: PdfViewMode
  cursorOffset?: number
  cfi?: string | null
  fontScale?: number
}

/** 阅读器窗口 close 被拦截 → 渲染层 flush 后调 readerCloseNow */
export interface ReaderCloseRequestedPayload {
  // 预留：第一版无载荷；通道保持无参 send，渲染层按窗口自行取 meta
  reason?: string
}

/** 文件监听上报（当前文件被外部程序改动 / 删除） */
export interface ReaderExternalChangePayload {
  mtimeMs: number
  size: number
  missing?: boolean
}


/** 归一化选区矩形（相对文本层容器的百分比 0..1，zoom 无关；真源 = phrontis-core/src/kbStore/excerptSchema.ts） */
export interface ExcerptRect {
  l: number
  t: number
  w: number
  h: number
}

/** 摘录条目（excerpts.json 经 IPC 透出） */
export interface ExcerptItem {
  id: string
  kind: BookKind
  /** pdf 定位：页码 */
  page?: number
  /** pdf 高亮：归一化矩形组 */
  rects?: ExcerptRect[]
  /** txt 定位：段落序号 */
  paraIndex?: number
  /** txt 高亮：段内字符偏移 [start, end) */
  start?: number
  end?: number
  /** epub 定位：foliate CFI 范围串（跳回原文与正文高亮共用） */
  cfi?: string
  /** epub 章节标签（导出分组与右栏来源行显示用） */
  chapter?: string
  text: string
  note: string
  /** 高亮颜色（色板 id；真源 = phrontis-core/src/kbStore/excerptSchema.ts 的 EXCERPT_COLORS，契约脚本断言一致） */
  color: ExcerptColor
  /** 条目类型：highlight 高亮 / excerpt 摘录 / idea 想法（注意：不是 kind —— kind 已被书籍格式占用） */
  type: ExcerptType
  at: string
  updatedAt: string
}

/** 摘录创建载荷（服务端生成 id/at/updatedAt） */
export interface ExcerptCreatePayload {
  kind: BookKind
  text: string
  note?: string
  /** 高亮颜色（色板 id） */
  color?: ExcerptColor
  /** 条目类型 */
  type?: ExcerptType
  /** pdf 必带 */
  page?: number
  rects?: ExcerptRect[]
  /** txt 必带 */
  paraIndex?: number
  start?: number
  end?: number
  /** epub 必带（foliate CFI 范围串） */
  cfi?: string
  /** epub 可选（章节标签） */
  chapter?: string
}

export type ExcerptPatch = { note?: string; color?: ExcerptColor; type?: ExcerptType }

/** 摘录导出映射（excerptExports.json 经 IPC 透出）：一本书 ↔ 一篇知识库「读书笔记」页 */
export interface ExcerptExportEntry {
  /** 知识库页面 frontmatter id（覆盖重写时原样保留 → 页面身份不变） */
  pageId: string
  /** 知识库页面仓库内相对路径（落收件箱） */
  pagePath: string
  /** 最近一次导出时间（ISO） */
  exportedAt: string
  /** 最近一次导出的摘录条数 */
  count: number
}

/** 写文件结果：conflict=true 表示磁盘已被外部修改（或已删除），需用户决策 */
export interface WorkspaceWriteResult {
  ok: boolean
  error?: string
  conflict?: boolean
  diskMtimeMs?: number
  diskSize?: number
  missing?: boolean
  mtimeMs?: number
  size?: number
}

/** 页面数据（`.knowbase/pagesdata/*.json`）读写结果 —— 口径见 electron/lib/pageStore.ts */
export interface PageStoreReadResult {
  ok: boolean
  exists?: boolean
  data?: unknown
  /** 内容指纹（sha1）。写回时原样带上做乐观锁 */
  rev?: string
  bytes?: number
  error?: string
}
export interface PageStoreWriteResult {
  ok: boolean
  rev?: string
  bytes?: number
  created?: boolean
  /** 磁盘内容已变（别处改过 / AI 刚写过）→ 调用方应重读而不是覆盖 */
  conflict?: boolean
  error?: string
}
export interface PageStoreEntry {
  rel: string
  bytes: number
  rev: string
  updatedAt: number
}
export interface WorkspaceRecent {
  rootId: string
  name: string
  path: string
  updatedAt: string
}
/** ws:openDir 返回（D7）：成功登记 / 选中目录不是仓库（待确认初始化）/ 错误 */
export type VaultOpenResult =
  | { rootId: string; name: string; path: string }
  | { notVault: true; name: string; path: string }
  | { error: string }
/** P3 插图：图片入附件区后的落点描述（relPath = 仓库根相对 POSIX 路径） */
export interface VaultStagedImage {
  name: string
  relPath: string
}
/** P6 整仓归档：冲突项（zip 内路径 + 两侧尺寸）与逐条决策 */
export interface VaultArchiveConflictItem {
  relPath: string
  zipSize: number
  existingSize: number
}
export interface VaultArchiveDecision {
  relPath: string
  action: 'overwrite' | 'skip' | 'rename'
}
/** P6 导入第一步返回：直接完成，或返回冲突列表等待逐条决策（pending） */
export type VaultArchiveImportResult =
  | { pending: true; target: string; totalFiles: number; conflicts: VaultArchiveConflictItem[] }
  | { pending?: false; ok?: boolean; canceled?: boolean; written?: number; skipped?: number; renamed?: number; registered?: string; rootId?: string; name?: string; path?: string; error?: string }

/**
 * 外部文件/目录粘贴结果（ws:pasteExternal，v3.2.0 条目 ③）。
 * pasted = 落盘后的**最终文件名**（已含重名递增）；skipped = 被拒条目及原因（逐条独立，不中断其余）。
 * reason 仅表整体失败：empty=剪贴板里没有文件项；notdir=目标不是目录；error=抛错（细节见 error）。
 */
export interface WorkspacePasteResult {
  ok: boolean
  reason?: 'empty' | 'notdir' | 'error'
  error?: string
  pasted: string[]
  skipped: Array<{ path: string; reason: string }>
}

/** AI 教学「画像更新建议」的**变化条目**（v3.2.0 第 20 项）。
 *  形状与主进程 `electron/lib/profilePatch.ts` 的 `ProfileEntry` 必须一致 ——
 *  一个在渲染层解析、一个在主进程应用，跨进程共享不了模块，故各留一份；**改形状要同时改两处**。 */
export type AiTeachProfileOp = 'add' | 'update' | 'remove'
export interface AiTeachProfileEntry {
  /** 本主题画像的二级标题名（可带 `## ` 前缀） */
  field: string
  op: AiTeachProfileOp
  /** 新内容（不带 `- ` 前缀） */
  text: string
  /** 仅 `update`：被替换的原文 */
  from?: string
}
/** `aiTeachProfileApplyPatch` 的返回：哪几条真落了 / 哪几条为什么没落 */
export interface AiTeachProfilePatchResult {
  ok: boolean
  relPath?: string | null
  applied?: Array<{ field: string; op: AiTeachProfileOp; text: string; note?: string }>
  skipped?: Array<{ field: string; op: AiTeachProfileOp; text: string; reason: string }>
  error?: string
}

/**
 * 看板快照（2026-09-27）。
 *
 * ⚠️ 类型真源是主进程侧 `electron/database/repositories/dashboardRepo.ts`
 * —— 两个 tsconfig 互不可见，沿用本仓「跨线类型各侧各声明一次」的做法，改一边要同步另一边。
 * 这里只声明渲染层**会读**的字段，比主进程那份少了内部实现细节。
 */
/** 一个月的每日计数（月历翻月用；与 DashboardSnapshot.calendar 同构） */
export interface DashboardMonthCounts {
  /** 'YYYY-MM' */
  month: string
  /** 'YYYY-MM-DD' → 当日任务总数 / 已完成数 */
  days: Record<string, { total: number; done: number }>
}

export interface DashboardSnapshot {
  /** 本地日 'YYYY-MM-DD'（由主进程给，避免两端算出不同的「今天」） */
  today: string
  todos: {
    /** 今天到期的任务（含已完成 —— 时间线要画划线态；严格 date === today） */
    today: Array<{ id: string; title: string; time: string | null; done: boolean }>
    doneToday: number
    totalToday: number
  }
  habit: {
    streak: number
    doneToday: number
    habits: number
    /** 今日打卡项逐条（反馈 4②：卡列打卡项、可勾选），sort_order 序（看板渲染时按「未打卡优先」重排）；color = 习惯色（勾选庆祝用） */
    items: Array<{ id: string; name: string; done: boolean; color: string }>
  }
  /**
   * 本月日历（2026-11-14 看板首页重做）：只传**计数**，不传标题 ——
   * 月历格子只需要「这天有没有事 / 做完几件」，正文留在日程模块里。
   */
  calendar: {
    /** 当月 'YYYY-MM'（主进程给，避免两端算出不同月份） */
    month: string
    /** 'YYYY-MM-DD' → 当日任务总数 / 已完成数 */
    days: Record<string, { total: number; done: number }>
  }
  /**
   * AI 教学「当前这一段」：取最近工作区课程大纲里第一个未收尾的知识点。
   * 没有工作区 / 没建课程时为 null，窗口退化成「打开 AI 教学」入口。
   */
  course: null | {
    wsId: string
    wsName: string
    chapterTitle: string
    unitTitle: string
    /** 知识点目标（大纲里的一行说明；没有就空串） */
    unitGoal: string
    /** 已收尾知识点 / 总知识点，0–100 */
    pct: number
    /** 当前知识点所在章（1 起） */
    chapterIndex: number
    chapterCount: number
  }
  usage: {
    todayMinutes: number
    /** 'YYYY-MM-DD' → 分钟，缺失日补 0 */
    days: Record<string, number>
  }
  /** 番茄钟专注分钟（与 usage 同跨度同口径）。快照保留备用——热力图 2026-09-28 起只用 usage（专注时长切换器已撤） */
  pomodoro: {
    days: Record<string, number>
  }
  recentNotes: Array<{ id: string; title: string; path: string; updatedAt: string }>
  /**
   * AI 用量（2026-11-14 看板右列第三卡）：只给「今天」两个数。
   * 曲线 / 拆分 / 额度都在整窗「用量」模块里，首屏只回答「今天用了多少」。
   */
  aiUsage: {
    /** 今日 token（输入 + 输出，与用量模块同口径） */
    todayTokens: number
    /** 今日调用次数 */
    todayCalls: number
    /** 近 7 天（含今天，旧 → 新）每日 token；缺失日补 0（卡内迷你柱图） */
    last7: Array<{ date: string; tokens: number }>
  }
}

/* ================= 分享卡片（右栏第三态，2026-09-29） =================
 * 与主进程 `database/repositories/shareCardRepo.ts` 的 ShareCardData 逐字段对应
 * —— 两个 tsconfig 互不可见，沿用本仓「跨线类型各侧各声明一次」的做法，改一边要同步另一边。
 */

/** 卡片上的三个可编辑文案槽位（同时是模板要存的内容） */
export interface ShareCardTexts {
  /** 寄语 / 主文案（书页风格里它就是 hero 大字） */
  quote: string
  /** 底部品牌语 */
  slogan: string
  /** 落款署名；留空则不显示 */
  signature: string
}

/** 一套备选模板 = 风格 + 卡片明暗 + 三处文案 */
export interface ShareCardTemplate {
  id: string
  name: string
  style: ShareCardStyle
  theme: 'light' | 'dark'
  texts: ShareCardTexts
  /** 内置示例不可删/不可改名 */
  builtin?: boolean
}

/** 三套主视觉 */
export type ShareCardStyle = 'peak' | 'page' | 'heat'

/** `shareCard:get` 的返回值（卡片所需的数据；文案不在其中 —— 文案是渲染层设置） */
export interface ShareCardData {
  /** 本地日 'YYYY-MM-DD'（由主进程给，避免两端算出不同的「今天」） */
  date: string
  week: { done: number; total: number; cells: boolean[] }
  heat: { weeks: number; rate: number; grid: boolean[] }
  /** 官网地址（主进程单一来源） */
  siteUrl: string
  /** 官网二维码 PNG dataURL */
  qrDataUrl: string
}

/** 分享卡片的持久化状态（设置键 `shareCard` 的 JSON 形状） */
export interface ShareCardState {
  templates: ShareCardTemplate[]
  /** 当前卡片配置（风格 / 明暗 / 文案 / 所选模板 id） */
  current: { style: ShareCardStyle; theme: 'light' | 'dark'; texts: ShareCardTexts; tplId: string | null }
  /**
   * 题目区内容（Markdown 行内语法 + LaTeX），每天现贴。
   * ★ **刻意不进模板** —— 模板只管版式；题目是内容，进了模板就会「换模板顺手换掉今天的题」。
   */
  prompt: string
}

/**
 * 主进程 → 渲染层的用户可见告警（启动期降级事实，见 electron/lib/appNotice.ts）。
 * `id` 用于渲染层去重（订阅与启动补取有一个极小的重叠窗口）。
 */
export interface AppNoticeInfo {
  id: string
  type: 'info' | 'warning' | 'error'
  message: string
  detail?: string
}

/** 密文机制的平台自检信息（electron/lib/secretBox.ts 的 secretPlatformInfo） */
export interface SecretPlatformInfo {
  platform: string
  encryptionAvailable: boolean
  /** Linux：gnome_libsecret / kwallet / basic_text…；其它平台多为 'unknown' */
  backend: string
}

/**
 * F-7 临时真机诊断（2026-11-26）：一次「页面 id 查不到」的现场快照。
 * 目的 = 在**打包版**（无 DevTools）也能把「索引里有没有这篇 / 磁盘上的 id 是什么」落盘，
 * 用户复现后直接把 userData/note-load-debug.log 发回。根因确认后整条通道应删除。
 */
export interface NoteLoadMissDiag {
  at: string
  appVersion: string
  platform: string
  pageId: string
  pageIdKind: 'auto' | 'draft' | 'stable' | 'empty'
  tabTitle: string
  staleListEntry: { id: string; path: string; title: string } | null
  index: {
    generatedAt: string
    pageCount: number
    byId: { id: string; path: string; title: string } | null
    byPath: { id: string; path: string; title: string } | null
    warnings: string[]
  }
  disk: {
    relPath: string
    exists: boolean
    sizeBytes?: number
    id?: string
    frontmatterParsed?: boolean
    hasBom?: boolean
    readError?: string
    error?: string
  } | null
  /** 诊断日志落盘位置（userData/note-load-debug.log） */
  logPath: string
}

// ===== 独立设置窗口（v3.67.0）=====
// 冻结接口（方案 §5.4 / §10.1）：B / C 只读，A 维护。
// SettingsPageId 里保留 9 个应用设置页 + 插件中心三页 + 每个插件自己的设置页。
export type SettingsPageId =
  | SettingsSection
  | 'market'
  | 'core-plugins'
  | 'third-party'
  | `plugin:${string}`

export interface SettingsOpenDetail {
  page?: SettingsPageId
  aiTab?: AiTab
  anchor?: string
}

export interface SettingsChangedPayload {
  key: string
  value: unknown
}

/** 设置窗口 → 主窗口的跨模块动作（更新说明 / 新手引导 / 打开某 Tab） */
export interface SettingsWindowCommand {
  type: 'release-notes' | 'onboarding' | 'tab'
  tab?: string
  detail?: unknown
}

export interface ElectronAPI {
  /**
   * 宿主平台（'win32' / 'linux' / 'darwin' …，来自主进程 process.platform）。
   * 渲染层据此隐藏平台不支持的能力 —— 目前只有一处：Linux 不提供应用内更新（决策 #6）。
   * 缺省（旧 preload）时按非 linux 处理，见 src/lib/platform.ts 的读法。
   */
  platform: string
  getPathForFile: (file: File) => string
  /** 读系统剪贴板里的文件/目录绝对路径（应用内文件剪贴板优先；空数组 = 不是文件剪贴板） */
  readClipboardFilePaths: () => Promise<string[]>
  pasteFromClipboard: () => Promise<{ ok: boolean }>
  copyImage: (src: { path?: string; dataUrl?: string }) => Promise<boolean>
  clearClipboardIfEqual: (text: string) => Promise<boolean>
  copyText: (text: string) => Promise<boolean>
  readClipboardText: () => Promise<string>
  minimize: () => Promise<void>
  maximize: () => Promise<void>
  close: () => Promise<void>
  isMaximized: () => Promise<boolean>
  resizeForSidebar: (width: number, animate?: boolean) => Promise<{ applied: boolean; reason?: string }>
  onMaximizeChange: (cb: (v: boolean) => void) => void
  setFullscreen: (flag: boolean) => Promise<void>
  onFullscreenChange: (cb: (v: boolean) => void) => void
  setAlwaysOnTop: (onTop: boolean) => Promise<boolean>
  isAlwaysOnTop: () => Promise<boolean>
  /** UI 优化条目1.7：最大化边缘拖拽恢复（edge = 四边/四角/move） */
  edgeResizeStart: (edge: string) => Promise<{ ok: boolean }>
  edgeResizeEnd: () => Promise<{ ok: boolean }>
  getSetting: (key: string) => Promise<unknown>
  getAllSettings: () => Promise<Record<string, unknown>>
  setSetting: (key: string, value: unknown) => Promise<void>
  openDirDialog: () => Promise<string | null>
  reloadWindow: () => Promise<void>
  // ===== 单文件阅读器（v3.66.0）=====
  /** 当前窗口是否阅读器窗口（preload 从 additionalArguments 读取；主窗口 false） */
  isReaderWindow: boolean
  /** 本窗口的阅读会话 id（主窗口为空串）。由 preload 闭包注入，渲染层不传。 */
  readerSessionId: string
  readerGetMeta: () => Promise<ReaderFileMeta | null>
  readerRead: () => Promise<ReaderReadResult>
  readerWrite: (content: string, expectedMtimeMs?: number) => Promise<ReaderWriteResult>
  readerReadRange: (offset: number, length: number) => Promise<ReaderRangeResult>
  readerReadRangeBytes: (offset: number, length: number) => Promise<ReaderRangeBytesResult>
  readerListSiblings: () => Promise<ReaderSibling[]>
  readerSwitchTo: (siblingId: string) => Promise<ReaderFileMeta | null>
  // ★ 命名冲突：书架已有 readerStateGet/Patch(rootId, relPath)；外部会话进度改用 readerExternalState*
  readerExternalStateGet: () => Promise<ReaderExternalState | null>
  readerExternalStatePatch: (
    patch: Partial<Omit<ReaderExternalState, 'updatedAt'>>,
    expectedUpdatedAt?: string,
  ) => Promise<{ ok: boolean; state?: ReaderExternalState | null; conflict?: boolean; error?: string }>
  readerShowInFolder: () => Promise<void>
  readerCloseNow: () => Promise<void>
  onReaderCloseRequested: (cb: () => void) => () => void
  onReaderExternalChange: (cb: (p: ReaderExternalChangePayload) => void) => () => void
  clearAllData: () => Promise<{ success: boolean; error?: string }>
  getEntries: (f: EntryFilter) => Promise<Entry[]>
  getEntryById: (id: string) => Promise<(Entry & { tags: Tag[] }) | null>
  createEntry: (d: CreateEntryDTO) => Promise<Entry>
  updateEntry: (id: string, d: UpdateEntryDTO) => Promise<Entry>
  toggleEntryStar: (id: string) => Promise<(Entry & { tags: Tag[] }) | null>
  deleteEntry: (id: string) => Promise<void>
  searchEntries: (q: string) => Promise<Entry[]>
  getTags: () => Promise<Tag[]>
  createTag: (n: string, c?: string) => Promise<Tag>
  deleteTag: (id: string) => Promise<void>
  getScheduleTodos: (date: string) => Promise<ScheduleTodo[]>
  getScheduleDates: (yearMonth: string) => Promise<string[]>
  getScheduleMonthTodos: (yearMonth: string) => Promise<ScheduleTodo[]>
  getScheduleOverdue: (today: string) => Promise<ScheduleTodo[]>
  getScheduleDeadlineCounts: (yearMonth: string) => Promise<Record<string, number>>
  getScheduleSubtasks: (parentId: string) => Promise<ScheduleTodo[]>
  getScheduleUnscheduledTodos: () => Promise<ScheduleTodo[]>
  getScheduleWeekTodos: (weekStart: string, weekEnd: string) => Promise<ScheduleTodo[]>
  getAllScheduleTodos: () => Promise<ScheduleTodo[]>
  createScheduleTodo: (d: CreateScheduleTodoDTO) => Promise<ScheduleTodo>
  updateScheduleTodo: (id: string, d: UpdateScheduleTodoDTO) => Promise<ScheduleTodo>
  deleteScheduleTodo: (id: string) => Promise<void>
  getScheduleTags: () => Promise<ScheduleTag[]>
  createScheduleTag: (n: string, c?: string) => Promise<ScheduleTag>
  deleteScheduleTag: (id: string) => Promise<void>
  listScheduleWorkflows: () => Promise<ScheduleWorkflow[]>
  getScheduleWorkflow: (id: string) => Promise<ScheduleWorkflow | null>
  getScheduleWorkflowByTask: (taskId: string) => Promise<ScheduleWorkflow | null>
  createScheduleWorkflow: (d: CreateScheduleWorkflowDTO) => Promise<ScheduleWorkflow>
  updateScheduleWorkflow: (id: string, d: UpdateScheduleWorkflowDTO, expectedUpdatedAt?: string) => Promise<ScheduleWorkflow>
  restoreScheduleWorkflow: (snapshot: ScheduleWorkflow) => Promise<ScheduleWorkflow>
  deleteScheduleWorkflow: (id: string) => Promise<boolean>
  addScheduleWorkflowStage: (workflowId: string, stage: ScheduleWorkflowStageInput) => Promise<ScheduleWorkflow>
  updateScheduleWorkflowStage: (workflowId: string, stageId: string, patch: ScheduleWorkflowStageInput, expectedUpdatedAt?: string) => Promise<ScheduleWorkflow>
  deleteScheduleWorkflowStage: (workflowId: string, stageId: string) => Promise<ScheduleWorkflow>
  reorderScheduleWorkflowStages: (workflowId: string, orderedIds: string[]) => Promise<ScheduleWorkflow>
  addScheduleWorkflowCheckpoint: (workflowId: string, stageId: string, checkpoint: ScheduleWorkflowCheckpointInput) => Promise<ScheduleWorkflow>
  updateScheduleWorkflowCheckpoint: (workflowId: string, stageId: string, checkpointId: string, patch: ScheduleWorkflowCheckpointInput) => Promise<ScheduleWorkflow>
  deleteScheduleWorkflowCheckpoint: (workflowId: string, stageId: string, checkpointId: string) => Promise<ScheduleWorkflow>
  /** 固定日程（重复任务） */
  scheduleRecurringList: () => Promise<ScheduleRecurring[]>
  scheduleRecurringCreate: (d: CreateScheduleRecurringDTO) => Promise<ScheduleRecurring>
  scheduleRecurringUpdate: (id: string, patch: Partial<ScheduleRecurring>) => Promise<ScheduleRecurring | null>
  scheduleRecurringDelete: (id: string) => Promise<boolean>
  scheduleRecurringSettle: () => Promise<ScheduleRecurringSettleResult>
  scheduleRecurringUndoSettle: (todoIds: string[], restore: Array<{ ruleId: string; lastPostedDate: string }>) => Promise<number>
  /** 日程截止提醒的系统通知被点击 → 主窗口切到日程模块 */
  onScheduleReminderClick: (cb: () => void) => () => void
  // intel（v3.12.0 情报模块）
  intelGetItems: () => Promise<{ items: IntelItem[]; meta: IntelMeta }>
  intelRefresh: (source?: string) => Promise<IntelRefreshResult>
  intelTranslate: (ids: string[]) => Promise<IntelTranslateResult>
  intelToggleFav: (id: string) => Promise<IntelItem | null>
  intelGetArticle: (id: string) => Promise<{ md: string; url: string; title: string; cached: boolean } | { error: string }>
  intelSetAiRec: (rec: IntelAiRec) => Promise<boolean>
  intelClearAiRec: () => Promise<boolean>
  intelSetFilter: (filter: { kind: 'paper' | 'chinese' | ''; kw: string }) => Promise<boolean>
  intelSaveAsNote: (id: string) => Promise<{ ok: true; relPath: string; title: string } | { ok: false; error: string }>
  // 自定义 RSS 源（v2，docs/intel-module-plan.md D12；随仓库 sources.json 走，不进 SETTINGS）
  intelListCustomSources: () => Promise<IntelCustomSource[]>
  intelAddCustomSource: (d: { name: string; url: string; section: IntelSection }) => Promise<{ ok: true; source: IntelCustomSource } | { ok: false; error: string }>
  intelRemoveCustomSource: (id: string) => Promise<boolean>
  intelToggleCustomSource: (id: string) => Promise<IntelCustomSource | null>
  // knowledge (Scheme A)
  getKnowledgeCategories: () => Promise<KnowledgeCategory[]>
  createKnowledgeCategory: (d: CreateKnowledgeCategoryDTO) => Promise<KnowledgeCategory>
  updateKnowledgeCategory: (id: string, d: UpdateKnowledgeCategoryDTO) => Promise<KnowledgeCategory>
  deleteKnowledgeCategory: (id: string) => Promise<void>
  getKnowledgePages: (categoryId?: string | null) => Promise<KnowledgePage[]>
  /** 按仓库相对路径反查知识页（题单 store 在只有 relPath 时解析 pageId） */
  knowledgeFindByRel: (relPath: string) => Promise<{ id: string; title: string; path: string } | null>
  /** 知识索引 warnings（.ignore 坏行/规则未命中磁盘条目等）；空数组 = 无警告 */
  getKnowledgeIndexWarnings: () => Promise<string[]>
  /** 虚拟主题列表（成员已修复身份、已剔除失效页） */
  getKnowledgeTopics: () => Promise<KnowledgeTopic[]>
  createKnowledgeTopic: (d: CreateKnowledgeTopicDTO) => Promise<KnowledgeTopic>
  updateKnowledgeTopic: (id: string, d: UpdateKnowledgeTopicDTO) => Promise<KnowledgeTopic>
  deleteKnowledgeTopic: (id: string) => Promise<void>
  patchKnowledgeTopicMembers: (id: string, p: PatchKnowledgeTopicMembersDTO) => Promise<KnowledgeTopic>
  getKnowledgePageById: (id: string) => Promise<KnowledgePage | null>
  /**
   * F-7 临时真机诊断（2026-11-26）：记录一次「页面 id 查不到」的现场（索引/磁盘对照），
   * 追加到 userData/note-load-debug.log 并返回快照。只读，不改变装载行为；根因确认后删除。
   */
  logNoteLoadMiss: (input: {
    pageId: string
    tabTitle?: string
    staleListEntry?: { id: string; path: string; title: string } | null
  }) => Promise<NoteLoadMissDiag>
  createKnowledgePage: (d: CreateKnowledgePageDTO) => Promise<KnowledgePage>
  updateKnowledgePage: (id: string, d: UpdateKnowledgePageDTO) => Promise<KnowledgePage>
  deleteKnowledgePage: (id: string) => Promise<void>
  searchKnowledgePages: (q: string) => Promise<KnowledgePage[]>
  getKnowledgeBacklinks: (pageId: string) => Promise<KnowledgePage[]>
  getKnowledgeBacklinkContext: (pageId: string) => Promise<KnowledgeBacklinkItem[]>
  getKnowledgeSimilarPages: (pageId: string) => Promise<{ hits: SimilarPageHit[]; semantic?: { enabled: boolean; reason?: string } }>
  /** 语义索引状态（B2 感知模式弱提示：configured=false → 当前只走关键词路） */
  getSemanticStatus: () => Promise<{ configured: boolean; model: string; pages: number; chunks: number; generatedAt: string }>
  getKnowledgeManualLinks: (pageId: string) => Promise<KnowledgePage[]>
  addKnowledgeManualLink: (pageId: string, targetId: string) => Promise<{ ok: boolean }>
  removeKnowledgeManualLink: (a: string, b: string) => Promise<{ ok: boolean }>
  updateKnowledgeLinks: (pageId: string, linkedTitles: string[]) => Promise<void>
  getKnowledgeTags: () => Promise<KnowledgeTag[]>
  getKnowledgeGraph: () => Promise<GraphIndexData>
  getGraphViewConfig: () => Promise<GraphViewConfig>
  updateGraphViewConfig: (patch: Partial<GraphViewConfig>) => Promise<GraphViewConfig>
  createKnowledgeTag: (n: string, c?: string) => Promise<KnowledgeTag>
  deleteKnowledgeTag: (id: string) => Promise<void>
  toggleKnowledgeStar: (id: string) => Promise<KnowledgePage>
  getKnowledgeStarredPages: () => Promise<KnowledgePage[]>
  moveKnowledgePage: (id: string, direction: 'up' | 'down') => Promise<void>
  reorderKnowledgePage: (id: string, targetIndex: number) => Promise<void>
  moveKnowledgeCategory: (id: string, direction: 'up' | 'down') => Promise<void>
  duplicateKnowledgePage: (data: { pageId: string; targetCategoryId?: string | null }) => Promise<unknown>
  duplicateKnowledgeCategory: (data: { categoryId: string; targetParentId?: string | null }) => Promise<unknown>
  // import
  showImportOpenDialog: () => Promise<string[]>
  readImportFiles: (paths: string[]) => Promise<ImportFileResult[]>
  importPdf: (base64: string, fileName: string) => Promise<{ id?: string; title?: string; fileType?: string; error?: string }>
  importPdfFile: (filePath: string) => Promise<{ id?: string; title?: string; fileType?: string; error?: string }>
  importBinary: (base64: string, fileName: string, fileType: string) => Promise<{ id?: string; title?: string; fileType?: string; error?: string }>
  importBinaryFile: (filePath: string, fileType: string) => Promise<{ id?: string; title?: string; fileType?: string; error?: string }>
  showFolderDialog: () => Promise<string[] | null>
  importFolder: (folderPath: string, parentCategoryId: string | null) => Promise<{ error?: string; name?: string; fileCount?: number; folderCount?: number } | null>
  openExternal: (filePath: string) => Promise<void>
  getAppVersion: () => Promise<string>
  checkForUpdate: () => Promise<{ ok: boolean; hasUpdate: boolean; currentVersion: string; latestVersion: string; releaseUrl: string; notes: string; asset: { name: string; url: string; size: number } | null; message?: string }>
  downloadUpdate: (url: string, name: string, size?: number) => Promise<{ success: boolean; filePath?: string; message?: string; paused?: boolean; cancelled?: boolean; receivedBytes?: number; reason?: 'size-mismatch' | 'sha512-mismatch' | 'network' | 'stalled' | 'channel-all-failed' | 'cancelled' | 'unknown'; step?: 'download' | 'verify' | 'sha512'; metaMissing?: boolean }>
  installUpdate: (filePath: string) => Promise<{ success: boolean; message?: string }>
  updatePauseDownload: () => Promise<{ ok: boolean; message?: string }>
  updateCancelDownload: () => Promise<{ ok: boolean; removedPartial?: boolean; message?: string }>
  onUpdateDownloadProgress: (cb: (p: { percent: number; receivedBytes: number; totalBytes: number }) => void) => () => void
  onUpdateDownloadStage: (cb: (p: { stage: 'downloading' | 'verifying' | 'switching' }) => void) => () => void
  // 更新说明（VS Code 式 tab）
  getReleaseNotesState: () => Promise<ReleaseNotesState>
  markReleaseNotesShown: (version: string) => Promise<{ ok: boolean; error?: string }>
  getReleaseNote: (version: string) => Promise<{ note: ReleaseNote | null; highlights: ReleaseNoteHighlight[] }>
  listReleaseNotes: () => Promise<ReleaseNoteListEntry[]>
  pluginFetchRegistry: () => Promise<{ ok: boolean; plugins: PluginRegistryEntry[]; updatedAt?: string; message?: string }>
  pluginInstall: (url: string, grantedCapabilities?: string[]) => Promise<{ success: boolean; message?: string }>
  onPluginDownloadProgress: (cb: (p: { key: string; received: number; total: number; percent: number; host?: string }) => void) => () => void
  /** 插件集合变化（安装/卸载/启停/内置落位）——后台 code 宿主与插件页监听 */
  onPluginInstalledChanged: (cb: () => void) => () => void
  /** AI vault 写工具落盘后的外部变更通知（payload {relPath, mtimeMs}） */
  onWsExternalChange: (cb: (p: { relPath: string; mtimeMs?: number }) => void) => () => void
  /** v3.2.0 条目 ④：仓库目录发生文件系统变更（外部改动 / watcher 降级告知） */
  onWsFsChanged: (cb: (p: { relPaths: string[]; watcherError?: string }) => void) => () => void
  pluginInstallFromFile: (grantedCapabilities?: string[]) => Promise<{ success: boolean; message?: string }>
  pluginInstallBundledSample: (filename: string, grantedCapabilities?: string[]) => Promise<{ success: boolean; message?: string }>
  pluginListInstalled: () => Promise<PluginSummary[]>
  pluginSetEnabled: (id: string, enabled: boolean) => Promise<{ success: boolean; message?: string }>
  pluginUninstall: (id: string) => Promise<{ success: boolean; message?: string }>
  pluginGetContribution: (id: string, key: string) => Promise<{ ok: boolean; data?: unknown; message?: string }>
  pluginListViews: (slot?: string) => Promise<PluginViewContribution[]>
  pluginListDashboardWidgets: () => Promise<PluginDashboardWidget[]>
  pluginListPets: () => Promise<PluginPetInfo[]>
  pluginListMascots: () => Promise<PluginMascotInfo[]>
  pluginListCommands: () => Promise<PluginCommandInfo[]>
  pluginListRenderers: () => Promise<PluginRendererInfo[]>
  pluginGetSettingsSchema: (id: string) => Promise<{ schema: PluginSettingItem[] }>
  pluginGetSettingValues: (id: string) => Promise<{ values: Record<string, unknown> }>
  pluginSetSettingValue: (id: string, key: string, value: unknown) => Promise<{ ok: boolean; error?: string }>
  onPluginEvent: (cb: (p: { pluginId: string; event: string; payload: unknown; dropped?: number }) => void) => () => void
  pluginDataQuery: (pluginId: string, table: string, opts?: { where?: Array<{ column: string; op?: string; value: unknown }>; orderBy?: string; desc?: boolean; limit?: number }) => Promise<Record<string, unknown>[]>
  pluginDataInsert: (pluginId: string, table: string, row: Record<string, unknown>) => Promise<{ ok: boolean; id?: string; error?: string }>
  pluginDataUpdate: (pluginId: string, table: string, rowId: string | number, patch: Record<string, unknown>) => Promise<{ ok: boolean; error?: string }>
  pluginDataDelete: (pluginId: string, table: string, rowId: string | number) => Promise<{ ok: boolean; error?: string }>
  pluginListDeleteFxSkins: () => Promise<DeleteFxSkin[]>
  // v2 协议: Plugin Host Gateway（token 会话 + 主进程单点裁决）
  hostBridgeOpen: (pluginId: string) => Promise<{ ok: boolean; token?: string; hostVersion?: string; code?: string; message?: string }>
  hostBridgeClose: (token: string) => Promise<{ ok: boolean }>
  hostRpc: (msg: { token: string; id: string; method: string; params?: unknown }) => Promise<{ id?: string; ok: boolean; result?: unknown; code?: string; message?: string }>
  pluginSetGranted: (id: string, caps: string[]) => Promise<{ success: boolean; message?: string }>
  pluginAuditList: (id?: string) => Promise<PluginAuditEntry[]>
  pluginAuditClear: (id?: string) => Promise<{ success: boolean }>
  pluginAuditWrite: (id: string, action: string, detail?: unknown) => Promise<{ success: boolean }>
  pluginGetAllowedLevels: () => Promise<string[]>
  pluginSetAllowedLevels: (levels: string[]) => Promise<{ success: boolean; message?: string }>
  knowledgePackGetState: (pluginId: string) => Promise<{ ok: boolean; state?: 'not-imported' | 'imported' | 'update-available' | 'disabled'; version?: string; chapters?: number; totalPages?: number; newPages?: number; changedPages?: number; lastImportedAt?: string; spaceId?: string | null; notebookCount?: number; spaceName?: string; message?: string }>
  knowledgePackImport: (pluginId: string, overwriteModified: boolean, forceExternalIds?: string[]) => Promise<{ ok: boolean; created?: number; updated?: number; skipped?: number; conflicts?: { title: string; reason: string; externalId: string }[]; spaceId?: string | null; message?: string }>
  onKnowledgePackProgress: (cb: (p: { pluginId: string; current: number; total: number; title: string }) => void) => () => void
  getAttachmentsPath: () => Promise<string>
  showImportDataDialog: () => Promise<string[]>
  readImportFile: (filePath: string) => Promise<string | null>
  executeImport: (data: object) => Promise<{ success: boolean; imported: number; skipped: number; message: string }>
  importDb: (srcPath: string) => Promise<{ success: boolean; message: string }>
  previewUserFromDb: (filePath: string) => Promise<{ profile?: { username: string; avatar_path: string; password_hash: string }; stats?: { blogCount: number; scheduleCount: number; knowledgeCount: number }; error?: string }>
  // recycle bin
  getRecycleBinItems: () => Promise<RecycleBinItem[]>
  getRecycleBinCount: () => Promise<number>
  restoreRecycleBinItem: (id: string) => Promise<{ success: boolean; message?: string } | undefined>
  permanentlyDeleteRecycleBinItem: (id: string) => Promise<void>
  restoreRecycleBinPartial: (id: string, path: string) => Promise<void>
  trashRecycleBinItem: (id: string) => Promise<void>
  trashAllRecycleBin: () => Promise<void>
  trashRecycleBinPartial: (id: string, path: string) => Promise<void>
  emptyRecycleBin: () => Promise<void>
  purgeExpiredRecycleBinItems: () => Promise<void>
  // user
  getUserProfile: () => Promise<UserProfile | null>
  setUserUsername: (username: string) => Promise<{ success: boolean }>
  setUserPassword: (password: string) => Promise<{ success: boolean }>
  verifyUserPassword: (password: string) => Promise<boolean>
  verifyImportPassword: (password: string, storedHash: string) => Promise<boolean>
  hasUserPassword: () => Promise<boolean>
  changeUserPassword: (oldPassword: string, newPassword: string) => Promise<{ success: boolean; error?: string }>
  clearUserPassword: (password: string) => Promise<{ success: boolean; error?: string }>
  pickAvatarFile: () => Promise<string | null>
  saveAvatar: (sourcePath: string) => Promise<{ success: boolean; path: string }>
  getAvatarBase64: () => Promise<string | null>
  getUserStats: () => Promise<UserStats>
  getUserExportData: () => Promise<UserExportData | null>
  restoreUserFromImport: (data: UserImportData) => Promise<{ success: boolean }>
  showExportSaveDialog: (opts: { defaultName: string; filters: { name: string; extensions: string[] }[] }) => Promise<{ filePath: string | null }>
  writeExportTextFile: (filePath: string, content: string, encoding?: string) => Promise<ExportFileResult>
  /** 页面导出 PDF（2026-10-13）：把**当前窗口**打成 PDF 写到已授权路径（渲染层不碰字节） */
  writeExportPdf: (filePath: string) => Promise<{ ok: boolean; filePath?: string; size?: number; error?: string }>
  // toolbox
  getToolboxScripts: () => Promise<ToolboxScript[]>
  getToolboxScriptById: (id: string) => Promise<ToolboxScript | null>
  createToolboxScript: (d: CreateToolboxScriptDTO) => Promise<ToolboxScript>
  updateToolboxScript: (id: string, d: UpdateToolboxScriptDTO) => Promise<ToolboxScript>
  deleteToolboxScript: (id: string) => Promise<void>
  reorderToolboxScripts: (ids: string[]) => Promise<void>
  // password vault
  getPasswordEntries: () => Promise<PasswordEntry[]>
  getPasswordEntryById: (id: string) => Promise<PasswordEntry | null>
  createPasswordEntry: (d: CreatePasswordEntryDTO) => Promise<PasswordEntry>
  updatePasswordEntry: (id: string, d: UpdatePasswordEntryDTO) => Promise<PasswordEntry>
  deletePasswordEntry: (id: string) => Promise<void>
  // moments
  getMomentsPosts: () => Promise<MomentsPost[]>
  getMomentsPostById: (id: string) => Promise<MomentsPost | null>
  createMomentsPost: (d: CreateMomentsPostDTO) => Promise<MomentsPost>
  updateMomentsPost: (id: string, d: UpdateMomentsPostDTO) => Promise<MomentsPost>
  deleteMomentsPost: (id: string) => Promise<void>
  toggleMomentsPin: (id: string) => Promise<MomentsPost>
  getMomentsAlbums: () => Promise<MomentsAlbum[]>
  createMomentsAlbum: (name: string) => Promise<MomentsAlbum | null>
  renameMomentsAlbum: (id: string, name: string) => Promise<MomentsAlbum | null>
  deleteMomentsAlbum: (id: string) => Promise<void>
  setMomentsPostAlbum: (postId: string, albumId: string) => Promise<MomentsPost | null>
  setMomentsAlbumCover: (albumId: string, postId: string, index: number) => Promise<MomentsAlbum | null>
  // attachments
  uploadAttachments: (data: { ownerType?: string; ownerId?: string; files: { name?: string; mime?: string; dataUrl?: string; base64?: string; thumbDataUrl?: string }[] }) => Promise<AttachmentMeta[]>
  uploadAttachmentFromPath: (data: { ownerType?: string; ownerId?: string; filePath: string }) => Promise<AttachmentMeta | null>
  // device transfer (lanShare, toolbox)
  lanShareStart: (opts?: { port?: number; autoStopMinutes?: number }) => Promise<LanShareStatus>
  lanShareStop: () => Promise<{ ok: boolean }>
  lanShareStatus: () => Promise<LanShareStatus>
  lanShareLanAddresses: () => Promise<string[]>
  lanShareQr: (text: string) => Promise<string>
  lanShareListInbox: () => Promise<LanShareInboxFile[]>
  lanShareListOutbox: () => Promise<LanShareOutboxFile[]>
  lanShareRemoveInbox: (name: string) => Promise<{ ok: boolean }>
  lanShareRemoveOutbox: (name: string) => Promise<{ ok: boolean }>
  lanShareAddToOutbox: (data: { path: string }) => Promise<{ ok: boolean; name: string }>
  lanShareClearOutbox: () => Promise<{ ok: boolean }>
  // phone companion (手机伴侣, toolbox)
  companionStart: (opts?: { port?: number }) => Promise<CompanionStatus>
  companionStop: () => Promise<CompanionStatus>
  companionStatus: () => Promise<CompanionStatus>
  companionNewPairCode: () => Promise<CompanionStatus>
  companionQr: (text: string) => Promise<string>
  companionRevoke: (deviceId: string) => Promise<{ ok: boolean }>
  /** v1.5 配对确认框：允许配对（服务内发令牌并落库），返回最新状态 */
  companionApprovePair: (requestId: string) => Promise<{ ok: boolean; error?: string; status: CompanionStatus }>
  companionRejectPair: (requestId: string) => Promise<{ ok: boolean; error?: string; status: CompanionStatus }>
  /** 手机发起配对请求（主进程 companion:pairRequest 广播）——全局壳层弹 toast，面板不在前台也能看到 */
  onCompanionPairRequest: (cb: (view: CompanionPairRequestInfo) => void) => () => void
  // 编辑器工作区（Vault 仓库）：文件服务
  // D7：选中目录顶层无 .knowbase 时返回 notVault（待确认初始化），不静默建仓库
  workspaceOpenDir: () => Promise<VaultOpenResult | null>
  workspaceInitPendingVault: (accept: boolean) => Promise<{ ok: boolean; rootId?: string; name?: string; path?: string; error?: string }>
  workspaceCreateVault: (name: string, parentPath?: string) => Promise<({ rootId: string; name: string; path: string } & { error?: string }) | null>
  workspaceListDir: (rootId: string, relPath?: string) => Promise<{ entries?: WorkspaceEntry[]; softNames?: string[]; error?: string }>
  workspaceReadFile: (rootId: string, relPath: string) => Promise<WorkspaceReadResult & { error?: string }>
  workspaceReadImage: (rootId: string, relPath: string) => Promise<{ dataUrl?: string; error?: string }>
  workspacePickImages: (rootId: string) => Promise<{ ok: boolean; images?: VaultStagedImage[]; error?: string }>
  workspaceSaveImage: (rootId: string, payload: { fileName: string; dataBase64: string }) => Promise<{ ok: boolean; name?: string; relPath?: string; error?: string }>
  workspaceReadRange: (rootId: string, relPath: string, offset: number, length: number) => Promise<WorkspaceRangeResult & { error?: string }>
  workspaceReadRangeBytes: (rootId: string, relPath: string, offset: number, length: number) => Promise<WorkspaceRangeBytesResult & { error?: string }>
  // ===== PDF 阅读体验整包（v3.4.0 第 2 项）：进度/书签/封面缓存/导入 =====
  pdfReaderListBooks: () => Promise<{ ok: boolean; books?: BookListItem[]; error?: string }>
  pdfReaderGet: (rootId: string, relPath: string) => Promise<{ ok: boolean; state?: PdfBookState | null; error?: string }>
  pdfReaderPatch: (rootId: string, relPath: string, patch: PdfBookPatch, expectedUpdatedAt?: string) => Promise<{ ok: boolean; state?: PdfBookState; conflict?: boolean; error?: string }>
  pdfReaderCoverList: () => Promise<{ ok: boolean; covers?: Record<string, { mtimeMs: number; file: string }>; error?: string }>
  pdfReaderCoverGet: (rootId: string, relPath: string) => Promise<{ ok: boolean; dataUrl?: string | null; error?: string }>
  pdfReaderCoverSave: (rootId: string, relPath: string, dataUrl: string, expectedMtimeMs: number) => Promise<{ ok: boolean; error?: string }>
  // ===== 右侧查看器 · 网页页签（P4）：主进程 WebContentsView，网页只认 http/https =====
  webPaneCreate: (payload: { id: string; url: string }) => Promise<{ ok: boolean; error?: string }>
  webPaneSetUrl: (id: string, url: string) => Promise<{ ok: boolean; error?: string }>
  webPaneSetBounds: (id: string, bounds: WebPaneBounds) => Promise<{ ok: boolean }>
  webPaneSetVisible: (id: string, visible: boolean) => Promise<{ ok: boolean }>
  webPaneHideAll: () => Promise<{ ok: boolean }>
  webPaneBack: (id: string) => Promise<{ ok: boolean }>
  webPaneForward: (id: string) => Promise<{ ok: boolean }>
  webPaneReload: (id: string) => Promise<{ ok: boolean }>
  webPaneClose: (id: string) => Promise<{ ok: boolean }>
  webPaneState: (id: string) => Promise<WebPaneState | null>
  webPaneClearData: () => Promise<{ ok: boolean }>
  webPaneDisposeAll: () => Promise<{ ok: boolean }>
  onWebPaneChanged: (cb: (p: { id: string; state: WebPaneState }) => void) => () => void
  // ===== 阅读状态（书架升级全格式阅读器一期）：txt 进度 =====
  readerStateGet: (rootId: string, relPath: string) => Promise<{ ok: boolean; state?: ReaderBookState | null; error?: string }>
  readerStatePatch: (rootId: string, relPath: string, patch: ReaderStatePatch, expectedUpdatedAt?: string) => Promise<{ ok: boolean; state?: ReaderBookState; conflict?: boolean; error?: string }>
  // ===== 摘录（阅读器 · 摘录先行批次） =====
  excerptList: (rootId: string, relPath: string) => Promise<{ ok: boolean; excerpts?: ExcerptItem[]; error?: string }>
  excerptCreate: (rootId: string, relPath: string, payload: ExcerptCreatePayload) => Promise<{ ok: boolean; excerpt?: ExcerptItem; error?: string }>
  excerptPatch: (rootId: string, relPath: string, id: string, patch: ExcerptPatch, expectedUpdatedAt?: string) => Promise<{ ok: boolean; excerpt?: ExcerptItem; conflict?: boolean; error?: string }>
  excerptDelete: (rootId: string, relPath: string, id: string) => Promise<{ ok: boolean; error?: string }>
  /** 查某书的导出映射（右栏书卡头显示「已导出 · N 条」用） */
  excerptExportEntry: (rootId: string, relPath: string) => Promise<{ ok: boolean; entry?: ExcerptExportEntry | null; error?: string }>
  /** 导出为知识库「读书笔记」页（每本书一篇；重复导出覆盖重写同一篇，保留页面 id） */
  excerptExportNote: (rootId: string, relPath: string) => Promise<{ ok: boolean; pageId?: string; pagePath?: string; created?: boolean; count?: number; error?: string }>
  // ===== 书市（book market）=====
  /** 书源清单（**只报 hasCredential 布尔**，永不回传凭据本体） */
  bookMarketListSources: (rootId: string) => Promise<{ ok: boolean; sources?: BookSourceInfo[]; error?: string }>
  bookMarketUpsertSource: (rootId: string, patch: BookSourcePatch, id?: string) => Promise<{ ok: boolean; source?: BookSourceInfo; error?: string }>
  bookMarketRemoveSource: (rootId: string, id: string) => Promise<{ ok: boolean; error?: string }>
  bookMarketSetSourceEnabled: (rootId: string, id: string, enabled: boolean) => Promise<{ ok: boolean; source?: BookSourceInfo; error?: string }>
  /** 存凭据；`credential` 传 `null` = 清空（不必另开一个「清凭据」通道） */
  bookMarketSaveCredential: (rootId: string, id: string, credential: BookSourceCredentialInput | null) => Promise<{ ok: boolean; error?: string }>
  /** 单源连通性三态（会**真打一次请求** —— 只做前置判断会把「地址配了但服务器挂了」误报成已连通） */
  bookMarketProbeSource: (rootId: string, id: string, query?: string) => Promise<{ ok: boolean; state: BookSourceConnectivity; error?: string }>
  bookMarketSearch: (rootId: string, query: string, opts?: { sourceIds?: string[]; page?: number }) => Promise<BookMarketSearchResponse>
  /** 入队下载；`conflict` 缺省 = 先问用户（见 `BookDownloadStartResult`） */
  bookMarketDownload: (rootId: string, payload: BookDownloadRequest, conflict?: 'overwrite' | 'copy') => Promise<BookDownloadStartResult>
  bookMarketDownloadControl: (rootId: string, id: string, action: BookDownloadAction) => Promise<{ ok: boolean; error?: string }>
  bookMarketListQueue: (rootId: string) => Promise<{ ok: boolean; tasks?: BookDownloadTask[]; error?: string }>
  /** 封面只读（S4 拍板 ①）：书架显示书市下到的封面用。路径守卫在主进程
   *  （只认 `.books/.covers/` 下**单层**文件名），越权 / 缺失 / 超限一律 `dataUrl: null` */
  bookMarketCoverGet: (rootId: string, coverRel: string) => Promise<{ ok: boolean; dataUrl: string | null; error?: string }>
  /** 彻底删书（书架右键入口，2026-09-23）：书文件进系统回收站 + 清 meta/封面/进度/书签/摘录/导出映射。
   *  best-effort —— `errors` 非空表示有步骤失败（书文件通常已回收，残留 JSON 键不影响使用）。
   *  已导出成知识库页面的「读书笔记」**不删**。 */
  bookMarketDeleteBook: (rootId: string, relPath: string) => Promise<{ ok: boolean; errors: string[] }>
  /** 下载队列快照推送（载荷 = **整个队列**，直接整体替换，不做增量合并） */
  onBookMarketDownloadProgress: (cb: (p: { rootId: string; tasks: BookDownloadTask[] }) => void) => () => void
  /** AI 起草的书源草案推送（S5）：渲染层据此切到书市模块并预填「新建书源」表单。
   *  草案不落库（`builtin.booksource.draft` 只广播、不写盘），也不含凭据字段 */
  onBookMarketSourceDraft: (cb: (p: { draft: BookSourceDraft }) => void) => () => void
  workspaceWriteFile: (rootId: string, relPath: string, content: string, expectedMtimeMs?: number) => Promise<WorkspaceWriteResult>
  /** 页面数据读写（仓库内 html 的 `.knowbase/pagesdata/*.json`，docs/html-page-store.md） */
  pageStoreRead: (relPath: string) => Promise<PageStoreReadResult>
  pageStoreWrite: (relPath: string, data: unknown, expectedRev?: string) => Promise<PageStoreWriteResult>
  pageStoreList: () => Promise<{ ok: boolean; dir?: string; files?: PageStoreEntry[]; error?: string }>
  workspaceCreateFile: (rootId: string, relPath: string, content?: string) => Promise<{ ok: boolean; error?: string; relPath?: string; renamed?: boolean }>
  /** 创建副本：按字节复制仓库内文件（文本/二进制通吃）；重名主进程自动加后缀 */
  workspaceCopyFile: (rootId: string, srcRel: string, dstRel: string) => Promise<{ ok: boolean; error?: string; relPath?: string; renamed?: boolean }>
  /** 复制仓库内文件/目录到系统 + 应用内文件剪贴板（B-51）；渲染层只传相对路径 */
  workspaceCopyPathsToClipboard: (rootId: string, relPaths: string[]) => Promise<{ ok: boolean; error?: string; count?: number }>
  workspaceMkdir: (rootId: string, relPath: string) => Promise<{ ok: boolean; error?: string; relPath?: string; renamed?: boolean }>
  /** 粘贴系统剪贴板里的外部文件/目录到 relDir；srcPaths 由主进程 clipboard:readFilePaths 读取（见 WorkspacePasteResult） */
  workspacePasteExternal: (rootId: string, relDir: string, srcPaths: string[]) => Promise<WorkspacePasteResult>
  workspaceRename: (rootId: string, oldRel: string, newRel: string) => Promise<{ ok: boolean; error?: string }>
  workspaceTrash: (rootId: string, relPath: string) => Promise<{ ok: boolean; error?: string }>
  /** 用系统默认程序打开仓库内文件 / 在资源管理器中定位它（reveal=true）。
   *  ★ 走 rootId + relPath（主进程 requireInside 解析），绝不接受裸绝对路径——
   *  通用的 app:openExternal 只放行 userData 目录内路径，仓库文件会被它拦掉。 */
  workspaceOpenInSystem: (rootId: string, relPath: string, reveal?: boolean) => Promise<{ ok: boolean; error?: string }>
  workspaceStat: (rootId: string, relPath: string) => Promise<{ size: number; mtime: number; isDir: boolean } & { error?: string }>
  workspaceGetRecent: () => Promise<WorkspaceRecent[]>
  workspaceOpenById: (rootId: string) => Promise<{ rootId: string; name: string; path: string } & { error?: string }>
  workspaceGetCurrent: () => Promise<{ rootId: string; name: string; path: string } | null>
  // 在系统文件管理器中打开当前仓库文件夹（标题栏仓库菜单入口）
  workspaceRevealVault: () => Promise<{ ok: boolean; error?: string }>
  // 设置 → 新手引导：把《欢迎》导览页（HTML）导入仓库根并收录进知识库
  // （force=false 且已存在同名文件时返回 exists=true 而不写盘，由渲染层确认后带 force 重来）
  workspaceImportWelcomeDoc: (force?: boolean) => Promise<{ ok: boolean; created?: boolean; exists?: boolean; hasLegacyMd?: boolean; relPath?: string; error?: string }>
  // P8（D8）：重命名当前仓库展示名（roots/登记表/meta.json/最近列表同步，不动磁盘目录名）
  workspaceRenameVault: (name: string) => Promise<{ ok?: boolean; name?: string; error?: string }>
  workspaceForget: (rootId: string) => Promise<{ ok: boolean; error?: string }>
  workspaceDeleteVault: (rootId: string) => Promise<{ ok?: boolean; deletedCurrent?: boolean; error?: string }>
  workspaceClearCurrentVault: () => Promise<{ ok: boolean; cleared?: string | null }>
  /** v3.2.0 条目 ④ 保底：手动刷新（口径 b 全量：知识索引/图谱失效 + 归档清单 prune） */
  workspaceRefreshVault: () => Promise<{ ok: boolean; pruned?: number; error?: string }>
  // P6 整仓归档（zip 全量导出/导入；冲突逐条决策：覆盖/跳过/重命名）
  vaultArchiveExport: () => Promise<{ ok?: boolean; canceled?: boolean; path?: string; files?: number; bytes?: number; error?: string }>
  vaultArchiveImportStart: () => Promise<VaultArchiveImportResult>
  vaultArchiveImportDecide: (decisions: VaultArchiveDecision[]) => Promise<{ ok?: boolean; written?: number; skipped?: number; renamed?: number; registered?: string; canceled?: boolean; error?: string }>
  vaultArchiveImportCancel: () => Promise<{ ok: boolean }>
  // Web 剪藏（工具箱「网页剪藏」面板）
  clipperStatus: () => Promise<{
    running: boolean
    port: number
    portDrifted: boolean
    error: string
    token: string
    tokenHint: string
    vault: { name: string; saveDir: string } | null
    extensionDir: string
    clips: { available: boolean; dir: string; items: Array<{ name: string; size: number; mtimeMs: number }> }
  }>
  clipperResetToken: () => Promise<{ ok: boolean; token: string }>
  clipperOpenFolder: () => Promise<{ ok: boolean; error?: string }>
  clipperSelfPing: () => Promise<{ ok: boolean; status?: number; vault?: string | null; error?: string }>
  clipperCheckToken: (candidate: string) => Promise<{ ok: boolean }>
  // ===== 终端模块（terminal-module-design）：preload 同名契约 =====
  termCreate: (opts: { cols?: number; rows?: number; shellPref?: string }) => Promise<TerminalCreateResult>
  termAttach: (id: string) => Promise<{ backlog: string } | null>
  termWrite: (id: string, data: string) => void
  termResize: (id: string, cols: number, rows: number) => void
  termKill: (id: string) => Promise<{ ok: boolean }>
  termList: () => Promise<{ sessions: TerminalSessionInfo[] }>
  termDefaultShell: () => Promise<{ file: string; label: string }>
  termAiRecords: () => Promise<{ records: TerminalAiRecord[] }>
  termAiRespond: (reqId: string, approved: boolean) => Promise<{ ok: boolean }>
  onTermData: (cb: (p: { id: string; data: string }) => void) => () => void
  onTermExit: (cb: (p: { id: string; exitCode: number | null }) => void) => () => void
  onTermAiRecord: (cb: (p: { record: TerminalAiRecord }) => void) => () => void
  getAttachmentsByOwner: (ownerType: string, ownerId: string) => Promise<AttachmentMeta[]>
  deleteAttachment: (id: string) => Promise<void>
  getAttachmentPath: (id: string) => Promise<string | null>
  resolveAttachmentRel: (rel: string) => Promise<string | null>
  readAttachmentBase64: (id: string) => Promise<string | null>
  readAttachmentBase64ByFileName: (fileName: string) => Promise<string | null>
  cleanupOrphanAttachments: () => Promise<{ removed: number }>
  importBackupPackage: (srcPath: string) => Promise<{ success: boolean; imported: number; skipped: number; attachments: number; message: string }>
  vaultBackupExportToZip: (zipPath: string) => Promise<{ ok: boolean; fileCount: number; zipPath: string }>
  vaultBackupPickArchive: () => Promise<string | null>
  vaultBackupRestoreArchive: (archivePath: string) => Promise<{ ok: boolean; target?: string; written?: number; message?: string }>
  // checkin
  habitGetAll: () => Promise<{ habits: Habit[]; records: HabitRecord[] }>
  /** 分享卡片：数字 + 二维码一次取全（主进程聚合，见 ShareCardData） */
  shareCardGet: () => Promise<ShareCardData>
  /** 分享卡片另存 PNG（主进程弹保存对话框 → 落盘 → 定位文件） */
  shareCardSavePng: (data: Uint8Array, defaultName: string) => Promise<{ ok: boolean; path?: string; cancelled?: boolean; error?: string }>
  /** 看板快照：主进程一次聚合全部卡片数据（见 DashboardSnapshot） */
  dashboardGetSnapshot: () => Promise<DashboardSnapshot>
  /** 月历翻月：任意一个月的每日计数（'YYYY-MM'） */
  dashboardGetMonth: (month: string) => Promise<DashboardMonthCounts>
  createHabit: (d: CreateHabitDTO) => Promise<Habit>
  updateHabit: (id: string, d: UpdateHabitDTO) => Promise<Habit>
  deleteHabit: (id: string) => Promise<void>
  toggleHabitCheck: (habitId: string, date: string) => Promise<{ checked: boolean }>
  reorderHabits: (orderedIds: string[]) => Promise<void>
  // bookmark nav
  bookmarkGetAll: () => Promise<{ categories: BookmarkCategory[]; bookmarks: BookmarkItem[] }>
  // pet（桌宠）
  petGet: () => Promise<PetSnapshot>
  petFeed: () => Promise<PetSnapshot>
  petPetTouch: () => Promise<PetSnapshot>
  petRename: (name: string) => Promise<PetSnapshot>
  petReset: (species: PetSpecies) => Promise<PetSnapshot>
  petSwitchSpecies: (species: PetSpecies) => Promise<PetSnapshot>
  // 背单词（vocab，v3.17.0）
  vocabGetDay: (date: string) => Promise<VocabDayRecord | null>
  vocabRecordSession: (input: VocabSessionInput) => Promise<VocabDayRecord>
  vocabReviewWords: (opts?: VocabReviewOptions) => Promise<VocabReviewResult>
  // 记账（accounting）
  accountingGetAll: () => Promise<{ transactions: AccountingTransaction[]; categories: AccountingCategory[]; accounts: AccountingAccount[]; recurring: AccountingRecurring[] }>
  accountingParseJson: (text: string) => Promise<AccountingParseOutcome>
  accountingImportJson: (text: string) => Promise<AccountingImportOutcome>
  accountingCreate: (input: CreateAccountingInput) => Promise<AccountingTransaction>
  accountingUpdate: (id: string, patch: Partial<AccountingTransaction>) => Promise<AccountingTransaction | null>
  accountingRecurringCreate: (input: CreateAccountingRecurringInput) => Promise<AccountingRecurring>
  accountingRecurringUpdate: (id: string, patch: Partial<AccountingRecurring>) => Promise<AccountingRecurring | null>
  accountingRecurringDelete: (id: string) => Promise<boolean>
  accountingRecurringPost: (id: string) => Promise<{ ok: boolean; error?: string; due?: string }>
  accountingRecurringSettle: () => Promise<AccountingRecurringSettleResult>
  accountingDelete: (id: string) => Promise<boolean>
  accountingSetAccountBalance: (id: string, initialBalance: number) => Promise<AccountingAccount | null>
  accountingCreateAccount: (name: string, initialBalance: number) => Promise<AccountingAccount>
  createBookmarkCategory: (d: { name: string; color?: string }) => Promise<BookmarkCategory>
  updateBookmarkCategory: (id: string, d: { name?: string; color?: string }) => Promise<BookmarkCategory | null>
  deleteBookmarkCategory: (id: string) => Promise<void>
  reorderBookmarkCategories: (orderedIds: string[]) => Promise<void>
  createBookmarkItem: (d: { title: string; url: string; description?: string; categoryId?: string }) => Promise<BookmarkItem>
  updateBookmarkItem: (id: string, d: { title?: string; url?: string; description?: string; categoryId?: string | null }) => Promise<BookmarkItem | null>
  deleteBookmarkItem: (id: string) => Promise<void>
  openBookmarkUrl: (url: string) => Promise<void>
  pickBookmarkImportFile: () => Promise<string | null>
  // remote supervise
  superviseGetConfig: () => Promise<SuperviseConfig>
  superviseSaveConfig: (partial: Partial<SuperviseConfig>) => Promise<SuperviseConfig>
  superviseTest: () => Promise<{ ok: boolean; error?: string }>
  superviseGetHistory: (limit?: number) => Promise<SuperviseLog[]>
  superviseRetry: (id: number) => Promise<SuperviseLog | null>
  superviseRetryAllFailed: () => Promise<{ total: number; ok: number }>
  superviseSendDailyNow: () => Promise<{ ok: boolean; skipped?: string; error?: string }>
  superviseClearHistory: () => Promise<void>
  // period summary (weekly / monthly)
  createPomodoroSession: (input: CreatePomodoroSessionInput | number) => Promise<PomodoroSession | null>
  updatePomodoroSession: (id: string, patch: UpdatePomodoroSessionPatch) => Promise<PomodoroSession | null>
  listPomodoroSessions: () => Promise<PomodoroSession[]>
  getBlogPeriodStats: (start: string, end: string) => Promise<{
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
  }>
  // 层级总结文件（周 / 月 / 年）—— .knowbase/blog/summaries/
  listSummaries: () => Promise<SummaryRecord[]>
  getSummaryById: (id: string) => Promise<SummaryRecord | null>
  ensureSummary: (kind: SummaryKind, start: string, end: string) => Promise<SummaryRecord>
  saveSummary: (id: string, contentMd: string) => Promise<SummaryRecord>
  // blog templates
  listBlogTemplates: () => Promise<BlogTemplate[]>
  createBlogTemplate: (d: { name: string; contentMd?: string }) => Promise<BlogTemplate | null>
  updateBlogTemplate: (id: string, d: { name?: string; contentMd?: string }) => Promise<BlogTemplate | null>
  deleteBlogTemplate: (id: string) => Promise<void>
  // quiz records (收藏 + 错题本)
  quizRecordGetByPage: (pageId: string) => Promise<QuizRecordDto[]>
  quizRecordReport: (pageId: string, quizNo: number, correct: boolean, meta: { pageTitle?: string; snapshot?: QuizSnapshotDto; picked?: string }) => Promise<QuizRecordDto | null>
  quizRecordSaveDraft: (pageId: string, quizNo: number, patch: { picked?: string | null; text?: string; revealed?: boolean; assessedText?: string | null }, meta: { pageTitle?: string; snapshot?: QuizSnapshotDto }) => Promise<QuizRecordDto>
  quizRecordMigratePageId: (oldPageId: string, newPageId: string) => Promise<{ moved: number; merged: number }>
  quizRecordToggleFavorite: (pageId: string, quizNo: number, meta: { pageTitle?: string; snapshot?: QuizSnapshotDto }) => Promise<QuizRecordDto>
  quizRecordList: (opts?: { kind?: 'favorite' | 'wrong' | 'all'; sourceSpace?: string; collectionId?: string }) => Promise<QuizRecordDto[]>
  quizRecordRemove: (pageId: string, quizNo: number) => Promise<void>
  quizRecordSetCollections: (recordId: string, collectionIds: string[]) => Promise<void>
  quizRecordSetNote: (recordId: string, note: string) => Promise<void>
  quizRecordSetTags: (recordId: string, tagIds: string[]) => Promise<void>
  quizRecordAddTags: (recordIds: string[], tagIds: string[]) => Promise<void>
  quizRecordStats: (opts?: { sourceSpace?: string }) => Promise<QuizStatsDto>
  quizTagList: () => Promise<QuizTagDto[]>
  quizTagCreate: (name: string, kind?: string) => Promise<QuizTagDto>
  quizTagDelete: (tagId: string) => Promise<void>
  quizCollectionList: () => Promise<QuizCollectionDto[]>
  quizCollectionCreate: (name: string) => Promise<QuizCollectionDto>
  quizCollectionRename: (id: string, name: string) => Promise<QuizCollectionDto>
  quizCollectionDelete: (id: string) => Promise<void>
  // quiz plugin data（JSON 通道）
  quizDataStats: (opts?: { sourceSpace?: string }) => Promise<QuizDataStats>
  quizDataExport: (opts?: { sourceSpace?: string }) => Promise<{ ok: boolean; path?: string; count?: number; error?: string }>
  quizDataClearMastered: (opts?: { sourceSpace?: string }) => Promise<{ ok: boolean; removed: number; error?: string }>
  quizDataClearAll: (opts?: { sourceSpace?: string }) => Promise<{ ok: boolean; removed: number; error?: string }>
  // fill popup
  isFillPopup: boolean
  isDayPanel: boolean
  // 日程与打卡侧边栏（内嵌 + 可脱离独立漂浮窗口）
  dayPanelPopout: () => Promise<boolean>
  dayPanelDockBack: () => Promise<boolean>
  dayPanelToggle: () => Promise<boolean>
  /** 渲染层报告 document 所需尺寸（用于独立窗口高度自适应） */
  dayPanelReportContentSize: (width: number, height: number) => void
  onDayPanelStateChanged: (cb: (s: { detached: boolean }) => void) => () => void
  onDayPanelToggleVisibility: (cb: () => void) => () => void
  dayPanelOpenInMain: (tab: string, tool?: string) => void
  onMainCommand: (cb: (payload: { type: string; tab?: string; tool?: string; detail?: unknown }) => void) => () => void
  // ===== 独立设置窗口（v3.67.0）=====
  /** 当前窗口是否设置窗口（preload 从 additionalArguments 读取；主窗口 false） */
  isSettingsWindow: boolean
  /** 打开（或聚焦）独立设置窗口；detail 为空 = 停在当前页 */
  openSettingsWindow: (detail?: SettingsOpenDetail) => Promise<boolean>
  /** 主窗口 / 其它入口要求设置窗口导航到某页（detail 为空 = 仅聚焦） */
  onSettingsNavigate: (cb: (detail: SettingsOpenDetail) => void) => () => void
  /** 设置写入成功后的跨窗口 key/value 广播（主进程 settings:changed） */
  onSettingsChanged: (cb: (p: SettingsChangedPayload) => void) => () => void
  /** 设置窗口 → 主窗口的跨模块动作（更新说明 / 新手引导 / 打开某 Tab） */
  sendMainCommand: (payload: SettingsWindowCommand) => void
  /** 主窗口全屏弹窗遮罩开合上报 → dock 小窗跟随压暗（主窗渲染层发起，见 lib/mainDimSync.ts） */
  mainModalDimNotify: (dim: boolean) => void
  onMainModalDim: (cb: (dim: boolean) => void) => () => void
  dataNotify: (payload: { scope: string }) => void
  onDataChanged: (cb: (payload: { scope: string }) => void) => () => void
  fillPopupTheme: string
  fillPopupGetEntries: () => Promise<PasswordEntry[]>
  fillPopupCopy: (field: string, value: string) => Promise<void>
  fillPopupHide: () => Promise<void>
  /** 悬浮小密码本内直接新增条目（返回带明文密码的新条目） */
  fillPopupCreateEntry: (data: { title?: string; url?: string; username?: string; account?: string; password?: string; notes?: string }) => Promise<PasswordEntry>
  /** 切换小密码本置顶（同时由渲染层写入 settings.fillPopupAlwaysOnTop 持久化） */
  fillPopupSetAlwaysOnTop: (on: boolean) => Promise<boolean>
  onFillPopupRefresh: (cb: () => void) => () => void
  // AI tools (ToolRegistry)
  aiToolsList: () => Promise<AiToolsListResult>
  aiToolsInvoke: (name: string, args?: unknown) => Promise<AiToolInvokeResult>
  aiToolsGetUsage: () => Promise<AiToolUsage>
  aiToolsGetRecentAudit: (limit?: number) => Promise<AuditEntryInfo[]>
  // 工作区信任 + AI 文件策略（P0-A/B）
  aiTrustGet: () => Promise<AiWorkspaceTrustState>
  aiTrustSet: (patch: Partial<AiWorkspaceTrust>) => Promise<AiWorkspaceTrustState>
  aiTrustRevoke: () => Promise<AiWorkspaceTrustState>
  aiPolicyGet: () => Promise<AiPolicyState>
  aiPolicySet: (patch: AiPolicyOverride | null) => Promise<AiPolicyState>
  aiPermissionGet: () => Promise<AiPermissionState>
  // MCP servers
  mcpListServers: () => Promise<McpServerInfo[]>
  mcpAddServer: (draft: McpServerDraft) => Promise<McpServerInfo>
  mcpUpdateServer: (id: string, patch: Partial<McpServerDraft>) => Promise<McpServerInfo | null>
  mcpRemoveServer: (id: string) => Promise<boolean>
  mcpToggleServer: (id: string, enabled: boolean) => Promise<{ ok: boolean; error?: string } & Partial<McpServerInfo>>
  mcpListTools: (id: string) => Promise<{ tools: McpToolPreview[] }>
  mcpRefreshTools: (id: string) => Promise<{ ok: boolean; error?: string; tools: McpToolPreview[] }>
  mcpTestConnection: (draft: McpServerDraft) => Promise<McpTestResult>
  // Skills
  aiToolsListSkills: () => Promise<{ skills: SkillInfo[] }>
  aiToolsCopySkillPrompt: (pluginId: string, skillId: string) => Promise<boolean>
  aiToolsInstallSkill: (data: Uint8Array, fileName?: string) => Promise<SkillInstallResult>
  aiToolsInstallSkillFromFile: () => Promise<SkillInstallResult>
  /** 选中一个 Skill 文件夹安装（2026-10-13：替代原先那个收不到事件的拖拽区） */
  aiToolsInstallSkillFromFolder: () => Promise<SkillInstallResult>
  aiToolsUninstallSkill: (id: string) => Promise<SkillInstallResult>
  aiToolsToggleSkill: (registryName: string, enabled: boolean) => Promise<SkillInstallResult & { disabled?: boolean }>
  // Model gateway + agent
  llmListProviders: () => Promise<{ providers: LlmProviderInfo[]; defaultChatModel: string }>
  llmSaveProvider: (draft: LlmProviderDraft) => Promise<{ ok: boolean; id?: string; error?: string }>
  llmRemoveProvider: (id: string) => Promise<{ ok: boolean }>
  llmToggleProvider: (id: string, enabled: boolean) => Promise<{ ok: boolean }>
  llmTestConnection: (draft: { type: LlmProviderType; baseUrl: string; apiKey?: string; id?: string; headers?: Record<string, string>; accountId?: string }) => Promise<LlmTestResultInfo>
  // 账号（端点内部的第二层，2026-10-13）：同一端点换一把 Key，地址/协议/请求头/模型清单全复用
  llmAddAccount: (payload: { providerId: string; name?: string; apiKey?: string }) => Promise<{ ok: boolean; id?: string; accounts?: LlmAccountInfo[]; activeAccountId?: string; error?: string }>
  llmSetActiveAccount: (providerId: string, accountId: string) => Promise<{ ok: boolean; activeAccountId?: string; error?: string }>
  llmUpdateAccount: (payload: { providerId: string; accountId: string; name?: string; apiKey?: string; enabled?: boolean }) => Promise<{ ok: boolean; accounts?: LlmAccountInfo[]; error?: string }>
  llmRemoveAccount: (providerId: string, accountId: string) => Promise<{ ok: boolean; accounts?: LlmAccountInfo[]; activeAccountId?: string; error?: string }>
  llmTestAccount: (providerId: string, accountId: string) => Promise<{ ok: boolean; latencyMs: number; models?: string[]; error?: string }>
  llmVisionModels: () => Promise<{ models: LlmVisionModelInfo[] }>
  // 模型条目（P3）：配置侧独立于请求链路；不含 Key
  llmCatalogList: () => Promise<LlmCatalogSnapshot>
  llmCatalogMigrate: (recentSpecs?: string[]) => Promise<{ created: number; total: number }>
  llmCatalogSave: (input: LlmCatalogSaveInput) => Promise<{ ok: boolean; entry?: LlmModelEntry; error?: string }>
  llmCatalogRemove: (id: string) => Promise<{ ok: boolean; refs?: Array<{ entryId: string; where: string }>; error?: string }>
  llmCatalogAdoptRefs: (from: string, to: string) => Promise<{ ok: boolean; changed: number; error?: string }>
  llmCatalogTest: (id: string) => Promise<{ ok: boolean; latencyMs?: number; error?: string }>
  llmCatalogSetDefault: (id: string | null) => Promise<{ ok: boolean }>
  llmCatalogSetWorkspace: (wsId: string, patch: { modelEntryId?: string | null; curatedEntryIds?: string[] | null }) => Promise<{ ok: boolean }>
  /** P2 多模态：当前模型（空 = 全局默认）是否可用于图片输入 */
  llmVisionChatCapable: (spec?: string) => Promise<boolean>
  llmRefreshModels: (id: string) => Promise<{ ok: boolean; models: string[]; error?: string }>
  llmSetModelFamily: (id: string, model: string, family: LlmModelFamily | '') => Promise<{ ok: boolean; modelFamilies?: Record<string, LlmModelFamily>; error?: string }>
  llmAddModel: (id: string, model: string) => Promise<{ ok: boolean; models: string[]; error?: string }>
  llmSetDefaultModel: (value: string) => Promise<{ ok: boolean }>
  llmTestModel: (providerId: string, model: string) => Promise<LlmModelTestResultInfo>
  llmGetUsage: () => Promise<LlmUsageInfo>
  // 划词翻译 / 离线词典
  dictLookup: (word: string) => Promise<DictLookupResult>
  dictStatus: () => Promise<DictStatus>
  translateInvoke: (req: TranslateInvokeRequest) => Promise<TranslateInvokeResult>
  // 番茄钟状态跨窗口同步（主进程权威快照，所有 BrowserWindow 共享）
  pomodoroUpdateState: (snapshot: { visible: boolean; display: string; running: boolean; phase: string; done: boolean; expanded: boolean; progress: number }) => void
  pomodoroGetState: () => Promise<{ visible: boolean; display: string; running: boolean; phase: string; done: boolean; expanded: boolean; progress: number }>
  onPomodoroState: (cb: (snapshot: { visible: boolean; display: string; running: boolean; phase: string; done: boolean; expanded: boolean; progress: number }) => void) => () => void
  // PDF 工具箱
  pdfMerge: (files: Array<{ name: string; data: Uint8Array }>) => Promise<PdfOpResult>
  pdfOrganize: (payload: { data: Uint8Array; pages: number[]; rotations?: Record<string, number> }) => Promise<PdfOpResult>
  pdfExport: (payload: { data: Uint8Array; defaultName: string; kind?: 'pdf' | 'txt' }) => Promise<PdfExportResult>
  /** 界面逐页阅读：当前仓库内 .pptx → [{n,text}] */
  docsPptxPages: (relPath: string) => Promise<{ ok: boolean; pages?: Array<{ n: number; text: string }>; total?: number; error?: string }>
  agentChat: (req: { sessionId: string; message: string; context?: AgentContextInfo; chatId?: string; source?: string; modelId?: string; effort?: 'off' | 'low' | 'medium' | 'high'; skillName?: string; images?: AgentImageInput[]; teachMode?: TutorTurnMode; reading?: TutorReadingContext }) => Promise<AgentChatResult>
  agentRegenerate: (req: { sessionId: string; context?: AgentContextInfo; chatId?: string; effort?: 'off' | 'low' | 'medium' | 'high' }) => Promise<AgentChatResult>
  /** A 方案：从断点续跑（中断卡上的「继续」）；不追加用户消息，现场由主进程一次性 claim */
  agentResume: (req: { sessionId: string; context?: AgentContextInfo; chatId?: string; source?: string; modelId?: string; effort?: 'off' | 'low' | 'medium' | 'high' }) => Promise<AgentChatResult>
  agentStartScene: (req: { sessionId: string; context?: AgentContextInfo; chatId?: string; source?: string; modelId?: string }) => Promise<AgentChatResult>
  agentEditMessage: (req: { sessionId: string; messageId: string; message: string; context?: AgentContextInfo; chatId?: string; effort?: 'off' | 'low' | 'medium' | 'high' }) => Promise<AgentChatResult>
  agentDeleteMessage: (sessionId: string, messageId: string) => Promise<boolean>
  /** 会话压缩（/compress 指令 + 自动预检共用）：折叠检查点后旧轮为纪要并推进检查点 */
  agentCompressSession: (req: { sessionId: string; modelId?: string; providerId?: string; effort?: string }) => Promise<AgentCompressResult>
  agentAbort: (chatId: string) => Promise<boolean>
  /** N-3 多对话并行：按会话停止（该会话的全部在跑调用一并中止） */
  agentAbortSession: (sessionId: string) => Promise<boolean>
  /** B4 编辑器内联建议：手动触发一次续写建议（独立于对话历史） */
  aiInlineSuggestRun: (req: { requestId: string; text: string; offset: number; relPath?: string; modelId?: string; providerId?: string; effort?: string }) => Promise<{ ok: boolean; text?: string; aborted?: boolean; error?: string }>
  /** B4 取消在途建议请求 */
  aiInlineSuggestCancel: (requestId: string) => Promise<{ ok: boolean }>
  /** AgentRunner 实时过程步骤（llm/tool 每步完成即推送，payload {chatId, sessionId, step}） */
  onAgentStep: (cb: (p: { chatId: string; sessionId: string; step: AgentTraceStep }) => void) => () => void
  /** AgentRunner 流式增量（思考链 / 正文 / 工具进行中；主进程已合批，payload {chatId, sessionId, event}） */
  onAgentStream: (cb: (p: { chatId: string; sessionId: string; event: AgentStreamEvent }) => void) => () => void
  /** N-3 多对话并行：助手会话运行态（全窗口广播；running = 在跑会话 id 集快照，ended = 单次运行结果） */
  onAssistantRunState: (cb: (p: AgentRunStateEvent) => void) => () => void
  agentSessions: () => Promise<AgentSessionInfo[]>
  agentNewSession: (title?: string, source?: AgentSessionSource) => Promise<AgentSessionInfo>
  agentMessages: (sessionId: string) => Promise<AgentStoredMessage[]>
  /** 存量会话认领的一次性告知（会话随仓库走）：取走即删，无则 null */
  agentTakeAdoptNotice: () => Promise<{ sessions: number; messages: number; vaultName: string; at: string } | null>
  // ===== AI 用量 / 会话文件改动（v3.4.0 批次5，右栏 token 面板只读）=====
  agentUsageGet: () => Promise<{ days: Record<string, AiUsageDay> }>
  agentUsageModels: () => Promise<Record<string, AiUsageModelBucket>>
  /** 账户级远程额度（v3.9.0 用量模块）；不传 accountIds = 每个供应商只查激活账户 */
  llmGetQuota: (opts?: { providerId?: string; accountIds?: string[]; force?: boolean }) => Promise<ProviderQuotaView[]>
  /** 用量看板聚合（v3.9.0 用量模块）；时间窗 30/90/365 天或全时段 */
  usageDashboard: (win: UsageWindow) => Promise<UsageDashboardView>
  agentSessionChanges: (sessionId?: string) => Promise<SessionFileChange[]>
  // ===== AI助手变更方案（v3.9.0）=====
  aiAssistantPlanGet: (sessionId: string) => Promise<AiChangePlan | null>
  aiAssistantPlanApply: (sessionId: string, acceptedIds: string[]) => Promise<{
    applied: number
    opIds: string[]
    failures: Array<{ id: string; tool?: string; summary?: string; error: string }>
  }>
  aiAssistantPlanReject: (sessionId: string) => Promise<boolean>
  aiAssistantTaskRollback: (sessionId: string) => Promise<{ reverted: number; skipped?: number; failed?: number; errors?: string[] }>
  /** P1-1：撤销本次运行（直接执行模式的文件改动，逆序还原；冲突项跳过） */
  aiJournalUndo: (runId: string) => Promise<AgentRunUndoResult>
  aiAssistantTasks: () => Promise<AiTaskSummary[]>
  aiAssistantScopeSuggest: (query: string, limit?: number) => Promise<AiScopeSuggestion[]>
  agentRenameSession: (id: string, title: string) => Promise<boolean>
  agentSetSessionScope: (id: string, scope: string[], scopeAll?: boolean) => Promise<{ ok: boolean; error?: string }>
  agentSetSessionPrefs: (id: string, patch: { writeMode?: 'direct' | 'confirm' | 'plan'; modelId?: string; effort?: 'off' | 'low' | 'medium' | 'high' }) => Promise<{ ok: boolean; error?: string }>
  agentSetSessionInstructions: (id: string, instructions: string) => Promise<{ ok: boolean; error?: string }>
  agentDeleteSession: (id: string) => Promise<boolean>
  agentSetSessionPinned: (id: string, pinned: boolean) => Promise<boolean>
  // ===== v3.1.2 条目11：支线旁问（createSideLane 只装上下文、不调 LLM）=====
  agentCreateSideLane: {
    /** 新形态：父会话 + 分叉消息（null/空 = 整段对话），可选作用域与标题 */
    (parentSessionId: string, branchFromMessageId?: string | null, sideScope?: 'conversation' | 'anchor' | 'selection', title?: string): Promise<AgentSideLaneCreateResult>
    /** 旧形态（存量调用点，行为不变） */
    (payload: { parentSessionId: string; anchorMessageId: string; contextTurns?: number }): Promise<AgentSideLaneCreateResult>
  }
  /** 列某主线下的支线（含已升格）；带派生字段（unread/laneStatus/excerpt） */
  agentListSideLanes: (parentSessionId: string) => Promise<AgentSideLaneInfo[]>
  /** 跨对话旁问列表：只取 lane='side' && source='aiTeaching'，updatedAt 倒序，带 parentTitle */
  agentListAllSideLanes: () => Promise<AgentSideLaneInfo[]>
  /** 升格支线为正式会话（单向） */
  agentPromoteSideLane: (laneSessionId: string) => Promise<boolean>
  /** 打开支线详情即已读（写 lane_seen_at） */
  agentMarkSideLaneRead: (laneId: string) => Promise<boolean>
  // ===== AI教学 P1：会话 ⇄ 文件夹绑定（docs/ai-teaching-module-rework.md §二）=====
  /** AI 教学「对话」模式：新建 tutor 会话 + 建夹（标题空 = 新对话；建夹失败仍返回 sessionId） */
  aiTeachTutorCreate: (title?: string) => Promise<{ ok: boolean; sessionId?: string; relPath?: string | null; error?: string }>
  aiTeachEnsureSessionFolder: (id: string) => Promise<{ ok: boolean; relPath?: string | null; error?: string }>
  aiTeachSessionFolder: (id: string) => Promise<{ ok: boolean; relPath?: string | null; error?: string }>
  aiTeachRenameSessionFolder: (id: string, title: string) => Promise<{ ok: boolean; relPath?: string | null; error?: string }>
  aiTeachDeleteSessionFolder: (id: string) => Promise<{ ok: boolean; relPath?: string | null; error?: string }>
  aiTeachReadConstraints: (id: string) => Promise<{ ok: boolean; text?: string; relPath?: string | null; mtimeMs?: number; error?: string }>
  aiTeachGlobalEnsureConstraints: () => Promise<{ ok: boolean; text?: string; relPath?: string | null; created?: boolean; error?: string }>
  /** v3.1.2 条目6：工作区约束文档（{工作区}/CONSTRAINTS.md）——ensure 落骨架并返回 relPath 跳编辑区；本工作区会话每轮注入 */
  aiTeachWorkspaceEnsureConstraints: (wsId: string) => Promise<{ ok: boolean; text?: string; relPath?: string | null; created?: boolean; error?: string }>
  aiTeachWriteConstraints: (id: string, text: string, opts?: { expectedMtimeMs?: number }) => Promise<{ ok: boolean; text?: string; relPath?: string | null; mtimeMs?: number; conflict?: boolean; diskText?: string; error?: string }>
  /** 懒建会话 CONSTRAINTS.md（目录 + 空文件）；已存在只读返回（created=false） */
  aiTeachEnsureConstraints: (id: string) => Promise<{ ok: boolean; relPath?: string | null; created?: boolean; error?: string }>
  // N-5/N-7：助手独立要求 + 术语表（.assistant/）——ensure 落文件并返回仓库相对路径；写入走编辑器 ws:writeFile
  assistantConstraintsEnsureGlobal: () => Promise<{ ok: boolean; relPath?: string; created?: boolean; error?: string }>
  assistantConstraintsEnsureSession: (id: string) => Promise<{ ok: boolean; relPath?: string; created?: boolean; error?: string }>
  assistantConstraintsEnsureGlossary: () => Promise<{ ok: boolean; relPath?: string; created?: boolean; error?: string }>
  // P2：自定义斜杠指令 + 提示型钩子（.assistant/commands、.assistant/hooks.json）
  assistantCommandsList: () => Promise<{ ok: boolean; commands: Array<{ name: string; description: string }>; error?: string }>
  assistantCommandsRead: (name: string, args?: string) => Promise<{ ok: boolean; command?: { name: string; description: string; prompt: string }; error?: string }>
  assistantCommandsCreate: (name: string) => Promise<{ ok: boolean; relPath?: string; created?: boolean; error?: string }>
  assistantCommandsEnsureDir: () => Promise<{ ok: boolean; relPath?: string; created?: boolean; error?: string }>
  assistantHooksEnsure: () => Promise<{ ok: boolean; relPath?: string; created?: boolean; error?: string }>
  aiTeachOrganizeDoc: (id: string, title: string, content: string, prefix?: string) => Promise<{ ok: boolean; relPath?: string | null; error?: string }>
  // P5 工作区两层（§3.2-6；元数据入 .knowbase/modules/aiTeaching/workspaces.json）
  aiTeachListWorkspaces: () => Promise<{ workspaces: AiTeachWorkspaceInfo[]; sessionWs: Record<string, string>; unassignedCount: number; lastWorkspaceId: string | null }>
  aiTeachCreateWorkspace: (name: string) => Promise<{ ok: boolean; workspace?: AiTeachWorkspaceInfo; error?: string }>
  aiTeachRenameWorkspace: (id: string, name: string) => Promise<{ ok: boolean; error?: string }>
  aiTeachDeleteWorkspace: (id: string) => Promise<{ ok: boolean; error?: string }>
  aiTeachAssignSession: (id: string, wsId: string) => Promise<{ ok: boolean; error?: string }>
  aiTeachUnassignSession: (id: string) => Promise<{ ok: boolean; error?: string }>
  aiTeachSetLastWorkspace: (wsId: string | null) => Promise<{ ok: boolean; error?: string }>
  // AI教学·结课与资料沉淀
  aiTeachCourseGetEndState: (wsId: string) => Promise<AiTeachEndState | null>
  aiTeachCourseListEndArtifacts: (wsId: string) => Promise<AiTeachEndArtifact[]>
  aiTeachCourseCollectEndArtifacts: (wsId: string, rels: string[]) => Promise<{ ok: boolean; count: number; error?: string }>
  aiTeachCourseGetEndStaging: (wsId: string) => Promise<AiTeachEndArtifact[]>
  aiTeachCourseDepositEndArtifacts: (wsId: string, ids: string[], target: AiTeachEndTarget) => Promise<AiTeachDepositResult>
  aiTeachCourseEndCourse: (wsId: string) => Promise<{ ok: boolean; endedAt?: string; reportRel?: string; error?: string }>
  aiTeachCourseReopenCourse: (wsId: string) => Promise<{ ok: boolean; error?: string }>
  aiTeachCourseGetEndReport: (wsId: string) => Promise<{ relInWs: string; markdown: string; summary: string } | null>
  aiTeachCourseGetDepositTargets: (wsId: string) => Promise<AiTeachDepositTargets>
  // AI教学·课程模式（课程.md 大纲 + progress.json 进度 + AI 生成大纲）
  aiTeachCourseGetState: (wsId: string) => Promise<AiTeachCourseState>
  aiTeachCourseSetEnabled: (wsId: string, enabled: boolean) => Promise<{ ok: boolean; error?: string }>
  aiTeachCourseWriteOutlineDraft: (wsId: string, draft: unknown) => Promise<{ ok: boolean; mode?: string; added?: number; chapters?: number; relPath?: string; error?: string }>
  aiTeachCourseRemoveUnit: (wsId: string, unit: string) => Promise<{ ok: boolean; removed?: string; needOrganize?: boolean; unitId?: string; unitName?: string; status?: string; error?: string }>
  aiTeachCourseMoveUnit: (wsId: string, unitId: string, targetChapterId: string, beforeUnitId: string | null) => Promise<{ ok: boolean; error?: string }>
  aiTeachCourseSetUnitProgress: (wsId: string, unitId: string, patch: Partial<AiTeachCourseUnitProgress>) => Promise<{ ok: boolean; error?: string }>
  // 3.14 段模型：开段 / 聚焦 / 收尾 / 交接
  aiTeachCourseOpenSegment: (wsId: string, unitIds: string[], sources: AiTeachSegmentSource[]) => Promise<{ ok: boolean; sessionId?: string; order?: number; status?: 'open' | 'ended'; readonly?: boolean; error?: string }>
  aiTeachCourseSetActiveUnit: (sessionId: string, unitId: string) => Promise<{ ok: boolean; error?: string }>
  aiTeachCourseEndSegment: (sessionId: string) => Promise<{ ok: boolean; wsId?: string; unitIds?: string[]; error?: string }>
  aiTeachCourseFinalizeSegment: (sessionId: string) => Promise<{ ok: boolean; relPath?: string; error?: string; skipped?: boolean; reused?: boolean }>
  // 3.14 素材注册表
  aiTeachCourseGetSources: (wsId: string) => Promise<AiTeachSourcesPayload>
  aiTeachCourseRegisterSources: (wsId: string, items: Array<{ path: string; title?: string; type?: string }>) => Promise<{ ok: boolean; sources: AiTeachSource[]; errors: Array<{ path: string; error: string }>; error?: string }>
  aiTeachCourseAssignSources: (wsId: string, chapterId: string, items: Array<{ sourceId?: string; source?: string; label?: string; anchor?: AiTeachSourceAnchor }>) => Promise<{ ok: boolean; assigned: number; errors: string[]; error?: string }>
  aiTeachCourseRemoveSource: (wsId: string, sourceId: string) => Promise<{ ok: boolean; error?: string }>
  aiTeachCourseRemoveAssignment: (wsId: string, chapterId: string, sourceId: string) => Promise<{ ok: boolean; error?: string }>
  aiTeachCourseExtractSource: (wsId: string, sourceId: string, anchor: AiTeachSourceAnchor) => Promise<{
    ok: boolean
    relPath?: string
    pages?: number
    chars?: number
    total?: number
    textLayer?: 'text' | 'empty' | 'partial'
    emptyPages?: number[]
    needsVision?: boolean
    estimatedVisionBatches?: number
    needsSoffice?: boolean
    hint?: string
    error?: string
    skipped?: boolean
  }>
  /** 网页素材（url）：探测门户 / 目录 / 单文章（零 token 纯程序）；anchorUrl = 门户候选二次探测 */
  aiTeachCourseWebProbe: (wsId: string, sourceId: string, anchorUrl?: string) => Promise<WebProbeResult>
  /** 网页素材（url）：批量抓取勾选章节 → 写 sources.json 的 extractRel（目录）+ 00-目录.md */
  aiTeachCourseWebCrawl: (wsId: string, sourceId: string, chapters: Array<{ url: string; title?: string }>) => Promise<WebCrawlResult>
  aiTeachCourseWebCancel: (wsId: string, sourceId: string) => Promise<{ ok: boolean; error?: string }>
  // L2 课时生命周期（3.13 兼容）
  aiTeachCourseOpenUnit: (wsId: string, unitId: string, kind?: string) => Promise<{ ok: boolean; sessionId?: string; order?: number; kind?: string; status?: 'open' | 'ended'; readonly?: boolean; error?: string }>
  aiTeachCourseEndLesson: (sessionId: string) => Promise<{ ok: boolean; wsId?: string; unitId?: string; error?: string }>
  aiTeachCourseFinalizeLesson: (sessionId: string) => Promise<{ ok: boolean; relPath?: string; error?: string; skipped?: boolean }>
  aiTeachCourseFinishUnit: (wsId: string, unitId: string, score?: { correct: number; total: number }) => Promise<{ ok: boolean; summaryRel?: string; error?: string }>
  aiTeachCourseReadPrevHandoff: (sessionId: string) => Promise<{ ok: boolean; text: string }>
  aiTeachCourseMakeUnitQuiz: (wsId: string, unitId: string) => Promise<{ ok: boolean; questions?: AiTeachUnitQuizQuestion[]; error?: string }>
  aiTeachCourseOpenAssistant: (wsId: string) => Promise<{ ok: boolean; sessionId?: string; error?: string }>
  aiTeachCourseOpenChapterReview: (wsId: string, chapterId: string) => Promise<{ ok: boolean; sessionId?: string; error?: string }>
  onAiTeachCourseRefresh: (cb: (p: { wsId: string }) => void) => () => void
  aiTeachSrcRead: (id: string) => Promise<AiTeachSourcesResult>
  aiTeachSrcAdd: (id: string, input: AiTeachSourceInput) => Promise<AiTeachSourcesResult>
  // ===== AI教学·分层要求与分层素材（方案 §三-2/§三-3，2026-10-17）=====
  // 只传 { wsId, level, unitId }，绝对路径不出主进程（铁律 3）；写盘后复用既有广播，无新通道。
  /** 读某层要求（文件不存在 → text 空串；chapter → { ok:false, error:'章层本层未启用' }） */
  aiTeachScopeRead: (ref: AiTeachScopeRef) => Promise<AiTeachScopeTextResult>
  /** 写某层要求（CRLF 归一 LF；父目录懒建；写完广播 tree + course 刷新） */
  aiTeachScopeWriteText: (ref: AiTeachScopeRef, text: string) => Promise<AiTeachScopeTextResult>
  /** 确保某层要求文件存在，缺则落骨架并返回 created:true */
  aiTeachScopeEnsure: (ref: AiTeachScopeRef) => Promise<AiTeachScopeTextResult>
  /** 一次扫描给出全部知识点的要求/素材条数（只读不建文件；units 覆盖大纲里所有知识点） */
  aiTeachScopeCounts: (wsId: string) => Promise<AiTeachScopeCountsResult>
  /** 分层读素材（工作区层 + 本知识点层分组；unitId 缺省只读工作区层） */
  aiTeachSourcesReadScoped: (wsId: string, unitId?: string | null) => Promise<AiTeachScopedSourcesResult>
  /** 分层登记素材：unitId 空/null = 工作区主库；否则落本知识点补充库 */
  aiTeachSourceAddScoped: (wsId: string, unitId: string | null, input: AiTeachSourceInput) => Promise<AiTeachSourcesResult>
  aiTeachSrcRemove: (id: string, no: number) => Promise<AiTeachSourcesResult>
  aiTeachSrcExtract: (id: string, no: number) => Promise<{ ok: boolean; relPath?: string; error?: string }>
  aiTeachSrcPick: () => Promise<{ ok: boolean; path: string | null; error?: string }>
  aiTeachSrcPickDir: () => Promise<{ ok: boolean; path: string | null; error?: string }>
  aiTeachSrcVisionCheck: () => Promise<{ ok: boolean; model?: string; error?: string }>
  /** LibreOffice 探测（设置页「检测」按钮）；source 说明路径命中来源，便于给用户可读解释 */
  aiTeachSrcSofficeProbe: (settingPath?: string) => Promise<{ ok: boolean; path?: string; source?: string }>
  aiTeachSrcPdfBytes: (id: string, no: number) => Promise<{ ok: boolean; base64?: string; error?: string }>
  aiTeachSrcTranscribe: (id: string, no: number, pages: { n: number; dataUrl: string }[], modelSpec?: string) => Promise<{ ok: boolean; relPath?: string; model?: string; done?: number[]; skipped?: number[]; failed?: number[]; error?: string }>
  /** v3.1.1：把对话级登记（含原件/提取稿复制）上收到工作区主库；nos 给了=只上收这些合并编号的条目（粒度下放到单条） */
  aiTeachSrcPromote: (id: string, nos?: number[]) => Promise<AiTeachSourcesResult>
  /** AI教学·左栏「收藏」：按工作区列出 / 钉住 / 取消（rel = 仓库相对路径） */
  aiTeachFavList: (wsId: string) => Promise<AiTeachFavorite[]>
  aiTeachFavAdd: (wsId: string, rel: string, name: string) => Promise<AiTeachFavorite[]>
  aiTeachFavRemove: (wsId: string, rel: string) => Promise<AiTeachFavorite[]>
  aiTeachProfileReadGlobal: () => Promise<{ ok: boolean; text?: string; relPath?: string | null; skeleton?: string; error?: string }>
  aiTeachProfileWriteGlobal: (text: string) => Promise<{ ok: boolean; error?: string }>
  aiTeachProfileReadSession: (id: string) => Promise<{ ok: boolean; text?: string; relPath?: string | null; mtimeMs?: number; skeleton?: string; error?: string }>
  aiTeachProfileWriteSession: (id: string, text: string, opts?: { expectedMtimeMs?: number }) => Promise<{ ok: boolean; text?: string; relPath?: string | null; mtimeMs?: number; conflict?: boolean; diskText?: string; error?: string }>
  aiTeachProfileReadWorkspace: (id: string) => Promise<{ ok: boolean; text?: string; relPath?: string | null; skeleton?: string; error?: string }>
  aiTeachProfileWriteWorkspace: (id: string, text: string) => Promise<{ ok: boolean; relPath?: string | null; error?: string }>
  aiTeachProfileEnsureGlobal: () => Promise<{ ok: boolean; relPath?: string; created?: boolean; error?: string }>
  aiTeachProfileEnsureSession: (id: string) => Promise<{ ok: boolean; relPath?: string; created?: boolean; error?: string }>
  aiTeachProfileEnsureWorkspace: (id: string) => Promise<{ ok: boolean; relPath?: string; created?: boolean; error?: string }>
  /** v3.2.0 第 20 项：画像「变化条目」合并写入（上层 mergeOnly 只接受 add） */
  aiTeachProfileApplyPatch: (layer: 'global' | 'workspace' | 'session', id: string | null, entries: AiTeachProfileEntry[]) => Promise<AiTeachProfilePatchResult>
  llmReasoningCapable: (model: string) => Promise<boolean>
  onAiTeachTreeRefresh: (cb: (p: { dirRel: string }) => void) => () => void
  onAiTeachWebProgress: (cb: (p: { wsId: string; sourceId: string; done: number; total: number; current: string }) => void) => () => void
  onAiTeachNotice: (cb: (msg: string) => void) => () => void
  /** N-1 手册通道：助手侧提示（升格 Toast 等），载荷 `{ sessionId, message }` */
  onAssistantNotice: (cb: (p: { sessionId: string; message: string }) => void) => () => void
  /** 主进程侧用户可见告警（启动期降级事实）；投递策略见 electron/lib/appNotice.ts */
  onAppNotice: (cb: (n: AppNoticeInfo) => void) => () => void
  /** 取走启动期积压的告警（取走即删；与 onAppNotice 并用，按 id 去重） */
  takeAppNotices: () => Promise<AppNoticeInfo[]>
  /** 密文机制的平台自检信息（密码本 / LLM 账户页的「无法解密」提示条） */
  secretPlatformInfo: () => Promise<SecretPlatformInfo>
  llmCcSwitchList: () => Promise<CcSwitchScanResult>
  llmCcSwitchImport: (ids: string[]) => Promise<CcSwitchImportResult>
}

// 开发者工具(仅 DEV 构建暴露,正式版 window.devtoolsApi 为 undefined)
export interface DevtoolsHelpDocMeta {
  fileName: string
  title: string
  category: string
  icon: string
}

export interface DevtoolsAPI {
  helpDocsList: () => Promise<{ docs: DevtoolsHelpDocMeta[]; dirty: string[] }>
  helpDocsRead: (fileName: string) => Promise<DevtoolsHelpDocMeta & { body: string; dirty: boolean; error?: string }>
  helpDocsWrite: (doc: { fileName: string; title: string; category: string; icon: string; body: string }) => Promise<{ ok?: boolean; fileName?: string; error?: string }>
  helpDocsDelete: (fileName: string) => Promise<{ ok?: boolean; error?: string }>
}

// ===== 书市（book market）=====
// ★ 镜像声明：主进程侧的真相源在 phrontis-core/src/kbStore/bookMarketSchema.ts（数据形状）与
//   bookSourceVaultRepo.ts（BookSourceInfo）；这里保持同形，改一处必须改两处。
//   （主进程不 import src/types —— 与其他模块同惯例，见 electron/lib/releaseNotes/types.ts 头注。）
// ★★ 安全不变量：跨 IPC 的书源描述**永不含凭据本体** —— 只有 `hasCredential: boolean`。

export type BookSourceKind = 'opds' | 'custom'
export type BookAuthType = 'basic' | 'bearer'
/** 响应格式：**唯一职责是选解析器**（atom ⇒ 标准 OPDS 抽取、字段映射不参与；json ⇒ 走 mapping） */
export type BookResponseType = 'json' | 'atom'

/** 声明式取值路径（只取值、不执行脚本；方案 §三 边界） */
export interface BookSourceMapping {
  list: string
  title: string
  author?: string
  cover?: string
  summary?: string
  download: string
  /** 格式字段路径（如 `files[0].format`）—— 直链无扩展名时靠它判可读性与落盘后缀 */
  format?: string
}

/** 渲染层可见的书源描述（凭据一律只报「存没存」） */
export interface BookSourceInfo {
  id: string
  name: string
  kind: BookSourceKind
  url: string
  /** 检索 URL 模板（`{base}{query}{page}{isbn}`）；'' = 用 url 原样 */
  searchUrl: string
  responseType: BookResponseType
  authType: BookAuthType | null
  hasCredential: boolean
  enabled: boolean
  builtin: boolean
  mapping: BookSourceMapping | null
  createdAt: string
}

/** 检索结果条目（统一模型；opds 与 custom 源都归一到这一形状） */
export interface BookMarketItem {
  sourceId: string
  sourceName: string
  title: string
  author: string
  /** 简介（OPDS 取 `<summary>` / `<content>`；无则 ''） */
  summary: string
  coverUrl: string
  downloadUrl: string
  /**
   * 扩展名（带点小写）；'' = 认不出 → 不可下载。
   * ★ 取值顺序：源映射的 `format` 字段优先，缺了才从 downloadUrl 推
   *   （不少自定义源的直链没有扩展名，只从 URL 推会把能下的书判成不能下）。
   */
  ext: string
  /** 服务端给出的体积（null = 未知，闸门放行后由 Content-Length 再判，方案 §4.3） */
  sizeBytes: number | null
  /** 命中 BOOK_EXTS ⇒ 可下载且可读；false 时书卡标「暂不支持」并禁用下载 */
  readable: boolean
}


/** 单源失败（只带原因文案，**绝不含凭据**） */
export interface BookSearchFailure {
  sourceId: string
  name: string
  reason: string
}

/** 书源连通性四态（镜像 electron/lib/bookMarket/sourceClient.ts 的 SourceConnectivity）
 *  `need-credential` = 配置缺凭据 / 服务端 401；`forbidden` = 服务端 403 拒绝访问。 */
export type BookSourceConnectivity = 'ok' | 'need-credential' | 'forbidden' | 'fail'

/** 新建 / 更新书源的 patch（镜像 bookMarketSchema.BookSourcePatch；**结构上不含任何凭据字段**） */
export interface BookSourcePatch {
  name?: string
  kind?: BookSourceKind
  url?: string
  searchUrl?: string
  responseType?: BookResponseType
  /** `null` = 改为免认证。`ref` 由主进程恒改写成源 id，故渲染层传什么都无所谓（统一传 ''） */
  auth?: { type: BookAuthType; ref: string } | null
  enabled?: boolean
  mapping?: BookSourceMapping | null
}

/**
 * AI 起草的书源草案（S5）—— 主进程 `builtin.booksource.draft` 经
 * `bookMarket:source-draft` 广播送来的**预填数据**，只用来打开「新建书源」表单。
 *
 * ★ 三点口径（每一条都有对应断言，别在别处捡起来用）：
 *  1. **结构上不含任何凭据字段** —— 凭据只能由用户在表单里手输（走
 *     `bookMarketSaveCredential`），AI 侧从头到尾拿不到；
 *  2. 草案**不落库、不落盘**：用户点「添加」才走 `bookMarketUpsertSource`，点取消即弃；
 *  3. 与 `BookSourcePatch` 的差别只在 `authType`（patch 要 `auth:{type,ref}` 这个
 *     主进程才认的形状；草案给的是人看的 `authType`，表单自己拼成 patch）。
 */
export interface BookSourceDraft {
  name: string
  kind: BookSourceKind
  url: string
  searchUrl?: string
  responseType?: BookResponseType
  authType?: BookAuthType
  mapping?: BookSourceMapping | null
}

/** 书源凭据入参 —— **只走 `bookMarketSaveCredential` 一条路**，绝不写进源描述 */
export interface BookSourceCredentialInput {
  type: BookAuthType
  username?: string
  password?: string
  token?: string
}

/** 检索 IPC 返回（ok/error 是信封，items/failed/connectivity 是数据） */
export interface BookMarketSearchResponse {
  ok: boolean
  items?: BookMarketItem[]
  failed?: BookSearchFailure[]
  /** 每个源的连通性 —— 书源列表的三态**顺手**就刷新了，不必再发一轮探测请求 */
  connectivity?: Record<string, BookSourceConnectivity>
  error?: string
}

/** 下载队列状态机（方案 §4.1 拍板 ⑬：并发恒 1，队列是内存态，重启即清） */
export type BookDownloadState = 'queued' | 'down' | 'paused' | 'done' | 'fail'

export interface BookDownloadTask {
  id: string
  sourceId: string
  sourceName: string
  title: string
  url: string
  /** 目标落盘相对路径（仓库内，posix）；排队时即定，便于「已完成」项定位 */
  relPath: string
  state: BookDownloadState
  received: number
  /** 服务端 Content-Length；0 = 未知（进度条转不确定态） */
  total: number
  /** 已自动重试次数（方案 §4.1：失败自动重试 1 次，凭据类失败不空转） */
  retry: number
  error?: string
}

/** 下载入参（镜像 electron/lib/bookMarket/downloader.ts 的 BookDownloadRequest） */
export interface BookDownloadRequest {
  sourceId?: string
  sourceName?: string
  title: string
  author?: string
  downloadUrl: string
  coverUrl?: string
  /** 扩展名（带点优先，不带点也收）；不在 BOOK_EXTS 里 → 主进程直接拒（不在书架上出现的格式下了也白下） */
  ext?: string
  /** 检索时源给的体积（0 / 缺省 = 未知）—— 主进程先用它挡一次，响应头到了还有一次复核 */
  sizeBytes?: number
}

/**
 * 入队结果。
 * ★ `conflict: true` = **同名书已存在且用户还没表态**（主进程**不入队**、不留痕迹）——
 *   渲染层据此弹「覆盖 / 另存副本」，再带 `conflict` 决定调一次 `bookMarketDownload`
 *   （拍板 ⑩：不静默覆盖）。
 */
export type BookDownloadStartResult =
  | { ok: true; task?: BookDownloadTask }
  | { ok: false; conflict: true; relPath: string; fileName: string; error?: string }
  | { ok: false; error: string }

/** 队列控制动作（`pause-all` / `resume-all` / `clear-done` 忽略 id） */
export type BookDownloadAction =
  | 'pause' | 'resume' | 'cancel' | 'retry' | 'pause-all' | 'resume-all' | 'clear-done'

// ===== 情报模块（v3.12.0，docs/intel-module-plan.md §3）=====
// 主进程消费方：electron/lib/intel/*（pipeline / intelStore）；纯函数在 src/lib/intelPure.ts。

export type IntelSourceKey = 'github' | 'hn' | 'arxiv' | 'openalex' | 'weekly' | 'hf' | 'labs' | 'qbitai'
  | 'cnblogs' | 'csdn' | 'chinanews' | 'chinanews_world' | 'wallstcn'
export type IntelKind = 'repo' | 'news' | 'paper' | 'weekly' | 'blog'
/** 版面（v2 报纸化）：条目 section = 内置源固定所属版面（自定义源 = 用户所选） */
export type IntelSection = 'tech' | 'domestic' | 'world' | 'finance'
/** 含自定义源的完整 source 键（IntelItem.source 用这个；SOURCE_META 只收录内置 13 源） */
export type IntelAnySourceKey = IntelSourceKey | `custom:${string}`

/** 用户自定义 RSS 源（v2，随仓库走：.knowbase/modules/intel/sources.json） */
export interface IntelCustomSource {
  /** `custom:` 后缀的键体（如 'c7f2a1'） */
  id: string
  name: string
  url: string
  section: IntelSection
  enabled: boolean
}

export interface IntelItem {
  /** 稳定条目 id = hash 前 12 位 */
  id: string
  /** URL 归一化后 sha256 前 40（去重键） */
  hash: string
  source: IntelAnySourceKey
  /** 版面（v2）：内置源固定所属；自定义源 = 用户所选 */
  section: IntelSection
  kind: IntelKind
  title: string
  /** 原文链接（「打开原文」用） */
  url: string
  author: string
  summary: string
  tags: string[]
  /** 0~100 质量分（intelPure.intelScore） */
  score: number
  /** repo 类热度（stars）；其余源放 points / upvotes / 被引 */
  stars?: number
  /** ISO；缺失 '' */
  publishedAt: string
  /** ISO 本轮抓取时间 */
  fetchedAt: string
  /** 用户收藏（永不被 prune/merge 清除） */
  fav: boolean
  favAt?: string
  /** forks / paperId / points 等源特有字段 */
  extra?: Record<string, unknown>
  /** 运行时合并自翻译缓存（translationRepo mode 'plain'），不落 intel.json（intel-translate-plan §2） */
  titleZh?: string
  summaryZh?: string
}

/** intel:translate 结果（卡片英文自动翻译，docs/intel-translate-plan.md §4.2） */
export interface IntelTranslateResult {
  /** 本次新译文本数 */
  translated: number
  /** 缓存复用数（零 token） */
  cachedHit: number
  /** 中文条目跳过数 */
  skippedChinese: number
  failed: number
  /** 熔断：本会话不再翻译（渲染层据此停观察器） */
  disabled?: true
  reason?: 'off' | 'noModel' | 'budget'
}

export interface IntelAiRec {
  /** 推荐条目 id 集（有序，按推荐优先级） */
  ids: string[]
  /** 用户当时的问句（左栏入口副标题 + feed 顶部 pill 显示） */
  query: string
  /** AI 一句话说明 */
  note?: string
  updatedAt: string
}

export interface IntelMeta {
  aiRec: IntelAiRec | null
  lastFetchAt: string
  /** 成败键 = 内置源 key 或 custom:<id>（v2 起 string[]） */
  lastFetchStats?: { ok: string[]; failed: string[]; added: number }
  /** AI 写入的筛选态（builtin.intel.set-filter；feed 顶部 pill 显示，可点掉） */
  aiFilter?: IntelAiFilter
}

/** intel:setFilter 写入的筛选态（AI 可设；渲染层 feed 顶部 pill 显示） */
export interface IntelAiFilter {
  /** 'paper' = 只看论文（arxiv/openalex/hf）；'chinese' = 只看中文（CN_SRCS，含博客园 / CSDN）；'' = 无 */
  kind: 'paper' | 'chinese' | ''
  kw: string
  updatedAt: string
}

/** intel:refresh 返回（2026-10-25 单源刷新语义）：scope = 'all' 或本轮唯一抓取的源键（v2 起含 custom:<id>） */
export interface IntelRefreshResult {
  meta: IntelMeta
  scope: 'all' | string
  added: number
  failedSources: string[]
}

declare global { interface Window { api: ElectronAPI; devtoolsApi?: DevtoolsAPI } }
