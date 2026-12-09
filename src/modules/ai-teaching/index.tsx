import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react'
import { Sparkles, X, Loader2, Bot, Brain, FileText, Plus, Trash2, BookOpen, Compass, CalendarClock, PenLine, ChevronLeft, ChevronRight, ChevronDown, ArrowLeft, ArrowUp, ArrowDown, ArrowRight, Folder, FolderOpen, Focus, Search, Settings2, User, Eye, FileOutput, Copy, RotateCcw, ScrollText, Image as ImageIcon, ImagePlus, Quote, Info, Paperclip, ClipboardList, GitBranch, RefreshCw, Check, MessagesSquare, Star, Repeat, Layers, Play, CircleCheck, Inbox } from 'lucide-react'
import {
  agentSessions, agentMessages, agentDeleteSession,
  agentChat, agentAbortSession, onAgentStep, llmGetUsage, getSettingRaw, setSettingRaw, llmReasoningCapable, llmVisionChatCapable, aiToolsListSkills, agentListSideLanes, agentResume,
  workspaceGetCurrent, workspaceReadFile, workspaceRefreshVault, workspaceOpenInSystem,
  agentRenameSession, aiTeachSessionFolder, aiTeachRenameSessionFolder, aiTeachDeleteSessionFolder, aiTeachEnsureConstraints, aiTeachGlobalEnsureConstraints, aiTeachWorkspaceEnsureConstraints, aiTeachOrganizeDoc, onAiTeachNotice, onAiTeachTreeRefresh, onWsFsChanged,
  aiTeachListWorkspaces, aiTeachCreateWorkspace, aiTeachRenameWorkspace, aiTeachDeleteWorkspace, aiTeachUnassignSession, aiTeachSetLastWorkspace,
  aiTeachCourseGetState, aiTeachCourseGetSources, aiTeachCourseWriteOutlineDraft, onAiTeachCourseRefresh,
  aiTeachCourseOpenSegment, aiTeachCourseSetActiveUnit, aiTeachCourseEndSegment, aiTeachCourseFinalizeSegment,
  aiTeachCourseReadPrevHandoff,
  aiTeachCourseOpenAssistant, aiTeachCourseOpenChapterReview,
  aiTeachFavList, aiTeachFavAdd, aiTeachFavRemove,
  aiTeachProfileEnsureGlobal, aiTeachProfileEnsureSession, aiTeachProfileEnsureWorkspace,
  aiTeachProfileWriteSession, aiTeachProfileApplyPatch, getSetting,
  aiTeachCourseGetEndState, aiTeachCourseReopenCourse,
  aiTeachTutorCreate,
  workspaceWriteFile, workspaceMkdir,
} from '../../lib/ipc'
import { AiTeachFileTree } from './AiTeachFileTree'
import { CourseRail } from './CourseRail'
import { CourseEndFlow } from './CourseEndFlow'
import { CourseEndReportDrawer } from './CourseEndReportDrawer'
import { Preflight } from './Preflight'
import { CourseSources } from './CourseSources'
import { buildCourseRail, activeChapterId as pickRailChapter, type RailChapterInput } from './courseRailPure'
import { chapterSegments, latestEndedSegmentOfUnit, lessonUnitIds, openSegmentOfUnit, reviewState, unitLearned, type ProgressLessonLike } from '../../lib/aiTeachingProgressPure'
import { parseProfileFence, profileThrottleAllows, profileThrottleNote, layerAllows, userRoundCount, PROFILE_THROTTLE_ROUNDS, type ProfileLayer, type ProfileSuggestion, type ProfileThrottleState } from './profilePatchParse'
import { RightViewer } from './right-viewer/RightViewer'
import { relativeTime } from './right-viewer/notesPanePure'
import { viewerReserveWidth } from './right-viewer/rightViewerPure'
import type { ViewerOpenRequest, ViewerTabKey } from './right-viewer/paneContracts'
import { SideLanePanel } from './SideLanePanel'
import { pickLearningQuote } from './learningQuotes'
import { ResizablePanel } from '../../components/shared/ResizablePanel'
import { Collapsible } from '../../components/shared/Collapsible'
import { useAnchoredMenu } from '../../lib/useAnchoredMenu'
import { useLingerExpand } from '../../lib/useLingerExpand'
import { looseJsonParse } from '../../components/shared/QuizParser'
import { showToast } from '../../lib/toast'
import { handleChatCommand } from '../../lib/chatCommands'
import { SlashCommandMenu, buildSlashItems, filterSlashItems, type SlashMenuItem } from '../../components/shared/SlashCommandMenu'
import { ImageCard, imageGroupsOf } from '../../components/shared/AssistantPanel/ImageCard'
import { ComposerImageStrip } from '../../components/shared/AssistantPanel/ComposerImageStrip'
import { useModelCatalog, resolveCatalogEntry } from '../../lib/modelCatalog'
import { ChatImageThumbs } from '../../components/shared/AssistantPanel/ChatImageThumbs'
import { UsageFooter } from '../../components/shared/AssistantPanel/UsageFooter'
import { useComposerImages, type ComposerImage } from '../../lib/useComposerImages'
import { looksLikeMindMap } from '../../lib/mindmap'
import { isRenderableImagePath } from '../../lib/imageFormats'
import { toolActionLabel } from '../../lib/toolLabels'
import { TurnRail } from './TurnRail'
import { ACTIVE_THRESHOLD, clampTurn, pickTurn, turnTitle, type TurnItem } from './turnRailPure'
import { prefersReducedMotion } from '../../lib/usePresence'
import { TUTOR_MODE_LABELS, resolveTutorMode, type TutorUiMode } from '../../lib/tutorModePure'
import { getReadingContext, publishReadingContext, subscribeReadingContext } from '../../lib/readingContext'
import { IMAGE_MODEL_TITLE, IMAGE_MODEL_HINT, IMAGE_MODEL_SHORT, IMAGE_MODEL_WARN, COMPRESSING_INLINE, STOP_RUN_TIP } from '../../lib/aiCopy'

/** AI 教学面的斜杠指令（/mindmap、/生图）已收口到 src/lib/chatCommands.ts 的
 *  PASSTHROUGH_COMMANDS 单一真源 —— 弹层候选与「放行给模型」判定读同一张表，
 *  本模块不再另写一份（v3.6.0，docs/ai-image-gen-plan.md §5.1）。 */
import { showGlobalConfirm } from '../../lib/globalConfirm'
import { registerSelectionAskHost } from '../../lib/assistantContext'
import { MarkdownPreview } from '../../components/shared/MarkdownPreview'
import { StreamBubble } from '../../components/shared/AssistantPanel/StreamBubble'
import { ProcessSummary, type TraceRowView } from '../../components/shared/AssistantPanel/ProcessSummary'
import { useInputShell } from '../../components/shared/AssistantPanel/inputShells'
import {
  beginRun, endRun, getRunBucket, isSessionRunning, markSessionViewed, subscribeAssistantRunState,
  takeEndedFor, unmarkSessionViewed,
} from '../../lib/assistantRunStore'
import { UsageRing, fmtTok } from '../../components/shared/UsageRing'
import { buildContextUsage, formatContextPct, formatContextPctDetailed, formatContextTokens } from '../../lib/contextUsagePure'
import type { ContextUsageKey } from '../../lib/contextUsagePure'
import { AiMascotAnchor } from '../../components/shared/AiMascot/AiMascotAnchor'

/**
 * v3.1.2 条目11：支线旁问。锚点回答 → 支线映射**由会话库派生**（见下方 anchorLanes）——
 * `agent:listSideLanes` 带回的每条支线都带 `branchFromMessageId`，据此在回答下方显示
 * 「支线追问 · 已开」（点击进右栏支线中心重开）；不再落 localStorage（修掉清缓存/换机即失联）。
 */
import type { AgentSessionInfo, AgentSideLaneInfo, AgentStoredMessage, AgentTraceStep, AgentChatResult, AgentImageRef, AgentImageInput, AgentContextInfo, AiTeachInjectionStats, LlmUsageInfo, LlmModelEntry, AiTeachWorkspaceInfo, AiTeachSourcesPayload, AiTeachSegmentSource, AiTeachSource, AiTeachCourseChapter, AiTeachFavorite, SkillInfo, AiTeachProfileEntry, AiTeachProfileOp, AiTeachCourseState, AiTeachEndState, TutorTurnMode, TutorReadingContext } from '../../types'

/**
 * 「AI教学」模块（原 id immersive / 沉浸式 Agent；总纲 docs/ai-teaching-module-rework.md，
 * 历史设计 docs/agent-immersive-mode-design.md M0 骨架）
 * 独立全屏 Tab（五区布局），与轻问答共用 AgentRunner 会话库与 agent:step 推送。
 * 已实现：会话列表/新建任务（场景模板）/发送/回复渲染/实时步骤/轨迹折叠/改动清单可跳编辑器；
 * P1 会话⇄文件夹绑定：新建对话即建 `{MM-DD} 标题` 文件夹（.session.json 锚点）、重命名同步改夹、
 * 删除会话按 aiTeachDeleteSessionFolder（ask/keep/delete）处理文件夹（进系统回收站）。
 * P2 约束文件化：会话要求唯一真相源 = 会话文件夹 CONSTRAINTS.md（主进程每轮重读注入；
 * 读写入口 2026-11-22 收敛为输入区「要求」pill → 右栏笔记页签就地编辑，不再有模块内编辑弹层）。
 * P3 中栏改版：AI 回答去气泡平铺 + 逐条操作条（整理成文档/复制/轨迹）；右缘快速定位条（**2026-11-21 重做为「轮次导航」**：
 * 刻度单位改为用户提问、形态改为贴右缘浮动卡片，见 `TurnRail.tsx` + `turnRailPure.ts`，方案 `tmp/ai-teach-anchor-rail/PLAN.md`）；
 * 输入区流式停止键 + 本对话模型/思考强度合一菜单（仅本对话生效）；顶栏收敛（时间线/文档视图/文档地图退役）。
 * P4 左栏 VS Code 化（§3.7/3.9）：多分区侧栏（资源管理器=产物根文件树全套操作 / 会话），
 * 折叠贴靠+状态记忆，左右侧栏整体收放记忆；md 点击 → 中栏文档阅读视图（方案 B：工具行+宽幅渲染+h2/h3 大纲+滚动记忆）。
 * 　（v3.8.0 布局改造：原左栏第三分区「任务规划」已删除，左栏恒为 会话 / 资源管理器 两段）
 * P5 工作区两层（§3.2-6）：记住上次工作区直接进（3-38），顶栏工作区 chip 回「工作区选择页」（卡片统计/搜索/新建/改名/删除=仅解归属）；
 * 一个工作区=一门课程含多对话，元数据入仓库 .knowbase/modules/aiTeaching/workspaces.json；
 * 顶栏页签=本工作区对话（会话列表区退役）、工作区 chip 返回选择页；左栏树挂工作区文件夹层；
 * 新对话自动归属当前工作区，产物落 `AI教学/{工作区}/{MM-DD 标题}/`（存量扁平文件夹不迁移，锚点扫描双深度兼容）。
 * P7 题目视图（§3.2-7/3-9）**已于 v3.8.0 删除**（用户 2026-10-16 拍板：做题直接让 AI 生成一篇「题目文档」，
 * 不必在模块里单开一栏）：出题改为 **AI 调 course.organize.archive 把整卷写成一篇 .md「题目文档」**（每题一个 ```quiz 围栏），
 * 在文档阅读视图 / 知识库里作答（MarkdownPreview 渲染题卡，判分 / 解析 / 错题回流与知识库同一条链路）；
 * 「出题规则」仍照旧注入（围栏格式不变），但不再有聚合清单、整卷答题与交卷报告。
 * P6 素材库（v3.1.1 上移工作区层）：右栏「素材库」= **工作区主库** `SOURCES/SOURCE.md`（跨对话共用，未建对话也可登记）
 * + 本对话历史登记（存量，合并视图重编号 1..N，标「对话」角标，一键「上收」并入主库）；「＋素材」表单登记
 * （类型/存放/页码·行号区间仅 pdf·pptx·docx·code 拆起止，3-28 程序解析写入；区间类型清单收敛为 RANGE_TYPES 常量，v3.2.0 条目 ⑯）、pdf/pptx/docx 一键区间提取为同级可编辑提取稿（3-20/3-26；docx 经 soffice 转 PDF，v3.1.2 条目5），
 * SOURCE.md 与提取稿经 AgentRunner 素材目录注入供 AI 编号引用（3-29，每轮重读）——新对话因此能看到工作区已有素材。
  * 3-21 视觉转写（手动档）：pdf/pptx/docx 条目「转写」按钮→主进程转 PDF（pptx/docx 经 soffice）→渲染层 pdf.js 区间栅格化→视觉模型逐页转写→并入提取稿。
 * P8 用户画像（§3.14）：全局（仓库内 {aiTeachRoot}/PROFILE.md）+ 工作区 + 本段（`第N章/段N/PROFILE.md`）每轮注入；
 * 更新走 Plan B——AI 输出 ```profile 建议块 → 输入框上方建议卡片，接受才写文件（3-33）；
 * v3.2.0 第 20 项起：围栏内容是**相对本主题画像的变化条目**（`[{field,op,text}]`），卡片升级为
 * 可勾选 / 可编辑的 diff 列表 —— 本主题层可整段替换字段，工作区 / 全局只允许追加（只接受 add）；
 * 忽略后有节流窗口（8 轮 / 30 分钟取先到），窗口内只留安静入口，不再每轮弹；
 * 「🩺 诊断问答」模板（3-34）答完生成初稿；入口=选择页「全局画像」chip + 输入区「画像」pill（3-35 → 2026-11-22 迁入）。
 *
 * 2026-11-22 中栏 UI 改版（方案 `tmp/ai-teach-toolbar/PLAN.md`，本文件顶部这一批注释之后不再重述）：
 * 顶栏右侧只剩一枚「打开右侧栏」图标；画像 / 要求两枚 pill 落在输入区工具条最左（只做本会话一层，
 * 折叠时仍常驻）；段上下文条 / 560px 约束模态 / 要求抽屉 / 进度浮层全部退役；
 * 收尾本段改为左栏 ✓ + 段会话里 AI 回复的 ```wrapup 围栏卡两处行内两段式确认（2026-11-23：围栏卡
 * 不再常驻流末尾，只在 AI 判断该收尾时才出现）；结课由 AI 回复里的 ```endcourse 围栏给按钮。
 */

/* ══════════════════════════════════════════════════════════════════════════════
 * AI 教学「对话」模式（不建课，直接拿资料问）—— 纯函数与常量
 * 方案 docs/ai-teaching-tutor-mode-plan.md §2；界面原型 tmp/ai-teach-tutor-mode/index.html
 * 口径：`auto` 只在渲染层存在；发送前由 `resolveTutorMode` 解析成 chat / read / solve / ask。
 * ══════════════════════════════════════════════════════════════════════════════ */

/** 五档方式的一行提示（文案取自原型 mode-chip 的 title） */
const TUTOR_MODE_TIPS: Record<TutorUiMode, string> = {
  auto: '按当前输入 / 资料自动选择',
  chat: '普通问答，不套辅导协议',
  read: '先给地图，再分层讲',
  solve: '先问卡点，再给提示',
  ask: '先出提问卡，确认目标',
}

/** 文案指向「这页 / 这段 / 这份资料」——自动路由的 readingQuestion 判据（方案 §2.2） */
const TUTOR_READING_Q_RE = /这页|这一页|这段|这一段|这份资料|这个资料|原文|讲解/

/** 对话会话分组：按本地日历日划分 今天 / 昨天 / 更早（`updatedAt` 优先，缺省退 `createdAt`） */
function tutorDayGroup(iso: string, nowMs: number = Date.now()): '今天' | '昨天' | '更早' {
  const t = Date.parse(String(iso ?? '').replace(' ', 'T'))
  if (!Number.isFinite(t)) return '更早'
  const startOfDay = (ms: number): number => {
    const d = new Date(ms)
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  }
  const days = Math.round((startOfDay(nowMs) - startOfDay(t)) / 86_400_000)
  if (days <= 0) return '今天'
  if (days === 1) return '昨天'
  return '更早'
}

/** 从一条 AI 回复里取出全部 ```quiz 围栏（原文连同围栏一起保留，追加进题单即可作答） */
function extractQuizFences(text: string): string[] {
  const out: string[] = []
  const re = /```quiz[^\n]*\n([\s\S]*?)```/g
  let m: RegExpExecArray | null
  while ((m = re.exec(String(text ?? '')))) {
    const body = m[1].trim()
    if (body) out.push('```quiz\n' + body + '\n```')
  }
  return out
}

/** P5：工作区卡片「最近活跃」相对时间（updated_at 'YYYY-MM-DD HH:MM:SS' 本地串） */
/** 结课日期（MM-DD；跨年补年份） */
function fmtWsDay(iso: string | null): string {
  const s = String(iso ?? '')
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s)
  if (!m) return ''
  return m[1] === String(new Date().getFullYear()) ? `${m[2]}-${m[3]}` : `${m[1]}-${m[2]}-${m[3]}`
}

function wsAgo(iso: string | null): string {  if (!iso) return '无'
  const t = new Date(iso.replace(' ', 'T')).getTime()
  if (Number.isNaN(t)) return '无'
  const d = Date.now() - t
  if (d < 86400000) return '今天'
  if (d < 172800000) return '昨天'
  return iso.slice(5, 10)
}

/** 3.26：预览「最近对话」的时间（今天 HH:MM / 昨天 HH:MM / M 月 D 日） */
function wsRecentTime(iso: string | null): string {
  if (!iso) return ''
  const t = new Date(iso.replace(' ', 'T')).getTime()
  if (Number.isNaN(t)) return ''
  const d = new Date(t)
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  const day = new Date()
  const startOfToday = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime()
  if (t >= startOfToday) return `今天 ${hm}`
  if (t >= startOfToday - 86400000) return `昨天 ${hm}`
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`
}

/** P4 §3.9-1：侧栏分区头（VS Code 式贴靠——收起只剩头，展开体占剩余高度） */
function SectionHead({ open, title, onToggle, right }: { open: boolean; title: string; onToggle: () => void; right?: React.ReactNode }) {
  return (
    <div
      onClick={onToggle}
      className={`flex items-center gap-1 px-2 py-1.5 shrink-0 select-none cursor-pointer border-t border-[var(--border-color)] text-[11px] font-semibold tracking-wide text-[var(--text-muted)] hover:bg-[var(--bg-hover)] first:border-t-0 ${open ? 'bg-[var(--bg-secondary)]' : ''}`}
    >
      {/* UI 优化条目3：单一 chevron + rotate 过渡（展开=向下 90°，收起=向右），替代瞬时双图标切换 */}
      <ChevronRight size={11} className={`shrink-0 transition-transform duration-200 ${open ? 'rotate-90' : ''}`} />
      <span className="truncate">{title}</span>
      {right && <span className="ml-auto flex items-center gap-0.5" onClick={e => e.stopPropagation()}>{right}</span>}
    </div>
  )
}

/** P3b：思考强度档位（与主进程 LlmInvokeRequest.effort 同口径） */
type Effort = 'off' | 'low' | 'medium' | 'high'
const EFFORT_LABEL: Record<Effort, string> = { off: '关闭', low: '低', medium: '中', high: '高' }

/** P3a（3-13）：回答锚点标题——取首行 markdown 标题（主进程已注入标题规则）；无标题退首行截断，再退「回答N」 */
function msgAnchorTitle(content: string, n: number): string {
  const lines = String(content ?? '').split('\n')
  for (const l of lines) {
    const m = /^\s{0,3}#{1,6}\s+(.+)/.exec(l)
    const t = m?.[1]?.replace(/[*`>]/g, '').trim()
    if (t) return t.slice(0, 40)
  }
  const first = (lines.find(l => l.trim().length > 0) ?? '').trim()
  return first ? first.slice(0, 28) : `回答 ${n + 1}`
}

/** L4 引用网络：从 AI 回答里抽出 `跳转：<知识点名>` 行（正文剔除，另渲染成跳转 chip） */
function splitJumps(content: string): { body: string; jumps: string[] } {
  const jumps: string[] = []
  const body = String(content ?? '').split('\n').filter((line) => {
    const m = /^\s*(?:跳转|跳转链接|回顾链接|回顾)[：:]\s*(.+?)\s*$/.exec(line)
    if (m) { jumps.push(m[1].replace(/[《》"']/g, '').trim()); return false }
    return true
  }).join('\n')
  return { body, jumps }
}

/**
 * 空态推荐动作（2026-11-19 输入区动效）：只**预填**不直接发送 ——
 * 教材内容敏感，误发的代价比多点一次 Enter 高；预填后光标落在末尾，改两个字就能发。
 */
const HERO_CHIPS: Array<{ label: string; prompt: string }> = [
  { label: '讲解要点', prompt: '请讲解本段的知识要点，先讲最核心的一条。' },
  { label: '举个例子', prompt: '给一个具体例子说明本段的内容。' },
  { label: '出两道题', prompt: '出两道题帮我巩固本段，先不要给答案。' },
  { label: '梳理脉络', prompt: '帮我梳理本段知识点之间的关系。' },
]

/**
 * 输入区控件抽屉的开合时长：与 `.kb-collapse` 的 `--dur-std`（220ms）同值。
 * 贴底钉底循环与 dock 位移过渡的「动画窗口」都按它算 —— 改 CSS 时长时同步这一个数。
 */
const COMPOSER_TRAY_ANIM_MS = 220
/**
 * 抽屉动画的「观测窗口」= 220ms 动画 + 80ms 余量。
 * `trayAnimating` 关窗与贴底钉底窗口**必须同源**（2026-11-23 竞态修复）：
 * 两个窗口不同源时，钉底循环会在 `trayAnimating` 关掉后多跑几十毫秒，
 * 期间用户上翻会被逐帧拽回底（且结束后 `stickRef` 仍被钉成 true）。
 */
const TRAY_ANIM_SETTLE_MS = COMPOSER_TRAY_ANIM_MS + 80

/** 名称归一（去书名号/引号/标点/空白，大小写不敏感）：让跳转 chip 容忍 AI 输出的写法差异（F3） */
function normName(s: string): string {
  return String(s ?? '').replace(/[《》「」『』""''\s·・,，.。:：;；!！?？、\-—_]/g, '').toLowerCase()
}

/** trace → 完成态过程摘要的行视图（思考行只在有 thinkingMs 时出现） */
function traceRows(steps?: AgentTraceStep[]): TraceRowView[] {
  return (steps ?? []).flatMap((st, j): TraceRowView[] => {
    if (st.kind === 'tool') {
      return [{
        key: `${j}-${st.name ?? 'tool'}`,
        kind: 'tool' as const,
        label: toolActionLabel(st.name),
        ok: st.ok !== false,
        durationMs: st.durationMs,
      }]
    }
    if (!st.thinkingMs || st.thinkingMs <= 0) return []
    return [{
      key: `${j}-llm`,
      kind: 'think' as const,
      label: '思考',
      ok: st.ok !== false,
      durationMs: st.thinkingMs,
    }]
  })
}

/**
 * 流式期间剥掉尾部**未闭合**的 ``` 围栏（quiz/plan/ask/profile 等协议块），
 * 防止半截 JSON 在正文里闪现；围栏闭合后自然恢复显示。
 * 规则：最后一个 ``` 之后若再无 ```，则截断到它之前（正规 Markdown 中围栏总是成对）。
 */
function stripOpenFence(text: string): string {
  const open = text.lastIndexOf('```')
  if (open === -1) return text
  return text.slice(open + 3).includes('```') ? text : text.slice(0, open)
}

interface UiMsg {
  id?: string
  role: 'user' | 'assistant'
  content: string
  /** P2 多模态：用户消息图片（乐观消息带 dataUrl；落库消息带 relPath） */
  images?: AgentImageRef[]
  /** AI 教学「对话」模式：本轮辅导方式（只写 assistant；旧消息无此字段 = 不显示徽标） */
  teachMode?: TutorTurnMode
  createdAt: string
  trace?: AgentTraceStep[]
}

/** UI 优化条目4：时间显示统一正则版（参照 AssistantPanel）——SQLite 'YYYY-MM-DD HH:MM:SS'(localtime) 直取数字、
 * 带时区 ISO 先转本地分量；解析失败返回 ''（时间段整体不渲染），杜绝 `new Date()` 构造 Invalid Date 上屏 */
function fmtTime(raw?: string | null): string {
  if (!raw) return ''
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(raw) && /Z$|[+-]\d{2}:?\d{2}$/.test(raw)) {
    const t = new Date(raw).getTime()
    if (Number.isNaN(t)) return ''
    const d = new Date(t)
    const p = (n: number) => String(n).padStart(2, '0')
    raw = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:00`
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(raw)
  if (!m) return ''
  const now = new Date()
  const sameDay = Number(m[1]) === now.getFullYear() && Number(m[2]) === now.getMonth() + 1 && Number(m[3]) === now.getDate()
  return sameDay ? `${m[4]}:${m[5]}` : `${m[2]}-${m[3]} ${m[4]}:${m[5]}`
}
/**
 * 上下文用量明细 9 段色板（2026-11-20 按用户示意图重做）。
 *
 * 选色口径：一律**中明度**（HSL L 40%~60%）+ 中饱和度，色相拉开 30°~40°。
 * 深色 #1e1e1e / 亮色 #fff / 昼夜浅绿 三种底上都是「一眼能分辨、又不刺眼」的填充色，
 * 因此**不做主题反色**（堆叠条是类别编码，夜里改成浅色会跟正文抢注意力）。
 * 顺序与 `CONTEXT_USAGE_CATEGORIES` 对齐：蓝 → 青 → 绿 → 琥珀 → 紫 → 粉 → 橙 → 靛 → 砖红。
 */
const CONTEXT_USAGE_COLORS: Record<ContextUsageKey, string> = {
  messages: 'hsl(212 62% 52%)',
  toolsDef: 'hsl(188 52% 42%)',
  toolsList: 'hsl(148 42% 40%)',
  skills: 'hsl(43 82% 40%)',
  system: 'hsl(268 48% 58%)',
  sources: 'hsl(330 52% 56%)',
  workspace: 'hsl(17 70% 50%)',
  ledger: 'hsl(235 42% 58%)',
  capability: 'hsl(0 50% 52%)',
}
/** 「其他」= 已用但没被任何分类覆盖（工具结果等）：中性灰，明暗都退在彩色后面 */
const CONTEXT_USAGE_OTHER_COLOR = 'hsl(0 0% 50%)'
/** 「剩余空间」= 空心点 + 弱化底，和彩色段明确区分「这是空位，不是内容」 */
const CONTEXT_USAGE_FREE_COLOR = 'color-mix(in srgb, var(--text-muted) 22%, transparent)'

/** UI 优化条目6B：中栏导航状态按会话持久化（`aiTeach.nav.{sessionId}`）。
 *  保活架构下切 Tab 不卸载组件，但模块实例重建会整树重置——
 *  以 localStorage 兜底，回到该会话即恢复到离开时的视图（文档阅读 > 逐页阅读 > 对话）。 */
type AiTeachNav = {
  /** 旧存档字段（2026-11-23 起只读兼容、不再写入 / 读取）：中栏文档 / 逐页阅读指针 */
  docRel?: string | null; readerRel?: string | null; readerPage?: number
  /**
   * 旧存档兼容（2026-11-23 工件栏退役）：历史上这里存过工件页签组与激活项。
   * 右侧查看器的页签已改为**全局持久化**，这些字段不再写入、不再读取；
   * 保留声明只为让老会话的 localStorage 存档照常 JSON.parse（不报错）。
   */
  arts?: Array<{ rel: string; kind: 'md' | 'html' | 'image' | 'mindmap' | 'pptx'; name?: string }>
  /** 旧存档：恢复页签组后的激活页签 rel（只读兼容，不再使用） */
  artActiveRel?: string | null
  /**
   * v3.1.2 条目7（会话准备态）：创建对话 → 首条消息之间的中间态快照。
   * - `started` 缺省/false = 仍停准备态；true = 已开讲（此后不再进准备态）
   * - `draft` 首条消息（用户编辑后的值；缺省回落场景 startPrompt）
   * - `srcOpen`/`reqOpen` 素材条 / 会话要求条折叠态（切回时还原到切走瞬间）
   *   ★ 2026-11-22：会话要求行内条已退役，`reqOpen` 只作**旧存档读兼容**保留（读到不报错、不再写回）。
   * 素材与约束内容不入快照——真相源是 SOURCE.md / CONSTRAINTS.md，实时读才不会丢外部变更。
   */
  prep?: { started?: boolean; draft?: string; srcOpen?: boolean; reqOpen?: boolean }
  /**
   * v3.2.0 第 20 项（画像更新建议节流）：用户忽略 / 应用一次后记账，
   * 窗口内（8 轮或 30 分钟，取先到）不再自动弹卡片 —— 忽略的留一个安静入口，已写入的不留。
   */
  profile?: ProfileThrottleState
}
/** 画像建议卡片的一行 = 一条变化条目 + 勾选态；`text` 可被用户就地改写（改过即以用户版本为准） */
type ProfRow = AiTeachProfileEntry & { checked: boolean }

function readNav(sid: string): AiTeachNav {
  try { return JSON.parse(String(localStorage.getItem(`aiTeach.nav.${sid}`) || '{}')) as AiTeachNav } catch { return {} }
}
function writeNav(sid: string, patch: AiTeachNav): void {
  try { localStorage.setItem(`aiTeach.nav.${sid}`, JSON.stringify({ ...readNav(sid), ...patch })) } catch { /* 隐私模式忽略 */ }
}
function clearNav(sid: string): void {
  try { localStorage.removeItem(`aiTeach.nav.${sid}`) } catch { /* ignore */ }
}

/** UI 优化条目12/13：```ask 围栏解析——对象 = 单题选择卡；数组 = 整卷模式（§13.1 诊断问答） */
type AskSingle = { kind: 'single'; id: string; question: string; options: string[]; allowCustom: boolean }
type AskExam = { kind: 'exam'; id: string; questions: Array<{ question: string; options: string[] }> }
type AskBlock = AskSingle | AskExam
function parseAskBlock(raw: string, id: string): AskBlock | null {
  // 条目13：宽容解析（全角瑕疵 + 字符串内未转义引号反向修复）——翻车主形态「题干内 "底分"」在修复层兜住
  const p: unknown = looseJsonParse(raw)
  if (p === null) return null
  try {
    const normOpts = (o: unknown): string[] =>
      Array.isArray(o) ? o.map(x => String(x)).filter(s => s.trim()).slice(0, 6) : []
    if (Array.isArray(p)) {
      const qs = (p as Array<Record<string, unknown>>)
        .map(q => ({ question: String(q?.question ?? '').slice(0, 120), options: normOpts(q?.options) }))
        .filter(q => q.question && q.options.length >= 2)
      return qs.length > 0 ? { kind: 'exam', id, questions: qs.slice(0, 8) } : null
    }
    if (p && typeof p === 'object' && String((p as Record<string, unknown>).question ?? '') && Array.isArray((p as Record<string, unknown>).options) && ((p as Record<string, unknown>).options as unknown[]).length >= 2) {
      const o = p as Record<string, unknown>
      return { kind: 'single', id, question: String(o.question), options: normOpts(o.options), allowCustom: o.allowCustom !== false }
    }
    return null
  } catch { return null }
}

/** B-46 客户端兜底：课程助手的 ask 不允许把用户留在助手会话里「开讲」。模型仍可能偶发，删掉坏选项并补左栏入口。 */
function sanitizeCourseAssistantAsk(block: AskBlock): AskBlock {
  if (block.kind !== 'single') return block
  const banned = /开讲|直接讲|继续讲|开始讲/
  const options = block.options.filter((o) => !banned.test(o))
  if (options.length === block.options.length) return block
  const rail = '去左栏开第 1 段（先做素材预检）'
  if (!options.includes(rail)) options.unshift(rail)
  if (options.length < 2) options.push('继续改大纲')
  return { ...block, options: options.slice(0, 6) }
}

/** 段会话兜底：交接只由「收尾本段」生成，过滤模型偶发的写交接 ask 选项。 */
function sanitizeSegmentAsk(block: AskBlock): AskBlock {
  if (block.kind !== 'single') return block
  const banned = /生成.*交接|写.*交接|整理.*交接|输出.*交接|做.*交接|handoff/i
  const options = block.options.filter((o) => !banned.test(o.replace(/\s+/g, '')))
  if (options.length === block.options.length) return block
  for (const safe of ['继续下一个知识点', '再看一个例子']) {
    if (!options.includes(safe)) options.push(safe)
  }
  return { ...block, options: options.slice(0, 6) }
}

export interface PendingAsk {
  question: string
  source?: { type: string; relPath: string; page: number; excerpt: string }
}

export function AiTeachingModule({ isActive, zenLevel = 0, onZenLevelChange, pendingAsk = null, onConsumePendingAsk }: { isActive?: boolean; zenLevel?: number; onZenLevelChange?: (n: number) => void; pendingAsk?: PendingAsk | null; onConsumePendingAsk?: () => void }) {
  // 输入卡外壳（v3.4.0 反馈轮：与 AI 助手共用 inputShells，设置 → 外观统一切换）
  const shell = useInputShell()
  const [sessions, setSessions] = useState<AgentSessionInfo[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [activeTitle, setActiveTitle] = useState('')
  const [messages, setMessages] = useState<UiMsg[]>([])
  const [input, setInput] = useState('')
  /** P2 多模态：教学面图片输入（与统一助手共用压缩 / 上限 / 粘贴 / 拖入逻辑） */
  const composerImages = useComposerImages()
  /**
   * input 的实时镜像（v3.1.2 性能修复）。根因：`doSend` 若直接闭包 `input`，则**每次击键**它都换新引用
   * → `retryQuiz`（deps=[doSend]）跟着换 → 每条 AI 消息的 `MarkdownPreview`（`React.memo`）**浅比较失败
   * → 整段 Markdown 全量重解析**（实测长回答 17.8ms/条：katex 16.4 + highlight 7.5；10 条会话 ≈55ms/击键、
   * 20 条 ≈110ms）。改读 ref 后 `doSend` 与输入解耦 → `retryQuiz` 稳定 → memo 恢复生效。
   * 安全性：`doSend()` 只从**用户事件**（Enter / 发送按钮）调用，必然晚于上一次 render+effect，
   * 故 ref 一定是最新值；无「setInput(x) 后同步 doSend()」的踩空路径（三处调用要么传显式文本、要么现读）。
   */
  const inputValueRef = useRef('')
  useEffect(() => { inputValueRef.current = input }, [input])
  // v3.1.1 条目10：/ 弹层（指令 + 已装 Skill）、Skill 显式调用 chip、压缩进行时占位
  const [slashSkills, setSlashSkills] = useState<SkillInfo[]>([])
  const [slashActive, setSlashActive] = useState(0)
  const [pickedSkill, setPickedSkill] = useState<SkillInfo | null>(null)
  const [compressing, setCompressing] = useState(false)
  /** 划词引用片段列表（「问 AI」收进输入区上方引用胶囊，不自动发送；随消息一起发出后一次性消费） */
  const [quotes, setQuotes] = useState<string[]>([])
  const [quotesOpen, setQuotesOpen] = useState(false)
  // 运行态 / 流式草稿 / 实时步骤统一来自 N-3 的会话桶（v3.15.3）：
  // 多个 AI 对话面共用同一份 store，切会话不再复用上一会话的单槽草稿。
  const [, bumpRun] = useReducer((x: number) => x + 1, 0)
  const pending = isSessionRunning(activeId)
  const runBucket = getRunBucket(activeId)
  const streamDraft = runBucket?.draft ?? null
  const liveSteps = runBucket?.liveSteps ?? []
  /**
   * 每条消息的「可渲染正文 + 跳转 chip」缓存（2026-11-19 卡顿优化）。
   *
   * 侧栏开合会让整个模块重渲染一次，而渲染体里对**每条**消息都要跑
   * `splitJumps`（整段 split/join + 逐行正则）再走一遍协议块正则。
   * 长对话下这一步是每次开合几毫秒到十几毫秒的纯 CPU，且结果与内容一一对应 ——
   * 按消息 id + 内容引用做缓存即可，内容变了自然失效。
   */
  /** 长对话才启用行级 content-visibility：短对话没有收益，估值反而可能让滚动条抖一下 */
  const longThread = messages.length > 24
  const msgParseCache = useRef(new Map<string, { src: string; body: string; jumps: string[] }>())
  /** 过程摘要行的缓存（同 parsedMsg：侧栏开合不该重算每条消息的 trace） */
  const traceCache = useRef(new Map<string, { src?: AgentTraceStep[]; rows: TraceRowView[] }>())
  const traceOf = useCallback((m: { id?: string; trace?: AgentTraceStep[] }): TraceRowView[] => {
    const key = m.id ?? ''
    const hit = traceCache.current.get(key)
    if (hit && hit.src === m.trace) return hit.rows
    const rows = traceRows(m.trace)
    traceCache.current.set(key, { src: m.trace, rows })
    return rows
  }, [])
  const parsedMsg = useCallback((m: { id?: string; content: string }): { body: string; jumps: string[] } => {
    const key = m.id ?? String(m.content.length)
    const hit = msgParseCache.current.get(key)
    if (hit && hit.src === m.content) return hit
    if (msgParseCache.current.size > 600) msgParseCache.current.clear()
    const raw = splitJumps(m.content)
    const rec = {
      src: m.content,
      body: raw.body.replace(/```(profile|plan|ask|outline|endcourse|teach|wrapup)[^\n]*\n[\s\S]*?```/g, ''),
      jumps: raw.jumps,
    }
    msgParseCache.current.set(key, rec)
    return rec
  }, [])

  // P3b（§3.8 第五轮 R12/R14）：本对话模型/思考强度覆盖（内存级，仅本对话生效）+ 整理成文档状态
  const convoLlm = useRef<Map<string, { modelId?: string; effort?: Effort }>>(new Map())
  const [convoModel, setConvoModel] = useState('')
  const [convoEffort, setConvoEffort] = useState<Effort>('off')
  /**
   * 模型菜单锚在触发按钮上（`useAnchoredMenu`，fixed 定位）：默认向下，底部装不下就翻到上方，
   * 并跟随滚动 / 改窗口重算。2026-11-21 用户反馈：挂在输入卡容器上会跑到面板右缘、离按钮很远，
   * 而且贴着窗口底会被裁 —— 所以回到「按钮附近 + 自动翻面」，但**不再就地 absolute**
   * （就地会被卡片的 overflow 与层叠上下文裁掉）。
   */
  const modelMenuTriggerRef = useRef<HTMLButtonElement>(null)
  const modelMenuRef = useRef<HTMLDivElement>(null)
  const modelMenu = useAnchoredMenu(modelMenuTriggerRef, modelMenuRef, 248)
  /**
   * 模型按钮的「收起 / 展开」（2026-11-24，参考 DeepTutor 工具栏图标化控件）：
   * 常态只留 Bot 图标（约 27px 宽，为输入区腾出空间），hover / 键盘聚焦 / 菜单打开时
   * 用 `.kb-collapse-x` 把「模型名 + · 思考强度 + Chevron」平滑展开；离开或关菜单后
   * 停留 1.2s 再收起 —— 刚选完模型时名字不会立刻消失。
   *
   * `useAnchoredMenu` 不吐 onClose 回调（外部点击 / Esc 在它内部收口），这里用
   * 「open 由 true 变 false」的边沿做一次补给 `linger()`；选中条目处另有一处显式调用。
   */
  const modelPill = useLingerExpand(modelMenu.open)
  const modelPillWasOpen = useRef(false)
  const modelPillOpening = useRef(false)
  useEffect(() => {
    if (modelPillWasOpen.current && !modelMenu.open) modelPill.linger()
    modelPillWasOpen.current = modelMenu.open
  }, [modelMenu.open, modelPill.linger])
  /**
   * 抽屉窄态「思考」气泡（2026-11-23 工具条图标化）：抽屉可用宽 < 380px 时，
   * 四档按钮由 CSS 容器查询收起，只剩「脑图标 + 当前档」一枚；点它在这里选档。
   * 与模型菜单同一套锚定逻辑（fixed + 自动翻面），避免被输入卡的 overflow 裁掉。
   */
  const effortMenuTriggerRef = useRef<HTMLButtonElement>(null)
  const effortMenuRef = useRef<HTMLDivElement>(null)
  const effortMenu = useAnchoredMenu(effortMenuTriggerRef, effortMenuRef, 132)
  /** P2 多模态：当前回答模型是否支持图片（null = 检测中；false = 已确认不支持） */
  const [visionChatOk, setVisionChatOk] = useState<boolean | null>(null)
  useEffect(() => {
    let alive = true
    llmVisionChatCapable(convoModel || '')
      .then(v => { if (alive) setVisionChatOk(v === true) })
      .catch(() => { if (alive) setVisionChatOk(false) })
    return () => { alive = false }
  }, [convoModel])
  const imageBlocked = composerImages.hasImages && visionChatOk === false
  const [modelCapable, setModelCapable] = useState(false)
  const [organized, setOrganized] = useState<Record<string, string>>({})
  // P4（§3.7/3.9）：左栏 VS Code 多分区（折叠贴靠+状态记忆）+ 侧栏整体收放 + 中栏文档阅读视图（方案 B）
  const [collapsedSec, setCollapsedSec] = useState<Record<string, boolean>>(() => { try { return JSON.parse(localStorage.getItem('aiTeach.sections.collapsed') || '{}') } catch { return {} } })
  const toggleSec = useCallback((k: string) => setCollapsedSec(prev => {
    const n = { ...prev, [k]: !prev[k] }
    localStorage.setItem('aiTeach.sections.collapsed', JSON.stringify(n))
    return n
  }), [])
  const [leftOpen, setLeftOpen] = useState(() => localStorage.getItem('aiTeach.leftOpen') !== '0')
  /** 资源管理器刷新（v3.2.0 条目④） */
  const [treeRefreshSeq, setTreeRefreshSeq] = useState(0)
  const [treeRefreshing, setTreeRefreshing] = useState(false)
  /** 树刷新统一入口（2026-11-26）：资源管理器 / 对话文件夹树 / 课程聚焦树三处共用，
   *  避免同一段 workspaceRefreshVault 逻辑抄三份。 */
  const refreshExplorerTree = useCallback(() => {
    if (treeRefreshing) return
    setTreeRefreshing(true)
    setTreeRefreshSeq(n => n + 1)
    void workspaceRefreshVault()
      .then(r => { if (r.error) showToast({ type: 'error', message: r.error }) })
      .catch(() => {})
      .finally(() => setTreeRefreshing(false))
  }, [treeRefreshing])
  /** 左栏「会话」三层树：章的展开态（本地记忆，与分区折叠分开存） */
  const [collapsedChap, setCollapsedChap] = useState<Record<string, boolean>>(() => { try { return JSON.parse(localStorage.getItem('aiTeach.rail.chapCollapsed') || '{}') } catch { return {} } })
  const toggleChap = useCallback((id: string) => setCollapsedChap(prev => {
    const n = { ...prev, [id]: !prev[id] }
    localStorage.setItem('aiTeach.rail.chapCollapsed', JSON.stringify(n))
    return n
  }), [])
  /** 左栏「零散对话」组展开态（3.14 已删除该组；保留 state 避免旧 localStorage 读取报错） */
  const [rightOpen, setRightOpen] = useState(() => localStorage.getItem('aiTeach.rightOpen') !== '0')
  /** 右栏可见态（v3.8.0 §二改：右栏 = 素材 / 支线 两分区；工件已是中栏右侧独立分栏）。
   *  rightOpen=用户意图态（持久），srcVisible=渲染态；openRail() 两态同步置 true */
  const [srcVisible, setSrcVisible] = useState(() => localStorage.getItem('aiTeach.rightOpen') !== '0')
  /**
   * P4 右侧查看器（网页 / 笔记 / 书架 / 旁问 / 文件）取代右栏：
   *   srcVisible 继续当「查看器开合」用（含持久化与 Ctrl+Alt+B）；
   *   viewerReq 是一次性「切页签 + 打开内容」请求（外链、素材点击、AI 产物、样式 chip 都走它）；
   *   请求形状由 `right-viewer/paneContracts.ts` 冻结（`ViewerOpenRequest`），宿主只补 seq。
   *   viewerW 是面板实际宽度（壳上报），中栏靠它让位。
   */
  const [viewerReq, setViewerReq] = useState<ViewerOpenRequest | null>(null)
  const viewerSeqRef = useRef(0)
  const requestViewer = useCallback((req: Omit<ViewerOpenRequest, 'seq'>) => {
    viewerSeqRef.current += 1
    setViewerReq({ ...req, seq: viewerSeqRef.current })
    setRightOpen(true); setSrcVisible(true)
    try { localStorage.setItem('aiTeach.rightOpen', '1') } catch { /* ignore */ }
  }, [])
  const [viewerTab, setViewerTab] = useState<ViewerTabKey>('web')
  const [viewerW, setViewerW] = useState(0)
  /** 查看器活动页签对应的仓库相对路径（左栏文件树回显高亮；null = 没有活动文件） */
  const [viewerActiveRel, setViewerActiveRel] = useState<string | null>(null)
  /** sendText 在 useCallback 里读「右栏是否有资料」（自动路由 hasMaterial）——用 ref 避免把回调身份绑到面板状态上 */
  const viewerActiveRelRef = useRef<string | null>(null)
  useEffect(() => { viewerActiveRelRef.current = viewerActiveRel }, [viewerActiveRel])
  /**
   * 中栏 reserve = `中栏左缘 + VIEWER_MIN_MIDDLE_WIDTH`（查看器宽度上限的唯一依据）。
   *
   * 左缘由中栏 `<section>` 实测 —— 它天然包含活动栏 + 左栏（展开 / 折叠 / 拖宽都算在内），
   * 取不到时回退 `63 + 248 + 420`。触发源有两路：左栏 `onWidthChange` + 中栏 ResizeObserver
   * （窗口缩放 / 左栏折叠动画 / 拖宽都会让中栏边界动）。
   */
  const [viewerReserve, setViewerReserve] = useState<number>(() => viewerReserveWidth(null))
  const middleSectionRef = useRef<HTMLElement | null>(null)
  const middleRoRef = useRef<ResizeObserver | null>(null)
  const syncViewerReserve = useCallback(() => {
    const el = middleSectionRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    // Tab 保活（display:none）时 rect 是 0×0、left=0 —— 当成真实左缘会把 reserve 算小，
    // 切回本 Tab 时再被 RO 纠正，中间会白闪一次宽度；这里直接跳过。
    if (!(rect.width > 0)) return
    const next = viewerReserveWidth(rect.left)
    // 亚像素抖动不写 state：ResizeObserver 在过渡动画里会连续回调
    setViewerReserve((prev) => (Math.abs(prev - next) < 0.5 ? prev : next))
  }, [])
  /** 回调 ref：section 随分支挂载 / 卸载时自动接上 / 断开 ResizeObserver（不依赖 effect 顺序） */
  const attachMiddleSection = useCallback((el: HTMLElement | null) => {
    middleSectionRef.current = el
    middleRoRef.current?.disconnect()
    middleRoRef.current = null
    if (!el) return
    syncViewerReserve()
    if (typeof ResizeObserver === 'undefined') return
    // border-box：查看器拖宽只改中栏 padding，不触发；中栏**左缘**移动才触发
    const ro = new ResizeObserver(() => syncViewerReserve())
    ro.observe(el, { box: 'border-box' })
    middleRoRef.current = ro
  }, [syncViewerReserve])
  /** 当前仓库 rootId（查看器只传 rootId + relPath，绝不接触绝对路径） */
  const [vaultRootId, setVaultRootId] = useState('')
  useEffect(() => {
    void workspaceGetCurrent().then((cur) => setVaultRootId(String((cur as { rootId?: string } | null)?.rootId ?? ''))).catch(() => {})
  }, [])
  /** 主线最后一条 AI 回答（旁问「锚定第 N 条」的落点） */
  const lastAssistantId = useMemo(() => [...messages].reverse().find((m) => m.role === 'assistant')?.id ?? '', [messages])
  const toggleSide = (side: 'left' | 'right') => {
    if (side === 'left') { const v = !leftOpen; setLeftOpen(v); localStorage.setItem('aiTeach.leftOpen', v ? '1' : '0') }
    else { const v = !rightOpen; setRightOpen(v); localStorage.setItem('aiTeach.rightOpen', v ? '1' : '0'); setSrcVisible(v) }
  }
  /** 展开右栏（保持上次分区，只把面板拉出来——贴边条 / Ctrl+Alt+B 专用） */
  const openRail = () => { setRightOpen(true); localStorage.setItem('aiTeach.rightOpen', '1'); setSrcVisible(true) }
  // Ctrl+B 切左侧栏 / Ctrl+Alt+B 切右侧栏（2026-09-08 用户反馈补齐，对齐 VS Code 侧栏习惯）。
  // 模块级快捷键：仅本模块激活时生效；焦点在输入控件内不拦截；deps 随开合状态刷新闭包
  useEffect(() => {
    if (!isActive) return
    const onKey = (e: KeyboardEvent): void => {
      if (!e.ctrlKey || e.key.toLowerCase() !== 'b') return
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      e.preventDefault()
      if (e.altKey) { if (!srcVisible) openRail(); else toggleSide('right') } // 自动收起态下快捷键=展开（意图态已 true，翻转逻辑不适用）
      else toggleSide('left')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, leftOpen, rightOpen, srcVisible])
  const [aiTeachRoot, setAiTeachRoot] = useState('AI教学')
  /* ---------- 统一文件入口（规划 docs/ai-teaching-right-viewer-unify-plan.md §4.2 / §7.1）----------
     右侧只有一个查看器：左栏文件树 / 素材 / 对话产物 / 导图节点 ref 全部经 openViewerFile 进查看器页签。
     分派口径：md / txt → 笔记页签（默认预览）；json 读一次内容判思维导图；html / 图片 / pptx → 文件页签；
     pdf / epub / fb2 → 书架页签；其它维持现状，交给系统程序打开。
     silent = 会话恢复 / 批量路径专用：文件已被删 / 读失败静默跳过，不弹错误 Toast。 */
  /** 是否有 AI 产物「生成中」占位挂在查看器里（壳侧状态不在宿主；收尾兜底清占位时用来避免无谓地打开查看器） */
  const generatingArtifactRef = useRef(false)
  const openViewerFile = useCallback(async (rel: string, opts?: { name?: string; title?: string; page?: number; silent?: boolean }) => {
    const fileName = opts?.name || opts?.title || rel.split('/').pop() || rel
    if (/\.pptx$/i.test(rel)) {
      requestViewer({ tab: 'file', fileKind: 'pptx', relPath: rel, name: fileName, page: opts?.page })
      return
    }
    if (/\.html?$/i.test(rel)) {
      requestViewer({ tab: 'file', fileKind: 'html', relPath: rel, name: fileName })
      return
    }
    // 生图产物（v3.6.0 阶段二）：png/jpg… → 图片页签。
    // ★ 必须排在「读文本 → 笔记页签」的兜底**之前**：图片按文本读只会得到一段乱码，而且不报错。
    if (isRenderableImagePath(rel)) {
      requestViewer({ tab: 'file', fileKind: 'image', relPath: rel, name: fileName })
      return
    }
    if (/\.(?:pdf|epub|fb2)$/i.test(rel)) {
      requestViewer({ tab: 'books', relPath: rel, name: fileName })
      return
    }
    if (/\.(?:md|markdown|txt)$/i.test(rel)) {
      requestViewer({ tab: 'notes', relPath: rel, name: fileName, previewDefault: true })
      return
    }
    if (/\.json$/i.test(rel)) {
      const cur = await workspaceGetCurrent().catch(() => null)
      const rootId = (cur as { rootId?: string } | null)?.rootId
      if (!rootId) { if (!opts?.silent) showToast({ type: 'error', message: '尚未打开仓库' }); return }
      const r = await workspaceReadFile(rootId, rel).catch(() => null)
      if (!r || typeof r.content !== 'string') { if (!opts?.silent) showToast({ type: 'error', message: '读取文档失败' }); return }
      // 思维导图 JSON：按内容识别（kind:"mindmap"）→ 文件页签（导图）；其余当笔记预览
      if (looksLikeMindMap(r.content)) {
        requestViewer({ tab: 'file', fileKind: 'mindmap', relPath: rel, name: fileName })
        return
      }
      requestViewer({ tab: 'notes', relPath: rel, name: fileName, previewDefault: true })
      return
    }
    // 其它（zip / docx…）：维持现状，交给编辑器 / 系统程序
    window.dispatchEvent(new CustomEvent('kb-open-note', { detail: { relPath: rel, from: 'aiTeaching' } }))
  }, [requestViewer])
  useEffect(() => { void getSettingRaw('aiTeachRootDir').then(v => { const s = String(v ?? '').trim(); if (s) setAiTeachRoot(s) }).catch(() => {}) }, [])
  // / 弹层 Skill 组候选（v3.1.1 条目10）：模块挂载时拉一次（安装/停用在设置页，低频变化）
  useEffect(() => { aiToolsListSkills().then(r => setSlashSkills(r.skills)).catch(() => setSlashSkills([])) }, [])

  // ---------- P5 工作区两层（§3.2-6；3-6/3-8 按建议：元数据入仓库 .knowbase、跟随当前激活仓库） ----------
  const [wsList, setWsList] = useState<AiTeachWorkspaceInfo[]>([])
  const [wsSessionMap, setWsSessionMap] = useState<Record<string, string>>({})
  const [lastWsId, setLastWsId] = useState<string | null>(null)
  const [activeWs, setActiveWs] = useState<string | null>(null) // null = 工作区选择页（3-38：默认记住上次直接进，仅首次/无记忆时可见）
  const activeWsRef = useRef<string | null>(null)
  useEffect(() => { activeWsRef.current = activeWs }, [activeWs])
  /* ---------- AI 教学「对话」模式（不建课，直接拿资料问；方案 docs/ai-teaching-tutor-mode-plan.md） ----------
     容器 = 左会话列表 + 中聊天 + 右查看器（复用工作区外壳，只换左栏内容与顶栏面包屑）。
     `tutorActive` 与 `activeWs` 互斥：对话模式不归任何工作区（主进程也不写 sessionWs）。 */
  const [tutorActive, setTutorActive] = useState(false)
  const tutorActiveRef = useRef(false)
  useEffect(() => { tutorActiveRef.current = tutorActive }, [tutorActive])
  /** 左栏会话搜索 / 行内改名 / 新建中 */
  const [tutorSearch, setTutorSearch] = useState('')
  const [tutorRenamingId, setTutorRenamingId] = useState<string | null>(null)
  const [tutorRenameDraft, setTutorRenameDraft] = useState('')
  const [tutorCreating, setTutorCreating] = useState(false)
  /** 左栏「会话文件树」：正在看哪个会话的落盘文件夹（null = 看会话列表）。
   *  列表块用 display:none 保挂载（滚动 / 搜索 / 分组展开状态不重置），树块懒挂载。 */
  const [tutorTreeSid, setTutorTreeSid] = useState<string | null>(null)
  /** 该会话文件夹相对 `aiTeachRoot` 的子路径（由 aiTeachSessionFolder 的仓库相对路径去掉前缀；
   *  '' = 文件夹就是产物根本身；null = 尚未解析出来） */
  const [tutorTreeSubRel, setTutorTreeSubRel] = useState<string | null>(null)
  /* ---------- 课程模式「只看当前对话的文件夹」（2026-11-26）----------
     资源管理器分区头的「聚焦」入口 → 左栏整体切成当前对话的落盘文件夹树；
     返回恢复「课程 + 资源管理器」（普通态用 display:none 保挂载），段 / 复习 / 助手切换时自动跟随。
     `focusFolderSubRel` = 相对 aiTeachRoot 的子路径；null = 尚未解析 / 没有文件夹。 */
  const [focusTreeOn, setFocusTreeOn] = useState(false)
  const [focusFolderSubRel, setFocusFolderSubRel] = useState<string | null>(null)
  const [focusFolderResolving, setFocusFolderResolving] = useState(false)
  /** 本轮辅导方式（`auto` 只在渲染层存在；发送后回 auto） */
  const [tutorMode, setTutorMode] = useState<TutorUiMode>('auto')
  /** 当前阅读上下文（R 段发布：PDF 当前页 / EPUB 当前章节）；资料 chip 与自动路由共用 */
  const readingCtx = useSyncExternalStore(subscribeReadingContext, getReadingContext)
  /** 「对话」模式：消息数组里最后一条 assistant 的下标（解题动作行只挂这一条） */
  const lastAssistantIdx = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) if (messages[i].role === 'assistant') return i
    return -1
  }, [messages])
  /** 解题动作行：最后一条 assistant 且本轮方式 = solve；其后再无 assistant 才挂（方案 §六-3） */
  const tutorSolveRowIdx = tutorActive && !pending && lastAssistantIdx >= 0 && messages[lastAssistantIdx]?.teachMode === 'solve'
    ? lastAssistantIdx
    : -1
  /** 资料 chip：文件名（右栏当前资料优先，退回查看器活动文件）+ 页码 / 章节 */
  const tutorMaterialName = readingCtx
    ? (readingCtx.relPath.split('/').pop() || readingCtx.relPath)
    : viewerActiveRel ? (viewerActiveRel.split('/').pop() || viewerActiveRel) : ''
  const tutorMaterialMeta = readingCtx?.page ? `第 ${readingCtx.page} 页` : (readingCtx?.label ?? '')
  const wsMapRef = useRef<Record<string, string>>({})
  useEffect(() => { wsMapRef.current = wsSessionMap }, [wsSessionMap])
  const [wsSearch, setWsSearch] = useState('')
  const [wsSwitcherOpen, setWsSwitcherOpen] = useState(false)
  // 3.26 选择页主从布局：左列表选中 → 右预览（单击选中，双击 / 按钮 / Enter 进入）
  const [selWsId, setSelWsId] = useState<string | null>(null)
  /** 结课流程整页视图：{ 工作区 id, 起始步 }；null = 不在流程里 */
  const [endFlow, setEndFlow] = useState<{ wsId: string; step: 1 | 2 | 3 } | null>(null)
  /** 结课报告抽屉 */
  const [endReportWs, setEndReportWs] = useState<string | null>(null)
  /** 已结课预览的按需状态（沉淀份数 / 报告摘要 / 助手会话） */
  const [selEndState, setSelEndState] = useState<AiTeachEndState | null>(null)
  const [endStateSeq, setEndStateSeq] = useState(0)
  /** 已结课分组展开态（默认展开；搜索时强制展开） */
  const [doneOpen, setDoneOpen] = useState(true)
  /** 行内新建（列表底） */
  const [wsCreating, setWsCreating] = useState(false)
  const [wsCreateName, setWsCreateName] = useState('')
  const [wsCreateErr, setWsCreateErr] = useState('')
  const [wsCreateBusy, setWsCreateBusy] = useState(false)
  /** 行内改名（预览标题） */
  const [wsRenaming, setWsRenaming] = useState(false)
  const [wsRenameName, setWsRenameName] = useState('')
  const [wsRenameErr, setWsRenameErr] = useState('')
  const [wsRenameBusy, setWsRenameBusy] = useState(false)
  /** 行内删除确认（覆盖预览面板） */
  const [wsConfirmDel, setWsConfirmDel] = useState(false)
  const [wsDelBusy, setWsDelBusy] = useState(false)
  /** 刚创建的行：进场动画只放一次 */
  const [wsNewId, setWsNewId] = useState<string | null>(null)
  const wsListRef = useRef<HTMLDivElement | null>(null)
  const refreshWorkspaces = useCallback(async () => {
    const r = await aiTeachListWorkspaces().catch(() => null)
    if (!r) return
    setWsList(r.workspaces); setWsSessionMap(r.sessionWs); setLastWsId(r.lastWorkspaceId)
    setEndStateSeq(v => v + 1)
  }, [])
  useEffect(() => { void refreshWorkspaces() }, [refreshWorkspaces])
  // ---------- 课程（3.14：课程 = 工作区；章 → 知识点；段）----------
  const [courseState, setCourseState] = useState<AiTeachCourseState | null>(null)
  const courseStateRef = useRef<AiTeachCourseState | null>(null)
  useEffect(() => { courseStateRef.current = courseState }, [courseState])
  /** 课程助手会话 id（整门课唯一；打开课程助手时指向它） */
  const [assistantSid, setAssistantSid] = useState<string | null>(null)
  /** 当前段会话 id（null = 不在段里） */
  const [activeSegmentSid, setActiveSegmentSid] = useState<string | null>(null)
  /** 当前段内聚焦知识点 */
  const [activeUnitId, setActiveUnitId] = useState<string | null>(null)
  /** 当前段状态：ended → 只读 */
  const [segmentStatus, setSegmentStatus] = useState<'open' | 'ended'>('open')
  /**
   * 收尾本段的两段式确认落点（2026-11-22 A 线）：'rail' = 左栏当前段行下方，'card' = 带 ```wrapup 围栏的那条回复里。
   * 两处**原位互换**成「确认收尾 / 取消」，不再一键冻结（铁律 25：行内化，不用模态）；Esc 取消。
   */
  const [endConfirm, setEndConfirm] = useState<'rail' | 'card' | null>(null)
  /** 当前打开的章末复习课所属章 id（null = 不在复习课） */
  const [courseReviewChapter, setCourseReviewChapter] = useState<string | null>(null)
  /** 开段预检：{ 章 id, 被点的知识点, 上一段交接 } */
  const [preflight, setPreflight] = useState<{ chapterId: string; unitId: string; prevHandoff: string } | null>(null)
  const [preflightBusy, setPreflightBusy] = useState(false)
  /** 右栏素材按需加载（getSources 不随 courseState 每轮拉） */
  const [sourcePayload, setSourcePayload] = useState<AiTeachSourcesPayload | null>(null)
  const [sourceLoading, setSourceLoading] = useState(false)
  const [railSearch, setRailSearch] = useState('')
  /** 当前章（左栏展开 / 右栏素材归属） */
  const [activeChapterState, setActiveChapterState] = useState<string | null>(null)
  /** 上段交接内容（界面条） */
  const [prevHandoff, setPrevHandoff] = useState('')
  /** prevHandoff 归属的段会话：切段时旧文本不闪到新段 */
  const [prevHandoffSid, setPrevHandoffSid] = useState<string | null>(null)
  const [handoffOpen, setHandoffOpen] = useState(true)
  const courseEnabled = !!activeWs && activeWs !== '__none__'
  const courseReadonly = !!activeSegmentSid && activeId === activeSegmentSid && segmentStatus === 'ended'
  /** 已结课：章节 / 大纲只读，课程助手仍可用 */
  const courseEnded = !!courseState?.endedAt
  /** 收尾确认只对「当前正在看的这一段」有意义：切会话 / 切段 / 段状态变化即撤回，绝不串到别的段 */
  useEffect(() => { setEndConfirm(null) }, [activeId, activeSegmentSid, segmentStatus, courseEnded])
  const courseUnits = useMemo(() => (courseState?.outline?.chapters ?? []).flatMap(c => c.units), [courseState])
  /** L4 引用网络：知识点名（归一化） → 最近已收尾段 / 旧总结篇（跳转 chip 点击打开） */
  const courseJumpByName = useMemo(() => {
    const m = new Map<string, { sid?: string; rel?: string }>()
    for (const c of courseState?.outline?.chapters ?? []) for (const u of c.units) {
      const hit = latestEndedSegmentOfUnit(courseState?.lessons, u.id)
      const rel = courseState?.progress[u.id]?.summaryRel
      if (hit?.sessionId) m.set(normName(u.name), { sid: hit.sessionId })
      else if (rel) m.set(normName(u.name), { rel })
    }
    return m
  }, [courseState])
  const reloadCourse = useCallback(async () => {
    const ws = activeWsRef.current
    if (!ws || ws === '__none__') { setCourseState(null); return }
    const s = await aiTeachCourseGetState(ws).catch(() => null)
    courseStateRef.current = s ?? null
    setCourseState(s ?? null)
  }, [])
  const reloadSources = useCallback(async () => {
    const ws = activeWsRef.current
    if (!ws || ws === '__none__') { setSourcePayload(null); return }
    setSourceLoading(true)
    const s = await aiTeachCourseGetState(ws).catch(() => null)
    if (s) { courseStateRef.current = s; setCourseState(s) }
    const r = await aiTeachCourseGetSources(ws).catch(() => null)
    setSourcePayload(r ?? null)
    setSourceLoading(false)
  }, [])
  useEffect(() => {
    if (activeWs && activeWs !== '__none__') return
    setActiveSegmentSid(null); setActiveUnitId(null); setSegmentStatus('open'); setCourseReviewChapter(null)
    setAssistantSid(null); setPreflight(null); setSourcePayload(null); setRailSearch('')
    setActiveChapterState(null)
    courseStateRef.current = null
    setCourseState(null)
  }, [activeWs])
  useEffect(() => {
    const off = onAiTeachCourseRefresh((p) => { if (p.wsId === activeWsRef.current) { void reloadCourse(); if (sourcePayload) void reloadSources() } })
    return off
  }, [reloadCourse, reloadSources, sourcePayload])
  // 上段交接：当前会话 = 段时读取；首轮对话前展示，发出首条用户消息后收起卸载
  useEffect(() => {
    const sid = activeId
    const lesson = sid ? courseState?.lessons[sid] : null
    if (!lesson || !sid) { setPrevHandoff(''); setPrevHandoffSid(null); return }
    let alive = true
    aiTeachCourseReadPrevHandoff(sid)
      .then((r) => {
        if (!alive) return
        setPrevHandoff(r?.ok ? (r.text ?? '') : '')
        setPrevHandoffSid(sid)
        setHandoffOpen(true)
      })
      .catch(() => {
        if (!alive) return
        setPrevHandoff('')
        setPrevHandoffSid(sid)
      })
    return () => { alive = false }
  }, [activeId, courseState?.lessons])
  const wsActive = activeWs && activeWs !== '__none__' ? wsList.find(w => w.id === activeWs) ?? null : null
  const wsTreeSeg = (() => {
    if (!wsActive) return ''
    const p = `${aiTeachRoot}/`
    return wsActive.folderRel.startsWith(p) ? wsActive.folderRel.slice(p.length) : wsActive.folderRel
  })()
  const treeBase = wsTreeSeg ? `${aiTeachRoot}/${wsTreeSeg}` : aiTeachRoot
  /**
   * 性能（v3.1.2）：左栏文件树 / 素材的打开回调**提到 useCallback**——它们原来是调用点的内联箭头，
   * 每次渲染都是新引用，会让下面两个子组件的 `React.memo` 恒失效（输入框击键时整棵树白重渲染）。
   * 依赖仅为 `treeBase`（字符串，按值稳定）与 `openViewerFile`（useCallback）。
   */
  const treeOpenArt = useCallback((rel: string) => { void openViewerFile(`${treeBase}/${rel}`) }, [openViewerFile, treeBase])
  const treeOpenExternal = useCallback((rel: string) => {
    window.dispatchEvent(new CustomEvent('kb-open-note', { detail: { relPath: `${treeBase}/${rel}`, from: 'aiTeaching' } }))
  }, [treeBase])
  /* 会话文件树（2026-11-24）：树根 = 该会话自己的文件夹（不再是工作区段）。
     打开回调同样提到 useCallback —— 依赖只有派生出来的 base 字符串与 openViewerFile，保持 memo 有效。 */
  const tutorTreeBase = tutorTreeSubRel ? `${aiTeachRoot}/${tutorTreeSubRel}` : aiTeachRoot
  const tutorTreeActiveRel = useMemo(() => {
    if (!viewerActiveRel || tutorTreeSubRel === null) return null
    const prefix = `${aiTeachRoot}/${tutorTreeSubRel}/`
    return viewerActiveRel.startsWith(prefix) ? viewerActiveRel.slice(prefix.length) : null
  }, [viewerActiveRel, tutorTreeSubRel, aiTeachRoot])
  const tutorTreeOpenArt = useCallback((rel: string) => { void openViewerFile(`${tutorTreeBase}/${rel}`) }, [openViewerFile, tutorTreeBase])
  const tutorTreeOpenExternal = useCallback((rel: string) => {
    window.dispatchEvent(new CustomEvent('kb-open-note', { detail: { relPath: `${tutorTreeBase}/${rel}`, from: 'aiTeaching' } }))
  }, [tutorTreeBase])
  /* 课程模式聚焦树（2026-11-26）：与对话模式同一套 AiTeachFileTree，根换成当前对话的文件夹。 */
  const focusTreeBase = focusFolderSubRel ? `${aiTeachRoot}/${focusFolderSubRel}` : aiTeachRoot
  const focusTreeActiveRel = useMemo(() => {
    if (!viewerActiveRel || focusFolderSubRel === null) return null
    const prefix = `${focusTreeBase}/`
    return viewerActiveRel.startsWith(prefix) ? viewerActiveRel.slice(prefix.length) : null
  }, [viewerActiveRel, focusFolderSubRel, focusTreeBase])
  const focusTreeOpenArt = useCallback((rel: string) => { void openViewerFile(`${focusTreeBase}/${rel}`) }, [openViewerFile, focusTreeBase])
  const focusTreeOpenExternal = useCallback((rel: string) => {
    window.dispatchEvent(new CustomEvent('kb-open-note', { detail: { relPath: `${focusTreeBase}/${rel}`, from: 'aiTeaching' } }))
  }, [focusTreeBase])
  /** 聚焦树标题旁的来源标签：本段 / 复习 / 助手 / 对话 */
  const focusKindLabel = activeId === activeSegmentSid ? '本段'
    : (courseReviewChapter && courseState?.reviews?.[courseReviewChapter]?.sessionId === activeId) ? '复习'
      : activeId === assistantSid ? '助手' : '对话'
  /**
   * v3.1.2 条目11 P4：**已升格支线**（lane==='main' 且带 parentSessionId）跟随父行缩进。
   * 支线本身不分配工作区，故从**全量** sessions 里按父行归属；父行不在当前工作区视图时不出现（旧行为）。
   */
  /** 左栏课程树数据（章 → 段 → 知识点 → 复习状态；不再有会话行） */
  const railChapters: RailChapterInput[] = useMemo(() => {
    const lessons = courseState?.lessons ?? {}
    return (courseState?.outline?.chapters ?? []).map((c) => {
      const ids = c.units.map((u) => u.id)
      const review = reviewState(c.id, ids, courseState?.progress ?? {}, lessons, courseState?.reviews ?? {})
      const activeIds = activeSegmentSid && lessons[activeSegmentSid]?.status === 'open' ? lessonUnitIds(lessons[activeSegmentSid]) : []
      // unit → 段：open 优先，其次 order 最大；左栏只显示一个归属，避免同一知识点重复出现。
      const byUnit = new Map<string, { sessionId: string; lesson: ProgressLessonLike }>()
      for (const s of chapterSegments(lessons, ids)) {
        for (const uid of lessonUnitIds(s.lesson)) {
          if (!ids.includes(uid)) continue
          const prev = byUnit.get(uid)
          if (!prev) { byUnit.set(uid, s); continue }
          const prevOpen = prev.lesson.status === 'open'
          const nextOpen = s.lesson.status === 'open'
          if (nextOpen && !prevOpen) byUnit.set(uid, s)
          else if (nextOpen === prevOpen && (Number(s.lesson.order) || 0) >= (Number(prev.lesson.order) || 0)) byUnit.set(uid, s)
        }
      }
      return {
        id: c.id,
        name: c.name,
        review,
        units: c.units.map((u) => {
          const seg = byUnit.get(u.id)
          return {
            id: u.id,
            name: u.name,
            learned: unitLearned(u.id, courseState?.progress, lessons),
            active: activeUnitId === u.id && !!activeSegmentSid && activeIds.includes(u.id),
            inSegment: seg?.lesson.status === 'open',
            segmentId: seg?.sessionId ?? null,
            segmentOrder: seg ? (Number(seg.lesson.order) || 0) : null,
            segmentStatus: seg?.lesson.status ?? null,
          }
        }),
      }
    })
  }, [courseState, activeSegmentSid, activeUnitId])
  const railVisible = useMemo(() => buildCourseRail(railChapters, railSearch), [railChapters, railSearch])
  const railActiveChapter = useMemo(() => pickRailChapter(railChapters, activeChapterState), [railChapters, activeChapterState])
  const activeSegment = activeSegmentSid ? courseState?.lessons[activeSegmentSid] ?? null : null
  const preflightChapter = preflight ? courseState?.outline?.chapters.find((c) => c.id === preflight.chapterId) ?? null : null
  const preflightUnits = useMemo(() => (preflightChapter?.units ?? []).map((u) => ({
    id: u.id,
    name: u.name,
    learned: unitLearned(u.id, courseState?.progress, courseState?.lessons),
    // 默认选点按章内先修拓扑序：requires 必须随 unit 一起进预检，丢了就退化成纯行序
    requires: u.requires,
  })), [preflightChapter, courseState])
  const preflightAssignments = preflight ? sourcePayload?.assignments[preflight.chapterId] ?? [] : []
  const preflightSources = sourcePayload?.sources ?? []
  // ---- Token 消耗统计（月度走 llm:getUsage）----
  const [usage, setUsage] = useState<LlmUsageInfo | null>(null)
  const [defaultModel, setDefaultModel] = useState('')
  const [tokenOpen, setTokenOpen] = useState(false)
  // UI 优化条目9③：输入区用量指示档位（off/compact/detailed）+ 上下文窗口（圆环分母，0=退化纯数字）
  const [usageDetail, setUsageDetail] = useState<'off' | 'compact' | 'detailed'>('compact')
  const [ctxWindow, setCtxWindow] = useState(0)
  // UI 优化条目9②：本轮 system 注入分段（按会话存，主进程随结果回传；用于构成摘要）
  const [injectionMap, setInjectionMap] = useState<Record<string, AiTeachInjectionStats>>({})
  const readUsageSettings = useCallback(() => {
    void getSettingRaw('ctxUsageDetail').then(v => { const s = String(v ?? 'compact'); setUsageDetail(s === 'off' || s === 'detailed' ? s : 'compact') }).catch(() => null)
    void getSettingRaw('ctxWindow').then(v => setCtxWindow(Math.max(0, Math.floor(Number(v) || 0)))).catch(() => null)
  }, [])
  useEffect(() => { readUsageSettings() }, [readUsageSettings])
  useEffect(() => { if (isActive) readUsageSettings() }, [isActive, readUsageSettings])
  useEffect(() => {
    void llmGetUsage().then(setUsage).catch(() => null)
    void getSettingRaw('defaultChatModel').then(v => setDefaultModel(String(v ?? ''))).catch(() => {})
  }, [])
  // P1：主进程侧不可静默的提示（根目录改名迁移失败/目标占用等）
  useEffect(() => onAiTeachNotice((msg) => { if (msg) showToast({ type: 'warning', message: msg }) }), [])
  /**
   * 2026-11-22 A 线改版：会话要求（CONSTRAINTS.md）的顶栏弹层 / 行内条 / 560px 模态全部退役，
   * 入口收敛为输入区工具条最左的「要求」pill（右栏笔记页签就地编辑）；本模块不再持有要求正文副本
   * ——真相源只有文件，读写归右栏与主进程。
   *
   * P4（2026-11-19 拍板）：右栏退役 —— 进度 / 素材 / 本次改动 按方案 §7.2 A 分流：
   *   进度 → 左栏课程树（2026-11-22 起顶栏「进度」浮层一并退役）；
   *   素材 → 左栏资源管理器表头「文件 / 素材」分段；
   *   本次改动 → 2026-11-23 起直接下线（回看聊天记录即可）。
   * 查看器（网页/笔记/书架/旁问/文件）占用原来的右栏位置。
   */
  const [explorerSeg, setExplorerSeg] = useState<'files' | 'sources'>(() => (localStorage.getItem('aiTeach.explorerSeg') === 'sources' ? 'sources' : 'files'))
  useEffect(() => { try { localStorage.setItem('aiTeach.explorerSeg', explorerSeg) } catch { /* ignore */ } }, [explorerSeg])
  useEffect(() => {
    if (!railActiveChapter) return
    setCollapsedChap(prev => {
      let changed = false
      const n = { ...prev }
      for (const c of railChapters) {
        if (n[c.id] === undefined) { n[c.id] = c.id !== railActiveChapter; changed = true }
      }
      if (n[railActiveChapter] !== false) { n[railActiveChapter] = false; changed = true }
      if (!changed) return prev
      try { localStorage.setItem('aiTeach.rail.chapCollapsed', JSON.stringify(n)) } catch { /* ignore */ }
      return n
    })
  }, [railActiveChapter, railChapters])
  /** 当前会话的支线清单（含派生字段）：右栏中心 / 计数 / 锚点 chip 映射共用。数据源=会话库（不再靠 localStorage） */
  const [laneInfos, setLaneInfos] = useState<AgentSideLaneInfo[]>([])
  /** 右栏「浮出」的支线（3.14 保留；简单浮层，不做拖拽） */
  const [floatLane, setFloatLane] = useState<{ laneId: string; anchorMessageId: string; title: string } | null>(null)
  const refreshLanes = useCallback(async () => {
    const sid = activeIdRef.current
    if (!sid) { setLaneInfos([]); return }
    const rows = await agentListSideLanes(sid).catch(() => [] as AgentSideLaneInfo[])
    setLaneInfos(rows.filter(r => r.lane !== 'main')) // 已升格的从左栏看，右栏移除
  }, [])
  /** 锚点回答 → 支线映射：由会话库派生（branchFromMessageId），回答下方 chip 据此显示「已开 / 就这点追问」 */
  const anchorLanes = useMemo(() => {
    const m: Record<string, { laneId: string; laneTitle: string }> = {}
    for (const l of laneInfos) if (l.branchFromMessageId) m[l.branchFromMessageId] = { laneId: l.id, laneTitle: l.title }
    return m
  }, [laneInfos])
  /** 打开「旁问」页签（锚点 chip 用）：原右栏支线中心已并入查看器 */
  const openCenter = useCallback((req: { kind: 'open'; laneId: string } | { kind: 'create'; anchorMessageId: string }) => {
    requestViewer({ tab: 'ask', ask: req })
  }, [requestViewer])
  /* 2026-11-23：中栏导航 / 工件页签的会话级恢复已退役 —— 查看器页签由壳自己全局持久化，
     宿主不再往 `aiTeach.nav.*` 写 docRel / readerRel / readerPage / arts / artActiveRel（旧键只读兼容）。 */
  const activeIdRef = useRef<string | null>(null)
  /** 当前 messages 归属的会话 id（refreshMessages 里更新）——把「随会话」的 UI（```ask 提问卡等）
   *  严格绑到 activeId：切会话是「先换 activeId、再异步拉 messages」，空窗里旧会话的卡片会串到新会话。 */
  const messagesSidRef = useRef<string | null>(null)
  /** 首轮交接条：仅当前段、且消息 / 交接都归属当前段、还没有用户消息时显示。 */
  const segmentHandoffVisible = !!activeSegment && activeId === activeSegmentSid
    && prevHandoffSid === activeSegmentSid
    && messagesSidRef.current === activeSegmentSid
    && !messages.some(m => m.role === 'user')
  // v3.2.0 条目6：原先这里还有个 `bottomRef` 死锚点（定义了、也渲染了，全仓无人读取）——
  // 它就是「滚底实现丢了」的物证。本条改用直接赋值 `scrollTop = scrollHeight`（同 MessageList 范式、
  // 与 rules 1/2 的写法一致），不再需要锚点元素，故连同其渲染点一并移除。

  /** 输入区（划词「问 AI」就地追问时聚焦用） */
  const inputRef = useRef<HTMLTextAreaElement>(null)
  /**
   * 输入卡高度随笔增长（2026-11-19 输入区动效）：`rows=2` 写死时，长指令要在两行里挤，
   * 用户只能手动拖（还禁了 resize）。这里按内容重算高度：先置 auto 才能拿到真实 scrollHeight，
   * 夹在 44–180 之间，超过上限才出滚动条。不做 height 过渡（铁律 13 只允许 transform/opacity）。
   */
  const autoGrow = useCallback(() => {
    const el = inputRef.current
    if (!el) return
    // 与原型同口径：40–160。先置 auto 才能量到真实 scrollHeight，否则删字后高度不回落。
    const MIN = 40
    const MAX = 160
    el.style.height = 'auto'
    const next = Math.min(MAX, Math.max(MIN, el.scrollHeight))
    el.style.height = `${next}px`
    el.style.overflowY = el.scrollHeight > MAX ? 'auto' : 'hidden'
  }, [])
  useEffect(() => { autoGrow() }, [input, autoGrow])
  // 窗口变宽/变窄后折行会变，固定 px 高度不会自己重算 —— 原型漏了这一步，这里补上
  useEffect(() => {
    const onResize = (): void => autoGrow()
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [autoGrow])
  /** 引用片段的 ref 镜像——sendText 是 useCallback，读 ref 避免闭包捕获旧值 */
  const quotesRef = useRef<string[]>([])
  // P3a 快速定位条：消息滚动容器 + 当前锚点高亮
  const scrollRef = useRef<HTMLDivElement>(null)
  /** 对话流滚动记忆（**按会话 id**，2026-10-10 重做）：跳文档阅读视图 / 切视图（上课 ⇄ 课程助手）
   *  都会换 activeId 或卸载容器；旧的单一 ref 在每次切会话时被归零 → 切回上课就跑到顶部。
   *  改为 Map<sid, scrollTop>：每个会话各自记忆，回切恢复原位置（对齐 docScrollPos 模式）。 */
  const convScroll = useRef<Map<string, number>>(new Map())
  /**
   * 贴底跟随（v3.2.0 条目 6）：距底 < 48px 视为「贴底」，只有贴底时内容增长才跟随滚到底。
   * 初始 true：新会话从底部开始。范式对齐 `src/components/shared/AssistantPanel/MessageList.tsx`。
   */
  const stickRef = useRef(true)
  /** 不贴底时显示「回到底部」浮标 */
  const [jumpBottom, setJumpBottom] = useState(false)
  const [activeAnchor, setActiveAnchor] = useState(0)
  /**
   * 贴底 + 滚到底（instant）——**条目 6 的「强制滚底」只有这一份实现**：
   * 规则 1（发送，无条件）与规则 3（浮标点击）都走它；规则 2（内容增长）走下面那个只贴底才生效的 effect。
   * instant 而非 smooth：流式下 effect 每 ~60ms 触发一次，smooth 动画会与下一次调用互相打断，表现为滚动抽搐
   * （同 `src/components/shared/AssistantPanel/MessageList.tsx` 已记录的坑）。
   * 末尾补一帧 rAF：发送路径调用时乐观消息可能尚未提交 DOM，同步读到的 scrollHeight 会少最后一条的高度。
   */
  const jumpToBottom = useCallback(() => {
    stickRef.current = true
    setJumpBottom(false)
    const c = scrollRef.current
    if (c) { c.scrollTop = c.scrollHeight; if (activeIdRef.current) convScroll.current.set(activeIdRef.current, c.scrollHeight) }
    requestAnimationFrame(() => { const c2 = scrollRef.current; if (c2) { c2.scrollTop = c2.scrollHeight; if (activeIdRef.current) convScroll.current.set(activeIdRef.current, c2.scrollHeight) } })
  }, [])

  useEffect(() => { activeIdRef.current = activeId }, [activeId])

  // 划词「问 AI」就地接管：提问落进本模块「当前对话」往后答，而不是弹出侧边栏另开一个对话。
  // 无当前对话时不接管（accept=false）→ 回退侧边栏行为，用户始终有路可走。
  useEffect(() => {
    if (!isActive) return
    return registerSelectionAskHost({
      accept: () => !!activeIdRef.current,
      ask: (text) => {
        // 引用形式（不自动发送）：收进输入区上方引用胶囊，多条可累积，随用户消息一起发出
        setQuotes(prev => {
          const next = prev.includes(text) ? prev : [...prev, text].slice(-5)
          quotesRef.current = next
          return next
        })
        setQuotesOpen(true)
        setTimeout(() => inputRef.current?.focus(), 60)
      },
    })
  }, [isActive])

  // ---- 禅模式（本模块只**消费**档位，不再持有入口）----
  // 入口统一在命令面板「布局：禅模式」（App 层 zenLevel 单一真相源，全模块可用），本模块只读档位用于
  // 收起自身顶栏/侧栏。Esc 的「先关本模块浮层，再退禅」统一放在 askVisible/srcForm 等浮层 state 声明之后
  // （见 §P8 画像小节），这里只保留 zenActive（若在此处引用后文声明的 srcForm/askVisible 会触发 TDZ 报错
  // → 整模块崩溃）。
  const zenActive = zenLevel >= 1 && !!onZenLevelChange

  const refreshSessions = useCallback(async (): Promise<AgentSessionInfo[]> => {
    // 只保留 AI 教学来源的会话：助手侧栏 / AI 学堂 / 日程助手都有自己的列表（同表存储，按 source 分流）。
    // ★ 2026-10-13（F-8）：原来是排除法（`!== 'assistant'`）—— `schedule` 行也满足它，
    //   于是日程助手的会话会在「无工作区」桶里混进教学左栏。改成白名单，与 useAssistantChat 同一口径。
    // v3.1.2 条目11：未升格的支线（lane='side'）不进主列表——它们只活在浮层/宽轨里；
    // 升格后 lane='main'，随主线行缩进显示（见 promoted / railTree，2026-10-16 起按课程三层树归位）。
    const list = (await agentSessions().catch(() => []))
      .filter(s => s.source === 'aiTeaching' && !(s.parentSessionId && s.lane === 'side'))
    setSessions(list)
    // 3.14：左栏不再自动打开任意会话（旧零散会话不可达）；只同步当前会话标题，切段/助手/复习由显式动作驱动
    const cur = activeIdRef.current ? list.find(s => s.id === activeIdRef.current) : undefined
    if (cur) setActiveTitle(cur.title)
    else if (!activeWsRef.current) {
      activeIdRef.current = null
      setActiveId(null)
    }
    return list
  }, [])

  /* ---------- 「对话」模式会话列表（左栏；今天 / 昨天 / 更早） ---------- */
  const tutorSessions = useMemo(
    () => sessions.filter(s => s.aiTeachMode === 'tutor'),
    [sessions],
  )
  const tutorGrouped = useMemo(() => {
    const q = tutorSearch.trim().toLowerCase()
    const now = Date.now()
    const rows = tutorSessions
      .filter(s => !q || String(s.title ?? '').toLowerCase().includes(q))
      .slice()
      .sort((a, b) => String(b.updatedAt ?? b.createdAt).localeCompare(String(a.updatedAt ?? a.createdAt)))
    const out: Array<{ label: '今天' | '昨天' | '更早'; rows: AgentSessionInfo[] }> = [
      { label: '今天', rows: [] }, { label: '昨天', rows: [] }, { label: '更早', rows: [] },
    ]
    for (const r of rows) out.find(g => g.label === tutorDayGroup(String(r.updatedAt ?? r.createdAt), now))!.rows.push(r)
    return out
  }, [tutorSessions, tutorSearch])
  /** 会话文件树头部标题（= 会话标题；文件夹名可能带日期前缀，这里不复刻磁盘名） */
  const tutorTreeTitle = tutorTreeSid ? (tutorSessions.find((s) => s.id === tutorTreeSid)?.title ?? '') : ''
  useEffect(() => {
    if (!tutorActive || !activeId) return
    const syncFolderName = async () => {
      const r = await aiTeachSessionFolder(activeId).catch(() => null)
      const rel = r?.ok ? (r.relPath ?? null) : null
      // 首条消息后后端把标题从「新对话」改成用户首句：文件夹跟着改名，保持 {MM-DD 标题} 一致。
      // 手动改名走的是同一通道，改完 rel 已不含「新对话」，不会重复触发。
      if (rel && activeTitle && activeTitle !== '新对话' && /新对话$/.test(rel)) {
        await aiTeachRenameSessionFolder(activeId, activeTitle).catch(() => null)
      }
    }
    void syncFolderName()
  }, [tutorActive, activeId, activeTitle])

  /* ---------- 左栏「会话文件树」（2026-11-24）----------
     点会话行的文件夹按钮 → 左栏整体切到该会话的落盘文件夹。会话文件夹路径会随标题变化
     （首条消息后后端改写标题 → 文件夹跟着改名），所以停在树里时也要重新解析；
     退出对话模式 / 会话被删除则回列表。 */
  useEffect(() => {
    if (!tutorActive) { setTutorTreeSid(null); setTutorTreeSubRel(null); return }
    const sid = tutorTreeSid
    if (!sid) return
    let alive = true
    void (async () => {
      const r = await aiTeachSessionFolder(sid).catch(() => null)
      const rel = r?.ok ? (r.relPath ?? null) : null
      if (!alive) return
      if (!rel) { setTutorTreeSid(null); setTutorTreeSubRel(null); return }
      const prefix = `${aiTeachRoot}/`
      if (rel !== aiTeachRoot && !rel.startsWith(prefix)) { setTutorTreeSid(null); setTutorTreeSubRel(null); return }
      setTutorTreeSubRel(rel === aiTeachRoot ? '' : rel.slice(prefix.length))
    })()
    return () => { alive = false }
  }, [tutorActive, tutorTreeSid, activeId, activeTitle, aiTeachRoot])
  // 会话被删除（本会话行删除 / 外部删除后列表刷新）→ 树不再指向一个不存在的会话
  useEffect(() => {
    if (!tutorTreeSid) return
    if (tutorSessions.some((s) => s.id === tutorTreeSid)) return
    setTutorTreeSid(null); setTutorTreeSubRel(null)
  }, [tutorSessions, tutorTreeSid])

  /* 课程模式聚焦树跟随当前对话（2026-11-26）：段 / 复习 / 助手之间切换时重新解析文件夹；
     首条消息后标题改名 → 文件夹跟着改名，也靠 activeTitle 触发重解析。
     没有文件夹时不自动退出，树体给「本段文件夹尚未创建」空态（不打断当前浏览）。 */
  useEffect(() => {
    if (!focusTreeOn || !activeId) {
      setFocusFolderSubRel(null)
      setFocusFolderResolving(false)
      return
    }
    let alive = true
    setFocusFolderResolving(true)
    void aiTeachSessionFolder(activeId)
      .then((r) => {
        if (!alive) return
        const rel = r?.ok ? (r.relPath ?? null) : null
        const prefix = `${aiTeachRoot}/`
        const sub = rel ? (rel === aiTeachRoot ? '' : rel.startsWith(prefix) ? rel.slice(prefix.length) : null) : null
        setFocusFolderSubRel(sub)
      })
      .catch(() => { if (alive) setFocusFolderSubRel(null) })
      .finally(() => { if (alive) setFocusFolderResolving(false) })
    return () => { alive = false }
  }, [focusTreeOn, activeId, activeTitle, aiTeachRoot])

  /* 离开工作区 / 进入对话模式 → 退出聚焦态：回到选择页再进来应恢复原布局 */
  useEffect(() => { setFocusTreeOn(false); setFocusFolderSubRel(null) }, [activeWs, tutorActive])


  /** 右栏支线中心「引用到主线」：把支线末条 AI 回答作为引用胶囊放进主线输入框（不自动发送） */
  const quoteFromLane = useCallback((text: string) => {
    const t = text.trim()
    if (!t) { showToast({ type: 'warning', message: '这条支线还没有可引用的回答' }); return }
    setQuotes(prev => { const next = prev.includes(t) ? prev : [...prev, t].slice(-5); quotesRef.current = next; return next })
    setQuotesOpen(true)
    setTimeout(() => inputRef.current?.focus(), 60)
    showToast({ type: 'info', message: '已引用到主线输入框（未发送，可继续编辑）' })
  }, [])

  /** 右栏支线中心「浮出」：在模块内开一个浮层（同一支线） */
  const floatFromCenter = useCallback((laneId: string) => {
    const info = laneInfos.find((l) => l.id === laneId)
    if (!info) { showToast({ type: 'warning', message: '支线信息还没加载完' }); return }
    setFloatLane({ laneId, anchorMessageId: info.branchFromMessageId ?? '', title: info.title })
  }, [laneInfos])

  /** v3.2.0 第 19 项：返回消息条数——`openSession` 用它校正「准备态」判据（快照说未开讲、但会话已有消息）。 */
  const refreshMessages = useCallback(async (sid: string): Promise<number> => {
    // 旧 run 的收尾可能晚于切会话：只允许「当前 desiredSid」的刷新写消息（v3.15.3）
    if (activeIdRef.current !== sid) return 0
    const rows = await agentMessages(sid).catch(() => [] as AgentStoredMessage[])
    if (activeIdRef.current !== sid) return 0
    messagesSidRef.current = sid
    setMessages(rows.map(m => ({
      id: m.id, role: m.role, content: m.content, createdAt: m.createdAt,
      ...(m.images && m.images.length > 0 ? { images: m.images } : {}),
      ...(m.teachMode ? { teachMode: m.teachMode } : {}),
      trace: m.traceJson ? (() => { try { return JSON.parse(m.traceJson) as AgentTraceStep[] } catch { return undefined } })() : undefined,
    })))
    return rows.length
  }, [])

  // 运行态 store 订阅（v3.15.3）：pending / draft / liveSteps 都是会话桶的投影。
  // 后台完成时若正在看该会话，补一次消息对齐（发起方自己的 finishRun 也会刷新，幂等）。
  useEffect(() => subscribeAssistantRunState(() => {
    const sid = activeIdRef.current
    if (sid && takeEndedFor(sid)) {
      void refreshMessages(sid)
      void refreshSessions()
    }
    bumpRun()
  }), [refreshMessages, refreshSessions])

  // 查看登记：只有 AI 教学 Tab 可见时才算「正在看」；切到别的模块后后台完成会走 store 的角标/失败提示
  useEffect(() => {
    if (!activeId || !isActive) return
    markSessionViewed(activeId)
    return () => unmarkSessionViewed(activeId)
  }, [activeId, isActive])

  // 打开 AI教学 Tab 时同步会话
  useEffect(() => { void refreshSessions() }, [refreshSessions, isActive])
  // 支线清单随当前会话 / 激活态刷新（右栏中心 / 锚点 chip / 计数）
  useEffect(() => { void refreshLanes() }, [activeId, refreshLanes, isActive])
  // P1 重命名会话（双击列表行）：agentRenameSession + 文件夹同步改名
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  // 流式过程（思考链 / 工具时间线 / 正文增量）由 assistantRunStore 按会话分桶，
  // 本模块只消费 activeId 对应的桶（v3.15.3，替换原先单槽草稿）。

  // 实时步骤（agent:step，按 sessionId 过滤）：store 已维护 draft/liveSteps，这里只做**查看器文件页签**副作用。
  // 规划 §7.2 生成时序（壳按 `mode` 解释请求）：
  // ① begin：visual.html / mindmap / image 带 args 的「生成中」事件 → 文件页签占位（禁关），并自动展开查看器；
  // ② commit：带 artifact 的成功事件 → 占位原地转正式；同路径已开则由壳就地刷新（对话流工件卡随消息落库自动出现）；
  // ③ drop：工具失败 / 停止 → 清掉生成中占位（禁关页签不能因失败卡死）。
  useEffect(() => {
    return onAgentStep(({ sessionId, step }) => {
      // 只处理当前会话的产物事件；旧会话在后台跑时不得把页签开进新会话（v3.15.3）
      if (sessionId !== activeIdRef.current) return
      const isProduct = step.name === 'visual.html' || step.name === 'mindmap' || step.name === 'image'
      const isMind = step.name === 'mindmap'
      if (isProduct && step.args && !step.artifact) {
        // slug 是**可选**参数（生图方案 §12 D3）：begin 与 commit 必须用**同一条**回落规则，
        // 否则空 slug 时占位页签永远匹配不上，屏幕上就留一个卡死的「生成中…」（禁关页签）。
        const slug = String(step.args.slug ?? '')
        if (step.name === 'image') {
          const prompt = String(step.args.prompt ?? '').slice(0, 80)
          generatingArtifactRef.current = true
          requestViewer({ tab: 'file', mode: 'begin', fileKind: 'image', slug: slug || 'image', name: prompt || '生成的图片' })
        } else {
          const title = String(step.args.title ?? '') || (isMind ? '思维导图' : '示意图')
          generatingArtifactRef.current = true
          requestViewer({ tab: 'file', mode: 'begin', fileKind: isMind ? 'mindmap' : 'html', slug: slug || title, name: title })
        }
      }
      if (step.artifact && step.ok) {
        const a = step.artifact
        if (!a.rel) return
        const fileName = a.rel.split('/').pop() || a.rel
        // 生图产物：页签名取文件名（页签条很窄，prompt 会被截成一串省略号），prompt 留作 title 悬浮提示。
        if (a.kind === 'image') {
          requestViewer({ tab: 'file', mode: 'commit', fileKind: 'image', slug: a.slug || 'image', relPath: a.rel, name: fileName || '图片' })
          showToast({ type: 'info', message: a.updated
            ? `✓ 图片已更新：${fileName}（复用原文件）`
            : `✓ 图片已生成：${fileName}（会话 outputs/ 目录）` })
          return
        }
        // md 产物（artifact.edit 改讲义）：交给笔记页签（已有页签原地换内容 / 默认预览）
        if (a.kind === 'md') {
          requestViewer({ tab: 'notes', mode: 'open', relPath: a.rel, name: a.title || fileName, previewDefault: true })
          showToast({ type: 'info', message: `✓ 已更新：${fileName}` })
          return
        }
        const kind = a.kind === 'mindmap' ? 'mindmap' : 'html'
        requestViewer({ tab: 'file', mode: 'commit', fileKind: kind, slug: a.slug || a.title || fileName, relPath: a.rel, name: a.title || fileName })
        showToast({ type: 'info', message: a.updated
          ? `✓ ${kind === 'mindmap' ? '思维导图' : '示意图'}已更新：${fileName}（复用原文件）`
          : kind === 'mindmap'
            ? `✓ 思维导图已生成：${fileName}（${a.nodes ?? 0} 节点）`
            : `✓ 示意图已生成：${fileName}（${a.lines} 行）` })
      }
      // 工具失败：清掉「生成中」占位页签（禁关页签不能因失败卡死）；停止生成同理走 finishRun 兜底
      if (isProduct && !step.ok && !step.artifact) {
        generatingArtifactRef.current = false
        requestViewer({ tab: 'file', mode: 'drop' })
      }
    })
  }, [requestViewer])

  // 切换会话（段 / 复习 / 助手 / 旧会话）
  const openSession = useCallback(async (sid: string, title: string) => {
    // 切到不同会话：先清空旧消息，避免 IPC 拉取期间旧会话内容在新标题下闪现；
    // 同步镜像先切，refreshMessages 的守卫和旧 run 的 finishRun 都读它，不能等 effect。
    if (activeIdRef.current !== sid) {
      messagesSidRef.current = null
      setMessages([])
      // 「对话」模式：每个会话各自一份右栏页签（RightViewer persistScope = tutor:<sid>）。
      // 切会话前清掉宿主侧「当前活动文件」，避免旧会话的高亮 / 聚焦串到新会话；页签本身由 scope 重载。
      if (tutorActiveRef.current) setViewerActiveRel(null)
      // 旧会话若正在生成产物：占位页签是**全局**的（不随会话重建），切走前必须 drop，
      // 否则完成事件被会话守卫丢掉，屏幕上会留一个禁关的「生成中」页签。
      if (generatingArtifactRef.current) {
        generatingArtifactRef.current = false
        requestViewer({ tab: 'file', mode: 'drop' })
      }
    }
    activeIdRef.current = sid
    setActiveId(sid); setActiveTitle(title)
    quotesRef.current = []; setQuotes([]); setQuotesOpen(false) // 引用片段属于发起时那个对话，切会话即失效
    setPreflight(null)
    await refreshMessages(sid)
    // 查看器页签已全局持久化（用户已定），切会话不再恢复「上次的工件」——
    // 旧存档里的 arts / docRel / readerRel / readerPage 一律忽略（见 AiTeachNav 的兼容注释）。
  }, [refreshMessages, requestViewer])

  /** 会话列表行内的「文件夹」按钮：解析该会话的落盘文件夹并切到左栏文件树。
   *  没有文件夹（从未发过消息）只提示、不切换；同时把该会话切成当前会话（看它的文件时中栏不该停着另一个对话）。 */
  const openTutorTree = useCallback(async (sid: string, title: string) => {
    const r = await aiTeachSessionFolder(sid).catch(() => null)
    const rel = r?.ok ? (r.relPath ?? null) : null
    if (!rel) { showToast({ type: 'info', message: '这个对话还没有落盘文件夹：先发一条消息，再回来看文件' }); return }
    const prefix = `${aiTeachRoot}/`
    const sub = rel === aiTeachRoot ? '' : rel.startsWith(prefix) ? rel.slice(prefix.length) : null
    if (sub === null) { showToast({ type: 'info', message: '这个对话还没有落盘文件夹：先发一条消息，再回来看文件' }); return }
    setTutorTreeSubRel(sub)
    setTutorTreeSid(sid)
    if (activeIdRef.current !== sid) await openSession(sid, title)
  }, [aiTeachRoot, openSession])

  /** 课程模式资源管理器头部的「聚焦」入口：打开 / 收起当前对话的文件夹树。
   *  没有落盘文件夹（新对话还没发消息）只提示、不切换；进入后由 effect 跟随对话切换。 */
  const toggleFocusTree = useCallback(async () => {
    if (focusTreeOn) { setFocusTreeOn(false); return }
    const sid = activeIdRef.current
    if (!sid) { showToast({ type: 'info', message: '本段文件夹尚未创建' }); return }
    const r = await aiTeachSessionFolder(sid).catch(() => null)
    const rel = r?.ok ? (r.relPath ?? null) : null
    const prefix = `${aiTeachRoot}/`
    const sub = rel ? (rel === aiTeachRoot ? '' : rel.startsWith(prefix) ? rel.slice(prefix.length) : null) : null
    if (sub === null) { showToast({ type: 'info', message: '本段文件夹尚未创建' }); return }
    setFocusFolderSubRel(sub)
    setFocusTreeOn(true)
  }, [focusTreeOn, aiTeachRoot])

  /**
   * 一次 Agent 运行的共同收尾（发送 / 续跑共用）：
   * 失败 Toast、用量、注入摘要、消息刷新、复习讲义联动、流式草稿与 pending 清理。
   * 收尾必须放 finally —— 否则刷新消息抛错会把输入区永久锁在「生成中」。
   */
  const finishRun = useCallback(async (r: AgentChatResult | null, sid: string): Promise<AgentChatResult | null> => {
    // 本次 run 是否仍对应正在看的会话：切走后的收尾不得改当前会话的 messages / 查看器占位
    const isActive = () => activeIdRef.current === sid
    // 自动压缩告知（会话压缩 §6.1）：主进程发送前折叠旧轮为纪要，用户应知道上下文变了
    if (isActive() && r?.ok && r.compressed) showToast({ type: 'info', message: `上下文已自动压缩 ${r.compressed.covered} 条历史 → 纪要（/compress 可手动触发）` })
    // V-2：失败提示下沉到 sendText——模板开场/ask 发送/PPT 逐页讲解等 5 处 void sendText 路径统一覆盖（原先只有 doSend 有 toast）
    if (isActive() && r && !r.ok && r.code !== 'USER_ABORTED') showToast({ type: 'error', message: `AI 调用失败：${r.error ?? ''}` })
    // 条目9②：本轮 system 注入分段按会话留存（hover 构成摘要）；条目9③：月度用量随每轮刷新
    if (r?.injection) setInjectionMap(prev => ({ ...prev, [sid]: r.injection as AiTeachInjectionStats }))
    void llmGetUsage().then(setUsage).catch(() => null)
    try {
      await refreshMessages(sid)
      // 复习课：若 AI 刚用 course.review.write 生成 / 更新了讲义，自动刷新课程态并在查看器打开
      if (isActive()) {
        const reviewCid = Object.entries(courseStateRef.current?.reviews ?? {}).find(([, rv]) => rv.sessionId === sid)?.[0] ?? null
        if (reviewCid) {
          const before = courseStateRef.current?.reviews[reviewCid]?.rel ?? null
          await reloadCourse()
          const after = courseStateRef.current?.reviews[reviewCid]?.rel ?? null
          if (after && after !== before) void openViewerFile(after)
        }
      }
    } finally {
      endRun(sid)
      // 中止 / 失败收尾：禁关的「生成中」占位不留场（壳按 drop 清掉）。
      // 只在确实开过占位时发请求，避免每轮正常结束都白开一次查看器。
      if (isActive() && generatingArtifactRef.current) {
        generatingArtifactRef.current = false
        requestViewer({ tab: 'file', mode: 'drop' })
      }
      // 现场写回会话行（成功即已清空）→ 重拉列表才能让「继续」正确消失/出现
      void refreshSessions()
    }
    return r
  }, [refreshMessages, reloadCourse, openViewerFile, requestViewer, refreshSessions])

  const sendText = useCallback(async (raw: string, cid: string, withQuote = false, skillName?: string, images: ComposerImage[] = [], mode?: TutorTurnMode): Promise<AgentChatResult | null> => {
    const sid = activeIdRef.current
    if (!sid) return null
    // 同一会话只允许一个 run（与 useAssistantChat 同口径）；不同会话可并行（N-3）
    if (isSessionRunning(sid)) {
      showToast({ type: 'info', message: '本对话正在回复中，请等待完成或点击「停止」' })
      return null
    }
    beginRun(sid)
    /* 「对话」模式的本轮方式与当前资料（方案 §2.2 / §2.4）：
       · 非对话会话 `tutorTurn=false` → 两个参数都是 undefined，发送行为逐字不变；
       · 对话会话未显式给 mode（提问卡答完 / 断点续跑等间接发送）= 走自动路由兜底。 */
    const tutorTurn = tutorActiveRef.current
    const teachMode: TutorTurnMode | undefined = tutorTurn
      ? (mode ?? resolveTutorMode({
          text: raw,
          hasImages: images.length > 0,
          hasMaterial: !!getReadingContext() || !!viewerActiveRelRef.current,
          readingQuestion: TUTOR_READING_Q_RE.test(raw),
        }))
      : undefined
    const reading: TutorReadingContext | undefined = tutorTurn ? (getReadingContext() ?? undefined) : undefined
    // 划词引用片段：仅「输入框发送」路径消费（withQuote），避免逐页讲解/模板等命令误带上无关引用。
    // 会话引用形式：引用以可见的 markdown 引用块并入消息正文（对话回看时来源可查），
    // 不再走不可见的 selectionContext 注入；单条截断 600 字防刷屏
    const qs = withQuote ? [...quotesRef.current] : []
    if (qs.length > 0) { quotesRef.current = []; setQuotes([]); setQuotesOpen(false) }
    const text = qs.length > 0
      ? qs.map((q, i) => `> 【引用 ${i + 1}】${q.replace(/\s+/g, ' ').trim().slice(0, 600)}${q.replace(/\s+/g, ' ').trim().length > 600 ? '…' : ''}`).join('\n') + `\n\n${raw}`
      : raw
    setMessages(prev => [...prev, {
      role: 'user', content: text, createdAt: new Date().toISOString(),
      ...(images.length > 0 ? {
        images: images.map((im): AgentImageRef => ({
          relPath: '', mime: im.mime, name: im.name, w: im.w, h: im.h, bytes: im.bytes, dataUrl: im.dataUrl,
        })),
      } : {}),
    }]) // 条目4：乐观时间存 ISO（原纯时刻串必 Invalid Date）
    // v3.2.0 条目6 规则1：**发送 = 无条件滚到底**（与规则3「上滚不打断」刻意不对称，对标 ChatGPT：
    // 刚发出消息本就该看到它，哪怕之前正在上方阅读）。共用 jumpToBottom 一份实现，见其定义处注释。
    jumpToBottom()
    // 方式 chip 一次性：发出即回「自动」，避免用户忘了自己开过哪一档（方案 §3.1）
    if (tutorTurn) setTutorMode('auto')
    const ov = convoLlm.current.get(sid)
    try {
      const r = await agentChat(sid, text, undefined, cid, 'aiTeaching', ov?.modelId, ov?.effort, skillName,
        images.length > 0 ? images.map(im => ({ name: im.name, mime: im.mime, dataUrl: im.dataUrl, w: im.w, h: im.h, bytes: im.bytes })) : undefined,
        teachMode, reading)
      return await finishRun(r, sid)
    } catch (err) {
      // 主进程异常逃逸：finishRun 仍要清 bucket / 拉消息，否则会话会永久停在「生成中」
      console.error('[aiTeaching] send 未捕获异常', err)
      if (activeIdRef.current === sid) showToast({ type: 'error', message: `AI 调用异常：${String((err as Error)?.message ?? err)}` })
      return await finishRun(null, sid)
    }
  }, [finishRun, jumpToBottom])

  /** 本会话最近一次中断留下的可续现场（来自会话列表的 resumeInfo；只有中断卡那条能挂「继续」） */
  const resumeInfo = activeId ? (sessions.find(s => s.id === activeId)?.resumeInfo ?? null) : null

  /** A 方案：从中断卡「继续」——不追加用户消息，现场由主进程一次性 claim（与通用助手同一条链路） */
  const resumeRun = useCallback(async (): Promise<AgentChatResult | null> => {
    const sid = activeIdRef.current
    if (!sid || isSessionRunning(sid) || !resumeInfo) return null
    beginRun(sid)
    jumpToBottom()
    const cid = crypto.randomUUID()
    const ov = convoLlm.current.get(sid)
    let r: AgentChatResult | null = null
    try {
      r = await agentResume(sid, undefined, cid, 'aiTeaching', ov?.modelId, ov?.effort)
    } catch (err) {
      // 主进程异常逃逸：留日志 + Toast；finally 里的收尾仍然执行
      console.error('[aiTeaching] resume 未捕获异常', err)
      if (activeIdRef.current === sid) showToast({ type: 'error', message: `继续异常：${String((err as Error)?.message ?? err)}` })
    }
    return finishRun(r, sid)
  }, [resumeInfo, finishRun, jumpToBottom])

  /** 停止当前会话（按 sessionId，不再依赖单 chatId；与通用助手同口径） */
  const abortActive = useCallback(() => {
    const sid = activeIdRef.current
    if (sid) void agentAbortSession(sid)
  }, [])

  const doSend = useCallback(async (override?: string, forceMode?: TutorTurnMode) => {
    const text = (override ?? inputValueRef.current).trim()
    /** P2 多模态：本次随消息发送的图片（发出即清；失败也不留着误发下一轮） */
    const images = composerImages.images.slice()
    if ((!text && images.length === 0) || pending || compressing) return
    if (images.length > 0 && visionChatOk === false) {
      showToast({ type: 'info', message: IMAGE_MODEL_TITLE, detail: `${IMAGE_MODEL_HINT}。` })
      return
    }
    // 斜杠指令（/compress 等）：命中即拦截执行，不进对话（无会话时也拦截并提示）
    // 带图片时不走指令通道（图片只能是普通对话消息）
    if (images.length === 0 && text.startsWith('/')) {
      const sid0 = activeIdRef.current
      const ov0 = sid0 ? convoLlm.current.get(sid0) : undefined
      if (await handleChatCommand(text, {
        sessionId: sid0 ?? '',
        surface: 'aiTeaching',
        modelId: ov0?.modelId,
        effort: ov0?.effort,
        onProgress: p => setCompressing(p.active),
      })) {
        setInput('')
        return
      }
    }
    setInput('')
    composerImages.clearImages()
    // 发送后立刻把焦点交回输入框（不 select 全选）：否则「说完一句接着补一句」要再点一次
    inputRef.current?.focus()
    // Skill chip 一次性消费：随本条消息显式注入，发出即清（v3.1.1 条目10）
    const sk = pickedSkill
    setPickedSkill(null)
    const cid = crypto.randomUUID()
    /* 「对话」模式：先按方式 chip 定本轮方式（auto → 渲染层路由，方案 §2.2），再带上当前资料。
       非对话会话 `teachMode` / `reading` 均为 undefined，调用行为与旧版逐字一致。 */
    const tutorTurn = tutorActiveRef.current
    const teachMode: TutorTurnMode | undefined = tutorTurn
      ? (forceMode ?? (tutorMode === 'auto'
          ? resolveTutorMode({
              text,
              hasImages: images.length > 0,
              hasMaterial: !!readingCtx || !!viewerActiveRelRef.current,
              readingQuestion: TUTOR_READING_Q_RE.test(text),
            })
          : tutorMode))
      : undefined
    await sendText(text, cid, true, sk?.registryName, images, teachMode) // 失败 toast 已下沉 sendText（V-2），此处不再重复提示
  }, [pending, compressing, sendText, pickedSkill, composerImages.images, composerImages.clearImages, visionChatOk, tutorMode, readingCtx])

  // ---- / 弹层派生态（v3.1.1 条目10）：输入为「/ + 无空格词」时弹，带空格/换行即视为正文 ----
  const slashQuery = input.startsWith('/') && !/[\s\n]/.test(input.slice(1)) && input.length > 1 ? input.slice(1) : (input === '/' ? '' : null)
  const slashItems = useMemo(
    () => filterSlashItems(buildSlashItems(slashSkills, [], 'aiTeaching'), slashQuery ?? ''),
    [slashSkills, slashQuery],
  )
  const slashOpen = slashQuery !== null
  /** 弹层选中：指令 → 补全到输入框（回车执行走既有拦截链）；Skill → 挂 chip、清输入继续写正文 */
  const pickSlash = (it: SlashMenuItem) => {
    if (it.kind === 'command') {
      setInput('/' + it.name + ' ')
      setSlashActive(0)
      inputRef.current?.focus()
      return
    }
    const sk = slashSkills.find(s => s.registryName === it.name)
    if (sk) { setPickedSkill(sk); setInput(''); setSlashActive(0) }
  }
  /** 弹层键控：局部拦截并 stopPropagation，不进本模块全局 Esc 浮层链（TDZ 敏感区零改动） */
  const onSlashKeys = (e: { key: string; shiftKey: boolean; nativeEvent: { isComposing: boolean }; preventDefault: () => void; stopPropagation: () => void; defaultPrevented: boolean }) => {
    if (!slashOpen || slashItems.length === 0) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setSlashActive(i => (i + 1) % slashItems.length); return }
    if (e.key === 'ArrowUp') { e.preventDefault(); setSlashActive(i => (i - 1 + slashItems.length) % slashItems.length); return }
    if (e.key === 'Tab') { e.preventDefault(); pickSlash(slashItems[slashActive]); return }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); pickSlash(slashItems[slashActive]); return }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setInput(''); setSlashActive(0) }
  }

  /** v3.6.0 生图卡：把「改图 / 重试」的文本填回输入框（入口是对话，卡上没有插入按钮 —— 决策 D3）。
   *  只填不发 —— 用户还要补一句"改成什么样"再回车（与 pickSlash 的指令补全同一手法） */
  const prefillImagePrompt = useCallback((text: string) => {
    setInput(text)
    setTimeout(() => inputRef.current?.focus(), 0)
  }, [])

  /** 条目13：quiz 解析失败占位卡的「让 AI 重出新题」——填入重试 prompt 直接发送（V-2 失败 toast 下沉同理路径） */
  const retryQuiz = useCallback(() => {
    void doSend('上一条回答里的 ```quiz 题目 JSON 解析失败（可能存在未转义英文双引号），请把那道题重新输出一遍：围栏语言 quiz，字符串内部需要引用时用中文引号『』或“”，确保 JSON 可解析。')
  }, [doSend])

  // ---------- v3.4.0 PDF 划词入口（pdf-reader 方案 §6）：pendingAsk 直接进当前对话 ----------
  useEffect(() => {
    if (!pendingAsk?.question) return
    const q = pendingAsk.question
    onConsumePendingAsk?.()
    if (!activeIdRef.current) { showToast({ type: 'warning', message: '当前没有打开的对话：先进入一段 / 课程助手，再发起划词提问' }); return }
    void sendText(q, crypto.randomUUID())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingAsk])

  // ---------- P5：工作区进出与管理 ----------
  const enterWs = useCallback((id: string) => {
    // 工作区与「对话」模式互斥：进任何工作区都先退出对话容器（否则左栏 / 顶栏会挂着对话态）
    tutorActiveRef.current = false
    setTutorActive(false)
    setActiveWs(id); activeWsRef.current = id
    setWsSearch('')
    if (id !== '__none__') void aiTeachSetLastWorkspace(id)
    setActiveSegmentSid(null); setActiveUnitId(null); setSegmentStatus('open'); setCourseReviewChapter(null)
    setPreflight(null); setSourcePayload(null); setAssistantSid(null)
    void (async () => {
      const s = id === '__none__' ? null : await aiTeachCourseGetState(id).catch(() => null)
      courseStateRef.current = s
      setCourseState(s ?? null)
      setAssistantSid(s?.assistantSessionId ?? null)
      const first = s?.outline?.chapters.find((c) => c.units.some((u) => !unitLearned(u.id, s.progress, s.lessons))) ?? s?.outline?.chapters[0]
      setActiveChapterState(first?.id ?? null)
      // 已结课：章节与大纲只读，默认打开课程助手；不再自动进入未收尾段
      if (s?.endedAt) {
        setActiveSegmentSid(null); setActiveUnitId(null); setSegmentStatus('open'); setCourseReviewChapter(null)
        let sid = s.assistantSessionId ?? null
        if (!sid) {
          const r = await aiTeachCourseOpenAssistant(id).catch(() => null)
          sid = r?.ok && r.sessionId ? r.sessionId : null
        }
        if (sid) { setAssistantSid(sid); void openSession(sid, '课程助手') }
        else {
          activeIdRef.current = null
          setActiveId(null); setActiveTitle(''); setMessages([])
        }
        void refreshSessions()
        return
      }
      const open = s ? Object.entries(s.lessons).find(([, l]) => l.status === 'open') : null
      if (open) {
        const l = open[1]
        const ids = lessonUnitIds(l)
        const title = sessions.find((x) => x.id === open[0])?.title ?? `段${l.order}`
        setActiveSegmentSid(open[0]); setActiveUnitId(l.activeUnitId ?? ids[0] ?? null); setSegmentStatus('open')
        const ch = s?.outline?.chapters.find((c) => c.units.some((u) => ids.includes(u.id)))
        if (ch) setActiveChapterState(ch.id)
        void openSession(open[0], title).then(() => {
          setActiveSegmentSid(open[0])
          setActiveUnitId(l.activeUnitId ?? ids[0] ?? null)
          setSegmentStatus('open')
          setCourseReviewChapter(null)
        })
      } else if (s?.assistantSessionId) {
        void openSession(s.assistantSessionId, '课程助手')
      } else {
        activeIdRef.current = null
        setActiveId(null); setActiveTitle(''); setMessages([])
      }
      void refreshSessions()
    })()
  }, [sessions, openSession, refreshSessions])
  // 3-38（已拍板）：记住上次工作区，进模块直接回到上次的对话；换区走顶栏工作区 chip 回选择页。
  // 只在选择页态（用户未手动退出过：boot 尝试仅一次）且记忆有效时自动进入；首次使用停留在选择页。
  const wsBootRef = useRef(false)
  useEffect(() => {
    if (wsBootRef.current || wsList.length === 0 || tutorActive) return
    wsBootRef.current = true
    const candidate = lastWsId ? wsList.find(w => w.id === lastWsId) : null
    if (activeWs === null && candidate && !candidate.endedAt) enterWs(candidate.id)
  }, [wsList, lastWsId, activeWs, enterWs, tutorActive])
  const exitToPicker = useCallback(() => {
    // 从对话容器返回 = 同一个选择页出口；顺手清掉对话态的会话列表 UI（会话本身不删）
    tutorActiveRef.current = false
    setTutorActive(false)
    setTutorRenamingId(null)
    setActiveWs(null); activeWsRef.current = null
    void refreshWorkspaces()
  }, [refreshWorkspaces])

  /* ---------- 「对话」模式：进入 / 新建 / 打开 / 改名 / 加入题单 ---------- */
  /** 进入对话：不建课、不建大纲，直接拿资料问（入口在选择工作区页工具栏） */
  const enterTutor = useCallback(async () => {
    tutorActiveRef.current = true
    // 先清掉课程会话身份，避免切换那一帧把右栏 scope 记到课程会话上、顶栏短暂显示旧标题
    activeIdRef.current = null
    setActiveId(null); setActiveTitle(''); setMessages([])
    setTutorActive(true)
    wsBootRef.current = true // 「记住上次工作区」的自动进入不得打断对话模式
    activeWsRef.current = null
    setActiveWs(null)
    setWsSearch(''); setWsSwitcherOpen(false); setEndFlow(null); setEndReportWs(null)
    setActiveSegmentSid(null); setActiveUnitId(null); setSegmentStatus('open'); setCourseReviewChapter(null)
    setPreflight(null); setSourcePayload(null); setAssistantSid(null)
    setTutorMode('auto'); setTutorSearch(''); setTutorRenamingId(null)
    setViewerActiveRel(null)
    const list = await refreshSessions()
    const recent = list
      .filter(s => s.aiTeachMode === 'tutor')
      .sort((a, b) => String(b.updatedAt ?? b.createdAt).localeCompare(String(a.updatedAt ?? a.createdAt)))[0]
    if (recent) await openSession(recent.id, recent.title)
    else {
      activeIdRef.current = null
      setActiveId(null); setActiveTitle(''); setMessages([])
    }
    void refreshWorkspaces()
  }, [refreshSessions, openSession, refreshWorkspaces])

  /** 新建对话：主进程建 `AI教学/对话/{MM-DD 标题}/` + 锚点 kind:'tutor'，随后打开 */
  const createTutorSession = useCallback(async () => {
    if (tutorCreating) return
    setTutorCreating(true)
    try {
      const r = await aiTeachTutorCreate().catch(() => null)
      if (!r?.ok || !r.sessionId) {
        showToast({ type: 'error', message: `新建对话失败${r?.error ? `：${r.error}` : ''}` })
        return
      }
      await refreshSessions()
      await openSession(r.sessionId, '新对话')
    } finally {
      setTutorCreating(false)
    }
  }, [tutorCreating, refreshSessions, openSession])

  /** 空态建议：没有会话时先建一个（不自动发送），再执行对应的填 / 切动作 */
  const tutorSuggest = useCallback(async (act: () => void) => {
    if (!activeIdRef.current) {
      await createTutorSession()
      if (!activeIdRef.current) return
    }
    act()
  }, [createTutorSession])

  /** 左栏行内改名：会话库标题 + 会话文件夹同步改名（与课程会话同一口径） */
  const commitTutorRename = useCallback(async (sid: string) => {
    const t = tutorRenameDraft.trim().slice(0, 40)
    setTutorRenamingId(null)
    const row = sessions.find(s => s.id === sid)
    if (!t || !row || t === row.title) return
    setSessions(prev => prev.map(s => (s.id === sid ? { ...s, title: t } : s)))
    if (activeIdRef.current === sid) setActiveTitle(t)
    await agentRenameSession(sid, t).catch(() => null)
    void aiTeachRenameSessionFolder(sid, t).then(r => {
      if (r && !r.ok && r.error) showToast({ type: 'error', message: `会话文件夹改名失败：${r.error}` })
    })
    void refreshSessions()
  }, [tutorRenameDraft, sessions, refreshSessions])

  /** 解题动作行「加入题单」：把这条回复里的 ```quiz 围栏追加进 `{会话夹}/产物/题单.md`（只追加不覆盖） */
  const addSolveToSheet = useCallback(async (content: string) => {
    const sid = activeIdRef.current
    if (!sid) return
    const fences = extractQuizFences(content)
    if (fences.length === 0) { showToast({ type: 'warning', message: '这条回复里没有可加入题单的题目' }); return }
    const f = await aiTeachSessionFolder(sid).catch(() => null)
    const dir = f?.ok && f.relPath ? f.relPath : ''
    if (!dir) { showToast({ type: 'warning', message: '会话文件夹还没建立（先发一条消息）' }); return }
    const rootId = vaultRootId
    if (!rootId) { showToast({ type: 'error', message: '尚未打开仓库' }); return }
    const rel = `${dir}/产物/题单.md`
    const cur = await workspaceReadFile(rootId, rel).catch(() => null)
    const exists = !!cur && typeof cur.content === 'string'
    const head = exists ? String(cur.content) : '# 题单\n\n'
    const block = `\n## ${new Date().toISOString().slice(0, 10)} · 来自对话\n\n${fences.join('\n\n')}\n`
    let w = await workspaceWriteFile(rootId, rel, head + block).catch(() => null)
    if (!w?.ok && !exists) {
      // 「产物」目录还没建：写失败时补建一次再重试（ws:mkdir 会重名加后缀，故只在缺目录时调）
      const mk = await workspaceMkdir(rootId, `${dir}/产物`).catch(() => null)
      if (mk?.ok) w = await workspaceWriteFile(rootId, rel, head + block).catch(() => null)
    }
    if (!w?.ok) { showToast({ type: 'error', message: `加入题单失败${w?.error ? `：${w.error}` : ''}` }); return }
    showToast({ type: 'info', message: '已加入题单', detail: rel })
  }, [vaultRootId])
  /** 结课流程入口（选择页「提前结课…」/ 已结课预览「资料沉淀」） */
  const startEndFlow = useCallback((wsId: string, step: 1 | 2 | 3 = 1) => setEndFlow({ wsId, step }), [])
  const exitEndFlow = useCallback(() => {
    setEndFlow(null)
    void refreshWorkspaces()
  }, [refreshWorkspaces])
  const enterFromEnd = useCallback((id: string) => { setEndFlow(null); enterWs(id) }, [enterWs])
  /** 重新开课：清 endedAt，保留报告与进度 */
  const reopenCourse = useCallback(async (wsId: string) => {
    const r = await aiTeachCourseReopenCourse(wsId).catch(() => null)
    if (!r?.ok) { showToast({ type: 'error', message: r?.error ?? '重新开课失败' }); return }
    await refreshWorkspaces()
    if (activeWsRef.current === wsId) await reloadCourse()
    showToast({ type: 'info', message: '已重新开课' })
  }, [refreshWorkspaces, reloadCourse])
  /** 选择页排序：进行中（最近活跃倒序）在前，已结课（结课时间倒序）整体沉底 */
  const wsFiltered = useMemo(() => {
    const q = wsSearch.trim().toLowerCase()
    const rows = q
      ? wsList.filter(w => w.name.toLowerCase().includes(q) || w.folderRel.toLowerCase().includes(q))
      : [...wsList]
    const active = rows.filter(w => !w.endedAt).sort((a, b) => {
      const la = a.lastActive ?? ''
      const lb = b.lastActive ?? ''
      if (la !== lb) return lb.localeCompare(la)
      return a.name.localeCompare(b.name, 'zh')
    })
    const done = rows.filter(w => !!w.endedAt).sort((a, b) => {
      const ea = a.endedAt ?? ''
      const eb = b.endedAt ?? ''
      if (ea !== eb) return eb.localeCompare(ea)
      return a.name.localeCompare(b.name, 'zh')
    })
    return [...active, ...done]
  }, [wsList, wsSearch])
  /** 已结课分组（列表渲染 + 计数） */
  const wsActiveRows = useMemo(() => wsFiltered.filter(w => !w.endedAt), [wsFiltered])
  const wsDoneRows = useMemo(() => wsFiltered.filter(w => !!w.endedAt), [wsFiltered])
  /** 「继续上次」只认进行中工作区 */
  const wsResume = useMemo(() => {
    const rows = wsList.filter(w => !w.endedAt)
    return [...rows].sort((a, b) => (b.lastActive ?? '').localeCompare(a.lastActive ?? ''))[0] ?? null
  }, [wsList])
  /** 选中回落：初始选上次工作区，否则第一条；过滤 / 删除后不在结果里则回落到第一条可见项 */
  const wsSelInit = useRef(false)
  useEffect(() => {
    setSelWsId(prev => {
      if (prev && wsFiltered.some(w => w.id === prev)) return prev
      if (!wsSelInit.current && lastWsId && wsFiltered.some(w => w.id === lastWsId)) { wsSelInit.current = true; return lastWsId }
      wsSelInit.current = true
      return wsFiltered[0]?.id ?? null
    })
  }, [wsFiltered, lastWsId])
  // 切课程时收起行内改名 / 删除确认（避免把上一个工作区的表单带到下一个）
  useEffect(() => { setWsRenaming(false); setWsRenameErr(''); setWsConfirmDel(false) }, [selWsId])

  const openWsCreate = useCallback(() => {
    setWsCreateErr(''); setWsCreateName(''); setWsCreating(true)
  }, [])
  const closeWsCreate = useCallback(() => { setWsCreating(false); setWsCreateErr(''); setWsCreateName('') }, [])
  const submitWsCreate = useCallback(async () => {
    const name = wsCreateName.trim()
    if (!name) { setWsCreateErr('请输入工作区名称'); return }
    setWsCreateBusy(true)
    const r = await aiTeachCreateWorkspace(name)
    setWsCreateBusy(false)
    if (!r.ok || !r.workspace) { setWsCreateErr(r.error ?? '创建工作区失败'); return }
    const created = r.workspace
    setWsCreating(false); setWsCreateName(''); setWsCreateErr('')
    setWsNewId(created.id)
    showToast({ type: 'info', message: `已创建工作区「${created.name}」` })
    await refreshWorkspaces()
    enterWs(created.id)
  }, [wsCreateName, refreshWorkspaces, enterWs])
  const openWsRename = useCallback((w: AiTeachWorkspaceInfo) => {
    setWsRenameName(w.name); setWsRenameErr(''); setWsRenaming(true)
  }, [])
  const closeWsRename = useCallback(() => { setWsRenaming(false); setWsRenameErr('') }, [])
  const submitWsRename = useCallback(async () => {
    const id = selWsId
    if (!id) return
    const name = wsRenameName.trim()
    if (!name) { setWsRenameErr('请输入工作区名称'); return }
    setWsRenameBusy(true)
    const r = await aiTeachRenameWorkspace(id, name)
    setWsRenameBusy(false)
    if (!r.ok) { setWsRenameErr(r.error ?? '工作区改名失败'); return }
    setWsRenaming(false); setWsRenameErr('')
    showToast({ type: 'info', message: '工作区已改名（产物文件夹同步）' })
    await refreshWorkspaces()
  }, [selWsId, wsRenameName, refreshWorkspaces])
  /** 删除（行内确认）：成功后选中相邻项（优先下一条，其次上一条） */
  const confirmDeleteWs = useCallback(async () => {
    const w = wsList.find(x => x.id === selWsId)
    if (!w) return
    const idx = wsFiltered.findIndex(x => x.id === w.id)
    const neighbor = wsFiltered[idx + 1]?.id ?? wsFiltered[idx - 1]?.id ?? null
    setWsDelBusy(true)
    const r = await aiTeachDeleteWorkspace(w.id)
    setWsDelBusy(false)
    if (!r.ok) { showToast({ type: 'error', message: r.error ?? '删除失败' }); return }
    setWsConfirmDel(false)
    if (activeWs === w.id) { setActiveWs(null); activeWsRef.current = null }
    await refreshWorkspaces()
    setSelWsId(neighbor)
    showToast({ type: 'info', message: `已删除工作区「${w.name}」（文件夹与对话保留）` })
  }, [wsList, wsFiltered, selWsId, activeWs, refreshWorkspaces])
  /** 预览的「打开」：在系统文件管理器中打开工作区文件夹（渲染层仍只传 rootId + relPath） */
  const openWsFolder = useCallback(async (w: AiTeachWorkspaceInfo) => {
    const cur = await workspaceGetCurrent().catch(() => null)
    const rootId = (cur as { rootId?: string } | null)?.rootId
    if (!rootId) { showToast({ type: 'error', message: '尚未打开仓库' }); return }
    const r = await workspaceOpenInSystem(rootId, w.folderRel).catch(() => null)
    if (!r?.ok) showToast({ type: 'error', message: r?.error ?? '打开文件夹失败' })
  }, [])
  /** 列表键盘：↑/↓ 移动选中（焦点跟随行），Enter 进入 */
  const onWsListKey = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!wsFiltered.length) return
    const i = wsFiltered.findIndex(w => w.id === selWsId)
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const next = e.key === 'ArrowDown'
        ? Math.min(wsFiltered.length - 1, (i < 0 ? -1 : i) + 1)
        : Math.max(0, i - 1)
      const nextId = wsFiltered[next].id
      setSelWsId(nextId)
      // 焦点跟随行：下一次渲染后把焦点落到该行（同时自动滚入可视区）
      requestAnimationFrame(() => {
        wsListRef.current?.querySelector<HTMLElement>(`[data-ws-row="${nextId}"]`)?.focus()
      })
      return
    }
    if (e.key === 'Enter' && selWsId) { e.preventDefault(); enterWs(selWsId) }
  }, [wsFiltered, selWsId, enterWs])
  const selWs = useMemo(() => wsFiltered.find(w => w.id === selWsId) ?? null, [wsFiltered, selWsId])
  const selWsProg = selWs?.course ?? null
  const selWsPct = selWsProg && selWsProg.total > 0 ? Math.round((selWsProg.learned / selWsProg.total) * 100) : 0
  useEffect(() => {
    setSelEndState(null)
    const w = selWs
    if (!w?.course) return
    let alive = true
    void aiTeachCourseGetEndState(w.id).then(s => { if (alive) setSelEndState(s) }).catch(() => null)
    return () => { alive = false }
  }, [selWs?.id, selWs?.endedAt, endStateSeq])
  /** 选择页单行：进行中 = 文件夹图标 + 活跃时间；已结课 = 对勾 + 灰名 + 结课日期 */
  const wsRow = (w: AiTeachWorkspaceInfo) => {
    const on = w.id === selWs?.id
    const done = !!w.endedAt
    const ready = !done && !!w.course?.ready
    const meta = done
      ? `${w.course?.chapters ?? 0} 章 · ${w.course && w.course.learned < w.course.total ? `已学 ${w.course.learned}/${w.course.total}` : w.course?.learned ?? 0} 知识点`
      : `${w.sessionCount} 对话 · ${w.docCount} 产物`
    const tail = done
      ? `已结课 ${fmtWsDay(w.endedAt)}`
      : ready ? <span className="text-[var(--accent)]">可结课</span> : wsAgo(w.lastActive)
    return (
      <button key={w.id} role="option" aria-selected={on} data-ws-row={w.id}
        onClick={() => setSelWsId(w.id)} onDoubleClick={() => enterWs(w.id)}
        className={`relative flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left transition-colors ${on ? 'bg-[var(--accent)]/12' : 'hover:bg-[var(--bg-hover)]'} ${w.id === wsNewId ? 'kb-item-in' : ''} ${done ? 'opacity-80' : ''}`}>
        {on && <span className="absolute bottom-1.5 left-0 top-1.5 w-[2px] rounded-full bg-[var(--accent)]" />}
        {done
          ? <CircleCheck size={13} className="mt-0.5 shrink-0 text-[var(--success)]" />
          : <Folder size={13} className={`mt-0.5 shrink-0 ${on ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'}`} />}
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-[12.5px] font-medium ${done ? 'text-[var(--text-secondary)]' : 'text-[var(--text-primary)]'}`}>{w.name}</span>
          <span className="mt-0.5 block truncate text-[10.5px] text-[var(--text-muted)]">{meta}</span>
        </span>
        <span className="mt-0.5 shrink-0 text-[10px] text-[var(--text-muted)]">{tail}</span>
      </button>
    )
  }

  /** 打开已存在的段（不新建） */
  const openSegmentBySid = useCallback(async (sid: string) => {
    const cs = courseStateRef.current
    const l = cs?.lessons[sid]
    if (!l) return
    const ids = lessonUnitIds(l)
    const ch = cs?.outline?.chapters.find((c) => c.units.some((u) => ids.includes(u.id)))
    setActiveSegmentSid(sid)
    setActiveUnitId(l.activeUnitId ?? ids[0] ?? null)
    setSegmentStatus(cs?.endedAt ? 'ended' : l.status)
    setCourseReviewChapter(null)
    setPreflight(null)
    if (ch) setActiveChapterState(ch.id)
    await openSession(sid, sessions.find((s) => s.id === sid)?.title ?? `第${l.order}段`)
    setActiveSegmentSid(sid)
    setActiveUnitId(l.activeUnitId ?? ids[0] ?? null)
    setSegmentStatus(cs?.endedAt ? 'ended' : l.status)
    setCourseReviewChapter(null)
  }, [openSession, sessions])

  /** 点知识点：本段内 → 聚焦；已学 → 回看最近段；未学 → 开段预检 */
  const courseOpenUnit = useCallback(async (chapterId: string, unitId: string) => {
    const cs = courseStateRef.current
    if (!cs?.outline) return
    const open = openSegmentOfUnit(cs.lessons, unitId)
    if (open) {
      if (open.sessionId !== activeSegmentSid) await openSegmentBySid(open.sessionId)
      const r = await aiTeachCourseSetActiveUnit(open.sessionId, unitId).catch(() => null)
      if (r?.ok) {
        setActiveUnitId(unitId)
        const st = courseStateRef.current
        if (st?.lessons[open.sessionId]) st.lessons[open.sessionId].activeUnitId = unitId
      }
      return
    }
    if (unitLearned(unitId, cs.progress, cs.lessons)) {
      const last = latestEndedSegmentOfUnit(cs.lessons, unitId)
      if (last) { await openSegmentBySid(last.sessionId); setActiveUnitId(unitId); return }
      const rel = cs.progress[unitId]?.summaryRel
      if (rel) { void openViewerFile(rel); return }
      showToast({ type: 'info', message: '这个知识点标为已学，但没有可回看的段' })
      return
    }
    const ch = cs.outline.chapters.find((c) => c.id === chapterId) ?? cs.outline.chapters.find((c) => c.units.some((u) => u.id === unitId))
    if (!ch) return
    const openInChapter = Object.entries(cs.lessons).find(([, l]) => l.status === 'open' && lessonUnitIds(l).some((id) => ch.units.some((u) => u.id === id)))
    if (openInChapter) {
      showToast({ type: 'warning', message: '本章还有一段没收尾，先收尾再开新段' })
      await openSegmentBySid(openInChapter[0])
      return
    }
    setActiveChapterState(ch.id)
    if (!sourcePayload) void reloadSources()
    // 上一段交接：同章最后一个已收尾段的 交接.md
    let prev = ''
    const ended = Object.entries(cs.lessons)
      .filter(([, l]) => l.status === 'ended' && lessonUnitIds(l).some((id) => ch.units.some((u) => u.id === id)))
      .sort((a, b) => (a[1].order ?? 0) - (b[1].order ?? 0))
    const rel = ended.length ? ended[ended.length - 1][1].handoffRel : null
    if (rel) {
      const cur = await workspaceGetCurrent().catch(() => null)
      const rootId = (cur as { rootId?: string } | null)?.rootId
      if (rootId) {
        const f = await workspaceReadFile(rootId, rel).catch(() => null)
        if (f && typeof f.content === 'string') prev = f.content.slice(0, 4000)
      }
    }
    setPreflight({ chapterId: ch.id, unitId, prevHandoff: prev })
  }, [activeSegmentSid, openViewerFile, openSegmentBySid, reloadSources, sourcePayload])

  /** 预检确认：开段（`unitIds` 已由 Preflight 按章内先修拓扑序排好 → 段内讲解顺序就是它，`unitIds[0]` = 当前聚焦） */
  const startSegment = useCallback(async (unitIds: string[], sources: AiTeachSegmentSource[]) => {
    const ws = activeWsRef.current
    if (!ws || ws === '__none__') return
    setPreflightBusy(true)
    const r = await aiTeachCourseOpenSegment(ws, unitIds, sources).catch(() => null)
    setPreflightBusy(false)
    if (!r?.ok || !r.sessionId) { showToast({ type: 'warning', message: r?.error ?? '开段失败' }); return }
    setPreflight(null)
    setActiveSegmentSid(r.sessionId)
    setActiveUnitId(unitIds[0] ?? null)
    setSegmentStatus('open')
    setCourseReviewChapter(null)
    await reloadCourse()
    await openSession(r.sessionId, `第${r.order ?? 1}段`)
    // openSession 读的是 courseStateRef；刚开段时极少数时序下 ref 仍是旧值，这里再钉一次
    setActiveSegmentSid(r.sessionId)
    setActiveUnitId(unitIds[0] ?? null)
    setSegmentStatus('open')
    setCourseReviewChapter(null)
    void refreshSessions()
  }, [openSession, reloadCourse, refreshSessions])

  /** 打开课程助手（整门课唯一会话；无大纲也可用） */
  const courseOpenAssistant = useCallback(async () => {
    const ws = activeWsRef.current
    if (!ws || ws === '__none__') return
    const r = await aiTeachCourseOpenAssistant(ws).catch(() => null)
    if (!r?.ok || !r.sessionId) { showToast({ type: 'warning', message: r?.error ?? '打开课程助手失败' }); return }
    setAssistantSid(r.sessionId)
    setActiveSegmentSid(null); setActiveUnitId(null); setCourseReviewChapter(null); setPreflight(null)
    await openSession(r.sessionId, '课程助手')
    void refreshSessions()
  }, [openSession, refreshSessions])

  /** 打开章末复习（学完才解锁；有历史讲义则始终可看） */
  const courseOpenChapterReview = useCallback(async (chapterId: string) => {
    const ws = activeWsRef.current
    const cs = courseStateRef.current
    if (!ws || ws === '__none__' || !cs?.outline) return
    const ch = cs.outline.chapters.find((c) => c.id === chapterId)
    if (!ch) return
    const st = reviewState(chapterId, ch.units.map((u) => u.id), cs.progress, cs.lessons, cs.reviews)
    if (st.state === 'locked') { showToast({ type: 'warning', message: `本章还有 ${st.remaining} 个知识点没学完，学完自动解锁` }); return }
    const reviewRel = cs.reviews[chapterId]?.rel
    if (cs.endedAt && reviewRel) { void openViewerFile(reviewRel); return }
    const r = await aiTeachCourseOpenChapterReview(ws, chapterId).catch(() => null)
    if (!r?.ok || !r.sessionId) { showToast({ type: 'warning', message: r?.error ?? '打开复习课失败' }); return }
    setActiveSegmentSid(null); setActiveUnitId(null); setSegmentStatus('open')
    setCourseReviewChapter(chapterId); setPreflight(null); setActiveChapterState(chapterId)
    await openSession(r.sessionId, `复习课·${ch.name}`)
    setCourseReviewChapter(chapterId)
    setActiveSegmentSid(null); setActiveUnitId(null)
    await reloadCourse()
    void refreshSessions()
  }, [openSession, reloadCourse, refreshSessions, openViewerFile])

  /** 收尾当前段：冻结 + 置学完 + 异步生成交接 */
  const courseEndSegment = useCallback(async () => {
    const sid = activeIdRef.current
    if (!sid) return
    const r = await aiTeachCourseEndSegment(sid).catch(() => null)
    if (!r?.ok) { showToast({ type: 'error', message: r?.error ?? '收尾失败' }); return }
    setSegmentStatus('ended')
    showToast({ type: 'info', message: '本段已收尾 · 正在生成交接…' })
    await reloadCourse()
    const f = await aiTeachCourseFinalizeSegment(sid).catch(() => null)
    if (f?.reused) { showToast({ type: 'info', message: '本段交接已存在，未重复生成', detail: f.relPath }); await reloadCourse() }
    else if (f?.skipped) showToast({ type: 'info', message: '本段没有内容，未生成交接' })
    else if (f?.ok) { showToast({ type: 'success', message: '交接已生成（交接.md）' }); await reloadCourse() }
    else showToast({ type: 'warning', message: `交接生成失败：${f?.error ?? ''}（可手动补写）` })
  }, [reloadCourse])

  /** 复习课：让 AI 生成 / 更新讲义 */
  const courseWriteReview = useCallback(() => {
    if (!courseReviewChapter) return
    void doSend('请把本次复习整理成《复习讲义》，调用 course.review.write 写入本章目录；写好后告诉我落盘路径。')
  }, [courseReviewChapter, doSend])

  /** 跳转 chip：知识点名 → 最近已收尾段 / 旧总结篇 */
  const courseJump = useCallback((name: string) => {
    const hit = courseJumpByName.get(normName(name))
    if (!hit) { showToast({ type: 'info', message: `没有找到「${name}」对应的段或总结` }); return }
    if (hit.sid) { void openSegmentBySid(hit.sid); return }
    if (hit.rel) void openViewerFile(hit.rel)
  }, [courseJumpByName, openViewerFile, openSegmentBySid])

  const courseReviewChapterName = useMemo(() => courseState?.outline?.chapters.find(c => c.id === courseReviewChapter)?.name ?? '', [courseState, courseReviewChapter])

  // ---------- 左栏「收藏」（v3.6.0：钉住活文档随手翻；favorites.json 按工作区） ----------
  const [favorites, setFavorites] = useState<AiTeachFavorite[]>([])
  const [favOpen, setFavOpen] = useState(false)
  const favoritesRef = useRef<AiTeachFavorite[]>([])
  favoritesRef.current = favorites
  const reloadFavorites = useCallback(async () => {
    const ws = activeWsRef.current
    if (!ws || ws === '__none__') { setFavorites([]); return }
    setFavorites(await aiTeachFavList(ws).catch(() => [] as AiTeachFavorite[]))
  }, [])
  useEffect(() => { void reloadFavorites() }, [activeWs, reloadFavorites])
  /** 钉 / 取消钉（rel = 仓库相对路径）；稳定回调，供 memo 子组件（AiTeachFileTree） */
  const togglePin = useCallback(async (rel: string, name: string) => {
    const ws = activeWsRef.current
    if (!ws || ws === '__none__' || !rel) return
    const pinned = favoritesRef.current.some((f) => f.rel === rel)
    const next = pinned
      ? await aiTeachFavRemove(ws, rel).catch(() => favoritesRef.current)
      : await aiTeachFavAdd(ws, rel, name).catch(() => favoritesRef.current)
    setFavorites(next)
    showToast({ type: 'info', message: pinned ? '已取消收藏' : `已钉到收藏：${(name || rel).replace(/\.md$/i, '')}` })
  }, [])
  const isPinned = useCallback((rel: string) => favoritesRef.current.some((f) => f.rel === rel), [])

  /**
   * 外部变更 → 树刷新 / 课程重载。
   * 打开中的 md / 文件页签由 NotesPane / FilePane 自己订阅 `kb:file-saved` / `ws:external-change`
   * 并 bump 自己的重读令牌 —— 页签状态归查看器，宿主不再代管（2026-11-23 工件栏退役）。
   */
  useEffect(() => {
    const onTree = () => { void reloadCourse() }
    const off = onAiTeachTreeRefresh(onTree)
    const offFs = onWsFsChanged(({ watcherError }) => {
      if (watcherError) return
      onTree()
      setTreeRefreshSeq(n => n + 1)
    })
    return () => { off(); offFs() }
  }, [reloadCourse])
  // 文件操作撤销 / 重做（v3.16.1 F-5）：等 fsWatcher 有约 1 秒延迟，这里立即重扫已加载目录
  useEffect(() => {
    const onFileOp = () => setTreeRefreshSeq(n => n + 1)
    window.addEventListener('kb-fs-op-changed', onFileOp)
    return () => window.removeEventListener('kb-fs-op-changed', onFileOp)
  }, [])

  // ---------- P8 用户画像（§3.14；三层 = 三份仓库内 PROFILE.md，编辑一律跳编辑区——第三轮「C 移入仓库」拍板） ----------
  /** 12/13：最新一个未答 ```ask 块（只挂最新一条 assistant 回答里的；其后出现用户消息即视为已答）
   *  （声明于 Esc 效应之前：Esc「先关浮层」链引用 askVisible，置后声明会 TDZ） */
  const askPending = useMemo<AskBlock | null>(() => {
    // 切会话空窗（activeId 已换、messages 还没拉到）：当前 messages 不属于 activeId 时不认卡片，
    // 否则「上课 ⇄ 课程助手」互切时会把上一个会话的提问卡串到另一个页面。
    if (messagesSidRef.current !== activeId) return null
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i]
      if (m.role === 'user') return null
      const mt = /```ask[^\n]*\n([\s\S]*?)```/.exec(m.content)
      const block = mt ? parseAskBlock(mt[1], m.id ?? `idx${i}`) : null
      if (!block) return null
      if (activeSegmentSid && activeId === activeSegmentSid) return sanitizeSegmentAsk(block)
      return assistantSid && activeId === assistantSid ? sanitizeCourseAssistantAsk(block) : block
    }
    return null
  }, [messages, activeId, assistantSid, activeSegmentSid])
  const [askDismissed, setAskDismissed] = useState<string | null>(null)
  const [askPicks, setAskPicks] = useState<Record<number, string>>({})
  // 提问卡 v2（WorkBuddy 式）：整卷 ‹k/n› 翻页 + 每题「其他补充」自定义回答
  const [askPage, setAskPage] = useState(0)
  /** 每题一条补充草稿 / 一个编辑态：翻页不串题（B-44 根因 5），翻回来还能继续编辑 */
  const [askCustomDrafts, setAskCustomDrafts] = useState<Record<number, string>>({})
  const [askCustomOpen, setAskCustomOpen] = useState<Record<number, boolean>>({})
  /** 本题答案是否来自「其他补充」：与选项文本恰好相等时也仍按补充行呈现（B-44 根因 1） */
  const [askCustomPicks, setAskCustomPicks] = useState<Record<number, boolean>>({})
  const askVisible = !!askPending && askDismissed !== askPending.id
  /**
   * 中栏空态（本轮会话还没有任何消息，也不在待答提问卡 / 准备面板 / 只读段里）：
   * 标题 + 说明 + 输入卡要作为**一组**整体垂直居中 —— 故「居中」按空态判定，与是否开段无关。
   * 标题本身也搬进了 dock（见 dockRef 那一段），否则会是「文字在滚动区中部、输入框钉在底部」
   * 的割裂版式：滚动区自己居中、dock 自己靠底，两者没有共同的中轴。
   */
  const emptyState = messages.length === 0 && !pending && !askVisible && !courseReadonly && !preflight
  /**
   * 空态标语（2026-11-22 用户拍板）：大标题不再播报状态，改成与学习有关的名言。
   * 用「段 id → 会话 id」做稳定哈希，同一段永远同一句、换段就换一句。
   */
  const emptyQuote = useMemo(
    () => pickLearningQuote(activeSegmentSid ?? activeId ?? ''),
    [activeSegmentSid, activeId],
  )
  /**
   * 推荐动作条只在「已进入课程段」的空态露出：没开段的自由对话 / 课程助手建课没有段内动作可推荐。
   * 与 emptyState 分离，是为了让居中位移覆盖所有空态、而推荐动作仍只照顾本段。
   */
  const heroMode = emptyState && !!activeSegment && !tutorActive
  /**
   * 空态居中位移量（2026-11-20 对齐原型）：
   * 居中的是**整组** —— 空态标题 + 说明 + 输入卡 + 卡下控件行 / 推荐动作条；后几项都在 dock 内部，
   * 故「dock 高」即「组高」，只抬 dock 一个容器就等于抬整组。
   * 口径是**整个中栏**：目标 = 中栏 `<section>` 的垂直中线，dock 自然中线到它的差值就是位移。
   * ★ 锚点必须是 section 的**实测 rect**，不能用滚动区的 `clientHeight` 反推（2026-11-20 第二次实测）：
   *   滚动区是 `absolute inset-0`，首帧/面板展开动画期间它的高度还没定型（读到 0 或旧值），
   *   而它之后未必再变尺寸 → ResizeObserver 不补测，位移就永久停在 0，整组仍贴在列底
   *   （用户截图：标题 y≈829、输入卡 950–1130，正是「没抬」的样子）。
   * 另一个坑：`getBoundingClientRect()` 含**当前已施加**的 translateY（含 520ms 过渡中间值），
   * 直接拿它算会自我反馈，故用计算样式的矩阵把位移还原掉，取「自然位置」再算差。
   * 副作用：窗口变高/变矮、标题换行 / 托盘展开改变 dock 高时要重算 → observe section 与 dock。
   */
  const dockRef = useRef<HTMLDivElement>(null)
  const [dockShift, setDockShift] = useState(0)
  useLayoutEffect(() => {
    const dk = dockRef.current
    /** 中栏列 = 最近的 `<section>`（本模块只有这一个，dock 的定位祖先）。 */
    const col = (dk?.closest('section') as HTMLElement | null) ?? null
    /** 当前已施加的 translateY（过渡中间值也算）；用于把 rect 还原到自然位置 */
    const appliedShift = (): number => {
      if (!dk) return 0
      const raw = getComputedStyle(dk).transform
      return raw && raw !== 'none' ? new DOMMatrixReadOnly(raw).m42 : 0
    }
    const measure = (): void => {
      if (!emptyState) { setDockShift(0); return }
      if (!dk || !col) return
      const dockRect = dk.getBoundingClientRect()
      const colRect = col.getBoundingClientRect()
      const naturalTop = dockRect.top - appliedShift()
      const wanted = Math.round((colRect.top + colRect.height / 2) - (naturalTop + dockRect.height / 2))
      // 只允许往上抬、绝不下挪；dock 比列还高时最多抬到贴列顶，不把标题顶出可视区
      const maxUp = Math.round(naturalTop - colRect.top)
      setDockShift(Math.min(0, Math.max(wanted, -maxUp)))
    }
    measure()
    if (!emptyState) return
    // 首帧布局未必定型（Tab 首挂 / 面板展开动画 / 字体度量）：连测三帧 + 一次延迟补测
    let raf = 0
    let ticks = 0
    const tick = (): void => { measure(); if (++ticks < 3) raf = requestAnimationFrame(tick) }
    raf = requestAnimationFrame(tick)
    const late = window.setTimeout(measure, 150)
    const ro = new ResizeObserver(measure)
    if (col) ro.observe(col)
    if (dk) ro.observe(dk)
    window.addEventListener('resize', measure)
    return () => { cancelAnimationFrame(raf); window.clearTimeout(late); ro.disconnect(); window.removeEventListener('resize', measure) }
  }, [emptyState])
  /**
   * 卡下控件抽屉的展开态（2026-11-22 二次拍板：**整条收起**，不再是「只折右半段」）：
   * 默认展开，记忆到 localStorage（key 与取值含义不变：缺省 = 展开）。
   * 收起后两枚 pill「画像 / 要求」也一起进抽屉 —— 要用就先展开（pill 是唯一文件入口，靠抓手 + tooltip 找回）。
   */
  const [trayOpen, setTrayOpen] = useState(() => localStorage.getItem('aiTeach.composerTray') !== '0')
  /**
   * 抽屉开合动画窗口（220ms + 余量）。空态下 dock 高度变 34px，`dockShift` 要跟着 +17；
   * 那条 520ms 的位移过渡会让整组「先缩、再慢慢往下漂」→ 期间把 transition 换成 none，
   * 让 ResizeObserver 逐帧直接写新值（PLAN §7）。
   */
  const [trayAnimating, setTrayAnimating] = useState(false)
  const trayAnimTimer = useRef<number | null>(null)
  const trayHintTimer = useRef<number | null>(null)
  const trayPinRaf = useRef(0)
  /** 折叠容器（.kb-collapse）：收起时若焦点还在里面，先把它挪到抓手 */
  const trayBodyRef = useRef<HTMLDivElement>(null)
  const trayHandleRef = useRef<HTMLButtonElement>(null)
  /**
   * 打断贴底钉底循环（用户输入 / 滚轮 / 指针按下）。
   * 只在循环真的在跑时生效：窗口之外的上翻由 `onConvScroll` 的几何判定负责，
   * 否则普通点击（复制按钮 / 选词 / 图片缩略图）也会把贴底状态冲掉、凭空弹出「回到底部」浮标。
   * 不 `preventDefault`：滚动、文本选中、图片点击一律照旧。
   */
  const cancelTrayPin = useCallback((): void => {
    if (!trayPinRaf.current) return
    cancelAnimationFrame(trayPinRaf.current)
    trayPinRaf.current = 0
    stickRef.current = false
    setJumpBottom(true)
  }, [])
  /**
   * 贴底跟随（PLAN §6）：抽屉是 220ms 的 grid-template-rows 动画，高度逐帧变；
   * 滚动容器挂着 `[overflow-anchor:none]`（原生锚定已关），所以贴底时必须在动画期间**每帧**把
   * `scrollTop` 钉到 `scrollHeight`，否则收起结束那一刻最后一条消息会被拉起 34px（看着像内容被拔起来）。
   * 未贴底（用户往上翻了）时整个循环不启动：scrollTop 与上方内容都不动，只是视口下沿长出来。
   * 循环内**每帧复查** `stickRef`：用户在这段窗口里上翻 / 按下的瞬间就停，不再拽回底。
   */
  const pinTrayBottom = useCallback((): void => {
    if (!stickRef.current) return
    if (trayPinRaf.current) cancelAnimationFrame(trayPinRaf.current)
    const until = performance.now() + TRAY_ANIM_SETTLE_MS
    const step = (): void => {
      if (!stickRef.current) { trayPinRaf.current = 0; return }
      const c = scrollRef.current
      if (c) {
        c.scrollTop = c.scrollHeight
        if (activeIdRef.current) convScroll.current.set(activeIdRef.current, c.scrollTop)
      }
      trayPinRaf.current = performance.now() < until ? requestAnimationFrame(step) : 0
    }
    trayPinRaf.current = requestAnimationFrame(step)
  }, [])
  /** 收起瞬间的一次性加宽脉冲：只在**用户主动收起**时播（首屏挂载不播）；reduced-motion 由 CSS 关掉 */
  const pulseTrayHandle = useCallback((): void => {
    const grip = trayHandleRef.current?.firstElementChild as HTMLElement | null
    if (!grip) return
    grip.classList.remove('kb-tray-hint')
    void grip.offsetWidth // 强制回流：连着两次收起也能重放同一条动画
    grip.classList.add('kb-tray-hint')
    if (trayHintTimer.current !== null) window.clearTimeout(trayHintTimer.current)
    trayHintTimer.current = window.setTimeout(() => {
      trayHintTimer.current = null
      grip.classList.remove('kb-tray-hint')
    }, 900)
  }, [])
  useEffect(() => () => {
    if (trayAnimTimer.current !== null) window.clearTimeout(trayAnimTimer.current)
    if (trayHintTimer.current !== null) window.clearTimeout(trayHintTimer.current)
    if (trayPinRaf.current) cancelAnimationFrame(trayPinRaf.current)
  }, [])
  const toggleTray = useCallback(() => {
    const next = !trayOpen
    // 模型菜单是 fixed 浮层：锚点按钮进折叠区后 visibility:hidden，菜单会变成浮在空处的孤儿
    modelMenu.close()
    if (!next) {
      // 收起前先挪焦点（折叠子树 220ms 后 visibility:hidden，焦点会掉到 body）
      const body = trayBodyRef.current
      const ae = document.activeElement as HTMLElement | null
      if (body && ae && body.contains(ae)) trayHandleRef.current?.focus()
      pulseTrayHandle()
    }
    try { localStorage.setItem('aiTeach.composerTray', next ? '1' : '0') } catch { /* ignore */ }
    setTrayOpen(next)
    setTrayAnimating(true)
    if (trayAnimTimer.current !== null) window.clearTimeout(trayAnimTimer.current)
    trayAnimTimer.current = window.setTimeout(() => {
      trayAnimTimer.current = null
      setTrayAnimating(false)
    }, TRAY_ANIM_SETTLE_MS)
    pinTrayBottom()
  }, [trayOpen, modelMenu, pulseTrayHandle, pinTrayBottom])
  /** 条目9：提问卡收起二态（不丢 askPending 与点选状态；换 ask 重置） */
  const [askCollapsed, setAskCollapsed] = useState(false)
  useEffect(() => { setAskPicks({}); setAskPage(0); setAskCustomDrafts({}); setAskCustomOpen({}); setAskCustomPicks({}); setAskCollapsed(false) }, [askPending?.id]) // 换 ask 重置整卷点选/翻页/补充/收起

  /**
   * v3.2.0 第 20 项：画像建议的三块状态。
   * - `profRows`：条目形态下 AI 所给条目的**可勾选 / 可编辑副本**（AI 原文不直接落盘）。
   *   重建只由「建议本身或会话变化」触发 —— **刻意不再挂 `[messages]` 无条件复位**，
   *   否则「忽略后 8 轮内不再提示」的节流窗口会被下一条消息冲掉（旧实现就是这个毛病）。
   * - `profLayer`：写入层级（本主题可整段替换字段；工作区 / 全局只追加）。
   * - `profExpanded`：节流窗口内「安静入口」被手动展开。
   * - `profTick`：忽略 / 写入后记一次账，用于让节流判定重算（localStorage 不是响应式数据源）。
   */
  const [profRows, setProfRows] = useState<ProfRow[]>([])
  const [profLayer, setProfLayer] = useState<ProfileLayer>('session')
  const [profExpanded, setProfExpanded] = useState(false)
  const [profTick, setProfTick] = useState(0)
  /** 旧形态（整篇全文）建议的「预览」= 就地受控展开 / 收起 —— v3.2.0 条目7 同款口径，保留给回落路径 */
  const [profPreviewOpen, setProfPreviewOpen] = useState(false)
  // Esc 统一入口（R26 真机验证补口）：本模块浮层优先逐个关闭（素材表单 → 工作区弹层 → 会话要求 →
  // 用量明细 → 新建菜单 → 模型菜单），都关完才退禅。原实现挂在 zenActive 分支里 → 非禅模式下浮层按 Esc 无反应。
  useEffect(() => {
    if (!isActive) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (askVisible && askPending) {
        // 条目9：Esc 两段式——先收起（轻操作，可随时展开），已收起再按 = 忽略（退回自由输入）
        if (!askCollapsed) { setAskCollapsed(true); return }
        setAskDismissed(askPending.id)
        return
      }
      // 收尾两段式确认（左栏 ✓ / wrapup 围栏卡）：Esc = 取消，并原位退回未确认态
      if (endConfirm) { setEndConfirm(null); return }
      if (preflight) { setPreflight(null); return }
      if (wsConfirmDel) { setWsConfirmDel(false); return }
      if (wsRenaming) { setWsRenaming(false); return }
      if (wsCreating) { setWsCreating(false); return }
      if (tokenOpen) { setTokenOpen(false); return }
      // 模型菜单的 Esc 由 useAnchoredMenu 自己收（它同时管点外部关闭），这里不再重复处理
      if (!zenActive) return
      e.preventDefault()
      onZenLevelChange?.(0)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isActive, zenActive, onZenLevelChange, askVisible, askPending, askCollapsed, endConfirm, preflight, wsConfirmDel, wsRenaming, wsCreating, tokenOpen])
  /**
   * 最新一条 assistant 回答里的 ```profile 围栏 = 画像更新建议（接受才写文件）。
   * v3.2.0 第 20 项起：围栏正文先过 `parseProfileFence` —— 解得出 JSON 条目数组就是新形态，
   * 解不出则回落「整篇全文」（历史消息仍是旧形态，回落只允许写本主题层）。
   */
  const profileFence = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i]
      if (m.role !== 'assistant') continue
      const mt = /```profile[^\n]*\n([\s\S]*?)```/.exec(m.content)
      return mt ? { raw: mt[1].trim() } : null
    }
    return null
  }, [messages])
  const profileSuggestion = useMemo<ProfileSuggestion | null>(
    () => (profileFence ? parseProfileFence(profileFence.raw) : null),
    [profileFence],
  )
  /** 对话驱动建课：最新一条 assistant 回答里的 ```outline 围栏 = 课程大纲草稿（用户满意才正式落盘）。
      带出所属消息下标 idx —— 草稿卡要**内联在产生它的那条回复里**（2026-10-14 拍板，见 docs/ai-outline-inline-plan.md），
      旧轮次的围栏照旧只剥不渲染（正文剥离正则在渲染处）。 */
  const outlineFence = useMemo<{ raw: string; idx: number } | null>(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i]
      if (m.role !== 'assistant') continue
      const mt = /```outline[^\n]*\n([\s\S]*?)```/.exec(m.content)
      return mt ? { raw: mt[1].trim(), idx: i } : null
    }
    return null
  }, [messages])
  type OutlineDraftUi = { title?: string; goal?: string; chapters?: { name?: string; units?: { name?: string; goal?: string; source?: string }[] }[] }
  const outlineDraft = useMemo<OutlineDraftUi | null>(() => {
    if (!outlineFence) return null
    try {
      const o = JSON.parse(outlineFence.raw) as OutlineDraftUi
      return o && Array.isArray(o.chapters) ? o : null
    } catch { return null }
  }, [outlineFence])
  /**
   * AI 结课建议（2026-11-22）：扫描**全部** assistant 消息里**最后一个** ```endcourse 围栏。
   * 与 outline 不同（outline 只看最新一条）：后一条普通回复不该让结课按钮消失 ——
   * 课程结课后由渲染侧隐藏（流末尾「本课已结课」卡接管）。一次只渲染这**一个** idx，故不会出现两个按钮。
   * 只做渲染，不写盘：用户点按钮进现有 CourseEndFlow 自己确认（系统提示词侧由 C 线落 agentService）。
   */
  const endCourseFence = useMemo<{ idx: number; raw: string } | null>(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i]
      if (m.role !== 'assistant') continue
      const mt = /```endcourse[^\n]*\n([\s\S]*?)```/.exec(m.content)
      if (mt) return { idx: i, raw: mt[1].trim() }
    }
    return null
  }, [messages])
  /**
   * AI 段收尾建议（2026-11-23）：扫描**全部** assistant 消息里**最后一个** ```wrapup 围栏。
   * 与 endcourse 同一范式 —— 卡片不再常驻流末尾：模型只在用户明确要收尾（或建议后用户确认）时
   * 才输出围栏，输出前对话流里根本没有「收尾本段」按钮。倒序取最后一条 → 全对话至多一张卡；
   * 左栏段行 ✓ 仍随时可点（带二次确认），那条路不受影响。
   */
  const wrapupFence = useMemo<{ idx: number; raw: string } | null>(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i]
      if (m.role !== 'assistant') continue
      const mt = /```wrapup[^\n]*\n([\s\S]*?)```/.exec(m.content)
      if (mt) return { idx: i, raw: mt[1].trim() }
    }
    return null
  }, [messages])
  /** 落盘态：记住**哪一份草稿**已落盘 + 落盘路径（草稿内容一变就退回未落盘）。内存态 —— 切会话即清。 */
  const [outlineDone, setOutlineDone] = useState<{ fence: string; rel: string } | null>(null)
  useEffect(() => { setOutlineDone(null) }, [activeId])
  const outlineCommitted = !!outlineDone && !!outlineFence && outlineDone.fence === outlineFence.raw
  const commitOutlineDraft = useCallback(async () => {
    const ws = activeWs && activeWs !== '__none__' ? activeWs : ''
    if (!ws || !outlineDraft || !outlineFence) { showToast({ type: 'warning', message: '缺少工作区或大纲草稿' }); return }
    const r = await aiTeachCourseWriteOutlineDraft(ws, outlineDraft).catch(() => null)
    if (r?.ok) {
      await reloadCourse()
      showToast({ type: 'info', message: '已生成课程大纲' })
      setOutlineDone({ fence: outlineFence.raw, rel: r.relPath ?? '' })
    } else showToast({ type: 'error', message: `生成失败${r?.error ? `：${r.error}` : ''}` })
  }, [activeWs, outlineDraft, outlineFence, reloadCourse])
  /** 打开已落盘的 课程.md：与本模块画像 / CONSTRAINTS 同范式（ensure 产物 → 跳编辑区打开，带「← 返回 AI教学」） */
  const openCourseOutline = useCallback(() => {
    const rel = outlineDone?.rel
    if (!rel) { showToast({ type: 'warning', message: '课程大纲尚未落盘' }); return }
    window.dispatchEvent(new CustomEvent('kb-open-note', { detail: { relPath: rel, from: 'aiTeaching' } }))
  }, [outlineDone])
  /** 大纲落盘后只定位到左栏，不自动开段：用户点知识点时才进入预检。 */
  const goCourseRailFirstChapter = useCallback(() => {
    const ch = courseState?.outline?.chapters[0]
    if (!ch) { showToast({ type: 'warning', message: '课程大纲还没读取到，请稍后再试' }); return }
    setRailSearch('')
    setCollapsedSec(prev => ({ ...prev, sessions: false }))
    setCollapsedChap(prev => ({ ...prev, [ch.id]: false }))
    setActiveChapterState(ch.id)
    showToast({ type: 'info', message: '已定位到左栏 · 点知识点开段（会先做素材预检）' })
  }, [courseState])
  /** 建议一变（或换会话）就重建勾选副本：默认全勾，层级回本主题，安静入口收起 */
  useEffect(() => {
    setProfRows(profileSuggestion?.mode === 'entries' ? profileSuggestion.entries.map((e) => ({ ...e, checked: true })) : [])
    setProfLayer('session')
    setProfExpanded(false)
    setProfPreviewOpen(false)
  }, [profileSuggestion, activeId])
  /** 节流判定：忽略 / 写入后 8 轮或 30 分钟内不再自动弹（取先到）。轮数 = user 消息条数 */
  const profRound = useMemo(() => userRoundCount(messages), [messages])
  const profThrottle = useMemo(() => {
    void profTick // localStorage 不是响应式数据源：忽略 / 写入后靠 profTick 触发重算
    const state = activeId ? readNav(activeId).profile : undefined
    const now = Date.now()
    return { state, active: !profileThrottleAllows(state, profRound, now), note: profileThrottleNote(state, profRound, now) }
  }, [activeId, profRound, profTick])
  /** 有待确认的建议（已写入过的不再算待确认） */
  const profPending = !!profileSuggestion && profileSuggestion.mode !== 'invalid' && profThrottle.state?.mutedBy !== 'applied'
  /** 窗口已过或用户手动展开 → 展开卡片 */
  const profShow = profPending && (!profThrottle.active || profExpanded)
  /** 窗口内的安静入口（拍板：不打断心流但不错过） */
  const profQuiet = profPending && profThrottle.active && !profExpanded
  /** 卡片可选层级：工作区层在无工作区时不可用 */
  const profLayers = useMemo(() => ([
    { id: 'session' as ProfileLayer, label: '本主题', enabled: !!activeId, title: '写入当前会话 PROFILE.md（课程段会话落 第N章/段N）—— 最细颗粒，可整段替换字段' },
    { id: 'workspace' as ProfileLayer, label: '工作区', enabled: !!wsActive, title: wsActive ? `写入工作区「${wsActive.name}」画像 —— 只做追加，不改写已有内容` : '会话未归属工作区，无工作区画像层' },
    { id: 'global' as ProfileLayer, label: '全局', enabled: true, title: '写入仓库内全局画像（跨工作区 / 跨仓库共享）—— 只做追加，不改写已有内容' },
  ]), [activeId, wsActive])
  /** 当前勾选且在当前层级可用的条目数 */
  const profUsableCount = profRows.filter((r) => r.checked && layerAllows(profLayer, r.op)).length
  /** 画像编辑 = 确保对应层文档存在（缺则落骨架）后直接跳编辑区打开；编辑器顶栏「← 返回 AI教学」回跳（条目6 已实现） */
  const openProfile = useCallback(async (layer: 'global' | 'workspace' | 'session', wsId?: string | null) => {
    if (layer === 'session' && !activeId) { showToast({ type: 'warning', message: '本主题画像随对话存放：先选择或新建一个对话' }); return }
    if (layer === 'workspace' && !wsId && !(activeWs && activeWs !== '__none__')) { showToast({ type: 'warning', message: '先进入一个工作区' }); return }
    const wid = wsId ?? activeWs
    const r = layer === 'global' ? await aiTeachProfileEnsureGlobal().catch(() => null)
      : layer === 'workspace' ? await aiTeachProfileEnsureWorkspace(wid!).catch(() => null)
      : await aiTeachProfileEnsureSession(activeId!).catch(() => null)
    if (!r?.ok || !r.relPath) { showToast({ type: 'error', message: `画像打开失败${r?.error ? `：${r.error}` : ''}` }); return }
    window.dispatchEvent(new CustomEvent('kb-open-note', { detail: { relPath: r.relPath, from: 'aiTeaching' } }))
    showToast({ type: 'info', message: `画像文档已在知识库打开（${r.created ? '已按骨架创建' : '已有文件'}）· 页面条左侧可「← 返回 AI教学」` })
  }, [activeId, activeWs])
  /** 全局要求编辑 = ensure 产物根 CONSTRAINTS.md（缺则落骨架）→ 跳编辑区打开；与全局画像同款交互（global-constraints 方案） */
  const openGlobalConstraints = useCallback(async () => {
    const r = await aiTeachGlobalEnsureConstraints().catch(() => null)
    if (!r?.ok || !r.relPath) { showToast({ type: 'error', message: `全局要求打开失败${r?.error ? `：${r.error}` : ''}` }); return }
    window.dispatchEvent(new CustomEvent('kb-open-note', { detail: { relPath: r.relPath, from: 'aiTeaching' } }))
    showToast({ type: 'info', message: `全局要求已在编辑区打开（${r.created ? '已按骨架创建' : '已有文件'}）· 保存后所有会话下一轮生效` })
  }, [])
  /** v3.1.2 条目6：工作区要求编辑 = ensure {工作区}/CONSTRAINTS.md（缺则落骨架）→ 跳编辑区打开；与全局要求同款交互 */
  const openWorkspaceConstraints = useCallback(async (wsId?: string | null) => {
    const wid = wsId ?? activeWs
    if (!wid || wid === '__none__') { showToast({ type: 'warning', message: '会话未归属工作区，无工作区要求层' }); return }
    const r = await aiTeachWorkspaceEnsureConstraints(wid).catch(() => null)
    if (!r?.ok || !r.relPath) { showToast({ type: 'error', message: `工作区要求打开失败${r?.error ? `：${r.error}` : ''}` }); return }
    window.dispatchEvent(new CustomEvent('kb-open-note', { detail: { relPath: r.relPath, from: 'aiTeaching' } }))
    showToast({ type: 'info', message: `工作区要求已在编辑区打开（${r.created ? '已按骨架创建' : '已有文件'}）· 保存后本工作区会话下一轮生效` })
  }, [activeWs])
  /** 关闭建议 → 记账节流窗口：`ignored` 窗口内留安静入口，`applied` 已写入则不再留 */
  const muteProfileSuggestion = useCallback((by: 'ignored' | 'applied') => {
    if (!activeId) return
    writeNav(activeId, { ...readNav(activeId), profile: { mutedRound: profRound, mutedTs: Date.now(), mutedBy: by } })
    setProfTick((v) => v + 1)
    setProfExpanded(false)
  }, [activeId, profRound])
  /** 应用当前勾选的条目到 `profLayer`（合并语义：add 追加 / update 替换 / remove 删行） */
  const applyProfileSuggestion = useCallback(async () => {
    const sug = profileSuggestion
    if (!sug || !activeId) return

    // 旧形态（整篇全文）：只写本主题层 —— 上层绝不允许被整篇覆盖
    if (sug.mode === 'fulltext') {
      const r = await aiTeachProfileWriteSession(activeId, sug.text).catch(() => null)
      if (r?.ok) {
        muteProfileSuggestion('applied')
        showToast({ type: 'info', message: '已写入本主题画像（AI 给的是整篇全文，按旧格式处理）· 下轮生效' })
      } else showToast({ type: 'error', message: '画像写入失败' })
      return
    }

    const usable = profRows.filter((r) => r.checked && layerAllows(profLayer, r.op))
    if (usable.length === 0) { showToast({ type: 'warning', message: '没有可写入的条目（当前层级下这些条目都不可用）' }); return }

    // 删除类条目二次确认（设置项 `skipProfileDeleteConfirm` 可关；默认要确认）
    const removes = usable.filter((r) => r.op === 'remove')
    if (removes.length > 0) {
      const skip = await getSetting('skipProfileDeleteConfirm').catch(() => false)
      if (skip !== true) {
        const yes = await showGlobalConfirm({
          title: '确认删除画像内容',
          message: `将删除 ${removes.length} 条画像内容：${removes.map((r) => `${r.field}·${r.text}`).join('；')}。删除后可到画像文档手动加回。`,
          confirmLabel: '删除',
          variant: 'danger',
        })
        if (!yes) return
      }
    }

    const id = profLayer === 'global' ? null : profLayer === 'workspace' ? (activeWs && activeWs !== '__none__' ? activeWs : null) : activeId
    if (profLayer !== 'global' && !id) { showToast({ type: 'warning', message: '当前层级不可用' }); return }
    const entries: AiTeachProfileEntry[] = usable.map((r) => (r.from ? { field: r.field, op: r.op, text: r.text, from: r.from } : { field: r.field, op: r.op, text: r.text }))
    const r = await aiTeachProfileApplyPatch(profLayer, id, entries).catch(() => null)
    if (!r?.ok) { showToast({ type: 'error', message: `画像写入失败${r?.error ? `：${r.error}` : ''}` }); return }
    muteProfileSuggestion('applied')
    const label = profLayers.find((l) => l.id === profLayer)?.label ?? ''
    const applied = r.applied ?? []
    const skipped = r.skipped ?? []
    showToast({ type: 'info', message: `已写入${label}画像 ${applied.length} 条${skipped.length > 0 ? ` · ${skipped.length} 条跳过` : ''}` })
    if (skipped.length > 0) showToast({ type: 'warning', message: skipped.map((s) => `${s.field}：${s.reason}`).join('；') })
  }, [profileSuggestion, activeId, profRows, profLayer, activeWs, profLayers, muteProfileSuggestion])

  // ---------- UI 优化条目12/13：提问模式（ask 协议） ----------
  // （条目11「任务规划」面板已随 v3.8.0 布局改造删除：左栏不再承载 plan 步骤列表与跳步遥控，
  //    plan 协议本身与会话数据未动 —— AI 仍在对话里按 ```plan 围栏汇报进度）

  /** 12/13 回答动作：点选项 / 提交整卷 = 作为用户消息发出（ask 随新用户消息自动判已答） */
  const sendAskAnswer = useCallback((text: string) => {
    if (pending) return
    if (!activeIdRef.current) { showToast({ type: 'warning', message: '先选择或新建一个对话' }); return }
    const cid = crypto.randomUUID()
    setAskDismissed(null)
    void sendText(text, cid)
  }, [pending, sendText])
  const submitAskExam = useCallback((override?: { page: number; value: string }) => {
    if (!askPending || askPending.kind !== 'exam' || pending) return
    // ↑ 前输入框里还没按 Enter 的文字：由调用方作为 override 传入，避免 setState 异步导致漏答
    const picks = override ? { ...askPicks, [override.page]: override.value } : askPicks
    const lines = askPending.questions.map((q, i) => `${i + 1}. ${q.question} → ${picks[i] ?? '（未答）'}`)
    sendAskAnswer(`【整卷回答】\n${lines.join('\n')}`)
  }, [askPending, askPicks, pending, sendAskAnswer])

  /**
   * PPT 逐页阅读已并入查看器的文件页签（页签里的「讲解此页」经 `onTalkPage` 回到这里）。
   * 只做「把当前页发给对话」这一件事：发送逻辑留在宿主（壳不碰 sendText）。
   */
  const talkViewerPage = useCallback((p: { name: string; page: number; n: number; text: string }) => {
    if (pending) return
    const cid = crypto.randomUUID()
    const text = `我在逐页阅读 PPT《${p.name}》第 ${p.page + 1} 页（原文编号 ${p.n}）。请基于这一页讲清楚要点，讲完停一下等我的问题：\n\n${p.text.slice(0, 2200)}`
    void sendText(text, cid)
  }, [pending, sendText])

  /** 提交重命名：DB 标题 + 会话文件夹同步（无文件夹的旧会话不主动建，2-5 懒创建时自然用新名） */
  const commitRename = useCallback(async (sid: string) => {
    const t = renameDraft.trim().slice(0, 40)
    setRenamingId(null)
    const row = sessions.find(s => s.id === sid)
    if (!t || !row || t === row.title) return
    setSessions(prev => prev.map(s => (s.id === sid ? { ...s, title: t } : s)))
    if (activeIdRef.current === sid) setActiveTitle(t)
    await agentRenameSession(sid, t).catch(() => null)
    void aiTeachRenameSessionFolder(sid, t).then(r => {
      if (r && !r.ok && r.error) showToast({ type: 'error', message: `会话文件夹改名失败：${r.error}` })
    })
  }, [renameDraft, sessions])

  /** 删除会话（P1，2-4）：对话记录必删；产物文件夹按 aiTeachDeleteSessionFolder 设置处理。A2：ask 弹窗三键，「取消」中止整个删除 */
  const delSession = useCallback(async (e: React.MouseEvent, sid: string, title?: string) => {
    e.stopPropagation()
    // v3.1.2 条目11 P4：删除主线会级联删除其下支线——先查个数，明确告知（不静默连带删）。
    // 主进程 agent:deleteSession 负责真正级联（连同各自 .jsonl 消息文件）。
    const lanes = await agentListSideLanes(sid).catch(() => [] as AgentSessionInfo[])
    const laneNote = lanes.length > 0 ? `该对话下还有 ${lanes.length} 条支线旁问，将一并删除。` : ''
    const mode = String((await getSettingRaw('aiTeachDeleteSessionFolder').catch(() => null)) ?? 'ask')
    let rmFolder = false
    let laneNoteShown = false
    if (mode !== 'keep') {
      const f = await aiTeachSessionFolder(sid).catch(() => null)
      if (f?.ok && f.relPath) {
        if (mode === 'delete') rmFolder = true
        else {
          const r = await showGlobalConfirm({
            title: '删除会话',
            message: `${laneNote ? laneNote + '\n\n' : ''}对话记录「${title ?? ''}」将被删除。该会话在仓库中的产物文件夹「${f.relPath}」如何处理？\n\n· 删除文件夹 —— 对话记录与文件夹一并移入系统回收站\n· 仅保留文件夹 —— 只删对话记录，文件夹留在仓库\n· 取消 —— 什么都不删`,
            confirmLabel: '删除文件夹',
            extraLabel: '仅保留文件夹',
            cancelLabel: '取消',
            variant: 'danger',
          })
          if (r === false) return // A2：Esc/背景/「取消」= 真正中止删除（原行为会无条件删掉会话）
          rmFolder = r === true
          laneNoteShown = true
        }
      }
    }
    // 有支线但上面没机会提示（无文件夹 / 文件夹模式=直接删）→ 单独确认一次
    if (laneNote && !laneNoteShown) {
      const r = await showGlobalConfirm({
        title: '删除会话',
        message: `${laneNote}\n\n对话记录「${title ?? ''}」将被删除。`,
        confirmLabel: '删除',
        cancelLabel: '取消',
        variant: 'danger',
      })
      if (r === false) return
    }
    await agentDeleteSession(sid).catch(() => null)
    void aiTeachUnassignSession(sid).catch(() => null) // A4：同步清理 workspaces.json.sessionWs 残留
    clearNav(sid) // 条目6B：会话级导航持久化键随会话回收（否则 localStorage 只增不减）
    if (rmFolder) void aiTeachDeleteSessionFolder(sid).then(r => {
      if (r && !r.ok && r.error) showToast({ type: 'error', message: `会话文件夹删除失败：${r.error}` })
    })
    if (activeIdRef.current === sid) { setActiveId(null); setMessages([]); activeIdRef.current = null }
    void refreshSessions()
  }, [refreshSessions])

  const lastStep = liveSteps[liveSteps.length - 1]
  /** 生图「生成中」态（v3.6.0）：最后一条 image 步骤是**调用前的占位事件**（durationMs=0、无 artifact）
   *  才算"还在画"；一旦出现完成事件（带 artifact，或失败），占位卡就该收起来 ——
   *  成品/失败由上面的消息区（落库 trace）渲染，两处不会同时出现。 */
  const liveImagePending = (() => {
    for (let i = liveSteps.length - 1; i >= 0; i--) {
      const s = liveSteps[i]
      if (s.name !== 'image') continue
      if (s.artifact || s.durationMs > 0) return null
      return {
        prompt: typeof s.args?.prompt === 'string' ? s.args.prompt : '',
        aspect: typeof s.args?.aspect === 'string' ? s.args.aspect : '',
        ref: typeof s.args?.ref === 'string' ? s.args.ref : '',
      }
    }
    return null
  })()
  // ---------- 右缘轮次导航（2026-11-21 重做，方案 tmp/ai-teach-anchor-rail/PLAN.md） ----------
  /**
   * 刻度单位改成**用户提问（轮次）**（方案 §三-1）：用户记的是「我问了什么」，不是「AI 答了什么」；
   * 一轮里还可能有 N 条回答（多步工具调用 / 追问链），以回答为单位会与「进行了几轮」脱节。
   * `msgAnchorTitle()` 保留 —— 「整理成文档」（`organizeDocFor`）仍用它取文件名。
   */
  const turns = useMemo<TurnItem[]>(() => {
    const out: TurnItem[] = []
    messages.forEach((m, idx) => {
      if (m.role !== 'user') return
      const no = out.length + 1
      out.push({ idx, no, title: turnTitle(m.content, no), time: fmtTime(m.createdAt) })
    })
    return out
  }, [messages])
  /** 各轮用户消息的 offsetTop 缓存（一次测量，滚动时零 DOM 读，方案 §八） */
  const turnTops = useRef<number[]>([])
  /** 上次测量时的 scrollHeight：高度变了才重测（流式增量 / 图片加载 / 折行都会改它） */
  const measuredHRef = useRef(-1)
  const scrollRaf = useRef(0)
  /** 跳转闪烁（只允许一个）：seq 用于重播同一行的动画（改 key 重挂动画层） */
  const [flash, setFlash] = useState<{ idx: number; seq: number } | null>(null)
  const flashSeq = useRef(0)
  const flashTimer = useRef<number | null>(null)

  /** 一次测量：每轮用户消息在滚动容器内的 offsetTop。`clientHeight===0`（Tab 保活 / 预检卸载）直接跳过，不落 0 值 */
  const measureTurns = useCallback((): void => {
    const c = scrollRef.current
    if (!c || c.clientHeight === 0) return
    const tops: number[] = []
    for (const t of turns) {
      const el = c.querySelector<HTMLElement>(`[data-msg-idx="${t.idx}"]`)
      if (!el) return
      tops.push(el.offsetTop)
    }
    turnTops.current = tops
  }, [turns])

  /** 当前轮：对缓存二分（阈值沿用 90px 口径），贴底时强制最后一轮 */
  const readActiveTurn = useCallback((): number => {
    const c = scrollRef.current
    // 缓存可能比当前 turns 长（切会话瞬间还没重测）：以较小的那个为准，别把下标放出去
    const n = Math.min(turnTops.current.length, turns.length)
    if (!c || n === 0) return 0
    return clampTurn(
      pickTurn(turnTops.current, c.scrollTop, ACTIVE_THRESHOLD, c.scrollHeight - c.clientHeight),
      n,
    )
  }, [turns.length])

  const remeasureTops = useCallback((): void => {
    const c = scrollRef.current
    if (!c) return
    measuredHRef.current = c.scrollHeight
    measureTurns()
  }, [measureTurns])
  const onConvScroll = useCallback(() => {
    const c = scrollRef.current
    if (!c) return
    // Tab 保活隐藏期间（display:none）滚动容器读回 0——别把位置记忆冲掉，否则回切恢复不到
    if (!isActive) return
    if (activeIdRef.current) convScroll.current.set(activeIdRef.current, c.scrollTop)
    // 贴底判定（条目 6）：**纯几何**；唯一的例外是钉底循环运行期间（`trayPinRaf`）——
    // 那几帧的「滚到底」是程序化的，几何上恒为贴底，若照常重算就会把用户在这段窗口里的上翻
    // 重新钉回 `stickRef = true`（2026-11-23 竞态修复）。所以这个标记**只用于贴底判定**，
    // 不参与位置记忆与轮次测量。
    if (!trayPinRaf.current) {
      const near = c.scrollHeight - c.scrollTop - c.clientHeight < 48
      stickRef.current = near
      setJumpBottom(!near)
    }
    if (scrollRaf.current) return
    // 每帧只做一次：高度没变就纯二分（零 DOM 读），变了才重测一遍
    scrollRaf.current = requestAnimationFrame(() => {
      scrollRaf.current = 0
      const el = scrollRef.current
      if (!el) return
      if (Math.abs(el.scrollHeight - measuredHRef.current) > 0.5) remeasureTops()
      const cur = readActiveTurn()
      setActiveAnchor(prev => (prev === cur ? prev : cur))
    })
  }, [isActive, remeasureTops, readActiveTurn])

  const jumpToTurn = useCallback((turnIdx: number): void => {
    const c = scrollRef.current
    const t = turns[clampTurn(turnIdx, turns.length)]
    const el = t && c ? c.querySelector<HTMLElement>(`[data-msg-idx="${t.idx}"]`) : null
    if (!c || !t || !el) return
    const target = Math.max(0, el.offsetTop - 10)
    // 长距离 smooth 要好几秒且期间当前轮被扫一遍 ⇒ 超过 2 屏瞬时；reduced-motion 一律瞬时。
    // 不再用 scrollIntoView：它会带走所有可滚动祖先。
    const far = Math.abs(target - c.scrollTop) > c.clientHeight * 2
    c.scrollTo({ top: target, behavior: prefersReducedMotion() || far ? 'auto' : 'smooth' })
    setActiveAnchor(clampTurn(turnIdx, turns.length))
    // 跳转反馈：行内盖一层只动 opacity 的洗色层；reduced-motion 下**根本不挂**（不是只关动画）
    if (!prefersReducedMotion()) {
      flashSeq.current += 1
      setFlash({ idx: t.idx, seq: flashSeq.current })
      if (flashTimer.current !== null) window.clearTimeout(flashTimer.current)
      flashTimer.current = window.setTimeout(() => {
        flashTimer.current = null
        setFlash(null)
      }, 1900)
    }
  }, [turns])

  // 消息 / 窗口尺寸 / 查看器开合都会改 offsetTop：渲染后集中在 rAF 里重测一次（先读后写同一帧）
  useEffect(() => {
    if (preflight) return
    const id = requestAnimationFrame(() => {
      remeasureTops()
      const cur = readActiveTurn()
      setActiveAnchor(prev => (prev === cur ? prev : cur))
    })
    return () => cancelAnimationFrame(id)
  }, [messages, isActive, preflight, remeasureTops, readActiveTurn])

  // 滚动容器自身尺寸变化（窗口高度 / 字体缩放 / 查看器让位）→ 折行变 → 位置失效
  useEffect(() => {
    if (preflight) return
    const c = scrollRef.current
    if (!c || typeof ResizeObserver === 'undefined') return
    let id = 0
    const ro = new ResizeObserver(() => {
      if (id) cancelAnimationFrame(id)
      id = requestAnimationFrame(() => {
        id = 0
        remeasureTops()
        const cur = readActiveTurn()
        setActiveAnchor(prev => (prev === cur ? prev : cur))
      })
    })
    ro.observe(c)
    return () => {
      ro.disconnect()
      if (id) cancelAnimationFrame(id)
    }
  }, [isActive, preflight, remeasureTops, readActiveTurn])

  useEffect(() => () => {
    if (scrollRaf.current) cancelAnimationFrame(scrollRaf.current)
    if (flashTimer.current !== null) window.clearTimeout(flashTimer.current)
  }, [])

  /**
   * 内容变化 → **仅贴底时**滚到底（规则 2）。
   * **必须 instant，不能用 smooth**：流式下本 effect 每 60ms 触发一次，smooth 动画会与下一次
   * 调用互相打断，表现为滚动抽搐（同 MessageList.tsx 已记录的坑）。
   */
  const draftSig = streamDraft ? `${streamDraft.text.length}|${streamDraft.items.length}|${streamDraft.rev}` : ''
  useEffect(() => {
    const c = scrollRef.current
    if (!c || !stickRef.current) return
    c.scrollTop = c.scrollHeight
    if (activeIdRef.current) convScroll.current.set(activeIdRef.current, c.scrollHeight)
  }, [messages, pending, draftSig])

  // 切会话 / 切视图 / Tab 保活回切：恢复**该会话**记住的位置（没记过 = 从顶部）。
  // 开段预检会卸载对话容器、display:none 会重置滚动位置，故 preflight / isActive 都要进依赖。
  useEffect(() => {
    if (preflight) return
    setActiveAnchor(0)
    setFlash(null) // 切会话：上一会话的闪烁层不该落到新会话同下标的行上
    const saved = activeId ? convScroll.current.get(activeId) : undefined
    const t = saved ?? 0
    requestAnimationFrame(() => {
      const c = scrollRef.current
      if (!c) return
      c.scrollTop = t
      const near = c.scrollHeight - c.scrollTop - c.clientHeight < 48
      stickRef.current = near
      setJumpBottom(!near)
    })
  }, [preflight, activeId, isActive])

  // P3b：切会话时同步模型/思考强度控件到该会话的覆盖值（未覆盖=跟随全局默认）
  useEffect(() => {
    const ov = activeId ? convoLlm.current.get(activeId) : undefined
    setConvoModel(ov?.modelId ?? '')
    setConvoEffort(ov?.effort ?? 'off')
  }, [activeId])
  const effModel = convoModel || defaultModel
  /** P3：槽位值可能是模型条目 id（m_xxx）或旧 providerId:modelId —— 显示名统一走条目解析 */
  const modelCatalog = useModelCatalog()
  const modelDisplayName = (spec: string): string => {
    if (!spec) return '默认'
    const r = resolveCatalogEntry(spec, modelCatalog.entries)
    if (r?.entry) return r.entry.name
    return spec.includes(':') ? spec.slice(spec.indexOf(':') + 1) : spec
  }
  const effModelBare = modelDisplayName(effModel)
  /** 能力判定用的 spec：本对话覆盖 → 目录全局默认（与实际请求的默认链同序）；空 = 还没配置模型 */
  const capSpec = effModel || modelCatalog.snapshot?.defaultEntryId || ''
  const capResolved = useMemo(
    () => resolveCatalogEntry(capSpec, modelCatalog.entries),
    [capSpec, modelCatalog.entries],
  )
  /** 条目显式声明优先（yes / no）；auto / 没有条目 → 交给主进程（内置表 → 名称正则） */
  const explicitReasoning = capResolved?.entry?.capabilities?.reasoning
  /** 推理能力判定需要真实模型名（条目 id 没有意义） */
  const effModelRealId = capResolved?.modelId
    || (capSpec.includes(':') ? capSpec.slice(capSpec.indexOf(':') + 1) : capSpec)
  useEffect(() => {
    if (explicitReasoning === 'yes') { setModelCapable(true); return }
    if (explicitReasoning === 'no') { setModelCapable(false); return }
    if (!effModelRealId) { setModelCapable(false); return }
    void llmReasoningCapable(effModelRealId).then(setModelCapable).catch(() => setModelCapable(false))
  }, [explicitReasoning, effModelRealId])
  useEffect(() => {
    // 换到不支持的模型 → 强度自动回「关闭」（整区禁用同屏已呈现）
    if (!modelCapable && convoEffort !== 'off') {
      setConvoEffort('off')
      const sid = activeIdRef.current
      const cur = sid ? convoLlm.current.get(sid) : undefined
      if (cur && sid) convoLlm.current.set(sid, { ...cur, effort: 'off' })
    }
  }, [modelCapable, convoEffort])
  const pickModel = (val: string): void => {
    const sid = activeIdRef.current
    if (!sid) { showToast({ type: 'warning', message: '请先新建对话，再选择本会话模型' }); return }
    convoLlm.current.set(sid, { ...(convoLlm.current.get(sid) ?? {}), modelId: val })
    setConvoModel(val)
  }
  /**
   * 菜单列表 = **设置里配置的模型条目**（`modelCatalog.entries`），不再展开供应商库存。
   * 精选（curated）只参与排序与标记：它回答「排前面」，不回答「分成两块」——
   * 用户原话「只需要展示自己在设置中配置的模型就行了」（2026-11-20 重做）。
   */
  const menuModelEntries = useMemo(() => {
    const sorted = [...modelCatalog.entries].sort((a, b) => Number(b.curated) - Number(a.curated))
    // 同名条目合并（同一模型绑了多个账号时会各生成一条）：菜单只显示名字、没有副行可区分，
    // 并排两条一模一样只会让人怀疑点错。保留排序后的第一条（精选优先），其余仍可从设置里选。
    const seen = new Set<string>()
    return sorted.filter((e) => {
      const label = e.name || e.modelId
      if (seen.has(label)) return false
      seen.add(label)
      return true
    })
  }, [modelCatalog.entries])
  const pickEffort = (e: Effort): void => {
    const sid = activeIdRef.current
    if (!sid) { showToast({ type: 'warning', message: '请先新建对话，再设置思考强度' }); return }
    convoLlm.current.set(sid, { ...(convoLlm.current.get(sid) ?? {}), effort: e })
    setConvoEffort(e)
  }
  /**
   * 两个入口（卡内 footer / 卡下抽屉）共用一套菜单：谁被点就把谁记为锚点，
   * 菜单才会出现在「刚点的那个按钮」附近，而不是固定长在某一侧。
   */
  const openModelMenu = (el: HTMLElement): void => {
    modelMenuTriggerRef.current = el as HTMLButtonElement
    modelMenu.toggle()
  }
  /**
   * 模型按钮点击：已展开时直接开菜单；收起态先在同一帧里展开（`linger()` 保证至少停 1.2s），
   * 下一帧再交给 `useAnchoredMenu` 量锚点 —— 展开会把按钮从 ~27px 拉到 ~160px，
   * 让它按「展开后的几何」做 clamp / 翻面。锚点仍取按钮右缘：同一行左侧是 `flex-1`
   * 的合规提示，按钮变宽时是它让位，右缘不动（原型实测展开前后右缘漂移 0px），
   * 所以即便量在过渡中途也不会偏。连点由 `modelPillOpening` 挡掉，避免 rAF 里再
   * toggle 一次、把刚打开的菜单立刻关掉。
   */
  const onModelPillClick = (): void => {
    if (modelMenu.open) {
      modelPillOpening.current = false
      modelMenu.close()
      return
    }
    if (modelPillOpening.current) return
    modelPillOpening.current = true
    modelPill.linger()
    requestAnimationFrame(() => {
      modelPillOpening.current = false
      const el = modelMenuTriggerRef.current
      if (el) openModelMenu(el)
    })
  }
  /**
   * 空态「打开设置 · 模型」：走既有 `settings:open` 事件通道（AI 助手 / 划词翻译同一个入口），
   * 不新造跳转机制。先收菜单 —— 设置页盖上来后浮层还挂着会像残留。
   */
  const openModelSettings = (): void => {
    modelMenu.close()
    window.dispatchEvent(new CustomEvent('settings:open', { detail: { section: 'aiTools', aiTab: 'models' } }))
  }

  /** P3b「整理成文档」（§3.8-2）：本条回答落盘会话文件夹（懒建夹 2-5 + 幂等跳转 3-14 默认直出） */
  const organizeDocFor = async (content: string, idx: number, mid: string | undefined): Promise<void> => {
    const sid = activeIdRef.current
    if (!sid) return
    const key = mid ?? `idx${idx}`
    const existing = organized[key]
    if (existing) { void openViewerFile(existing); return } // 已生成 → 查看器笔记页签
    const title = msgAnchorTitle(content, idx)
    const r = await aiTeachOrganizeDoc(sid, title, content).catch(() => null)
    if (r?.ok && r.relPath) {
      setOrganized(prev => ({ ...prev, [key]: r.relPath as string }))
      showToast({ type: 'info', message: `已生成文档：${r.relPath.split('/').pop()}（左栏/编辑器可见可改）` })
    } else {
      showToast({ type: 'error', message: `整理失败${r?.error ? `：${r.error}` : ''}` })
    }
  }
  const tokenStats = useMemo(() => {
    const all: AgentTraceStep[] = [...messages.flatMap(m => m.trace ?? []), ...liveSteps]
    let llmTokens = 0, llmRounds = 0, toolCalls = 0, durationMs = 0
    let promptTokens = 0, completionTokens = 0, hasSplit = false
    for (const s of all) {
      durationMs += s.durationMs || 0
      if (s.kind === 'llm') {
        llmRounds++; llmTokens += s.tokens ?? 0
        if (typeof s.promptTokens === 'number' || typeof s.completionTokens === 'number') hasSplit = true
        promptTokens += s.promptTokens ?? 0
        completionTokens += s.completionTokens ?? 0
      } else toolCalls++
    }
    return { llmTokens, llmRounds, toolCalls, durationMs, promptTokens, completionTokens, hasSplit }
  }, [messages, liveSteps])
  const monthTokens = usage?.monthTokens ?? 0
  const budget = usage?.budget ?? 0
  /** UI 优化条目9②：上下文占用 = 最近一次 LLM 调用的 promptTokens（本轮真实喂进模型的输入，
   *  含 system 注入与工具定义；比累计 tokens 更贴近「还能装多少」的语义） */
  const ctxUsed = useMemo(() => {
    const all = [...messages.flatMap(m => m.trace ?? []), ...liveSteps]
    for (let i = all.length - 1; i >= 0; i--) {
      const s = all[i]
      if (s.kind === 'llm' && typeof s.promptTokens === 'number' && s.promptTokens > 0) return s.promptTokens
    }
    return 0
  }, [messages, liveSteps])
  const injection = activeId ? injectionMap[activeId] ?? null : null
  /**
   * 上下文窗口的**有效值**：模型条目里配置的优先（设置 → 模型 → 条目「上下文窗口」），
   * 条目没填才回落到全局设置 `ctxWindow`。2026-11-21：条目级窗口是这一轮新加的，
   * 用量面板只认全局键会出现「设置里填了 1M，面板还是 0」的裂缝。
   */
  const ctxWindowEff = useMemo(() => {
    const w = Number(resolveCatalogEntry(effModel, modelCatalog.entries)?.entry?.contextWindow ?? 0)
    return w > 0 ? Math.floor(w) : ctxWindow
  }, [effModel, modelCatalog.entries, ctxWindow])
  /**
   * 上下文用量明细（2026-11-20 按示意图重做）：估算 / 收敛 / 剩余空间全部交给
   * `src/lib/contextUsagePure.ts`（与主进程 `electron/lib/aiTeachContextUsagePure.ts` 同口径，
   * 双端一致性由 verify-context-usage.mjs 第 8 节锁住）。这里只做展示映射。
   */
  const ctxUsage = useMemo(
    () => buildContextUsage(injection, { windowTokens: ctxWindowEff, usedTokens: ctxUsed }),
    [injection, ctxWindowEff, ctxUsed],
  )
  /** 堆叠条分段：9 类（>0 才画）+「其他」（已用未被分类覆盖）+ 剩余空间（仅设了窗口）。
   *  未设窗口时按「已用」归一化 —— 条只表示构成，不冒充占用比例。 */
  const ctxBar = useMemo(() => {
    const segs: Array<{ key: string; tokens: number; color: string }> = []
    for (const row of ctxUsage.rows) {
      if (row.tokens > 0) segs.push({ key: row.key, tokens: row.tokens, color: CONTEXT_USAGE_COLORS[row.key] })
    }
    if (ctxUsage.unclassifiedTokens > 0) segs.push({ key: 'other', tokens: ctxUsage.unclassifiedTokens, color: CONTEXT_USAGE_OTHER_COLOR })
    if (ctxUsage.windowTokens > 0 && ctxUsage.freeTokens > 0) segs.push({ key: 'free', tokens: ctxUsage.freeTokens, color: CONTEXT_USAGE_FREE_COLOR })
    return { total: ctxUsage.windowTokens > 0 ? ctxUsage.windowTokens : Math.max(1, ctxUsage.usedTokens), segs }
  }, [ctxUsage])
  const ctxUsageModel = effModelBare || defaultModel || '（默认配置）'
  const ctxUsageHead = (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="shrink-0 text-[11px] text-[var(--text-secondary)]">上下文窗口</span>
        <span className="min-w-0 truncate text-[10.5px] text-[var(--text-muted)]" data-tip={effModel || ctxUsageModel} aria-label={effModel || ctxUsageModel}>{ctxUsageModel}</span>
      </div>
      <div className="mt-0.5 flex items-baseline gap-1">
        <span className="tabular-nums text-[15px] font-medium text-[var(--text-primary)]">{formatContextTokens(ctxUsage.usedTokens)}</span>
        {ctxWindowEff > 0 && <span className="tabular-nums text-[11px] text-[var(--text-muted)]">/ {formatContextTokens(ctxWindowEff)}</span>}
        {ctxWindowEff > 0 && <span className="tabular-nums text-[10.5px] text-[var(--text-muted)]">（{formatContextPctDetailed(ctxUsage.usedTokens, ctxWindowEff)}）</span>}
      </div>
    </div>
  )
  const ctxUsageBar = injection ? (
    <div className="mt-1.5 flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-secondary)]" aria-hidden>
      {ctxBar.segs.map((s) => (
        <span key={s.key} className="h-full" style={{ width: `${(s.tokens / ctxBar.total) * 100}%`, background: s.color }} />
      ))}
    </div>
  ) : null
  const ctxFreeRow = ctxWindowEff > 0 ? (
    <div className="flex items-center gap-1.5 text-[11.5px] leading-[1.55]">
      <span className="h-[7px] w-[7px] shrink-0 rounded-full border border-[var(--text-muted)] opacity-70" aria-hidden />
      <span className="min-w-0 flex-1 truncate text-[var(--text-muted)]">剩余空间</span>
      <span className="shrink-0 tabular-nums text-[var(--text-secondary)]">{formatContextTokens(ctxUsage.freeTokens)}</span>
      <span className="w-[34px] shrink-0 text-right tabular-nums text-[var(--text-muted)]">{formatContextPct(ctxUsage.freeTokens, ctxWindowEff)}</span>
    </div>
  ) : null
  const ctxUsageRows = (
    <div className="mt-1">
      {ctxUsage.rows.map((row) => (
        <div key={row.key} className="flex items-center gap-1.5 text-[11.5px] leading-[1.55]">
          <span className="h-[7px] w-[7px] shrink-0 rounded-full" style={{ background: CONTEXT_USAGE_COLORS[row.key] }} aria-hidden />
          <span className="min-w-0 flex-1 truncate text-[var(--text-secondary)]">{row.label}</span>
          <span className="shrink-0 tabular-nums text-[var(--text-primary)]">{formatContextTokens(row.tokens)}</span>
          {ctxWindowEff > 0 && <span className="w-[34px] shrink-0 text-right tabular-nums text-[var(--text-muted)]">{formatContextPct(row.tokens, ctxWindowEff)}</span>}
        </div>
      ))}
      {ctxUsage.unclassifiedTokens > 0 && (
        <div className="flex items-center gap-1.5 text-[11.5px] leading-[1.55] opacity-80">
          <span className="h-[7px] w-[7px] shrink-0 rounded-full" style={{ background: CONTEXT_USAGE_OTHER_COLOR }} aria-hidden />
          <span className="min-w-0 flex-1 truncate text-[var(--text-muted)]">其他（工具结果等）</span>
          <span className="shrink-0 tabular-nums text-[var(--text-secondary)]">{formatContextTokens(ctxUsage.unclassifiedTokens)}</span>
          {ctxWindowEff > 0 && <span className="w-[34px] shrink-0 text-right tabular-nums text-[var(--text-muted)]">{formatContextPct(ctxUsage.unclassifiedTokens, ctxWindowEff)}</span>}
        </div>
      )}
      {ctxFreeRow}
    </div>
  )
  const ctxUsageFoot = (
    <div className="mt-1 text-[10.5px] leading-relaxed text-[var(--text-muted)]">
      token 数是按字符估算的粗略值。{ctxWindowEff <= 0 && '在 设置 → AI 教学 填模型上下文窗口后可见比例。'}
    </div>
  )
  const ctxUsageEmpty = (
    <div className="mt-1 text-[10.5px] leading-relaxed text-[var(--text-muted)]">本轮尚无注入采样（发一条消息后可见构成）</div>
  )

  /* ── 输入区「画像 / 要求」pill（2026-11-22 A 线，PLAN §4 / §5）─────────────────────────
     口径：只做**本会话一层**（课程段会话 = 本段；自由对话 / 复习课 = 本会话）。
     没有层选择器、没有 chip、没有抽屉 —— 本课程 / 全局的画像与要求由 AI 教学助手代改，
     需要人眼确认时去编辑器的文件树或工作区选择页（这是 2026-11-22 的拍板，别再加回层 UI）。
     打开路径：ensure（画像 = PROFILE.md 骨架；要求 = C 线冻结的 aiTeachEnsureConstraints）
     → 右栏「笔记」页签就地编辑（A → B 唯一接缝仍是既有 requestViewer，形状不变）。
     `docOpenKind` 只用于 pill 按下态：右栏开着且停在笔记页签、且最后是我点开的这一类文件。 */
  const [docOpenKind, setDocOpenKind] = useState<'profile' | 'constraints' | null>(null)
  useEffect(() => { if (!srcVisible) setDocOpenKind(null) }, [srcVisible])
  const openSessionDoc = useCallback(async (kind: 'profile' | 'constraints') => {
    const sid = activeIdRef.current
    if (!sid) { showToast({ type: 'warning', message: '先选择或新建一个对话' }); return }
    const r = kind === 'profile'
      ? await aiTeachProfileEnsureSession(sid).catch(() => null)
      : await aiTeachEnsureConstraints(sid).catch(() => null)
    if (!r?.ok) { showToast({ type: 'error', message: `打开失败${r?.error ? `：${r.error}` : ''}` }); return }
    if (!r.relPath) { showToast({ type: 'warning', message: '先发一条消息，会话文件夹建立后再编辑' }); return }
    setDocOpenKind(kind)
    requestViewer({ tab: 'notes', relPath: r.relPath, name: r.relPath.split('/').pop() })
  }, [requestViewer])
  const docPressed = (kind: 'profile' | 'constraints') => srcVisible && viewerTab === 'notes' && docOpenKind === kind
  const docPillClass = (on: boolean) => `relative inline-flex h-6 shrink-0 items-center gap-1 rounded-full border px-2 text-[11px] whitespace-nowrap transition-colors ${
    on
      ? 'border-[var(--accent)]/55 bg-[var(--accent)]/10 text-[var(--accent)]'
      : 'border-[var(--border-color)] text-[var(--text-secondary)] hover:border-[var(--accent)]/50 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
  }`
  /** 两枚 pill：2026-11-22 二次拍板后**收进同一个抽屉** —— 抽屉收起时它们一起不可见，展开才可用（不再是「只折右半段」） */
  const docPills = (
    <>
      <button type="button" onClick={() => void openSessionDoc('profile')} aria-pressed={docPressed('profile')}
        data-tip={`PROFILE.md · ${activeSegment && activeId === activeSegmentSid ? '本段' : '本会话'}画像（右栏可就地编辑）`}
        aria-label={`打开${activeSegment && activeId === activeSegmentSid ? '本段' : '本会话'}画像 PROFILE.md`}
        className={`${docPillClass(docPressed('profile'))} kb-tray-opt`}>
        <User size={12} className="kb-tray-opt-icon" aria-hidden />
        <span className="kb-tray-opt-label">画像</span>
        {profPending && <span className="ml-0.5 h-1 w-1 shrink-0 rounded-full bg-[var(--warning)]" aria-hidden />}
      </button>
      <button type="button" onClick={() => void openSessionDoc('constraints')} aria-pressed={docPressed('constraints')}
        data-tip={`CONSTRAINTS.md · ${activeSegment && activeId === activeSegmentSid ? '本段' : '本会话'}要求（右栏可就地编辑）`}
        aria-label={`打开${activeSegment && activeId === activeSegmentSid ? '本段' : '本会话'}要求 CONSTRAINTS.md`}
        className={`${docPillClass(docPressed('constraints'))} kb-tray-opt`}>
        <ScrollText size={12} className="kb-tray-opt-icon" aria-hidden />
        <span className="kb-tray-opt-label">要求</span>
      </button>
    </>
  )

  /**
   * 模型按钮的可见文案 / 提示文案：收起态只露 Bot 图标，**完整值只从这里出**
   * （tooltip + aria-label）—— 所以这里必须同时带模型名与思考强度，不能只留名字。
   * 文案仍由 `effModelBare` / `EFFORT_LABEL` 推导，不硬编码任何模型名。
   */
  const modelPillLabel = `${effModelBare || '默认'}${convoEffort !== 'off' ? ` · 思考强度${EFFORT_LABEL[convoEffort]}` : ''}`
  const modelPillTip = `本会话模型：${modelPillLabel}（点击切换 · 仅本会话生效，默认跟随 设置→AI 默认模型）`

  const composerFooter = (
                <div className="flex items-center gap-2 mt-0.5">
                  {/* 条目7：AI 生成内容合规提示——常驻左端空白处（原 flex-1 空占位），弱化小字不新增行高；
                      静态渲染与流式/停止两种右端状态正交，布局零跳动（AGENTS.md#12 帮助披露：禁醒目标签轰炸） */}
                  <span className="flex-1 min-w-0 truncate text-[10.5px] text-[var(--text-disabled)] select-none" data-tip="AI 生成内容可能存在错误，请自行核实" aria-label="AI 生成内容可能存在错误，请自行核实">AI 生成内容，请注意甄别</span>
                  {/* P2 多模态：选文件入口（粘贴 / 拖入同效，见输入卡上的拖放层） */}
                  <input
                    ref={composerImages.fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    multiple
                    className="hidden"
                    onChange={composerImages.onFileInputChange}
                  />
                  <button type="button" onClick={composerImages.openPicker}
                    disabled={pending || composerImages.images.length >= 4}
                    data-tip="添加图片（也可直接粘贴 / 拖入）" aria-label="添加图片"
                    className="flex h-7 items-center gap-1 px-2 rounded-md text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors disabled:opacity-40">
                    <ImagePlus size={11} />
                    图片
                  </button>
                  {/* 模型菜单（2026-11-21 定稿）：只列设置里配置的条目，浮层由 useAnchoredMenu
                      锚在**被点的这枚按钮**旁（fixed，向下放不下自动翻上），不再就地 absolute
                      —— 就地会被输入卡的 overflow / 层叠上下文裁掉，挂在卡容器上又会跑到面板右缘。
                      2026-11-24：按钮本体图标化 —— 常态只剩 Bot（约 27px），hover / 键盘聚焦 /
                      菜单打开时用 `.kb-collapse-x` 平滑展开「模型名 + · 思考强度 + Chevron」，
                      关菜单或选完模型后停留 1.2s 再收起（`useLingerExpand`，参考 DeepTutor 同款控件）。 */}
                  <div className="shrink-0">
                    <button ref={modelMenuTriggerRef} type="button" onClick={onModelPillClick}
                      aria-haspopup="dialog" aria-expanded={modelMenu.open}
                      aria-label={modelPillTip} data-tip={modelPillTip}
                      {...modelPill.triggerProps}
                      className={`flex h-7 items-center rounded-md px-1.5 text-[11px] transition-colors ${
                        modelMenu.open
                          ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                      }`}>
                      <Bot size={11} className="shrink-0" aria-hidden />
                      {/* 收起 / 展开本体：grid-template-columns 0fr↔1fr（令牌见 docs/ui-animation-plan.md）。
                          reduced-motion 由令牌自己的媒体查询处理，这里不另写动画、不新写全属性过渡。 */}
                      <span className={`kb-collapse-x${modelPill.expanded ? ' open' : ''}`} aria-hidden={!modelPill.expanded}>
                        <span className="flex items-center gap-1 pl-1">
                          <span className="max-w-[140px] truncate">{effModelBare || '默认'}</span>
                          {convoEffort !== 'off' && (
                            <span className="flex shrink-0 items-center gap-0.5 text-[var(--accent)]">
                              <span aria-hidden>·</span>
                              <Brain size={10} strokeWidth={2} className="shrink-0" aria-hidden />
                              {EFFORT_LABEL[convoEffort]}
                            </span>
                          )}
                          <ChevronRight size={10} aria-hidden
                            className={`kb-chevron shrink-0 ${modelMenu.open ? 'rotate-90' : '-rotate-90'}`} />
                        </span>
                      </span>
                    </button>
                    {modelMenu.open && modelMenu.pos && (
                      /* 极简：只有「选模型」。
                         2026-11-21 用户拍板：删掉说明文字（头行 / 副行）、视觉转写、思考强度
                         —— 思考强度已挪到输入区抽屉，视觉转写在 设置→模型→场景分配 里改。
                         留 —— 只留一个纯列表：名字 + 选中勾。
                         位置交给 useAnchoredMenu：fixed + 实测高度，底部放不下自动翻到按钮上方。 */
                      <div ref={modelMenuRef} data-wb="aiTeachModelMenu"
                        style={{ left: modelMenu.pos.left, top: modelMenu.pos.top, transformOrigin: modelMenu.pos.transformOrigin }}
                        className="kb-pop fixed z-40 flex max-h-[min(70vh,420px)] w-[248px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-primary)] p-1 shadow-xl select-none"
                        role="dialog" aria-label="选择本会话模型">
                        <div className="min-h-0 flex-1 overflow-y-auto">
                          {menuModelEntries.length === 0 ? (
                            /* 空态：不造跳转机制，走既有 settings:open 事件（与 AI 助手同一入口） */
                            <div className="px-2 py-4 text-center">
                              <div className="text-[11.5px] text-[var(--text-muted)]">设置里还没有配置模型</div>
                              <button type="button" onClick={openModelSettings}
                                className="mt-2 inline-flex items-center gap-1 rounded-md border border-[var(--border-color)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)]/50 hover:text-[var(--text-primary)]">
                                <Settings2 size={11} />
                                打开设置 · 模型
                              </button>
                            </div>
                          ) : menuModelEntries.map((e) => {
                            const sel = effModel === e.id
                            return (
                              <button key={e.id} onClick={() => { pickModel(e.id); modelMenu.close(); modelPill.linger() }} aria-pressed={sel}
                                data-tip={e.modelId} aria-label={e.name || e.modelId}
                                className={`w-full flex items-center gap-1.5 rounded-lg px-2 py-[6px] text-left text-[12px] transition-colors hover:bg-[var(--bg-hover)] ${sel ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]'}`}>
                                <span className="min-w-0 flex-1 truncate">{e.name || e.modelId}</span>
                                {sel && <Check size={12} className="shrink-0 text-[var(--accent)]" aria-hidden />}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                  {/* UI 优化条目9②③：用量指示（圆环/数字降级）——hover 看上下文构成摘要，点击上翻详情面板；
                      档位由 设置→AI教学 `ctxUsageDetail`（off/compact/detailed），窗口大小 `ctxWindow`（F-12 提为通用键） */}
                  {/* 没有任何消耗时（新会话 / 还没跑过一轮）连圆环一起省掉：
                      空圆环 + 0 只是个噪音，用户要的是「用多少」而不是「有个控件」。 */}
                  {usageDetail !== 'off' && (ctxUsed > 0 || tokenStats.llmTokens > 0) && (
                    <div className="relative group">
                      <button onClick={() => setTokenOpen(v => !v)}
                        className={`flex items-center gap-1 h-7 px-2 rounded-md transition-colors ${tokenOpen ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'}`}
                        aria-label={ctxWindowEff > 0 ? `上下文占用 ${fmtTok(ctxUsed)} / ${fmtTok(ctxWindowEff)} · 点击查看明细` : '本会话累计 LLM tokens · 点击查看明细'}>
                        <UsageRing pct={ctxWindowEff > 0 ? ctxUsage.usedTokens / ctxWindowEff : null} used={ctxUsed || tokenStats.llmTokens} />
                        {usageDetail === 'detailed' && (
                          <span className="tabular-nums whitespace-nowrap text-[10.5px]">
                            {ctxWindowEff > 0 ? `${fmtTok(ctxUsed)}/${fmtTok(ctxWindowEff)}` : `会话 ≈${fmtTok(tokenStats.llmTokens)}`}
                          </span>
                        )}
                      </button>
                      {/* 用量面板只有**一个**（2026-11-21 用户反馈）：悬停即预览、点击钉住可交互。
                          之前 hover 和点击是两套内容（252px 精简 / 320px 完整），看起来像两个菜单；
                          现在共用同一份 DOM，只差 `pointer-events` 与是否钉住。
                          hover 态 pointer-events-none：鼠标不会停在浮层上，也不挡下方操作；
                          点击后加 select-text，可选中数字复制。 */}
                      <div
                        data-wb="aiTeachUsagePanel"
                        className={`absolute bottom-full right-0 mb-1.5 w-[320px] max-w-[calc(100vw-2rem)] z-30 rounded-xl border border-[var(--border-color)] bg-[var(--bg-primary)] shadow-xl overflow-hidden ${tokenOpen ? 'select-text kb-pop' : 'pointer-events-none hidden group-hover:block kb-view-fade'}`}
                        role="dialog" aria-label="上下文用量明细" aria-hidden={tokenOpen ? undefined : true}>
                        <div className="flex items-center justify-between px-3 py-2 border-b border-[var(--border-color)] bg-[var(--bg-secondary)]">
                          <span className="text-[11.5px] font-medium text-[var(--text-primary)]">上下文用量明细</span>
                          <button onClick={() => setTokenOpen(false)} data-tip="关闭" aria-label="关闭"
                            className="p-1 rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"><X size={12} /></button>
                        </div>
                        <div className="p-3 space-y-2.5 text-[11.5px] max-h-[60vh] overflow-y-auto">
                          <div>
                            {ctxUsageHead}
                            {injection ? (
                              <>
                                {ctxUsageBar}
                                {ctxUsageRows}
                                {ctxUsageFoot}
                              </>
                            ) : ctxUsageEmpty}
                          </div>
                          <div className="border-t border-[var(--border-color)] pt-2">
                            <div className="flex items-center justify-between">
                              <span className="text-[var(--text-muted)]">本会话 LLM tokens（累计）</span>
                              <span className="tabular-nums font-medium text-[var(--text-primary)]">{fmtTok(tokenStats.llmTokens)}{tokenStats.llmTokens >= 1000 ? `（${Math.round(tokenStats.llmTokens)}）` : ''}</span>
                            </div>
                            {tokenStats.hasSplit && (
                              <div className="mt-0.5 flex items-center justify-end gap-3 text-[10.5px] tabular-nums text-[var(--text-muted)]">
                                <span>↑ {fmtTok(tokenStats.promptTokens)} 输入</span>
                                <span>↓ {fmtTok(tokenStats.completionTokens)} 输出</span>
                              </div>
                            )}
                          </div>
                          <div className="grid grid-cols-3 gap-1.5 text-center">
                            {[['模型轮次', String(tokenStats.llmRounds)], ['工具调用', String(tokenStats.toolCalls)], ['耗时', `${Math.round(tokenStats.durationMs / 1000)}s`]].map(([k, v]) => (
                              <div key={k} className="rounded-lg bg-[var(--bg-secondary)] py-1.5">
                                <div className="text-[10.5px] text-[var(--text-muted)]">{k}</div>
                                <div className="tabular-nums text-[12px] font-medium">{v}</div>
                              </div>
                            ))}
                          </div>
                          <div className="border-t border-[var(--border-color)] pt-2">
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-[var(--text-muted)]">本月 LLM tokens</span>
                              <span className="tabular-nums">{fmtTok(monthTokens)}{budget > 0 && <span className="text-[var(--text-muted)]"> / {fmtTok(budget)}</span>}</span>
                            </div>
                            {(usage?.monthPromptTokens != null || usage?.monthCompletionTokens != null) && (
                              <div className="mb-1 flex items-center justify-end gap-3 text-[10.5px] tabular-nums text-[var(--text-muted)]">
                                <span>↑ {fmtTok(usage?.monthPromptTokens ?? 0)} 输入</span>
                                <span>↓ {fmtTok(usage?.monthCompletionTokens ?? 0)} 输出</span>
                              </div>
                            )}
                            {budget > 0 ? (
                              <div className="h-1.5 rounded-full bg-[var(--bg-hover)] overflow-hidden">
                                <div className="h-full rounded-full" style={{ width: `${Math.min(100, (monthTokens / budget) * 100)}%`, background: monthTokens / budget > 0.85 ? '#a32d2d' : '#185fa5' }} />
                              </div>
                            ) : (
                              <div className="text-[10.5px] text-[var(--text-muted)]">未设月度预算（设置 → AI 可配置上限）</div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                  {/* P3b（R12）：流式输出中发送键 → 停止键（深色底白方块），点击中断、保留已落库内容 */}
                  {pending ? (
                    <button onClick={abortActive}
                      className="kb-stop-pulse w-8 h-8 rounded-full bg-[var(--text-primary)] text-[var(--bg-primary)] flex items-center justify-center hover:opacity-80 active:scale-90 transition-[opacity,scale] motion-reduce:transform-none"
                      data-tip={STOP_RUN_TIP} aria-label={STOP_RUN_TIP}>
                      <span className="w-2.5 h-2.5 rounded-[2px] bg-current" />
                    </button>
                  ) : (
                    <button onClick={() => { void doSend() }} disabled={imageBlocked || (!input.trim() && !composerImages.hasImages)} data-tip={imageBlocked ? IMAGE_MODEL_SHORT : '发送'} aria-label={imageBlocked ? IMAGE_MODEL_SHORT : '发送'}
                      className="w-[33px] h-[33px] rounded-full bg-[var(--text-primary)] text-[var(--bg-primary)] flex items-center justify-center hover:-translate-y-px active:translate-y-0 active:scale-90 disabled:opacity-30 disabled:translate-y-0 transition-[transform,opacity,background-color] motion-reduce:transform-none">
                      <ArrowUp size={15} />
                    </button>
                  )}
                </div>
  )

  if (endFlow) {
    return (
      <div className="kb-theme-surface kb-theme-surface--solid h-full flex flex-col min-h-0 relative">
        <CourseEndFlow
          wsId={endFlow.wsId}
          initialStep={endFlow.step}
          onExit={exitEndFlow}
          onEnded={() => void refreshWorkspaces()}
          onEnterCourse={enterFromEnd}
          onOpenReport={(id) => setEndReportWs(id)}
        />
        {endReportWs && <CourseEndReportDrawer wsId={endReportWs} onClose={() => setEndReportWs(null)} />}
      </div>
    )
  }

  return (
    /* kb-theme-surface--solid（2026-11-14）：本模块**内部自带实色分栏**（左课程树 / 中栏右侧工件 / 右进度素材
       三条 ResizablePanel 都是实底 `--bg-primary`）。昼夜主题把模块面带透明后，中间那栏会透出天空，
       同页出现「两侧实、中间透」的三种底色（用户反馈「AI 教学区也有些奇怪」）。
       拍板：中间向两侧对齐 —— 整页取实底，模块自己承担底色（其它主题本来就是实底，无变化）。 */
    <div className="kb-theme-surface kb-theme-surface--solid h-full flex flex-col min-h-0 relative">
      {/* v3.8.0 §二：顶栏瘦身 —— 去掉会话页签与课程分段器（会话导航归左栏列表、课程切换归中栏视图切换器）；
          工作区 chip 改为面包屑「AI教学 / 工作区 / 会话名」；2026-11-22 起右侧只剩一枚「打开右侧栏」图标 */}
      {(activeWs || tutorActive) ? (
      <>
      <div className="flex items-center gap-1 border-b border-[var(--border-color)] bg-[var(--bg-secondary)] px-2 py-1 shrink-0 select-none">
        <button onClick={exitToPicker} data-tip={tutorActive ? '返回选择页' : '返回工作区选择页'} aria-label={tutorActive ? '返回选择页' : '返回工作区选择页'}
          className="shrink-0 flex items-center gap-1 max-w-[260px] px-1.5 py-0.5 rounded-md text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors">
          {tutorActive
            ? <MessagesSquare size={12} className="shrink-0 text-[var(--accent)]" />
            : <Folder size={12} className="shrink-0 text-[var(--accent)]" />}
          <span className="shrink-0 opacity-60">AI教学</span>
          <span className="shrink-0 opacity-30">/</span>
          <span className="truncate">{tutorActive ? '对话' : (wsActive?.name ?? '工作区')}</span>
        </button>
        {activeId && (
          <>
            <span className="shrink-0 opacity-30">/</span>
            <span className="min-w-0 max-w-[220px] truncate text-[11.5px] text-[var(--text-secondary)]">{activeTitle || '未命名对话'}</span>
          </>
        )}
        <div className="flex-1 min-w-0" />
        <div className="shrink-0 flex items-center gap-0.5">
          {/* 顶栏右侧只留**一枚**「打开右侧栏」（2026-11-22 A 线，PLAN §2）。
              结课组 / 画像 / 工件 / 会话要求 / 进度 / 收尾全部退出顶栏，去向：
                · 画像 / 要求 → 输入区工具条最左两枚 pill（只做本段 / 本会话一层）
                · 收尾本段 → 左栏当前段行 ✓ + 段会话里的 ```wrapup 围栏卡（两处都行内两段式确认）
                · 进度 → 左栏课程树本身就是进度
                · 结课组 → 对话流末尾「本课已结课」卡 + 选择页已结课预览
              图标是**内联 SVG**（18×14 / 外框 16×12 / rx 4 / 分隔线 x=10.9 / 描边 1.8）：
              lucide PanelRight 的分隔线在 66.7%、rx 2、16px 下描边约 1.27，三处都对不上。
              右栏打开时这枚**不渲染**（不是置灰）——右栏头部自己有收起。 */}
          {!srcVisible && (
            <button type="button" onClick={() => requestViewer({ tab: viewerTab === 'file' ? 'notes' : viewerTab })}
              data-tip="打开右侧栏（Ctrl+Alt+B）" aria-label="打开右侧栏（Ctrl+Alt+B）"
              className="p-1 rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors">
              <svg width="18" height="14" viewBox="0 0 18 14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
                <rect x="1" y="1" width="16" height="12" rx="4" />
                <path d="M10.9 1v12" />
              </svg>
            </button>
          )}
        </div>
      </div>

      <div className="relative flex flex-1 min-h-0">
        {/* 左栏（P4 §3.7 + UI 优化条目2/3）：ResizablePanel 可调宽持久化 + 折叠贴边条（悬停高亮，点/拖展开）；
            分区体 grid-rows 动画常挂载（滚动/展开状态自然保留），折叠态 visibility 兜底 */}
        {/* keepMounted（2026-11-19 卡顿优化）：左栏子树一挂载就扫目录 + 拉课程状态，
            原来每次展开都整棵卸载重挂 → 内容一多就是「顿一下」。保留子树后展开零 IPC。 */}
        <ResizablePanel side="left" storageKey="aiTeachLeftWidth" defaultWidth={248} minWidth={200} maxWidth={400}
          visible={leftOpen} onSnapClose={() => toggleSide('left')} onSnapOpen={() => toggleSide('left')}
          keepMounted
          collapsedWidth={14}
          onWidthChange={syncViewerReserve}>
          {/* v3.8.0 §二：工作区 switcher（顶部常驻）——选择页本身不变，这里只是快捷切换 */}
          {activeWs && (
            <div className="relative shrink-0 border-b border-[var(--border-color)]">
              <button onClick={() => setWsSwitcherOpen(v => !v)} data-tip="切换工作区" aria-label="切换工作区"
                className="w-full flex items-center gap-1.5 px-2 py-1.5 text-left hover:bg-[var(--bg-hover)] transition-colors">
                <Folder size={12} className="shrink-0 text-[var(--accent)]" />
                <span className="min-w-0 flex-1 truncate text-[11.5px] font-semibold text-[var(--text-primary)]">{wsActive?.name ?? '工作区'}</span>
                <ChevronDown size={11} className={`shrink-0 text-[var(--text-muted)] kb-chevron ${wsSwitcherOpen ? 'rotate-180' : ''}`} />
              </button>
              {wsSwitcherOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setWsSwitcherOpen(false)} />
                  <div className="kb-pop absolute left-1 right-1 top-full mt-0.5 z-40 max-h-[60vh] overflow-y-auto rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] shadow-xl">
                    {wsList.filter(w => w.id !== '__none__').map(w => (
                      <button key={w.id} onClick={() => { setWsSwitcherOpen(false); if (w.id !== activeWs) enterWs(w.id) }}
                        className={`w-full flex items-center gap-1.5 px-2 py-1.5 text-left text-[12px] transition-colors ${w.id === activeWs ? 'bg-[var(--bg-selected)] text-[var(--text-primary)] font-medium' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'}`}>
                        <Folder size={11} className="shrink-0 text-[var(--text-muted)]" />
                        <span className="min-w-0 flex-1 truncate">{w.name}</span>
                        {w.id === lastWsId && w.id !== activeWs && <span className="shrink-0 text-[9.5px] text-[var(--text-muted)]">上次</span>}
                      </button>
                    ))}
                    <div className="border-t border-[var(--border-color)]" />
                    <button onClick={() => { setWsSwitcherOpen(false); exitToPicker(); openWsCreate() }}
                      className="w-full flex items-center gap-1.5 px-2 py-1.5 text-left text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent)] transition-colors">
                      <Plus size={11} /> 新建工作区
                    </button>
                    <button onClick={() => { setWsSwitcherOpen(false); exitToPicker() }}
                      className="w-full flex items-center gap-1.5 px-2 py-1.5 text-left text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] transition-colors">
                      <ChevronLeft size={11} /> 工作区选择页
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
          {/* 收藏（顶部细行，v3.6.0）：钉住的活文档随手翻；0 条隐藏、默认收起、非并列分区 */}
          {favorites.length > 0 && (
            <div className="shrink-0 border-b border-[var(--border-color)]">
              <button onClick={() => setFavOpen((o) => !o)} data-tip="钉住的文档，随手翻" aria-label="钉住的文档，随手翻"
                className="w-full flex items-center gap-1.5 px-2 py-1.5 text-left hover:bg-[var(--bg-hover)] transition-colors">
                <Star size={12} className="shrink-0 text-[var(--warning)]" />
                <span className="text-[11.5px] font-semibold text-[var(--text-secondary)]">收藏</span>
                <span className="shrink-0 px-1.5 rounded-full bg-[var(--bg-hover)] text-[9.5px] text-[var(--text-muted)]">{favorites.length}</span>
                <span className="flex-1" />
                <ChevronDown size={11} className={`shrink-0 text-[var(--text-muted)] kb-chevron ${favOpen ? 'rotate-180' : ''}`} />
              </button>
              {favOpen && (
                <div className="px-1.5 pb-1.5 flex flex-col gap-0.5">
                  {favorites.map((f) => (
                    <div key={f.rel} className="group flex items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-[var(--bg-hover)]">
                      <FileText size={11} className="shrink-0 text-[var(--text-muted)]" />
                      <button onClick={() => { void openViewerFile(f.rel, { name: f.name }) }} data-tip={f.rel} aria-label={f.rel}
                        className="min-w-0 flex-1 truncate text-left text-[12px] text-[var(--text-primary)]">{f.name.replace(/\.md$/i, '')}</button>
                      <button onClick={() => { void togglePin(f.rel, f.name) }} data-tip="取消钉选" aria-label="取消钉选"
                        className="shrink-0 rounded p-0.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--danger)]"><X size={11} /></button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          {tutorActive ? (
          /* 「对话」模式左栏：会话列表（约 248px）。没有课程树 / 资源管理器 / 素材 —— 对话不建课。
             点某一行的文件夹按钮 → 整个左栏切到该会话的落盘文件树（2026-11-24）；
             列表块用 display:none 保挂载，返回后滚动位置 / 搜索词 / 分组展开都还在。 */
          <div className="flex h-full min-h-0 flex-col">
          <div className={`flex h-full min-h-0 flex-col ${tutorTreeSid ? 'hidden' : 'kb-view-fade'}`} data-wb="aiTutorSessionRail">
            <div className="shrink-0 border-b border-[var(--border-color)] px-2 py-1.5 select-none">
              <div className="flex items-center gap-1.5">
                <MessagesSquare size={12} className="shrink-0 text-[var(--accent)]" />
                <span className="text-[11.5px] font-semibold text-[var(--text-primary)]">对话</span>
                <span className="shrink-0 rounded-full bg-[var(--bg-hover)] px-1.5 text-[9.5px] text-[var(--text-muted)] tabular-nums">{tutorSessions.length}</span>
                <span className="flex-1" />
                <button type="button" onClick={() => void createTutorSession()} disabled={tutorCreating}
                  data-tip="新建对话（不建课）" aria-label="新建对话（不建课）" data-wb="aiTutorNewSession"
                  className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent)] transition-colors disabled:opacity-40">
                  {tutorCreating ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
                </button>
              </div>
              <div className="relative mt-1.5">
                <Search size={11} className="absolute left-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                <input value={tutorSearch} onChange={e => setTutorSearch(e.target.value)} placeholder="搜索对话" spellCheck={false}
                  data-wb="aiTutorSearch"
                  className="w-full rounded-md border border-[var(--border-color)] bg-[var(--input-bg)] py-1 pl-7 pr-2 text-[11.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]" />
              </div>
            </div>
            <div className="kb-thin-scroll min-h-0 flex-1 overflow-y-auto px-1 py-1">
              {tutorGrouped.every(g => g.rows.length === 0) ? (
                <div className="px-2 py-6 text-center text-[11px] leading-relaxed text-[var(--text-muted)]">
                  {tutorSessions.length === 0 ? '还没有对话' : '没有匹配的对话'}
                  <button type="button" onClick={() => void createTutorSession()}
                    className="mt-1.5 block w-full rounded-md py-1 text-[10.5px] text-[var(--accent)] transition-colors hover:bg-[var(--bg-hover)]">新建对话</button>
                </div>
              ) : tutorGrouped.map(g => g.rows.length === 0 ? null : (
                <div key={g.label} className="mb-1">
                  <div className="px-1.5 py-1 text-[10px] text-[var(--text-muted)] select-none">{g.label}</div>
                  {g.rows.map(s => {
                    const on = activeId === s.id
                    const t = Date.parse(String(s.updatedAt ?? s.createdAt).replace(' ', 'T'))
                    return (
                      <div key={s.id} role="button" tabIndex={0}
                        onClick={() => { if (tutorRenamingId !== s.id && activeId !== s.id) void openSession(s.id, s.title) }}
                        onDoubleClick={() => { setTutorRenamingId(s.id); setTutorRenameDraft(s.title) }}
                        onKeyDown={e => { if (e.key === 'Enter' && tutorRenamingId !== s.id && activeId !== s.id) void openSession(s.id, s.title) }}
                        data-wb="aiTutorSessionRow"
                        className={`group relative flex items-start gap-1.5 rounded-md px-1.5 py-1 cursor-default transition-colors ${on ? 'bg-[var(--bg-selected)] text-[var(--text-primary)]' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'}`}>
                        <div className="min-w-0 flex-1">
                          {tutorRenamingId === s.id ? (
                            <input autoFocus value={tutorRenameDraft} maxLength={40}
                              onClick={e => e.stopPropagation()}
                              onDoubleClick={e => e.stopPropagation()}
                              onChange={e => setTutorRenameDraft(e.target.value)}
                              onKeyDown={e => {
                                if (e.nativeEvent.isComposing) return
                                if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); void commitTutorRename(s.id) }
                                if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setTutorRenamingId(null) }
                              }}
                              onBlur={() => setTutorRenamingId(null)}
                              className="w-full rounded border border-[var(--accent)] bg-[var(--bg-primary)] px-1 py-0.5 text-[12px] text-[var(--text-primary)] outline-none" />
                          ) : (
                            <>
                              <div className={`truncate text-[12px] ${on ? 'font-medium' : ''}`} data-tip={s.title}>{s.title || '未命名对话'}</div>
                              <div className="mt-0.5 truncate text-[10px] text-[var(--text-muted)] tabular-nums">
                                {Number.isFinite(t) ? relativeTime(Date.now(), t) : ''}
                              </div>
                            </>
                          )}
                        </div>
                        <button type="button" data-tip="查看这个对话的文件夹" aria-label="查看这个对话的文件夹" data-wb="aiTutorSessionFiles"
                          onClick={e => { e.stopPropagation(); void openTutorTree(s.id, s.title) }}
                          onDoubleClick={e => e.stopPropagation()}
                          className={`shrink-0 rounded p-0.5 transition-colors hover:bg-[var(--bg-hover)] ${on ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'} ${on ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'}`}>
                          {tutorTreeSid === s.id ? <FolderOpen size={11} /> : <Folder size={11} />}
                        </button>
                        <button type="button" data-tip="删除对话" aria-label="删除对话"
                          onClick={e => void delSession(e, s.id, s.title)}
                          className={`shrink-0 rounded p-0.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--danger)] ${on ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'}`}>
                          <Trash2 size={11} />
                        </button>
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
          </div>
          {/* 会话文件树（懒挂载）：树根就是该会话自己的文件夹，顶层直接是 画像.md / 要求.md / 产物 等 */}
          {tutorTreeSid && tutorTreeSubRel !== null && (
            <div className="flex flex-1 min-h-0 flex-col kb-view-in" data-wb="aiTutorSessionTree">
              <div className="shrink-0 flex h-[34px] items-center gap-0.5 border-b border-[var(--border-color)] px-1 select-none">
                <button type="button" onClick={() => { setTutorTreeSid(null); setTutorTreeSubRel(null) }}
                  data-tip="返回对话列表" aria-label="返回对话列表" data-wb="aiTutorSessionTreeBack"
                  className="shrink-0 rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors">
                  <ArrowLeft size={11} />
                </button>
                <span className="min-w-0 flex-1 truncate text-[11.5px] font-semibold text-[var(--text-primary)]"
                  data-tip={`${aiTeachRoot}/${tutorTreeSubRel}`}>{tutorTreeTitle || '未命名对话'}</span>
                <button type="button"
                  onClick={refreshExplorerTree}
                  disabled={treeRefreshing}
                  data-tip="刷新文件树" aria-label="刷新文件树"
                  className="shrink-0 rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors disabled:opacity-50">
                  <RefreshCw size={11} className={treeRefreshing ? 'animate-spin' : undefined} />
                </button>
              </div>
              {/* 树体必须在 flex 列里 flex-1：写 h-full 会把 34px 头部的高度叠上去，底部一截滚不到
                  （课程分支那层 h-full 是网格轨道给的确定高度，不能照抄到这层）。 */}
              <div className="flex-1 min-h-0 overflow-hidden pb-1">
                <AiTeachFileTree
                  subRel={tutorTreeSubRel}
                  emptyHint="这个文件夹还是空的 · 右键可新建文件"
                  refreshSeq={treeRefreshSeq}
                  activeRel={tutorTreeActiveRel}
                  onOpenMd={tutorTreeOpenArt}
                  onOpenHtml={tutorTreeOpenArt}
                  onOpenImage={tutorTreeOpenArt}
                  onOpenExternal={tutorTreeOpenExternal}
                  isPinned={isPinned}
                  onTogglePin={togglePin}
                />
              </div>
            </div>
          )}
          </div>
          ) : (
          /* 课程模式两态：普通（课程 + 资源管理器）/ 聚焦（只看当前对话的文件夹）。
             普通态用 display:none 保挂载，返回后滚动 / 展开 / 折叠状态原样保留。 */
          <div className="flex flex-1 min-h-0 flex-col">
          <div className={`flex flex-1 min-h-0 flex-col ${focusTreeOn ? 'hidden' : 'kb-view-fade'}`} data-wb="aiTeachWorkspaceRail">
          <>
          {/* v3.1.2（开发负责人 2026-09-14）：会话列表区回归，与资源管理器「分区并列共存」——
              形态 A：会话（上，限高可折叠）+ 资源管理器（中，撑满剩余）。
              折叠任一分区，其余分区自动获得空间（原会话列表区曾因「页签即会话切换器」退役，本次恢复）。 */}
          {/* 左栏两分区 = 一个四轨 grid（课程头 / 课程体 / 资源管理器头 / 资源管理器体）。
              课程体优先吃剩余高度（资源管理器展开时最多占 32vh），内部滚动翻知识点；
              资源管理器收起时第 4 轨归 0，剩余高度全给课程体（对标 VS Code）。
              ★ 本容器不能 overflow-hidden —— 分区头的菜单是绝对定位浮层，会被裁掉。 */}
          <div className={`kb-rail-secs ${!collapsedSec.sessions ? 'kb-course-open' : ''} ${!collapsedSec.sessions && collapsedSec.explorer ? 'kb-stick' : ''} ${!collapsedSec.explorer ? 'kb-open-explorer' : ''}`}>
          <SectionHead open={!collapsedSec.sessions} title="课程" onToggle={() => toggleSec('sessions')} />
          {/* 课程树（第 2 轨：展开时吃剩余高度；资源管理器展开时仍保留内部滚动） */}
          <div className={`kb-collapse min-h-0 ${collapsedSec.sessions ? '' : 'open'}`}>
            <div className={`min-h-0 transition-opacity duration-150 ${collapsedSec.sessions ? 'opacity-0' : 'opacity-100'}`}>
              <div className="h-full min-h-0">
                <CourseRail
                  chapters={railVisible}
                  activeChapterId={railActiveChapter}
                  collapsed={collapsedChap}
                  onToggleChapter={toggleChap}
                  onActivateChapter={setActiveChapterState}
                  onUnit={(chapterId, unitId) => void courseOpenUnit(chapterId, unitId)}
                  onReview={(chapterId) => void courseOpenChapterReview(chapterId)}
                  onSegment={(sid) => void openSegmentBySid(sid)}
                  activeSegmentId={activeSegmentSid}
                  assistantActive={!!assistantSid && activeId === assistantSid}
                  onAssistant={() => void courseOpenAssistant()}
                  search={railSearch}
                  onSearch={setRailSearch}
                  hasOutline={!!courseState?.outline?.chapters.length}
                  readOnly={courseEnded}
                  segmentEndable={!!activeSegment && activeId === activeSegmentSid && segmentStatus === 'open' && !courseEnded}
                  endConfirmOpen={endConfirm === 'rail'}
                  onEndRequest={() => setEndConfirm('rail')}
                  onEndCancel={() => setEndConfirm(null)}
                  onEndConfirm={() => { setEndConfirm(null); void courseEndSegment() }}
                />
              </div>
            </div>
          </div>
          <SectionHead open={!collapsedSec.explorer} title="资源管理器" onToggle={() => toggleSec('explorer')}
            right={(
              <>
              {/* 2026-11-26：聚焦入口 —— 左栏整体切成当前对话的落盘文件夹树，返回恢复本分区。
                  图标用 Focus（靶心）；没有文件夹时只提示不切换。 */}
              <button onClick={() => void toggleFocusTree()} data-tip="只看当前对话的文件夹" aria-label="只看当前对话的文件夹"
                data-wb="aiTeachFocusEntry"
                className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent)] transition-colors">
                <Focus size={12} />
              </button>
              {/* P4 D2：素材从右栏搬到这里 —— 「文件 / 素材」同层分段，不新增左栏轨道 */}
              <button onClick={() => setExplorerSeg('files')} data-tip="文件：课程目录与产物" aria-label="文件：课程目录与产物"
                className={`rounded p-0.5 transition-colors ${explorerSeg === 'files' ? 'text-[var(--accent)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}`}>
                <Folder size={12} />
              </button>
              <button onClick={() => setExplorerSeg('sources')} data-tip="素材：本段 / 本章 / 未分配" aria-label="素材：本段 / 本章 / 未分配"
                className={`rounded p-0.5 transition-colors ${explorerSeg === 'sources' ? 'text-[var(--accent)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}`}>
                <Paperclip size={12} />
              </button>
              {/* v3.2.0 条目 ④：与编辑器侧同语义的手动刷新（口径 b 全量：树重扫 + 知识索引/图谱失效
                 + 归档清单 prune）。打开中的文件页签由查看器自己订阅外部变更并重读 */}
              <button
                onClick={refreshExplorerTree}
                disabled={treeRefreshing}
                data-tip="刷新资源管理器" aria-label="刷新资源管理器"
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors disabled:opacity-50"
              >
                <RefreshCw size={12} className={treeRefreshing ? 'animate-spin' : undefined} />
              </button>
              </>
            )} />
          {/* 资源管理器体 = 第 4 轨（0fr↔1fr，全模块唯一参与高度动画的轨道）。收起时轨道高 0 ⇒
              条目被顶到底；这里不再自带 grid-template-rows —— 高度由外层 .kb-rail-secs 给出，
              过渡也只留外层一处（原先这里过渡 flex-grow，属布局属性，越出铁律 13 允许集）。 */}
          <div className={`overflow-hidden min-h-0 transition-opacity duration-150 ${collapsedSec.explorer ? 'invisible opacity-0' : 'opacity-100'}`}>
            {explorerSeg === 'sources' ? (
              /* P4 D2：素材（原右栏分区）——工作区维度，组件与数据源未变，只是换了落点 */
              <div className="h-full min-h-0 overflow-y-auto pb-1">
                {activeWs && activeWs !== '__none__' ? (
                  <CourseSources
                    wsId={activeWs}
                    outline={courseState?.outline ?? null}
                    activeChapterId={railActiveChapter}
                    activeSegment={activeSegment}
                    onOpenFile={(rel) => void openViewerFile(rel)}
                    onReloadCourse={() => void reloadCourse()}
                    readOnly={courseEnded}
                  />
                ) : (
                  <div className="px-3 py-3 text-[11px] text-[var(--text-muted)]">先进入工作区。</div>
                )}
              </div>
            ) : (
            <div className="h-full min-h-0 pb-1">
              {/* 当前阅读项归查看器（壳内状态）：壳通过 onActivePathChange 回传，左栏据此回显高亮 */}
              <AiTeachFileTree
                subRel={wsTreeSeg}
                refreshSeq={treeRefreshSeq}
                activeRel={(() => {
                  const r = viewerActiveRel
                  return r && r.startsWith(`${treeBase}/`) ? r.slice(treeBase.length + 1) : null
                })()}
                onOpenMd={treeOpenArt}
                onOpenHtml={treeOpenArt}
                onOpenImage={treeOpenArt}
                onOpenExternal={treeOpenExternal}
                isPinned={isPinned}
                onTogglePin={togglePin}
              />
            </div>
            )}
          </div>
          </div>
          </>
          </div>
          {/* 聚焦态（懒挂载）：树根 = 当前对话自己的落盘文件夹（段 = 第N章/段N，
              复习 = 章末复习，助手 = 课程助手）。返回箭头恢复上面的普通态。 */}
          {focusTreeOn && (
            <div className="flex flex-1 min-h-0 flex-col kb-view-in" data-wb="aiTeachFocusTree">
              <div className="shrink-0 flex h-[34px] items-center gap-0.5 border-b border-[var(--border-color)] px-1 select-none">
                <button type="button" onClick={() => setFocusTreeOn(false)}
                  data-tip="返回课程与资源管理器" aria-label="返回课程与资源管理器" data-wb="aiTeachFocusTreeBack"
                  className="shrink-0 rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors">
                  <ArrowLeft size={11} />
                </button>
                <span className="min-w-0 flex-1 truncate text-[11.5px] font-semibold text-[var(--text-primary)]"
                  data-tip={focusFolderSubRel !== null ? `${aiTeachRoot}/${focusFolderSubRel}` : '本段文件夹'}>
                  {activeTitle || '未命名对话'}
                </span>
                <span className="shrink-0 rounded-full bg-[var(--bg-hover)] px-1.5 py-[1px] text-[9px] font-semibold text-[var(--text-secondary)]">{focusKindLabel}</span>
                <button type="button" onClick={refreshExplorerTree} disabled={treeRefreshing}
                  data-tip="刷新文件树" aria-label="刷新文件树"
                  className="shrink-0 rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors disabled:opacity-50">
                  <RefreshCw size={11} className={treeRefreshing ? 'animate-spin' : undefined} />
                </button>
              </div>
              {/* 树体与对话模式同一口径：必须在 flex 列里 flex-1，写 h-full 会把 34px 头部高度叠上去 */}
              <div className="flex-1 min-h-0 overflow-hidden pb-1">
                {focusFolderSubRel !== null ? (
                  <AiTeachFileTree
                    subRel={focusFolderSubRel}
                    emptyHint="这个文件夹还是空的 · 右键可新建文件"
                    refreshSeq={treeRefreshSeq}
                    activeRel={focusTreeActiveRel}
                    onOpenMd={focusTreeOpenArt}
                    onOpenHtml={focusTreeOpenArt}
                    onOpenImage={focusTreeOpenArt}
                    onOpenExternal={focusTreeOpenExternal}
                    isPinned={isPinned}
                    onTogglePin={togglePin}
                  />
                ) : focusFolderResolving ? null : (
                  <div className="px-3 py-3 text-[11px] leading-relaxed text-[var(--text-muted)]">本段文件夹尚未创建</div>
                )}
              </div>
            </div>
          )}
          </div>
          )}
        </ResizablePanel>

        {/* 中栏：对话主区固定、永不替换；md / pptx / html / 图片等阅读都在右侧查看器页签里。
            P4：查看器是 overlay（absolute 盖在右缘），中栏用 padding-right 让位 —— 宽度与面板同一条
            200ms 曲线；拖拽时查看器自己会关掉过渡，这里跟随 CSS 变量即可。 */}
        <section
          ref={attachMiddleSection}
          className="flex-1 flex flex-col min-w-0 min-h-0 relative motion-reduce:transition-none"
          style={{
            paddingRight: srcVisible && viewerW > 0 ? viewerW : 0,
            transition: 'padding-right var(--dur-std) var(--ease-kb)',
          }}
        >
          {!tutorActive && preflight && preflightChapter ? (
            <Preflight
              key={`${preflight.chapterId}:${preflight.unitId}`}
              chapter={preflightChapter}
              units={preflightUnits}
              assignments={preflightAssignments}
              sources={preflightSources}
              initialUnitId={preflight.unitId}
              prevHandoff={preflight.prevHandoff}
              busy={preflightBusy}
              workspaceId={activeWs && activeWs !== '__none__' ? activeWs : undefined}
              conversationModelId={convoModel || undefined}
              onCancel={() => setPreflight(null)}
              onConfirm={(unitIds, sources) => void startSegment(unitIds, sources)}
            />
          ) : (
            <>
              {/* 段上下文条（章名 · 第N段 · N 个知识点 · 收尾 · 要求 · 进度）已于 2026-11-22 整块退役：
                  收尾 → 左栏当前段行 ✓ + AI 回复里的 ```wrapup 围栏卡；要求 → 输入区「要求」pill；进度 → 左栏课程树本身。
                  段标题信息仍在中栏空态标题与左栏段行（「第N段 · N 个」）里，没有丢独有信息。 */}
              {!tutorActive && courseReviewChapter && activeId && courseState?.reviews[courseReviewChapter]?.sessionId === activeId && (
                <div className="shrink-0 flex items-center gap-2 px-4 pt-2 pb-1.5 border-b border-[var(--border-color)] select-none">
                  <span className="shrink-0 text-[11px] font-medium text-[var(--text-primary)]">章末复习 · {courseReviewChapterName}</span>
                  <span className="min-w-0 flex-1 truncate text-[10.5px] text-[var(--text-muted)]">只复习，不引入新知识点</span>
                  <div className="shrink-0 flex items-center gap-1">
                    {courseState?.reviews[courseReviewChapter]?.rel ? (
                      <button onClick={() => { const rel = courseState?.reviews[courseReviewChapter]?.rel; if (rel) void openViewerFile(rel) }}
                        className="rounded-md border border-[var(--border-color)] px-2 py-0.5 text-[10.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]">查看讲义</button>
                    ) : !courseEnded ? (
                      <button onClick={courseWriteReview} disabled={pending}
                        className="rounded-md bg-[var(--accent)] px-2 py-0.5 text-[10.5px] text-white disabled:opacity-40">生成复习讲义</button>
                    ) : null}
                  </div>
                </div>
              )}
              <div className="relative flex-1 min-h-0">
              {/* v3.1.2 补强：支线旁问浮层已提到**行容器末尾**——
                  原先挂在这里只能在中栏里浮，现在要能跨左栏 / 中栏自由拖动。 */}
              {/* 底部留白 48px = 「回到底部」浮标占位（bottom-3 12px + 按钮 36px）——浮标是 absolute 不占流，
                  若不留白就会盖住滚到下方时的最后一行文字。留白常驻（不随浮标显隐变化）→ 不产生二次回流。 */}
              <div ref={scrollRef} onScroll={onConvScroll} onWheel={cancelTrayPin} onPointerDown={cancelTrayPin} className="absolute inset-0 overflow-y-auto [overflow-anchor:none] [scrollbar-gutter:stable] pl-4 pr-8 pt-3 pb-12 space-y-3 min-h-0">
                {/* 空态的标题 + 说明不在这里 —— 已搬进输入卡 dock 内部（与输入卡一起居中位移，
                    见 dockRef 那一段的 emptyState 注释） */}
                {messages.map((m, idx) => (
                  <div key={m.id ?? idx} data-msg-idx={idx} className={`${m.role === 'user' ? 'group relative flex justify-end' : 'relative min-w-0'}${longThread ? ' kb-cv-msg' : ''}`}>
                    {m.role === 'user' ? (
                      /* 用户消息保留右侧气泡（§3.8-3：仅 AI 回复去气泡）；v3.1.1 条目6：
                         select-text = 全局 body user-select:none（防误选 UI）下对气泡的局部白名单恢复，
                         悬停时气泡左侧空白区浮出「复制」chip（绝对定位不挤布局，复制原始 m.content） */
                      <>
                        <div className="max-w-[86%] min-w-0 select-text">
                          <ChatImageThumbs images={m.images} />
                          {m.content && (
                            <div className="bg-[var(--accent)] text-white rounded-xl rounded-br-sm px-3.5 py-2 text-[13px] leading-relaxed break-words whitespace-pre-wrap">{m.content}</div>
                          )}
                        </div>
                        <button onClick={() => { void navigator.clipboard.writeText(m.content).then(() => showToast({ type: 'info', message: '已复制本条消息' })).catch(() => null) }}
                          data-tip="复制本条消息" aria-label="复制本条消息"
                          className="absolute right-full top-1/2 -translate-y-1/2 mr-1.5 flex items-center gap-1 px-1.5 py-0.5 rounded-md whitespace-nowrap text-[11.5px] text-[var(--text-muted)] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-opacity">
                          <Copy size={11} />复制
                        </button>
                      </>
                    ) : (
                      /* P3a 去气泡：助手回复平铺 markdown 原生排版；P3b 轻量操作条（§3.8-3：整理成文档/复制/轨迹折叠） */
                      <div className="min-w-0">
                        {/* 过程收起来（默认收起）：思考时长 + 工具清单折成一行，点开是事件流 */}
                        <ProcessSummary rows={traceOf(m)} />
                        {/* P8：```profile 建议块不直显；条目11/12：```plan / ```ask 协议块同样收敛（plan→侧栏、ask→提问卡） */}
                        <MarkdownPreview
                          content={parsedMsg(m).body}
                          onQuizRetry={retryQuiz}
                          codeBlockChrome="card"
                        />
                        {/* L4 引用网络：跳转 chip（AI 输出 `跳转：<知识点名>` → 打开最近段） */}
                        {!tutorActive && parsedMsg(m).jumps.map((name, k) => {
                          const hit = courseJumpByName.get(normName(name))
                          return (
                            <button key={k} disabled={!hit}
                              data-tip={hit ? `打开「${name}」的最近段` : '该知识点还没有可回看的段（先收尾）'} aria-label={hit ? `打开「${name}」的最近段` : '该知识点还没有可回看的段（先收尾）'}
                              onClick={() => { if (hit) courseJump(name) }}
                              className="mr-1.5 mt-1.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[var(--accent)]/50 bg-[var(--accent)]/10 text-[11.5px] text-[var(--accent)] hover:bg-[var(--accent)]/20 disabled:opacity-50 transition-colors">
                              <ArrowRight size={11} />回顾：{name}
                            </button>
                          )
                        })}
                        {/* 规划 §7.2：visual.html 工件卡（对话流唯一形态，HTML 正文永不进流）——数据源=trace 里的 artifact step。
                            ★ 仍**排除 image**（v3.6.0 阶段二复核过）：图的"卡"就是图本身，下面 `ImageCard` 直接把它画出来了，
                              再叠一个「在查看器打开 →」按钮是同一件事说两遍；产物页签由生成时的事件流自动开（转正/关闭都归查看器管） */}
                        {(m.trace ?? []).some(s => s.artifact && s.artifact.kind !== 'image') && (
                          <div className="mt-1.5 space-y-1">
                            {(m.trace ?? []).filter(s => s.artifact && s.artifact.kind !== 'image').map((s, k) => {
                              const a = s.artifact as NonNullable<typeof s.artifact>
                              const isMind = a.kind === 'mindmap'
                              const isDoc = a.kind === 'md'
                              const verb = a.updated ? '已更新' : ''
                              return (
                                <button key={k} onClick={() => { void openViewerFile(a.rel, { title: a.title }) }} data-tip={a.rel} aria-label={a.rel}
                                  className="w-full max-w-[440px] flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] hover:border-[var(--accent)]/50 transition-colors text-left">
                                  {isMind ? <GitBranch size={13} className="shrink-0 text-[var(--accent)]" />
                                    : isDoc ? <FileText size={13} className="shrink-0 text-[var(--accent)]" />
                                      : <ImageIcon size={13} className="shrink-0 text-[var(--accent)]" />}
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate text-[12px] text-[var(--text-primary)]">{a.title || a.rel.split('/').pop()}</span>
                                    <span className="block truncate text-[10px] text-[var(--text-muted)]">{isMind
                                      ? `${verb ? `${verb} · ` : ''}思维导图 · ${a.nodes ?? 0} 节点`
                                      : isDoc
                                        ? `${verb ? `${verb} · ` : ''}${a.rel}`
                                        : `${verb ? `${verb} · ` : ''}${a.rel} · ${a.lines} 行 · 单文件自包含`}</span>
                                  </span>
                                  <span className="shrink-0 text-[10.5px] text-[var(--text-muted)]">{verb ? `${verb} →` : '在查看器打开 →'}</span>
                                </button>
                              )
                            })}
                          </div>
                        )}
                        {/* 生图卡（v3.6.0）：/生图 在 AI 教学面同样可用（阶段一产物落仓库 .attachments/），
                            卡面与助手面共用同一个组件 —— 两处各画一份迟早会长歪。
                            图本身的页签由生成时的事件流自动开在查看器里，此处只渲染对话流里的卡。 */}
                        {imageGroupsOf(m.trace).map((group, gi) => (
                          <div key={`img-${gi}`} className="mt-1.5">
                            <ImageCard artifact={group[group.length - 1]} versions={group}
                              onPrefill={prefillImagePrompt}
                              onStop={abortActive} />
                          </div>
                        ))}
                        {(m.trace ?? []).filter(s => s.name === 'image' && s.ok === false).map((s, si) => (
                          <div key={`imgerr-${si}`} className="mt-1.5">
                            <ImageCard error={String(s.summary ?? '生图失败')}
                              errorPrompt={typeof s.args?.prompt === 'string' ? s.args.prompt : ''}
                              onPrefill={prefillImagePrompt} />
                          </div>
                        ))}
                        {/* 对话驱动建课：```outline 草稿卡 —— 内联在**产生它的这条回复**里，跟着对话滚动；
                            居中并与输入区那条带子左右对齐（同 `max-w-[820px] mx-auto px-3`）。
                            满意才「正式生成」落 课程.md；落盘后转「已落盘 · 课程.md + 打开课程」。
                            2026-10-14 拍板：从输入区带子挪进对话流、删「继续修改」、章节列表不再内部滚动。 */}
                        {!tutorActive && outlineFence?.idx === idx && outlineDraft && (
                          <div className="mt-2 w-full max-w-[820px] mx-auto px-3">
                            <div className="kb-pop rounded-lg border border-[var(--accent)]/40 bg-[var(--accent)]/8 px-3 py-2">
                              <div className="flex items-center gap-2">
                                <BookOpen size={12} className="shrink-0 text-[var(--accent)]" />
                                <span className="text-[12.5px] font-medium text-[var(--text-primary)]">课程大纲草稿</span>
                                <span className={`text-[10.5px] ${outlineCommitted ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'}`}>
                                  {outlineCommitted ? '已落盘 · 课程.md' : '对话内 · 未落盘'}
                                </span>
                              </div>
                              <div className="mt-1.5 text-[12px] text-[var(--text-secondary)]">{outlineDraft.title || '课程大纲'}{outlineDraft.goal ? ` · ${outlineDraft.goal}` : ''}</div>
                              <div className="mt-1.5 flex flex-col gap-1">
                                {(outlineDraft.chapters || []).map((c, i) => (
                                  <div key={i} className="rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] px-2.5 py-1.5">
                                    <div className="text-[12px] font-medium text-[var(--text-primary)]">
                                      第{i + 1}章 {c.name || '（未命名）'}
                                      {(!c.units || !c.units.length) && <span className="ml-1.5 text-[10.5px] font-normal text-[var(--text-muted)]">🔒 未展开（学完上一章再展开）</span>}
                                    </div>
                                    {(c.units || []).map((u, k) => (
                                      <div key={k} className="mt-0.5 pl-3 text-[11.5px] text-[var(--text-secondary)]">· {u.name}</div>
                                    ))}
                                  </div>
                                ))}
                              </div>
                              <div className="mt-2 flex justify-end gap-2">
                                {outlineCommitted ? (
                                  <>
                                    <button type="button" onClick={goCourseRailFirstChapter} data-tip="定位到左栏课程树；不会自动开讲" aria-label="定位到左栏课程树；不会自动开讲"
                                      className="px-3 py-1 rounded-md bg-[var(--accent)] text-white text-[11.5px] hover:bg-[var(--accent-hover)] transition-colors">去左栏开段</button>
                                    <button type="button" onClick={openCourseOutline} data-tip={`在编辑区打开 ${outlineDone?.rel || '课程.md'}`} aria-label={`在编辑区打开 ${outlineDone?.rel || '课程.md'}`}
                                      className="px-3 py-1 rounded-md border border-[var(--accent)]/50 text-[var(--accent)] text-[11.5px] hover:bg-[var(--accent)]/10 transition-colors">打开课程</button>
                                  </>
                                ) : (
                                  <button type="button" onClick={() => void commitOutlineDraft()}
                                    className="px-3 py-1 rounded-md bg-[var(--accent)] text-white text-[11.5px] hover:bg-[var(--accent-hover)] transition-colors">正式生成</button>
                                )}
                              </div>
                            </div>
                          </div>
                        )}
                        {/* AI 结课建议（2026-11-22）：```endcourse 围栏 → **产生它的那条回复里**一张行内卡
                            （照抄 ```outline 的「围栏 → 消息内卡 → 按钮直接调 UI 动作」模式，不新增 AI 工具、不改 IPC）。
                            守卫：无工作区 / '__none__' 不渲染；已结课不渲染（流末尾「本课已结课」卡接管回看）。
                            `endCourseFence` 是全局唯一结果 → 全对话至多一张卡。 */}
                        {!tutorActive && endCourseFence?.idx === idx && activeWs && activeWs !== '__none__' && !courseEnded && (
                          <div className="mt-2 w-full max-w-[820px] mx-auto px-3">
                            <div className="kb-pop flex items-center gap-2 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent)]/8 px-3 py-2">
                              <ScrollText size={12} className="shrink-0 text-[var(--accent)]" />
                              <span className="min-w-0 flex-1 text-[11.5px] text-[var(--text-secondary)]">
                                课程主体已学完。结课后课程只读，资料可在流程里沉淀到笔记区。
                              </span>
                              <button type="button" onClick={() => startEndFlow(activeWs, 1)}
                                className="shrink-0 rounded-md bg-[var(--accent)] px-3 py-1 text-[11.5px] text-white transition-opacity hover:opacity-90">
                                开始结课流程<ArrowRight size={11} className="ml-0.5 inline" />
                              </button>
                            </div>
                          </div>
                        )}
                        {/* 段收尾建议（2026-11-23）：```wrapup 围栏 → **产生它的那条回复里**一张行内卡（同 endcourse）。
                            2026-11-23 之前这张卡常驻流末尾、每轮都挂 —— 改为围栏驱动后只有模型判断该收尾才出现。
                            `wrapupFence` 取最后一条带围栏的 assistant 消息 → 全对话至多一张；
                            已收尾 / 已结课 / 非当前段会话都不渲染（流末尾换成「本段已收尾 · 交接.md」行）。 */}
                        {!tutorActive && wrapupFence?.idx === idx && activeSegment && activeId === activeSegmentSid && segmentStatus === 'open' && !courseEnded && (
                          endConfirm === 'card' ? (
                            <div className="mt-2 w-full max-w-[820px] mx-auto px-3">
                              <div className="kb-item-in flex items-center gap-2.5 rounded-lg border border-[var(--accent)]/45 bg-[var(--bg-secondary)] px-2.5 py-2 select-none">
                                <div className="min-w-0 flex-1">
                                  <div className="text-[11.5px] text-[var(--text-primary)]">确认收尾本段？</div>
                                  <div className="mt-0.5 text-[10.5px] leading-[1.5] text-[var(--text-muted)]">本段将冻结为只读，知识点标记为已学，并生成《交接.md》给同章下一段。</div>
                                </div>
                                <div className="shrink-0 flex items-center gap-1.5">
                                  <button type="button" onClick={() => setEndConfirm(null)}
                                    className="h-6 shrink-0 rounded-[5px] border border-[var(--border-color)] px-2.5 text-[10.5px] text-[var(--text-secondary)] transition-colors hover:border-[var(--text-muted)] hover:text-[var(--text-primary)]">取消</button>
                                  <button type="button" onClick={() => { setEndConfirm(null); void courseEndSegment() }}
                                    className="h-6 shrink-0 rounded-[5px] border border-[var(--accent)] bg-[var(--accent)] px-2.5 text-[10.5px] text-white transition-opacity hover:opacity-90">确认收尾</button>
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div className="mt-2 w-full max-w-[820px] mx-auto px-3">
                              <div className="kb-item-in flex items-center gap-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] px-2.5 py-2 select-none">
                                <div className="min-w-0 flex-1">
                                  <div className="text-[11.5px] text-[var(--text-primary)]">本段学完了？</div>
                                  <div className="mt-0.5 text-[10.5px] leading-[1.5] text-[var(--text-muted)]">收尾后本段冻结为只读，并生成《交接.md》交给同章下一段。</div>
                                </div>
                                <button type="button" onClick={() => setEndConfirm('card')}
                                  className="h-6 shrink-0 rounded-[5px] border border-[var(--accent)] bg-[var(--accent)] px-2.5 text-[10.5px] text-white transition-opacity hover:opacity-90">收尾本段</button>
                              </div>
                            </div>
                          )
                        )}
                        {/* 「对话」模式 · 解题动作行：只挂**最后一条** assistant 且其本轮方式 = solve（方案 §六-3）。
                            「加入错题」本期不渲染：聊天回答不是知识页，拿不到 pageId → 不做假按钮（登记第三批）。 */}
                        {idx === tutorSolveRowIdx && (
                          <div className="mt-2 flex flex-wrap items-center gap-1.5" data-wb="aiTutorSolveActions">
                            <button type="button"
                              onClick={() => { void doSend('再来两道同类型变式题，题号从 1 开始，用 ```quiz 围栏。', 'solve') }}
                              className="flex items-center gap-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-secondary)] px-2 py-1 text-[11.5px] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)]/50 hover:text-[var(--text-primary)]">
                              <Repeat size={11} />再来两道变式
                            </button>
                            <button type="button" onClick={() => void addSolveToSheet(m.content)}
                              className="flex items-center gap-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-secondary)] px-2 py-1 text-[11.5px] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)]/50 hover:text-[var(--text-primary)]">
                              <ClipboardList size={11} />加入题单
                            </button>
                          </div>
                        )}
                        {/* UI 优化条目4：操作条升格为轻 chip 条（11.5px+图标，对齐顶栏 chip 规范）；时间戳坏数据不渲染 */}
                        <div className="text-[11.5px] mt-1.5 flex items-center gap-1.5 -ml-1.5">
                          {/* A 方案：只有挂着 resumeInfo 的那条中断卡才有「继续」——与通用助手的按钮同源 */}
                          {resumeInfo && m.id && resumeInfo.messageId === m.id && !pending && (
                            <button onClick={() => void resumeRun()}
                              data-tip={resumeInfo.reason ? `从断点继续（上次中断：${resumeInfo.reason}）` : '从断点继续'} aria-label={resumeInfo.reason ? `从断点继续（上次中断：${resumeInfo.reason}）` : '从断点继续'}
                              className="flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[var(--accent)] bg-[var(--accent)]/10 hover:bg-[var(--accent)]/20 transition-colors">
                              <Play size={11} />继续
                            </button>
                          )}
                          {/* v3.1.2 条目11：支线旁问入口（与整理成文档/复制/轨迹同簇）。
                              已开过支线的回答 → 按钮变「支线追问 · 已开」并高亮，点击在**右栏支线中心**重开原支线；
                              未开过 → 「就这点追问」在右栏中心新建一条（打开即输入，创建即已读）。
                              数据源=会话库派生（anchorLanes），不再依赖 localStorage。 */}
                          {(() => {
                            const al = m.id ? anchorLanes[m.id] : undefined
                            return (
                              <button onClick={() => openCenter(al ? { kind: 'open', laneId: al.laneId } : { kind: 'create', anchorMessageId: m.id ?? '' })}
                                data-tip={al ? '这条回答已开过支线，点击在右栏重新打开' : '就这条回答的某一点开独立深挖线，不打断主线节奏'} aria-label={al ? '这条回答已开过支线，点击在右栏重新打开' : '就这条回答的某一点开独立深挖线，不打断主线节奏'}
                                className={`flex items-center gap-1 px-1.5 py-0.5 rounded-md transition-colors ${al ? 'text-[var(--accent)] hover:bg-[var(--bg-hover)]' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'}`}>
                                <GitBranch size={12} />{al ? '支线追问 · 已开' : '就这点追问'}
                              </button>
                            )
                          })()}
                          <button onClick={() => { void organizeDocFor(m.content, idx, m.id) }}
                            className={`flex items-center gap-1 px-1.5 py-0.5 rounded-md transition-colors ${organized[m.id ?? `idx${idx}`] ? 'text-[var(--accent)] ring-1 ring-inset ring-[var(--accent)]/40' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'}`}>
                            <FileOutput size={12} />{organized[m.id ?? `idx${idx}`] ? '✓ 已生成文档 →' : '整理成文档'}
                          </button>
                          {organized[m.id ?? `idx${idx}`] && (() => {
                            const rel = organized[m.id ?? `idx${idx}`]!
                            const on = isPinned(rel)
                            return (
                              <button onClick={() => { void togglePin(rel, rel.split('/').pop() || rel) }}
                                data-tip={on ? '取消收藏' : '钉到收藏（左栏顶部随手翻）'} aria-label={on ? '取消收藏' : '钉到收藏（左栏顶部随手翻）'}
                                className={`flex items-center gap-1 px-1.5 py-0.5 rounded-md transition-colors ${on ? 'text-[var(--warning)]' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'}`}>
                                <Star size={12} fill={on ? 'currentColor' : 'none'} />
                              </button>
                            )
                          })()}
                          <button onClick={() => { void navigator.clipboard.writeText(m.content).then(() => showToast({ type: 'info', message: '已复制本条回答' })).catch(() => null) }}
                            className="flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors">
                            <Copy size={12} />复制
                          </button>
                          {m.teachMode && (
                            <span className="shrink-0 rounded-full bg-[var(--bg-hover)] px-1.5 text-[10px] text-[var(--text-muted)]" data-wb="aiTutorTurnBadge">{TUTOR_MODE_LABELS[m.teachMode]}</span>
                          )}
                          {fmtTime(m.createdAt) && <span className="text-[11px] text-[var(--text-muted)] tabular-nums ml-0.5">{fmtTime(m.createdAt)}</span>}
                        </div>
                        {/* 本轮消耗：中栏是**自己渲染消息**（不走共用 MessageList），这行与助手面同源同口径 ——
                            常显在助手回复块右下角（工件卡 / 跳转 chip / 操作条之后），不参与 hover、不套 `.kb-l1`。 */}
                        <UsageFooter trace={m.trace} className="mt-0.5 pr-0.5" />
                      </div>
                    )}
                    {/* 轮次导航跳转反馈：行内只动 opacity 的洗色层（.kb-turn-flash，1.8s）。
                        key 带 seq → 同一行连点两次也会重播；reduced-motion 下根本不挂这个层。 */}
                    {flash?.idx === idx && (
                      <span key={`flash-${flash.seq}`} className="kb-turn-flash" aria-hidden="true" />
                    )}
                  </div>
                ))}

                {/* V-2 附属增强：会话只有一条无回复的用户消息（模板开场发送失败等）时提供重发出口。
                    实现取简单方案——重发该消息文本，不关心模板来源；历史保留失败那条，用户可看出重发过 */}
                {!pending && messages.length === 1 && messages[0].role === 'user' && (
                  <div className="flex justify-center py-1">
                    <button
                      onClick={() => { void sendText(messages[0].content, crypto.randomUUID()) }}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
                    >
                      <RotateCcw size={11} className="text-[var(--warning)]" />
                      未收到 AI 回复？点击重发这条消息
                    </button>
                  </div>
                )}

                {pending && (streamDraft ? (
                  /* 流式过程（生成态）：状态行 + 下滑条 + 思考行 + 正文增量。
                     外壳与已完成消息同款 `min-w-0` 平铺 —— 不再套 max-w-[92%]：
                     正文落定后是满宽，窄一点会在最后一帧跳一下。 */
                  <div className="min-w-0">
                    <StreamBubble draft={streamDraft} textTransform={stripOpenFence} />
                  </div>
                ) : (
                  /* 兜底（无流式草稿）：换成**同一套状态行**，否则过程中会闪一下旧样式。
                     旧版这版的转圈与描边盒子一并去掉（R1/R3）——停止入口在输入区。 */
                  <div className="kb-gen-row">
                    <span className="kb-stage">
                      <span className="stage-label">
                        {!lastStep ? '正在等待模型响应…'
                          : lastStep.kind === 'tool'
                            ? (lastStep.ok
                              ? `正在${toolActionLabel(lastStep.name)}…`
                              : `执行 ${toolActionLabel(lastStep.name)} 失败，正在调整…`)
                            : '正在思考…'}
                      </span>
                      <span className="kb-sweep" />
                    </span>
                  </div>
                ))}

                {/* 生图（生成态 · v3.6.0）：占位框单独一档（它是"图位"，不是过程文本的一部分）。
                    与助手面同源（agent:step 的 image 跑动事件带 prompt/aspect）；停止钮在图上常显（C3）。 */}
                {pending && liveImagePending && (
                  <div className="mt-1">
                    <ImageCard pending={liveImagePending} onStop={abortActive} />
                  </div>
                )}

                {/* 流末尾收尾行 / 结课卡（2026-11-22 A 线，PLAN §3 / §6.4）。
                    2026-11-23 改：**「本段学完了？」卡不再常驻这里** —— 它由 ```wrapup 围栏驱动，
                    渲染在产生围栏的那条回复里（见上方 wrapupFence 块）。这里只留三个互斥状态：
                    · 本段已收尾 → 一行「本段已收尾 · 交接.md」（点开交接文档）
                    · 本课程已结课 → 「本课已结课」卡（结课报告 / 重新开课）—— 顶栏结课组退役后的落点
                    复习课 / 自由对话 / 课程助手没有这张卡。不用模态（铁律 25）；进场走 .kb-item-in。 */}
                {!tutorActive && activeSegment && activeId === activeSegmentSid && segmentStatus === 'ended' && !courseEnded && (
                  <div className="kb-item-in flex items-center gap-1.5 pt-0.5 text-[10.5px] text-[var(--text-muted)] select-none">
                    <Check size={11} className="shrink-0 text-[var(--success)]" />
                    <span className="shrink-0">本段已收尾 ·</span>
                    {activeSegment.handoffRel ? (
                      <button type="button" onClick={() => { const rel = activeSegment.handoffRel; if (rel) void openViewerFile(rel) }}
                        data-tip={activeSegment.handoffRel} aria-label={`打开 ${activeSegment.handoffRel}`}
                        className="min-w-0 truncate text-[var(--accent)] transition-colors hover:underline">交接.md</button>
                    ) : (
                      <span className="shrink-0 text-[var(--text-disabled)]">交接生成中…</span>
                    )}
                  </div>
                )}
                {courseEnded && activeWs && activeWs !== '__none__' && !tutorActive && (
                  <div className="kb-item-in flex items-center gap-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] px-2.5 py-2 select-none">
                    <div className="min-w-0 flex-1">
                      <div className="text-[11.5px] text-[var(--text-primary)]">本课已结课</div>
                      <div className="mt-0.5 text-[10.5px] leading-[1.5] text-[var(--text-muted)]">已归档 · 课程只读</div>
                    </div>
                    <div className="shrink-0 flex items-center gap-1.5">
                      <button type="button" onClick={() => setEndReportWs(activeWs)}
                        className="h-6 shrink-0 rounded-[5px] border border-[var(--border-color)] px-2.5 text-[10.5px] text-[var(--text-secondary)] transition-colors hover:border-[var(--text-muted)] hover:text-[var(--text-primary)]">结课报告</button>
                      <button type="button" onClick={() => void reopenCourse(activeWs)}
                        className="h-6 shrink-0 rounded-[5px] border border-[var(--border-color)] px-2.5 text-[10.5px] text-[var(--text-secondary)] transition-colors hover:border-[var(--text-muted)] hover:text-[var(--text-primary)]">重新开课</button>
                    </div>
                  </div>
                )}
                </div>
                {/* 右缘轮次导航（2026-11-21 重做）：收起态=一列短横，展开态=贴右缘的浮动轮次卡片。
                    刻度单位=用户提问（每一轮一条）；2 轮起才显示（1 轮没有导航价值）。
                    位置挂在中栏 `relative` 容器上 —— 右侧查看器通过 padding-right 让位，轨道自动跟着左移。 */}
                {turns.length >= 2 && (
                  <TurnRail turns={turns} active={activeAnchor} onJump={jumpToTurn} />
                )}
                {/* v3.2.0 条目6 规则3：不贴底时的「回到底部」浮标——圆 · 纯白底（暗色主题随 --bg-primary）·
                    无边框 · 柔和阴影 · 细线 ↓。进场走 .kb-pop（已被统一 reduced-motion 兜底覆盖）；
                    退场不排队动画：滚底后立刻消失才不挡视线。底部 48px 留白见 scrollRef 上的注释。 */}
                {jumpBottom && (
                  <button type="button" onClick={jumpToBottom} data-tip="回到底部" aria-label="回到底部"
                    className="kb-pop absolute right-3 bottom-3 z-20 w-9 h-9 rounded-full flex items-center justify-center bg-[var(--bg-primary)] text-[var(--text-secondary)] shadow-lg hover:text-[var(--text-primary)] transition-colors">
                    <ArrowDown size={16} strokeWidth={1.75} />
                  </button>
                )}
              </div>

              {/* v3.2.0 第 20 项 · 安静入口：节流窗口内不再自动弹卡片，只留一行可点开的提示
                  （拍板口径：不打断心流但不错过 —— 点一下即展开完整卡片） */}
              {profQuiet && (
                <div className="shrink-0 w-full max-w-[820px] mx-auto px-3 pb-1 pt-1.5">
                  <button type="button" onClick={() => setProfExpanded(true)}
                    data-tip={profThrottle.note || `本会话再过 ${PROFILE_THROTTLE_ROUNDS} 轮后恢复提示`} aria-label={profThrottle.note || `本会话再过 ${PROFILE_THROTTLE_ROUNDS} 轮后恢复提示`}
                    className="kb-pop flex items-center gap-1.5 px-2 py-1 rounded-md border border-[var(--border-color)] text-[11px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-secondary)] transition-colors">
                    <User size={11} className="shrink-0" />
                    <span>{profileSuggestion?.mode === 'entries' ? `${profileSuggestion.entries.length} 条画像更新待确认` : '1 条画像更新待确认'}</span>
                  </button>
                </div>
              )}
              {/* P8（3-33 Plan B）+ v3.2.0 第 20 项：AI 画像更新建议 —— 逐条勾选 / 行内可改 / 选写入层。
                  容器与输入框同为 `max-w-[820px] mx-auto px-3`（原是 `mx-2`，右边界对不齐）→ 左边界逐像素对齐。 */}
              {profShow && profileSuggestion && (
                <div className="shrink-0 w-full max-w-[820px] mx-auto px-3 pb-1.5 pt-1.5">
                  <div className="kb-pop rounded-lg border border-[var(--accent)]/40 bg-[var(--accent)]/8 px-3 py-2">
                    <div className="flex items-center gap-2">
                      <User size={12} className="shrink-0 text-[var(--accent)]" />
                      <span className="text-[12px] text-[var(--text-primary)]">
                        AI 提议更新学习者画像 · {profileSuggestion.mode === 'entries' ? `${profRows.length} 处变化` : '整篇全文（旧格式）'}
                      </span>
                      {profileSuggestion.mode === 'entries' ? (
                        <>
                          <span className="ml-auto shrink-0 text-[10.5px] text-[var(--text-muted)]">写入到</span>
                          {profLayers.filter((l) => l.enabled).map((l) => (
                            <button key={l.id} type="button" onClick={() => setProfLayer(l.id)} data-tip={l.title} aria-label={l.title}
                              className={`shrink-0 px-1.5 py-0.5 rounded-md border text-[11px] transition-colors ${profLayer === l.id ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]' : 'border-[var(--border-color)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'}`}>{l.label}</button>
                          ))}
                        </>
                      ) : (
                        <span className="ml-auto shrink-0 text-[10.5px] text-[var(--text-muted)]">写入到 本主题</span>
                      )}
                    </div>
                    {profileSuggestion.mode === 'entries' ? (
                      <>
                        {/* 上层只做追加 —— 非 add 条目在此层级置灰，并就地说明原因（铁律 12：说明只收不删） */}
                        {profLayer !== 'session' && (
                          <div className="mt-1 text-[10.5px] text-[var(--text-muted)]">上层画像只做追加 —— 「修改 / 删除」类条目在此层级不可用（确要改上层，去编辑器的对应 PROFILE.md，或走工作区选择页的「学习者画像」入口）。</div>
                        )}
                        <div className="mt-1.5 space-y-1">
                          {profRows.map((r, i) => {
                            const usable = layerAllows(profLayer, r.op)
                            return (
                              <div key={`${r.field}-${r.op}-${i}`} className="flex items-start gap-2">
                                <button type="button" disabled={!usable}
                                  onClick={() => setProfRows((rows) => rows.map((x, j) => (j === i ? { ...x, checked: !x.checked } : x)))}
                                  data-tip={usable ? '勾选后写入' : '上层画像只做追加，不改写已有内容'} aria-label={usable ? '勾选后写入' : '上层画像只做追加，不改写已有内容'}
                                  className={`shrink-0 mt-[2px] w-3.5 h-3.5 rounded-[3px] border flex items-center justify-center transition-colors ${usable ? (r.checked ? 'bg-[var(--accent)] border-[var(--accent)] text-white' : 'border-[var(--border-color)] hover:border-[var(--accent)]') : 'border-[var(--border-color)] opacity-40 cursor-not-allowed'}`}>
                                  {r.checked && usable && <Check size={10} strokeWidth={3} />}
                                </button>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    <span className="shrink-0 px-1 rounded text-[10.5px] text-[var(--text-secondary)] bg-[var(--bg-hover)]">{r.field}</span>
                                    <span className={`shrink-0 px-1 rounded text-[10.5px] ${r.op === 'add' ? 'text-[var(--success)]' : r.op === 'update' ? 'text-[var(--warning)]' : 'text-[var(--danger)]'}`}>{r.op === 'add' ? '新增' : r.op === 'update' ? '修改' : '删除'}</span>
                                    {/* 行内可改：改过即以用户版本为准（AI 原文不直接落盘） */}
                                    <input value={r.text} disabled={!usable}
                                      onChange={(e) => setProfRows((rows) => rows.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))}
                                      className="min-w-0 flex-1 bg-transparent outline-none text-[11.5px] text-[var(--text-primary)] border-b border-transparent focus:border-[var(--accent)] disabled:opacity-50" />
                                  </div>
                                  {r.op === 'update' && r.from && (
                                    <div className="mt-0.5 text-[10.5px] text-[var(--text-muted)] line-through">原：{r.from}</div>
                                  )}
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="mt-1.5 text-[10.5px] text-[var(--text-muted)]">AI 给的是「整篇全文」形态的建议（旧格式）—— 只能写入本主题层，上层不允许被整篇覆盖。</div>
                        <div className="mt-1.5">
                          {/* 条目7 根因2：由 scrollIntoView 改为就地展开；「建议内容全文」这行文案收进 title（铁律 12：只收不删） */}
                          <button type="button" onClick={() => setProfPreviewOpen(v => !v)} aria-expanded={profPreviewOpen}
                            data-tip={profPreviewOpen ? '收起（建议内容全文）' : '预览（建议内容全文）'} aria-label={profPreviewOpen ? '收起（建议内容全文）' : '预览（建议内容全文）'}
                            className="shrink-0 px-1.5 py-0.5 rounded-md border border-[var(--border-color)] text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors">{profPreviewOpen ? '收起' : '预览'}</button>
                        </div>
                        {/* 折叠走既有 .kb-collapse（经 Collapsible 封装）——铁律 13 的面板开合令牌，不另造过渡。
                            外层 grid 容器常驻，故收起态零高度；子树在收起动画播完后才卸载（懒语义同文件树）。 */}
                        <Collapsible open={profPreviewOpen} className="mt-1.5">
                          {() => (
                            <div className="max-h-40 overflow-y-auto">
                              <pre className="whitespace-pre-wrap text-[11px] leading-relaxed text-[var(--text-secondary)] font-[var(--font-mono,var(--font-family))]">{profileSuggestion.text}</pre>
                            </div>
                          )}
                        </Collapsible>
                      </>
                    )}
                    <div className="flex items-center gap-2 mt-2">
                      <span className="text-[10.5px] text-[var(--text-muted)]">
                        {profileSuggestion.mode === 'entries' ? (profUsableCount > 0 ? `已选 ${profUsableCount} 条` : '未选任何条目') : '写入后下轮生效'}
                      </span>
                      <div className="ml-auto flex items-center gap-1.5">
                        <button type="button" onClick={() => muteProfileSuggestion('ignored')}
                          data-tip={`忽略本条建议：本会话再过 ${PROFILE_THROTTLE_ROUNDS} 轮、或 30 分钟后才恢复提示（窗口内可点输入区上方那行小字重新打开）`} aria-label={`忽略本条建议：本会话再过 ${PROFILE_THROTTLE_ROUNDS} 轮、或 30 分钟后才恢复提示（窗口内可点输入区上方那行小字重新打开）`}
                          className="shrink-0 px-1.5 py-0.5 rounded-md border border-[var(--border-color)] text-[11px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-secondary)] transition-colors">忽略</button>
                        <button type="button" onClick={() => { void applyProfileSuggestion() }}
                          disabled={profileSuggestion.mode === 'entries' && profUsableCount === 0}
                          className="shrink-0 px-2 py-0.5 rounded-md bg-[var(--accent)] text-white text-[11px] hover:opacity-90 disabled:opacity-40 transition-opacity">
                          {`写入${profLayers.find((l) => l.id === profLayer)?.label ?? ''}`}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
              <div
                ref={dockRef}
                className="shrink-0 w-full px-3 pb-2.5 pt-2 relative"
                style={{
                  // 空态（本轮还没有消息）：标题 + 输入卡（+ 卡下控件行）作为**一组**抬到整个中栏的垂直中线，
                  // 发出第一条后沉回底部。位移按 section 与 dock 的实测 rect 求差（推导见 dockShift 那一段：
                  // 居中的是整组、口径是整个中栏），不拍死像素 —— 拍死值在矮窗口会抬过头、在高窗口又不够。
                  transform: dockShift ? `translateY(${dockShift}px)` : 'none',
                  // 抽屉开合期间（trayAnimating）：空态整组居中要逐帧跟住 dock 高（34px 差），
                  // 520ms 曲线会把「高度变化 + 位移」拖成错位漂移，故这一段临时去掉过渡。
                  transition: emptyState && trayAnimating ? 'none' : 'transform 520ms cubic-bezier(.32,.72,0,1)',
                }}
              >
                {/* 卡上方 56px 渐隐：消息在卡后淡出，而不是被一条硬边切掉（对齐原型 dock::before） */}
                <div aria-hidden className="pointer-events-none absolute -top-14 inset-x-0 h-14 kb-dock-fade" />
                <div className="relative mx-auto w-full max-w-[820px]">
                {/* 空态标题 / 说明 / 入口：放在输入卡**上方**而不是滚动区里 —— 二者同属 dock，
                    才能被同一个 translateY（dockShift）一起抬到视野中部，保持「标题—输入卡」一条中轴；
                    发出第一条消息后 emptyState 转 false：本块卸载、dock 沉回底部，位移仍走同一条 520ms 曲线。
                    只做淡入（.kb-view-fade，纯 opacity），不新增过渡曲线。 */}
                {emptyState && (
                  <div className="mb-5 flex flex-col items-center gap-2.5 px-6 text-center kb-view-fade">
                    {/* 空态主标题：参考参考图的字号与字重（约 30–34px / 600），取 28px 以适配中栏常用宽度；
                        如需完全对齐参考图，可只改这一个 class（如 text-[32px]）。
                        文案最长 7 字，正常宽度单行居中；极窄中栏时允许折行（不加 whitespace-nowrap，
                        否则会横向溢出）。说明文字字号不动，只调标题这一层。 */}
                    {/* 空态主标题（2026-11-22）：改成一句与学习有关的名言，按段稳定取词；
                        「对话」模式同样走这套引言（2026-11-24，不再只显示状态名「对话」）；
                        「章末复习」保留状态名（它是模式而不是对话开场）；小字说明整段删除 ——
                        用户要的是标语，不是操作手册。 */}
                    <div className="max-w-[620px] text-balance text-[24px] font-semibold leading-snug text-[var(--text-primary)]">
                      {!tutorActive && courseReviewChapter ? '章末复习' : (
                        <>
                          {emptyQuote.text}
                          <span className="ml-2 align-middle text-[12px] font-normal text-[var(--text-muted)]">— {emptyQuote.source}</span>
                        </>
                      )}
                    </div>
                    {!tutorActive && !activeId && (
                      <button onClick={() => void courseOpenAssistant()} className="mt-1 rounded-md bg-[var(--accent)] px-3 py-1.5 text-[11.5px] text-white hover:opacity-90">打开课程助手</button>
                    )}
                    {/* 「对话」模式空态建议：只填输入框 / 切对应方式 / 打开资料面，绝不自动发送 */}
                    {tutorActive && (
                      <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5" data-wb="aiTutorSuggestions">
                        {([
                          { label: '拖题目照片给我', act: () => { setTutorMode('solve'); composerImages.openPicker() } },
                          { label: '打开资料让我讲', act: () => { setTutorMode('read'); openRail() } },
                          { label: '先问我几个问题', act: () => { setTutorMode('ask'); setTimeout(() => inputRef.current?.focus(), 0) } },
                        ]).map(c => (
                          <button key={c.label} type="button" onClick={() => { void tutorSuggest(c.act) }}
                            className="rounded-full border border-[var(--border-color)] bg-[var(--bg-primary)] px-2.5 py-1 text-[11.5px] text-[var(--text-secondary)] transition-[color,background-color,border-color,transform] hover:-translate-y-px hover:border-[var(--accent)]/50 hover:text-[var(--text-primary)] active:translate-y-0 motion-reduce:transform-none">
                            {c.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                {/* v3.1.2 条目7：会话准备态 —— 未开讲时输入区位置显示准备面板（素材 / 会话要求 / 首条消息）
                    与正常输入框同一块区域互斥切换；点「开始对话」才发首条消息。 */}
                {askVisible && askPending ? (
                <>
                {/* UI 优化条目12/13：未答 ```ask 块 → 输入区变形为提问卡（单题选择卡 / 整卷模式）；
                    「自由输入」随时切回打字（ask 标记忽略，输入框恢复） */}
                {(() => {
                  /* 提问卡 v2（WorkBuddy 式版式）：题干头行 + ‹k/n› 翻页 + ✕；序号横条选项（整卷点选/单题点选即发）；
                     「✎ 其他补充…」= 自定义回答输入；右下圆形 ↑ 发送（整卷=全部选完统一发送，单题=发送补充内容）。
                     定位边界：ask 只用于「下一步工作」类流程澄清 + 会话级画像诊断（§13.3）——全局/工作区画像仅在编辑区编辑 */
                  const exam = askPending.kind === 'exam'
                  const n = exam ? askPending.questions.length : 1
                  const page = Math.min(askPage, n - 1)
                  const curQ = exam ? askPending.questions[page].question : askPending.question
                  const curOpts = exam ? askPending.questions[page].options : askPending.options
                  const pickedCur = exam ? askPicks[page] : undefined
                  const pickedCount = exam ? Object.keys(askPicks).length : 0
                  /** 本题当前答的是「其他补充」：用独立标记，避免自定义文本恰好等于某选项时丢失补充行 */
                  const hasCustomAnswer = exam && pickedCur !== undefined && askCustomPicks[page] === true
                  const customDraft = askCustomDrafts[page] ?? ''
                  const customOpen = askCustomOpen[page] === true
                  /** 当前输入等于一道还没记录的答案 —— ↑ 要把它算进可提交数（B-44 根因 4） */
                  const draftFillsAnswer = exam && customOpen && !!customDraft.trim() && askPicks[page] === undefined
                  const submitCount = pickedCount + (draftFillsAnswer ? 1 : 0)
                  /** 别的题还开着补充编辑且草稿未确认：避免整卷 ↑ 跨页静默丢掉那段字（B-44 根因 4 的跨页版） */
                  const otherDraftPending = exam && Object.entries(askCustomOpen).some(([k, open]) => {
                    const p = Number(k)
                    if (!open || p === page) return false
                    const d = (askCustomDrafts[p] ?? '').trim()
                    return !!d && askPicks[p] !== d
                  })
                  const canSubmitExam = !exam || (submitCount >= n && !otherDraftPending)
                  const openCustom = () => {
                    setAskCustomOpen(p => ({ ...p, [page]: true }))
                    // 已记录的自定义答案回填；否则保留本题草稿（翻页回来可继续）
                    setAskCustomDrafts(p => ({ ...p, [page]: hasCustomAnswer ? (pickedCur ?? '') : (p[page] ?? '') }))
                  }
                  const cancelCustom = () => {
                    setAskCustomOpen(p => ({ ...p, [page]: false }))
                    setAskCustomDrafts(p => {
                      const next = { ...p }
                      if (hasCustomAnswer) next[page] = pickedCur ?? ''
                      else delete next[page]
                      return next
                    })
                  }
                  const submitCustom = () => {
                    if (pending) return
                    const v = customDraft.trim()
                    if (!v) return
                    if (!exam) {
                      setAskCustomDrafts(p => { const next = { ...p }; delete next[page]; return next })
                      setAskCustomOpen(p => ({ ...p, [page]: false }))
                      sendAskAnswer(v)
                      return
                    }
                    const prev = askPicks[page]
                    setAskPicks(p => ({ ...p, [page]: v }))
                    setAskCustomPicks(p => ({ ...p, [page]: true }))
                    setAskCustomDrafts(p => { const next = { ...p }; delete next[page]; return next })
                    setAskCustomOpen(p => ({ ...p, [page]: false }))
                    // 覆盖旧答案（选项或旧补充）给一次轻反馈；首次补充由 .kb-item-in 行出现即可
                    if (prev !== undefined && prev !== v) {
                      showToast({ type: 'info', message: n > 1 ? `第 ${page + 1} 题的回答已更新` : '回答已更新' })
                    }
                  }
                  return (
                    <div className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-primary)] shadow-lg px-3.5 pt-3 pb-2.5">
                      {/* 头行（条目9 双态把手）：展开 = 题干 + ‹k/n› + 收起钮 + ✕；收起 = 细 chip（点击展开，✕ 仍可直接忽略） */}
                      {askCollapsed ? (
                        <div className="flex items-center gap-2 cursor-pointer select-none" onClick={() => setAskCollapsed(false)} data-tip="展开提问卡（Esc 再按 = 忽略）" aria-label="展开提问卡（Esc 再按 = 忽略）">
                          <ChevronDown size={13} className="shrink-0 text-[var(--text-muted)]" />
                          <span className="flex-1 min-w-0 truncate text-[12.5px] text-[var(--text-secondary)]">待回答：{curQ}</span>
                          {exam && <span className="shrink-0 text-[10.5px] text-[var(--text-muted)] tabular-nums">已答 {pickedCount}/{n}</span>}
                          <button onClick={e => { e.stopPropagation(); setAskDismissed(askPending.id) }} data-tip="关闭提问卡，自由打字回答" aria-label="关闭提问卡，自由打字回答"
                            className="p-0.5 rounded text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors shrink-0"><X size={13} /></button>
                        </div>
                      ) : (
                        <div className="flex items-start gap-2">
                          <div className="flex-1 min-w-0 text-[13px] leading-relaxed text-[var(--text-primary)]">{curQ}</div>
                          {n > 1 && (
                            <div className="flex items-center gap-0.5 shrink-0 text-[var(--text-muted)]">
                              <button onClick={() => setAskPage(p => Math.max(0, p - 1))} disabled={page === 0}
                                className="p-0.5 rounded hover:bg-[var(--bg-hover)] disabled:opacity-30 transition-colors"><ChevronLeft size={13} /></button>
                              <span className="text-[11px] tabular-nums px-0.5">{page + 1} / {n}</span>
                              <button onClick={() => setAskPage(p => Math.min(n - 1, p + 1))} disabled={page === n - 1}
                                className="p-0.5 rounded hover:bg-[var(--bg-hover)] disabled:opacity-30 transition-colors"><ChevronRight size={13} /></button>
                            </div>
                          )}
                          <button onClick={() => setAskCollapsed(true)} data-tip="收起提问卡（Esc 亦可），点选状态保留" aria-label="收起提问卡（Esc 亦可），点选状态保留"
                            className="p-0.5 rounded text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors shrink-0"><ChevronDown size={13} /></button>
                          <button onClick={() => setAskDismissed(askPending.id)} data-tip="关闭提问卡，自由打字回答" aria-label="关闭提问卡，自由打字回答"
                            className="p-0.5 rounded text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors shrink-0"><X size={13} /></button>
                        </div>
                      )}
                      {/* 选项 + 底部：收起动效走 .kb-collapse（grid-rows 折叠壳，条目9）；选项区 40vh 兜底内滚，整卷多题不再无限撑高 */}
                      <Collapsible open={!askCollapsed}>
                      {() => (<>
                      <div className="pt-2 max-h-[40vh] overflow-y-auto space-y-0.5">
                        {curOpts.map((o, oi) => {
                          // 补充答案有独立标记：它占了本题的「唯一高亮」，选项行不再高亮（B-44）
                          const picked = exam ? pickedCur === o && askCustomPicks[page] !== true : false
                          return (
                            <button key={o} disabled={pending}
                              onClick={() => {
                                if (!exam) { sendAskAnswer(o); return }
                                const prev = askPicks[page]
                                setAskPicks(p => ({ ...p, [page]: o }))
                                setAskCustomPicks(p => { const next = { ...p }; delete next[page]; return next })
                                // 选项是明确选择：收起补充编辑器（草稿保留，可再点「继续编辑补充」）
                                setAskCustomOpen(p => ({ ...p, [page]: false }))
                                // 选项覆盖掉一条补充答案时给轻反馈（补充行会消失）；首次点选 / 选项互切靠高亮移动即可
                                if (prev !== undefined && prev !== o && askCustomPicks[page] === true) {
                                  showToast({ type: 'info', message: n > 1 ? `第 ${page + 1} 题的回答已更新` : '回答已更新' })
                                }
                              }}
                              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg border text-left text-[12.5px] transition-colors disabled:opacity-40 ${
                                picked ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--text-primary)]' : 'border-transparent hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'}`}>
                              <span className={`w-5 h-5 rounded-full border flex items-center justify-center text-[10px] shrink-0 ${picked ? 'border-[var(--accent)] bg-[var(--accent)] text-white' : 'border-[var(--border-color)] text-[var(--text-muted)]'}`}>{oi + 1}</span>
                              <span className="flex-1 min-w-0">{o}</span>
                              {picked && <ArrowRight size={13} className="text-[var(--accent)] shrink-0" />}
                            </button>
                          )
                        })}
                        {/* 其他补充：自定义回答（整卷 = 当前题答案；单题 = Enter/↑ 直接发出） */}
                        {hasCustomAnswer && (
                          <div key={`custom-${page}-${pickedCur}`} data-wb="aiTeachAskCustomAnswer"
                            className="kb-item-in w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg border border-[var(--accent)] bg-[var(--accent)]/10 text-left text-[12.5px] text-[var(--text-primary)]">
                            <span className="w-5 h-5 rounded-full border border-[var(--accent)] bg-[var(--accent)] text-white flex items-center justify-center shrink-0"><PenLine size={11} /></span>
                            <span className="flex-1 min-w-0 break-words">{pickedCur}</span>
                            {customOpen ? (
                              <span className="shrink-0 text-[10px] text-[var(--accent)]">编辑中</span>
                            ) : (
                              <button onClick={openCustom} disabled={pending} data-tip="修改这条补充回答" aria-label="修改这条补充回答"
                                className="shrink-0 px-1.5 py-0.5 rounded text-[10.5px] text-[var(--accent)] hover:bg-[var(--accent)]/10 disabled:opacity-40 transition-colors">编辑</button>
                            )}
                            <ArrowRight size={13} className="text-[var(--accent)] shrink-0" />
                          </div>
                        )}
                        {customOpen && (
                          <div className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-[var(--accent)] bg-[var(--bg-primary)] focus-within:ring-2 focus-within:ring-[var(--accent)]/20">
                            <PenLine size={12} className="text-[var(--accent)] shrink-0" />
                            <input autoFocus value={customDraft} disabled={pending}
                              onChange={e => setAskCustomDrafts(p => ({ ...p, [page]: e.target.value }))}
                              onKeyDown={e => {
                                if (e.key === 'Escape') {
                                  // 中文输入法正在组合时，Esc 交给 IME 取消候选词；不让它顺手收起提问卡
                                  if (e.nativeEvent.isComposing) { e.stopPropagation(); return }
                                  e.preventDefault(); e.stopPropagation(); cancelCustom(); return
                                }
                                if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); submitCustom() }
                              }}
                              placeholder="补充你的回答…（Enter 确认）"
                              data-wb="aiTeachAskCustomInput"
                              className="kb-field-control flex-1 text-[12.5px] text-[var(--text-primary)] disabled:opacity-50" />
                            <button onClick={cancelCustom} disabled={pending} data-tip="取消补充（保留原答案）" aria-label="取消补充（保留原答案）"
                              className="shrink-0 text-[10px] text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-40">取消</button>
                            <span className="text-[10px] text-[var(--text-muted)] shrink-0">Enter 确认</span>
                          </div>
                        )}
                        {!customOpen && !hasCustomAnswer && (
                          <button onClick={openCustom} disabled={pending} data-wb="aiTeachAskCustomOpen"
                            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-[12.5px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] disabled:opacity-40 transition-colors">
                            <PenLine size={13} className="shrink-0" /> {customDraft.trim() ? '继续编辑补充…' : '其他补充…'}
                          </button>
                        )}
                      </div>
                      {/* 底部：进度 + 圆形 ↑ 发送 */}
                      <div className="mt-1.5 flex items-center">
                        {exam && (
                          <span className="text-[10.5px] text-[var(--text-muted)] mr-auto tabular-nums">
                            已答 {pickedCount}/{n}
                            {canSubmitExam
                              ? (draftFillsAnswer ? ' · 含当前补充，可提交' : ' · 可提交')
                              : otherDraftPending ? ' · 有未确认补充' : ' · ‹›翻页作答'}
                          </span>
                        )}
                        <button
                          onClick={() => {
                            if (!exam) { submitCustom(); return }
                            // 整卷 ↑ 先把当前输入记到本题，再统一发送（B-44 根因 4）
                            const draft = customOpen ? customDraft.trim() : ''
                            if (draft) {
                              setAskPicks(p => ({ ...p, [page]: draft }))
                              setAskCustomPicks(p => ({ ...p, [page]: true }))
                              setAskCustomDrafts(p => { const next = { ...p }; delete next[page]; return next })
                              setAskCustomOpen(p => ({ ...p, [page]: false }))
                              submitAskExam({ page, value: draft })
                              return
                            }
                            submitAskExam()
                          }}
                          disabled={pending || (exam ? !canSubmitExam : !(customOpen && customDraft.trim()))}
                          data-tip={exam
                            ? (otherDraftPending ? '还有未确认的补充：翻回该题按 Enter 或取消' : `统一发送全部回答（${submitCount}/${n}）`)
                            : '发送补充回答'} aria-label={exam
                            ? (otherDraftPending ? '还有未确认的补充：翻回该题按 Enter 或取消' : `统一发送全部回答（${submitCount}/${n}）`)
                            : '发送补充回答'}
                          className="ml-auto w-8 h-8 rounded-full bg-[var(--accent)] text-white flex items-center justify-center hover:opacity-90 active:scale-90 disabled:opacity-30 transition-[opacity,scale] motion-reduce:transform-none">
                          <ArrowUp size={15} />
                        </button>
                      </div>
                      </>)}
                      </Collapsible>
                    </div>
                  )
                })()}
                {composerFooter}
                </>
                ) : (
                  <div className={`relative px-3 pt-2.5 pb-2 ${shell.wrap}${shell.glow ? ' kb-input-glow' : ''}`}
                    onDragOver={composerImages.onDragOver}
                    onDragLeave={composerImages.onDragLeave}
                    onDrop={composerImages.onDrop}
                  >
                    <AiMascotAnchor />
                    {composerImages.dragging && (
                      <div data-wb="aiTeachComposerDropHint"
                        className="absolute inset-0 z-20 grid place-items-center rounded-[inherit] border-2 border-dashed border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_14%,rgba(10,14,20,.86))] text-[12px] text-[var(--text-primary)]">
                        松手添加图片
                      </div>
                    )}
                    <ComposerImageStrip images={composerImages.images} onRemove={composerImages.removeImage} disabled={pending} />
                    {imageBlocked && (
                      <div data-wb="aiTeachImageModelWarn"
                        className="mb-1.5 kb-item-in flex items-start gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px]"
                        style={{ borderColor: 'color-mix(in srgb, var(--warning) 35%, transparent)', background: 'var(--warning-bg)', color: 'var(--warning)' }}>
                        <Info size={12} className="mt-0.5 shrink-0" />
                        <span className="min-w-0">{IMAGE_MODEL_WARN}</span>
                      </div>
                    )}
                    {quotes.length > 0 && (
                      <div className="mb-1.5 kb-item-in">
                        {/* 引用胶囊（会话引用形式）：不展示全文只报条数，点开管理；× 一键全清 */}
                        <div className="flex items-center gap-1.5">
                          <button type="button" onClick={() => setQuotesOpen(o => !o)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[var(--border-color)] bg-[var(--bg-tertiary)] text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
                            data-tip="点击查看/管理引用片段" aria-label="点击查看/管理引用片段">
                            <Quote size={10} className="text-[var(--accent)]" />
                            <span>{quotes.length} 条对话引用</span>
                          </button>
                          <button type="button" onClick={() => { quotesRef.current = []; setQuotes([]); setQuotesOpen(false) }} data-tip="移除全部引用" aria-label="移除全部引用"
                            className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors">
                            <X size={11} />
                          </button>
                        </div>
                        <Collapsible open={quotesOpen} innerClassName="mt-1 space-y-1" className="">
                          {() => (<>
                            {quotes.map((q, i) => (
                              <div key={`${i}-${q.slice(0, 16)}`} className="flex items-start gap-1.5 px-2.5 py-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-secondary)]">
                                <Quote size={11} className="mt-[3px] shrink-0 text-[var(--accent)]" />
                                <span className="flex-1 min-w-0 text-[11px] leading-[1.5] text-[var(--text-secondary)] line-clamp-3">【引用 {i + 1}】{q}</span>
                                <button type="button" onClick={() => setQuotes(prev => { const next = prev.filter((_, j) => j !== i); quotesRef.current = next; return next })} data-tip="移除此引用" aria-label="移除此引用"
                                  className="shrink-0 p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors">
                                  <X size={11} />
                                </button>
                              </div>
                            ))}
                          </>)}
                        </Collapsible>
                      </div>
                    )}
                    {compressing && (
                      <div className="mb-1.5 flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[var(--bg-secondary)] text-[11px] text-[var(--text-secondary)] kb-pop">
                        <Loader2 size={12} className="animate-spin shrink-0 text-[var(--accent)]" />
                        {COMPRESSING_INLINE}
                      </div>
                    )}
                    {pickedSkill && (
                      <div className="mb-1.5 kb-item-in">
                        <span className="inline-flex items-center gap-1 max-w-full px-2 py-0.5 rounded-md bg-[var(--bg-selected)] border border-[var(--border-color)] text-[11px] text-[var(--text-secondary)]">
                          <Sparkles size={10} className="shrink-0 text-[var(--accent)]" />
                          <span className="truncate">Skill：{pickedSkill.title} · 本轮</span>
                          <button type="button" onClick={() => setPickedSkill(null)} data-tip="移除该 Skill" aria-label="移除该 Skill"
                            className="shrink-0 text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"><X size={10} /></button>
                        </span>
                      </div>
                    )}
                    {!tutorActive && activeSegment && activeId === activeSegmentSid && prevHandoff && prevHandoffSid === activeSegmentSid && (
                      <Collapsible open={segmentHandoffVisible} innerClassName="" className="shrink-0">
                        {() => (
                          <div className="mb-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] overflow-hidden kb-view-in">
                            <button type="button" onClick={() => setHandoffOpen(v => !v)}
                              className="w-full flex items-center gap-1.5 px-2.5 py-1.5 text-[11.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] transition-colors">
                              <ChevronDown size={12} className={`kb-chevron ${handoffOpen ? '' : '-rotate-90'}`} />
                              上一段交接（同章）
                            </button>
                            <Collapsible open={handoffOpen} innerClassName="">
                              {() => (
                                <div className="px-2.5 pb-2 text-[11.5px] leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap max-h-[160px] overflow-y-auto">{prevHandoff.replace(/^#[^\n]*\n?/, '')}</div>
                              )}
                            </Collapsible>
                          </div>
                        )}
                      </Collapsible>
                    )}
                    {tutorActive && (readingCtx || viewerActiveRel) && tutorMaterialName && (
                      /* 「对话」模式当前资料 chip：方式五档已搬进卡下抽屉（2026-11-24），这里只剩资料绑定；
                         没有资料时整行不渲染 —— 不留空行、不占高度。 */
                      <div className="mb-1.5 flex min-w-0 items-center gap-2 select-none">
                        <span className="inline-flex min-w-0 shrink items-center gap-1 rounded-full border border-[var(--border-color)] bg-[var(--bg-secondary)] py-0.5 pl-2 pr-1 text-[10.5px] text-[var(--text-secondary)]" data-wb="aiTutorMaterialChip">
                          <FileText size={10} className="shrink-0 text-[var(--accent)]" />
                          <button type="button" onClick={openRail} data-tip="打开右侧栏" aria-label="打开右侧栏"
                            className="min-w-0 max-w-[180px] truncate text-left transition-colors hover:text-[var(--text-primary)]">
                            {tutorMaterialName}{tutorMaterialMeta ? ` · ${tutorMaterialMeta}` : ''}
                          </button>
                          {readingCtx && (
                            <button type="button" onClick={() => publishReadingContext(null)} data-tip="移除当前资料" aria-label="移除当前资料"
                              className="shrink-0 rounded p-0.5 text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]">
                              <X size={9} />
                            </button>
                          )}
                        </span>
                      </div>
                    )}
                    <div className="relative">
                      {slashOpen && (
                        <SlashCommandMenu items={slashItems} activeIndex={slashActive} onHover={setSlashActive} onPick={pickSlash} />
                      )}
                      <textarea ref={inputRef} spellCheck={false} value={input} onChange={e => { setInput(e.target.value); setSlashActive(0) }}
                        onPaste={composerImages.onPaste}
                        onKeyDown={e => { onSlashKeys(e); if (!e.defaultPrevented && e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void doSend() } }}
                        disabled={courseReadonly}
                        rows={2} placeholder={courseReadonly ? '本段已收尾（只读）· 要补充请开新段' : tutorActive ? '把题目、材料，或者卡住的地方贴进来…（Enter 发送）' : quotes.length > 0 ? '针对引用内容提问…（Enter 发送）' : '粘贴资料或输入指令…（Enter 发送，/ 唤起指令）'}
                        className="w-full appearance-none px-0.5 py-[6px] text-[15px] leading-[1.6] resize-none outline-none bg-transparent! border-0! rounded-none! disabled:opacity-60" />
                    </div>
                    {composerFooter}
                  </div>
                )}
                {/* 卡下控件抽屉（2026-11-20 对齐原型 subdock；2026-11-22 二次拍板 = **整条收起**）：
                    几何：卡下 2px 间距 + 8px 抓手条 + 34px 抽屉 → 展开 44px / 收起 10px（释放 34px）。
                    收起机制复用 `.kb-collapse`（`grid-template-rows` 1fr ↔ 0fr，--dur-std 220ms）+ 内层
                    `overflow:hidden`；托盘条自己 200ms 淡出，避免圆角被直角裁切时「像切了一刀」。
                    抓手在折叠容器**外面**：两态位置完全一致，不跟着开合位移。
                    ★ 两枚 pill「画像 / 要求」和「思考 / 引用 / 模型」一起收起（收起后要展开才能用）——
                      不再是「只折右半段」。pill 仍是唯一文件入口，靠抓手 + data-tip 找回。 */}
                {!askVisible && (
                  <div className="relative z-0 mt-0.5 pt-2">
                    <button
                      ref={trayHandleRef}
                      type="button"
                      onClick={toggleTray}
                      aria-expanded={trayOpen}
                      aria-controls="aiTeachComposerTray"
                      data-tip={trayOpen ? '收起控件条' : '展开控件条'}
                      aria-label={trayOpen ? '收起控件条' : '展开控件条'}
                      className="kb-tray-handle"
                    >
                      <span className="kb-tray-grip" aria-hidden />
                    </button>
                    <div
                      ref={trayBodyRef}
                      id="aiTeachComposerTray"
                      className={`kb-collapse${trayOpen ? ' open' : ''}`}
                    >
                      <div>
                        <div
                          className={`kb-tray-row w-full h-[34px] flex items-center gap-1.5 rounded-xl border border-[var(--border-color)] px-1.5 transition-opacity duration-[200ms] motion-reduce:transition-none ${trayOpen ? 'opacity-100' : 'opacity-0'}`}
                          style={{ background: 'color-mix(in srgb, var(--bg-secondary) 72%, var(--bg-primary))' }}
                        >
                          {!tutorActive && (
                            <>
                              {docPills}
                              <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-[var(--border-color)]" />
                            </>
                          )}
                          {/* 「方式」五档（2026-11-24 从输入卡上方搬进抽屉）：与「思考 / 引用」同一条 34px 行；
                              按钮高度 / 圆角 / 字号沿用抽屉 pill 口径。窄宽态整组横向滚动，不换行、不藏入口。
                              auto 只在渲染层存在，发送前由 resolveTutorMode 解析（方案 §2.2 / §3.1）。 */}
                          {tutorActive && (
                            <>
                              <div className="flex min-w-0 items-center gap-1.5 select-none" data-wb="aiTutorModeRow">
                                <span className="shrink-0 pl-0.5 text-[10.5px] text-[var(--text-muted)]">方式</span>
                                <div className="flex min-w-0 items-center gap-1 overflow-x-auto kb-hide-scrollbar" role="group" aria-label="本轮方式">
                                  {(['auto', 'chat', 'read', 'solve', 'ask'] as TutorUiMode[]).map(m => (
                                    <button key={m} type="button" aria-pressed={tutorMode === m} onClick={() => setTutorMode(m)}
                                      data-tip={TUTOR_MODE_TIPS[m]} aria-label={TUTOR_MODE_LABELS[m]}
                                      className={`shrink-0 h-[24px] px-2 rounded-full text-[11px] transition-colors ${tutorMode === m
                                        ? 'bg-[var(--bg-primary)] text-[var(--accent)] shadow-sm'
                                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'}`}>
                                      {TUTOR_MODE_LABELS[m]}
                                    </button>
                                  ))}
                                </div>
                              </div>
                              <span aria-hidden className="kb-tray-divider mx-1 h-4 w-px shrink-0 bg-[var(--border-color)]" />
                            </>
                          )}
                          {/* 段已收尾 / 课程已结课：只压暗并禁点右侧控制（pill 不压暗、仍可点，打开右栏笔记页签）；
                              抽屉本身**不自动收起**、抓手不禁用 —— 收尾态最可能想回看画像 / 要求。 */}
                          <div className={`flex min-w-0 items-center gap-1.5 ${tutorActive ? 'shrink-0' : 'flex-1'} ${courseReadonly || courseEnded ? 'opacity-45 pointer-events-none select-none' : ''}`}>
                            {/* 宽态：标签 + 四档（窄态整组由容器查询隐藏，换下面那枚「脑图标 + 当前档」）
                                2026-11-23 工具条图标化：抽屉可用宽 < 380px 时不藏入口，只把文字收成图标。 */}
                            <span className="kb-tray-effort-seg flex min-w-0 items-center gap-1.5">
                              <span className="shrink-0 pl-0.5 text-[10.5px] text-[var(--text-muted)]">思考</span>
                              {(['off', 'low', 'medium', 'high'] as Effort[]).map((e) => (
                                <button key={e} type="button" disabled={!modelCapable} onClick={() => pickEffort(e)}
                                  aria-pressed={convoEffort === e}
                                  className={`h-[24px] px-2 rounded-full text-[11px] transition-colors disabled:opacity-35 ${convoEffort === e ? 'bg-[var(--bg-primary)] text-[var(--accent)] shadow-sm' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'}`}>
                                  {EFFORT_LABEL[e]}
                                </button>
                              ))}
                            </span>
                            {/* 窄态：一枚「脑 + 当前档」，点开气泡选四档（fixed 锚定，不被输入卡 overflow 裁） */}
                            <button ref={effortMenuTriggerRef} type="button" disabled={!modelCapable}
                              onClick={effortMenu.toggle}
                              aria-expanded={effortMenu.open}
                              aria-label={`思考强度：${EFFORT_LABEL[convoEffort]}`}
                              data-tip={`思考强度：${EFFORT_LABEL[convoEffort]}（点击切换）`}
                              className="kb-tray-effort-compact h-[24px] items-center gap-1 rounded-full px-2 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors disabled:opacity-35">
                              <Brain size={12} aria-hidden />
                              <span className="text-[var(--accent)]">{EFFORT_LABEL[convoEffort]}</span>
                              <ChevronRight size={10} className="-rotate-90 shrink-0" aria-hidden />
                            </button>
                            <span aria-hidden className="kb-tray-divider mx-1 h-4 w-px shrink-0 bg-[var(--border-color)]" />
                            <button type="button" disabled={quotes.length === 0} onClick={() => setQuotesOpen(v => !v)}
                              aria-pressed={quotesOpen && quotes.length > 0}
                              aria-label={quotes.length ? `查看本轮引用（${quotes.length} 条）` : '本轮还没有引用'}
                              data-tip={quotes.length ? '查看/管理本轮引用' : '本轮还没有引用'}
                              className="kb-tray-opt inline-flex h-[24px] items-center px-2 rounded-full text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-35 transition-colors">
                              <span className="kb-tray-quote-text">{quotes.length > 0 ? `引用 ${quotes.length}` : '引用'}</span>
                              <span className="kb-tray-quote-icon items-center gap-1">
                                <Quote size={12} aria-hidden />
                                {quotes.length > 0 && <span className="text-[10px] tabular-nums text-[var(--accent)]">{quotes.length}</span>}
                              </span>
                            </button>
                            <span className="flex-1" />
                          </div>
                        </div>
                      </div>
                    </div>
                    {/* 窄态思考气泡（fixed；随锚点自动翻面，点外部 / Esc 关闭） */}
                    {effortMenu.open && effortMenu.pos && (
                      <div ref={effortMenuRef} data-wb="aiTeachEffortMenu"
                        style={{ left: effortMenu.pos.left, top: effortMenu.pos.top, transformOrigin: effortMenu.pos.transformOrigin }}
                        className="kb-pop fixed z-40 w-[132px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-primary)] p-1 shadow-xl select-none"
                        role="dialog" aria-label="思考强度">
                        {(['off', 'low', 'medium', 'high'] as Effort[]).map((e) => (
                          <button key={e} type="button" onClick={() => { pickEffort(e); effortMenu.close() }}
                            aria-pressed={convoEffort === e}
                            className={`w-full flex items-center justify-between rounded-lg px-2 py-[6px] text-left text-[12px] transition-colors hover:bg-[var(--bg-hover)] ${convoEffort === e ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]'}`}>
                            <span>{EFFORT_LABEL[e]}</span>
                            {convoEffort === e && <Check size={12} className="shrink-0 text-[var(--accent)]" aria-hidden />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                {heroMode && (
                  <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5 kb-view-fade">
                    {HERO_CHIPS.map((c) => (
                      <button key={c.label} type="button"
                        onClick={() => {
                          setInput(c.prompt)
                          // 预填后把光标放到末尾（下一次击键即续写），并保持焦点在输入框
                          requestAnimationFrame(() => {
                            const el = inputRef.current
                            if (!el) return
                            el.focus()
                            const n = el.value.length
                            el.setSelectionRange(n, n)
                          })
                        }}
                        className="rounded-full border border-[var(--border-color)] bg-[var(--bg-primary)] px-2.5 py-1 text-[11.5px] text-[var(--text-secondary)] hover:border-[var(--accent)]/50 hover:text-[var(--text-primary)] hover:-translate-y-px active:translate-y-0 transition-[color,background-color,border-color,transform] motion-reduce:transform-none">
                        {c.label}
                      </button>
                    ))}
                  </div>
                )}
                </div>
              </div>
            </>
          )}
        </section>

      </div>

      {/* 右侧查看器（P4）：网页 / 笔记 / 书架 / 旁问 / 文件 —— 取代原右栏（进度 / 素材 / 支线）与工件栏。
          素材 → 左栏「文件 / 素材」分段；文件与 AI 产物统一在查看器开页签。
          ★ 挂在**模块根节点**而不是中栏行容器里：行容器在顶栏下面，面板上沿就会比顶栏低一截，
            看起来像被顶栏压住（2026-11-22 用户反馈）。挂到根节点后 `absolute inset-y-0` 从模块顶端起算，
            刚好盖住那条面包屑顶栏；中栏仍用 `padding-right` 双向让位，左侧面包屑不受影响。 */}
      <RightViewer
        open={srcVisible}
        onClose={() => toggleSide('right')}
        onWidthChange={setViewerW}
        reserve={viewerReserve}
        rootId={vaultRootId}
        sessionId={activeId ?? ''}
        sessionTitle={activeTitle}
        persistScope={tutorActive ? `tutor:${activeId || 'empty'}` : undefined}
        hideNoteList={tutorActive}
        workspaceId={activeWs && activeWs !== '__none__' ? activeWs : ''}
        request={viewerReq}
        onOpenInEditor={(rel) => window.dispatchEvent(new CustomEvent('kb-open-note', { detail: { relPath: rel, from: 'aiTeaching' } }))}
        onOpenKnowledgeFile={(rel) => { void openViewerFile(rel) }}
        onOpenFullscreen={(rel) => window.dispatchEvent(new CustomEvent('kb-open-book', { detail: { relPath: rel, from: 'aiTeaching' } }))}
        onQuote={quoteFromLane}
        onFloat={floatFromCenter}
        onTalkPage={talkViewerPage}
        onActivePathChange={setViewerActiveRel}
        anchorMessageId={lastAssistantId}
        onTabChange={setViewerTab}
      />
      </>
      ) : (
      /* P5：工作区选择页（3.26 改版：左课程清单 + 右预览 = 方案 E；单击选中、双击 / 按钮 / Enter 进入） */
      <div className="kb-view-in flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full max-w-[1040px] flex-col px-6 pt-7 pb-4">
          {/* 页头 */}
          <div className="shrink-0">
            <div className="flex items-center gap-2 text-[var(--text-muted)]">
              <Sparkles size={16} className="text-[var(--accent)]" />
              <span className="text-[12px] tracking-wide">AI 教学</span>
            </div>
            <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h1 className="text-[22px] font-semibold text-[var(--text-primary)]">选择工作区</h1>
              <span className="text-[11px] text-[var(--text-muted)]">{wsList.length} 个工作区</span>
              <p className="text-[11.5px] text-[var(--text-muted)]">一门课 / 一个主题一个工作区；对话、产物、画像与要求都跟着它走。</p>
            </div>
            {wsResume && (
              <button onClick={() => enterWs(wsResume.id)}
                className="mt-3 flex items-center gap-1.5 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent)]/10 px-2.5 py-1 text-[12px] text-[var(--accent)] transition-colors hover:bg-[var(--accent)]/20">
                <ArrowLeft size={12} className="rotate-180" />
                <span className="opacity-80">继续上次工作区</span>
                <b className="font-medium">「{wsResume.name}」</b>
              </button>
            )}
            <div className="mt-3 flex items-center gap-2">
              <div className="relative flex-1">
                <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                <input value={wsSearch} onChange={e => setWsSearch(e.target.value)} placeholder="搜索工作区（名称 / 目录）…"
                  onKeyDown={e => {
                    if (e.key === 'Escape') {
                      e.stopPropagation()
                      if (wsSearch) setWsSearch('')
                      else (e.target as HTMLInputElement).blur()
                      return
                    }
                    if (e.key === 'Enter' && selWsId && !e.nativeEvent.isComposing) { e.preventDefault(); enterWs(selWsId) }
                  }}
                  className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] py-1.5 pl-8 pr-8 text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]" />
                {wsSearch && (
                  <button onClick={() => setWsSearch('')} data-tip="清空搜索" aria-label="清空搜索"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"><X size={11} /></button>
                )}
              </div>
              <button onClick={() => void enterTutor()} data-tip="不建课，直接拿资料问" aria-label="对话：不建课，直接拿资料问" data-wb="aiTeachTutorEntry"
                className="flex shrink-0 items-center gap-1 rounded-lg border border-[var(--border-color)] px-3 py-1.5 text-[12.5px] text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)]/50 hover:text-[var(--text-primary)]">
                <MessagesSquare size={12} /><span>对话</span>
              </button>
              <button onClick={openWsCreate}
                className="flex shrink-0 items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-[12.5px] text-white transition-opacity hover:opacity-90">
                <Plus size={12} /><span className="kb-l1">新建工作区</span>
              </button>
            </div>
            {wsSearch.trim() && (
              <div className="mt-2 flex items-center gap-1 text-[10.5px] text-[var(--text-muted)]">
                <Search size={10} />匹配 {wsFiltered.length} 个 · 「{wsSearch.trim()}」
              </div>
            )}
          </div>

          {/* 主从分栏：左列 absolute 填充行高 → 两块永远等高；页面本身不滚，只滚列表 / 预览内部 */}
          <div className="mt-4 grid min-h-[320px] max-h-[480px] flex-1 grid-cols-[260px_minmax(0,1fr)] gap-3 xl:grid-cols-[300px_minmax(0,1fr)]">
            {/* 左：课程清单 */}
            <div className="relative min-w-0">
              <div className="absolute inset-0 flex flex-col overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]">
                <div ref={wsListRef} role="listbox" aria-label="工作区列表" tabIndex={0} onKeyDown={onWsListKey}
                  className="kb-thin-scroll flex-1 min-h-0 overflow-y-auto p-1.5 outline-none">
                  {wsFiltered.length === 0 ? (
                    <div className="px-2 py-6 text-center text-[11.5px] text-[var(--text-muted)]">
                      {wsList.length === 0
                        ? <>还没有工作区<span className="mt-1 block text-[10.5px]">从下方新建一个开始</span></>
                        : <>没有匹配「{wsSearch.trim()}」的工作区
                            <button onClick={() => setWsSearch('')} className="mt-1.5 block w-full rounded-md py-1 text-[10.5px] text-[var(--accent)] transition-colors hover:bg-[var(--bg-hover)]">清空搜索</button></>}
                    </div>
                  ) : (
                    <>
                      {wsActiveRows.map(wsRow)}
                      {wsDoneRows.length > 0 && (
                        <button onClick={() => setDoneOpen(v => !v)}
                          className="mt-1 flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left text-[11px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-secondary)]">
                          <ChevronRight size={11} className={`kb-chevron ${doneOpen || wsSearch.trim() ? 'rotate-90' : ''}`} />
                          <span>已结课</span>
                          <span className="rounded-full bg-[var(--bg-hover)] px-1.5 text-[9.5px]">{wsDoneRows.length}</span>
                        </button>
                      )}
                      {(doneOpen || !!wsSearch.trim()) && wsDoneRows.map(wsRow)}
                    </>
                  )}
                </div>
                <div className="shrink-0 border-t border-[var(--border-color)] p-1.5">
                  {wsCreating ? (
                    <form onSubmit={e => { e.preventDefault(); void submitWsCreate() }} className="kb-item-in px-0.5 py-0.5">
                      <input autoFocus value={wsCreateName} maxLength={40}
                        onChange={e => { setWsCreateName(e.target.value); setWsCreateErr('') }}
                        placeholder="课程或主题名，如：数学冲刺"
                        className="w-full rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] px-2 py-1 text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]" />
                      {wsCreateErr && <div className="mt-1 text-[10.5px] text-red-400">{wsCreateErr}</div>}
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <button type="submit" disabled={wsCreateBusy}
                          className="rounded-md bg-[var(--accent)] px-2.5 py-1 text-[11px] text-white transition-opacity hover:opacity-90 disabled:opacity-50">创建并进入</button>
                        <button type="button" onClick={closeWsCreate}
                          className="rounded-md px-2 py-1 text-[11px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)]">取消</button>
                      </div>
                    </form>
                  ) : (
                    <button onClick={openWsCreate}
                      className="flex w-full items-center gap-1.5 rounded-lg border border-dashed border-[var(--border-color)] px-2.5 py-1.5 text-[11.5px] text-[var(--text-muted)] transition-colors hover:border-[var(--accent)]/60 hover:text-[var(--text-primary)]">
                      <Plus size={12} /><span>新建工作区</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* 右：选中课程预览 */}
            <div className="relative min-w-0 overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)]">
              {selWs ? (
                <div key={selWs.id} className="kb-view-in flex h-full min-h-0 flex-col">
                  <div className="kb-hide-scrollbar flex-1 min-h-0 overflow-y-auto p-3.5">
                    {/* 标题 + 目录路径 + 打开 */}
                    <div className="flex items-start gap-2.5">
                      <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${selWs.endedAt ? 'bg-[var(--success)]/12 text-[var(--success)]' : 'bg-[var(--accent)]/12 text-[var(--accent)]'}`}>
                        {selWs.endedAt ? <CircleCheck size={15} /> : <Folder size={15} />}
                      </span>
                      <div className="min-w-0 flex-1">
                        {wsRenaming ? (
                          <form onSubmit={e => { e.preventDefault(); void submitWsRename() }} className="kb-item-in">
                            <input autoFocus value={wsRenameName} maxLength={40}
                              onChange={e => { setWsRenameName(e.target.value); setWsRenameErr('') }}
                              className="w-full rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] px-2 py-1 text-[13px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]" />
                            {wsRenameErr && <div className="mt-1 text-[10.5px] text-red-400">{wsRenameErr}</div>}
                            <div className="mt-1.5 flex items-center gap-1.5">
                              <button type="submit" disabled={wsRenameBusy}
                                className="rounded-md bg-[var(--accent)] px-2.5 py-1 text-[11px] text-white transition-opacity hover:opacity-90 disabled:opacity-50">保存</button>
                              <button type="button" onClick={closeWsRename}
                                className="rounded-md px-2 py-1 text-[11px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)]">取消</button>
                            </div>
                          </form>
                        ) : (
                          <>
                            <div className="flex min-w-0 items-center gap-2">
                              <h2 className={`min-w-0 truncate text-[15px] font-semibold ${selWs.endedAt ? 'text-[var(--text-secondary)]' : 'text-[var(--text-primary)]'}`}>{selWs.name}</h2>
                              {selWs.endedAt ? (
                                <span className="shrink-0 text-[10.5px] text-[var(--text-muted)]">已结课 · {fmtWsDay(selWs.endedAt)}</span>
                              ) : selWs.id === lastWsId ? (
                                <span className="shrink-0 rounded-full bg-[var(--accent)]/15 px-1.5 py-0.5 text-[10px] text-[var(--accent)]">上次活跃</span>
                              ) : null}
                            </div>
                            <div className="mt-1 flex min-w-0 items-center gap-1.5">
                              <span className="truncate text-[10.5px] text-[var(--text-muted)]">{selWs.folderRel}</span>
                              <button onClick={() => void openWsFolder(selWs)} data-tip="在系统文件管理器中打开该工作区" aria-label="打开工作区文件夹"
                                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--border-color)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]">
                                <Folder size={10} />打开
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    </div>

                    {selWs.endedAt ? (
                      <>
                        <div className="mt-3.5 grid grid-cols-3 gap-2">
                          <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] px-2.5 py-2">
                            <div className="text-[13px] font-semibold text-[var(--text-primary)]">{selWs.course?.chapters ?? 0}<small className="ml-0.5 text-[10px] font-normal text-[var(--text-muted)]">章</small></div>
                            <div className="mt-0.5 text-[10px] text-[var(--text-muted)]">{selWs.course ? `${selWs.course.learned}/${selWs.course.total}` : '—'} 个知识点</div>
                          </div>
                          <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] px-2.5 py-2">
                            <div className="text-[13px] font-semibold text-[var(--text-primary)]">{selEndState?.deposit.count ?? 0}<small className="ml-0.5 text-[10px] font-normal text-[var(--text-muted)]">份</small></div>
                            <div className="mt-0.5 text-[10px] text-[var(--text-muted)]">已沉淀</div>
                          </div>
                          <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] px-2.5 py-2">
                            <div className="text-[13px] font-semibold text-[var(--text-primary)]">{selWs.sessionCount}</div>
                            <div className="mt-0.5 text-[10px] text-[var(--text-muted)]">对话</div>
                          </div>
                        </div>

                        {!!selEndState?.staging.length && (
                          <div className="mt-3 flex items-center gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] px-2.5 py-2 text-[11px] text-[var(--text-secondary)]">
                            <Inbox size={11} className="shrink-0 text-[var(--accent)]" />
                            <span className="min-w-0 flex-1 truncate">待整理 {selEndState.staging.length} 份</span>
                            <button onClick={() => startEndFlow(selWs.id, 3)} className="shrink-0 rounded-md px-2 py-0.5 text-[10.5px] text-[var(--accent)] transition-colors hover:bg-[var(--bg-hover)]">继续整理</button>
                          </div>
                        )}

                        <div className="mt-3.5">
                          <div className="flex items-center gap-2 text-[11px]">
                            <span className="text-[var(--text-secondary)]">结课报告</span>
                            <span className="flex-1" />
                            <button onClick={() => setEndReportWs(selWs.id)} className="text-[10.5px] text-[var(--accent)] transition-colors hover:underline">查看全文</button>
                          </div>
                          <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-[var(--text-muted)]">{selEndState?.report?.summary || '结课报告已生成。'}</p>
                        </div>

                        <div className="mt-3.5">
                          <div className="text-[11px] text-[var(--text-secondary)]">资料沉淀</div>
                          <div className="mt-1.5 space-y-1 text-[11px] text-[var(--text-muted)]">
                            <div className="flex items-center gap-1.5">
                              <CircleCheck size={11} className="shrink-0 text-[var(--success)]" />
                              <span className="min-w-0 flex-1 truncate">
                                <b className="font-medium text-[var(--text-secondary)]">{selEndState?.deposit.count ?? 0} 份</b>
                                {selEndState?.deposit.target ? ` → ${[selEndState.deposit.target.space, selEndState.deposit.target.notebook, selEndState.deposit.target.subfolder].filter(Boolean).join(' / ')}` : ' 未沉淀'}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <FileText size={11} className="shrink-0 text-[var(--text-muted)]" />
                              <span className="min-w-0 flex-1 truncate"><b className="font-medium text-[var(--text-secondary)]">{selEndState?.totals.kept ?? 0} 份</b> 留在课程内（题单与错题本）</span>
                            </div>
                          </div>
                        </div>

                        <div className="mt-3.5">
                          <div className="flex items-center gap-2 text-[11px]">
                            <Bot size={11} className="text-[var(--accent)]" />
                            <span className="text-[var(--text-secondary)]">课程助手</span>
                            <span className="flex-1" />
                            <button onClick={() => enterWs(selWs.id)} className="text-[10.5px] text-[var(--accent)] transition-colors hover:underline">继续对话</button>
                          </div>
                          <p className="mt-1 truncate text-[11px] text-[var(--text-muted)]">{selWs.recentSessions[0]?.title || '课程内容、复盘与二轮计划都可以继续问。'}</p>
                        </div>
                      </>
                    ) : (
                      <>
                        {/* 统计 */}
                        <div className="mt-3.5 grid grid-cols-3 gap-2">
                          <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] px-2.5 py-2">
                            <div className="text-[13px] font-semibold text-[var(--text-primary)]">{selWs.sessionCount}</div>
                            <div className="mt-0.5 text-[10px] text-[var(--text-muted)]">对话</div>
                          </div>
                          <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] px-2.5 py-2">
                            <div className="text-[13px] font-semibold text-[var(--text-primary)]">{selWs.docCount}</div>
                            <div className="mt-0.5 text-[10px] text-[var(--text-muted)]">产物</div>
                          </div>
                          <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] px-2.5 py-2">
                            <div className="text-[13px] font-semibold text-[var(--text-primary)]">{wsAgo(selWs.lastActive)}</div>
                            <div className="mt-0.5 text-[10px] text-[var(--text-muted)]">最近活跃</div>
                          </div>
                        </div>

                        {/* 课程进度 */}
                        <div className="mt-3.5">
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="text-[var(--text-secondary)]">课程进度</span>
                            <span className="truncate text-[var(--text-muted)]">
                              {!selWsProg ? '还没有课程大纲'
                                : selWsProg.total === 0 ? '还没有知识点'
                                : `${selWsProg.learned} / ${selWsProg.total} · ${selWsPct}%`}
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--bg-hover)]">
                            <div className="h-full origin-left rounded-full bg-[var(--accent)] transition-transform duration-300"
                              style={{ transform: `scaleX(${selWsPct / 100})` }} />
                          </div>
                          <div className="mt-1.5 flex items-center justify-between text-[10.5px] text-[var(--text-muted)]">
                            <span>{selWsProg?.chapters ?? 0} 章</span>
                            <span>复习讲义 <b className="text-[var(--text-secondary)]">{selWsProg?.reviewsDone ?? 0}/{selWsProg?.chapters ?? 0}</b></span>
                          </div>
                        </div>

                        {selWsProg?.ready && (
                          <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-[var(--accent)]/35 bg-[var(--accent)]/6 px-2.5 py-2">
                            <Check size={12} className="shrink-0 text-[var(--accent)]" />
                            <span className="min-w-0 flex-1 text-[11px] text-[var(--text-secondary)]">{selWsProg.learned}/{selWsProg.total} · {selWsProg.reviewsDone}/{selWsProg.chapters}</span>
                            <button onClick={() => startEndFlow(selWs.id)}
                              className="shrink-0 rounded-md bg-[var(--accent)] px-2.5 py-1 text-[11px] text-white transition-opacity hover:opacity-90">结课</button>
                          </div>
                        )}

                        {!!selEndState?.staging.length && (
                          <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] px-2.5 py-2 text-[11px] text-[var(--text-secondary)]">
                            <Inbox size={11} className="shrink-0 text-[var(--accent)]" />
                            <span className="min-w-0 flex-1 truncate">已收集 {selEndState.staging.length} 份到待整理</span>
                            <button onClick={() => startEndFlow(selWs.id, 3)} className="shrink-0 rounded-md px-2 py-0.5 text-[10.5px] text-[var(--accent)] transition-colors hover:bg-[var(--bg-hover)]">继续整理</button>
                          </div>
                        )}

                        {/* 最近对话（只读，不直接跳会话） */}
                        <div className="mt-3.5">
                          <div className="text-[11px] text-[var(--text-secondary)]">最近对话</div>
                          <div className="mt-1.5 space-y-1">
                            {selWs.recentSessions.length === 0 ? (
                              <div className="text-[11px] text-[var(--text-muted)]">还没有对话，进入后直接开第一段。</div>
                            ) : selWs.recentSessions.map(s => (
                              <div key={s.id} className="flex items-center gap-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-primary)] px-2 py-1.5">
                                <MessagesSquare size={11} className="shrink-0 text-[var(--text-muted)]" />
                                <span className="min-w-0 flex-1 truncate text-[11.5px] text-[var(--text-primary)]">{s.title || '未命名对话'}</span>
                                <span className="shrink-0 text-[10px] text-[var(--text-muted)]">{wsRecentTime(s.updatedAt)}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  {/* 操作条：永远贴面板底 */}
                  <div className="flex shrink-0 items-center gap-1 border-t border-[var(--border-color)] px-2.5 py-2">
                    <button onClick={() => enterWs(selWs.id)}
                      className="flex items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-[12px] text-white transition-opacity hover:opacity-90">
                      <ArrowRight size={12} />{selWs.endedAt ? '进入课程' : '进入工作区'}
                    </button>
                    {selWs.endedAt ? (
                      <>
                        <button onClick={() => setEndReportWs(selWs.id)} data-tip="查看结课报告" aria-label="查看结课报告"
                          className="flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]">
                          <ScrollText size={11} /><span className="kb-l1">结课报告</span>
                        </button>
                        <button onClick={() => startEndFlow(selWs.id, 3)} data-tip="整理待整理资料并沉淀到笔记区" aria-label="资料沉淀"
                          className="flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]">
                          <Inbox size={11} /><span className="kb-l1">资料沉淀</span>
                        </button>
                        <button onClick={() => void reopenCourse(selWs.id)} data-tip="重新开课（保留结课报告与进度）" aria-label="重新开课"
                          className="flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]">
                          <RotateCcw size={11} /><span className="kb-l1">重新开课</span>
                        </button>
                      </>
                    ) : (
                      <>
                        <button onClick={() => openWsRename(selWs)} data-tip="重命名工作区（产物文件夹同步改名）" aria-label="重命名工作区"
                          className="flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]">
                          <PenLine size={11} /><span className="kb-l1">改名</span>
                        </button>
                        <button onClick={() => { void openProfile('workspace', selWs.id) }} data-tip={`工作区画像 · ${selWs.folderRel}/PROFILE.md（本课程目标/进度，覆盖全局画像）`} aria-label="编辑工作区画像"
                          className="flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]">
                          <User size={11} /><span className="kb-l1">画像</span>
                        </button>
                        <button onClick={() => { void openWorkspaceConstraints(selWs.id) }} data-tip={`工作区要求 · ${selWs.folderRel}/CONSTRAINTS.md`} aria-label="编辑工作区要求"
                          className="flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]">
                          <ScrollText size={11} /><span className="kb-l1">要求</span>
                        </button>
                        {selWs.course && (
                          <button onClick={() => startEndFlow(selWs.id)} data-tip={selWsProg?.ready ? '结课' : '未全部完成也可以手动结课'} aria-label="结课"
                            className="flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]">
                            <CircleCheck size={11} /><span className="kb-l1">{selWsProg?.ready ? '结课…' : '提前结课…'}</span>
                          </button>
                        )}
                      </>
                    )}
                    <div className="flex-1" />
                    <button onClick={() => setWsConfirmDel(true)} data-tip="删除工作区（只解除归属，文件夹与对话保留）" aria-label="删除工作区"
                      className="flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-red-400">
                      <Trash2 size={11} /><span className="kb-l1">删除</span>
                    </button>
                  </div>

                  {/* 行内删除确认：覆盖整个预览面板，默认焦点在「取消」 */}
                  {wsConfirmDel && (
                    <div className="kb-view-fade absolute inset-0 z-10 flex items-center justify-center bg-[var(--bg-primary)]/93 p-4">
                      <div className="w-full max-w-[320px] text-center">
                        <div className="text-[13px] font-medium text-[var(--text-primary)]">删除工作区「{selWs.name}」？</div>
                        <div className="mt-2 text-[11.5px] leading-relaxed text-[var(--text-muted)]">只解除归属：{aiTeachRoot} 下的文件夹与其中 {selWs.sessionCount} 个对话都保留在原处，产物文件不删。</div>
                        <div className="mt-3 flex items-center justify-center gap-2">
                          <button autoFocus onClick={() => setWsConfirmDel(false)}
                            className="rounded-md px-3 py-1 text-[12px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]">取消</button>
                          <button onClick={() => void confirmDeleteWs()} disabled={wsDelBusy}
                            className="rounded-md bg-red-500 px-3 py-1 text-[12px] text-white transition-opacity hover:opacity-90 disabled:opacity-50">删除</button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
                  <Folder size={22} className="text-[var(--text-muted)]" />
                  <div className="text-[12.5px] text-[var(--text-secondary)]">
                    {wsList.length === 0 ? '还没有工作区' : wsFiltered.length === 0 ? '没有匹配的工作区' : '没有选中的工作区'}
                  </div>
                  <button onClick={openWsCreate}
                    className="mt-1 flex items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-[12px] text-white transition-opacity hover:opacity-90">
                    <Plus size={12} />新建工作区
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* 页尾：画像 / 全局要求（说明默认收起，悬停展开）+ 目录规则 */}
          <div className="mt-3 grid shrink-0 gap-2 lg:grid-cols-2">
            <div className="group flex items-start gap-2.5 rounded-xl border border-[var(--accent)]/35 bg-[var(--accent)]/6 px-3 py-2.5">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent)]/15 text-[var(--accent)]">
                <User size={12} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-primary)]">
                  学习者画像 · 三层
                  <Info size={11} className="shrink-0 text-[var(--text-disabled)]" />
                </div>
                <div className="grid grid-rows-[0fr] transition-[grid-template-rows] duration-300 group-hover:grid-rows-[1fr]">
                  <div className="overflow-hidden">
                    <div className="mt-1 text-[10.5px] leading-relaxed text-[var(--text-muted)]">
                      <b className="text-[var(--text-secondary)]">全局</b>（跨仓库，你是谁/会什么/偏好） · <b className="text-[var(--text-secondary)]">工作区</b>（本课程目标与进度） · <b className="text-[var(--text-secondary)]">本主题</b>（当前水平）——AI 每轮自动注入，冲突时以更细颗粒层为准。
                    </div>
                  </div>
                </div>
              </div>
              <button onClick={() => { void openProfile('global') }} data-tip={`全局学习者画像 · 编辑区打开 ${aiTeachRoot}/PROFILE.md（跨工作区共享）`} aria-label="编辑全局学习者画像"
                className="shrink-0 self-center rounded-lg border border-[var(--accent)]/45 px-2 py-1 text-[11px] text-[var(--accent)] transition-colors hover:bg-[var(--accent)]/12">
                全局画像
              </button>
            </div>
            <div className="group flex items-start gap-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-primary)] px-3 py-2.5">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--bg-hover)] text-[var(--text-secondary)]">
                <ScrollText size={12} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-primary)]">
                  全局要求 · 所有会话每轮遵循
                  <Info size={11} className="shrink-0 text-[var(--text-disabled)]" />
                </div>
                <div className="grid grid-rows-[0fr] transition-[grid-template-rows] duration-300 group-hover:grid-rows-[1fr]">
                  <div className="overflow-hidden">
                    <div className="mt-1 text-[10.5px] leading-relaxed text-[var(--text-muted)]">
                      写在 <code className="rounded bg-[var(--bg-hover)] px-1">{aiTeachRoot}/CONSTRAINTS.md</code> 的个人通用要求（语言/结构/风格），跨工作区共享；冲突时优先级：用户当下消息 &gt; 会话要求 &gt; 工作区要求 &gt; 全局要求。
                    </div>
                  </div>
                </div>
              </div>
              <button onClick={() => { void openGlobalConstraints() }} data-tip={`编辑全局要求 · 确保并打开 ${aiTeachRoot}/CONSTRAINTS.md（首次点击按骨架创建）`} aria-label="编辑全局要求"
                className="shrink-0 self-center rounded-lg border border-[var(--border-color)] px-2 py-1 text-[11px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]">
                编辑
              </button>
            </div>
          </div>
          <details className="mt-2 shrink-0 text-[10.5px] text-[var(--text-muted)]">
            <summary className="cursor-pointer select-none transition-colors hover:text-[var(--text-secondary)]">对话产物目录规则</summary>
            <div className="mt-1 leading-relaxed">
              产物落在 <code className="rounded bg-[var(--bg-hover)] px-1">{`${treeBase}/{MM-DD 会话标题}/`}</code>；「课程助手」固定为 <code className="rounded bg-[var(--bg-hover)] px-1">{`${treeBase}/{工作区}/课程助手/output/`}</code>。删除工作区只解除归属，文件夹与对话保留。
            </div>
          </details>
        </div>
      </div>
      )}
      {/* UI 优化条目8.1/8.2.2 + 条目5.2（A1）：素材表单与画像弹层上提根层（两视图通用）；画像升三层 */}
      {floatLane && activeId && (
        <div className="fixed right-6 bottom-6 z-50 w-[420px] max-w-[92vw] h-[560px] max-h-[80vh] rounded-xl border border-[var(--border-color)] bg-[var(--bg-primary)] shadow-2xl overflow-hidden kb-pop">
          <SideLanePanel
            key={floatLane.laneId}
            parentSessionId={activeId}
            parentTitle={activeTitle}
            anchorMessageId={floatLane.anchorMessageId}
            openLaneId={floatLane.laneId}
            hideTurns
            onClose={() => setFloatLane(null)}
            onDock={() => setFloatLane(null)}
            onQuote={quoteFromLane}
          />
        </div>
      )}
      {endReportWs && <CourseEndReportDrawer wsId={endReportWs} onClose={() => setEndReportWs(null)} />}
    </div>
  )
}
