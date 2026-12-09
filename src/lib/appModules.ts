import type { TabName } from '../types'

/**
 * 模块清单的**唯一真相源**。
 *
 * 为什么要有这个文件：模块清单原本被抄在 6 个地方，各自演化、已经飘了 ——
 *   · `App.tsx` 的 `MODULE_TABS`（命令面板）              —— 少了 aiTeaching
 *   · `App.tsx` 的启动回退候选 `all`                        —— 少了 desktop / aiTeaching，多了 recycle / help
 *   · `App.tsx` 的小窗 `switch-tab` 白名单                  —— 少了 desktop / editor / aiTeaching
 *   · `ActivityBar.tsx` 的 `ALL_MODULES`（右键显隐）        —— 只有 9 个 bar 模块
 *   · `settings.ts` 的 `activityBarOrder` 默认值（已随旧图标条退役删除）—— 曾混着 `export` / `recycle` 两个陈年 id
 *   · `desktop/tiles.tsx` 的 `DESK_MODULES`（磁贴入口）
 * 其中「启动回退候选里混进 recycle，而 recycle 又永远无法被隐藏」直接导致了
 * **把侧边栏模块全部隐藏后重启，应用自动打开回收站**（App.tsx 的兜底循环必然走到 recycle）。
 *
 * 这里只放 **id / 名称 / 成员资格**；图标和一句话说明属于组件层，不进 lib
 * （`tiles.tsx` 反向 import 组件会形成循环依赖，那条注释是对的，问题只是清单被抄了多份）。
 *
 * 图标仍然各组件自持：`ActivityBar` 的 BAR_ICONS、`tiles.tsx` 的 desc/icon、设置页的图标表。
 * 它们按 id 取，成员与顺序一律来自本文件。
 */

export interface AppModuleDef {
  id: TabName
  label: string
  /**
   * 活动栏图标位（整窗模块）：参与拖拽排序、右键「显示/隐藏模块」。
   *
   * 2026-09-29 对齐：本字段此前与真实图标条不符（4 处多标 + 1 处漏标）——原因是 v3.4.0
   * 三栏外壳把 knowledge / blog / schedule / toolbox 收进了**工作台内**（从左栏书签进，
   * 与「整窗模块」是两种入口类型），但标记没跟着改。现与 `RAIL_MODULE_IDS`（`ActivityBar`
   * 实际读的成员清单）逐项一致，契约有断言锁住。
   */
  bar: boolean
  /** 可钉成桌面磁贴 / 出现在桌面「添加控件」面板 */
  tile: boolean
  /** 出现在命令面板的「打开模块」 */
  palette: boolean
}

/**
 * ⚠️ 顺序即默认顺序，改动前先看消费者：
 *   · `PALETTE_MODULES`（命令面板按此顺序列出）
 *   · 活动栏图标条追加顺序（`ActivityBar` 的 RAIL_BUTTONS）
 * v3.4.0 工作台三栏外壳：`desktop`（磁贴壳）被三栏外壳整体替代、`user`（账户）并入设置，
 * 两者从清单删除；新增 `bookshelf` / `aiChat` / `graph` 三个「入口产生型」Tab。
 */
export const APP_MODULES = [
  // 2026-09-20 阶段四：editor 模块整体退役（能力已并入笔记区）
  // bar 标记（2026-09-29 对齐）：knowledge/blog/schedule/toolbox 是「工作台内」模块
  // （入口在左栏书签，不占图标条）；moments/aiTeaching/bookMarket/recycle 是
  // 「图标条上的整窗模块」。真源 = RAIL_MODULE_IDS，契约 C1d2 锁一致。
  // v3.67.0：plugins 仅保留 TabName 路由身份（旧深链 / 插件命令兜底），独立入口整体迁入设置窗口。
  { id: 'knowledge', label: '笔记', bar: false, tile: true, palette: true },
  { id: 'blog', label: '博客', bar: false, tile: true, palette: true },
  { id: 'schedule', label: '日程', bar: false, tile: true, palette: true },
  { id: 'moments', label: '动态', bar: true, tile: true, palette: true },
  // 2026-11-14 看板首页重做：AI 教学从「可拖拽的图标条模块」升为**顶部固定三枚**之一
  // （看板 / 工作台 / AI 教学），因此 bar:false —— 它不再参与 railOrder 排序与右键显隐。
  { id: 'aiTeaching', label: 'AI教学', bar: false, tile: true, palette: true },
  // v3.9.0 AI助手（仓库整理）：工作台内模块（左栏书签进，同笔记/日程形态）。
  // 入口形态 = bar:false / tile:true / palette:false（拍板：只靠书签 + 桌面磁贴进，不开命令面板）。
  { id: 'aiAssistant', label: 'AI助手', bar: false, tile: true, palette: false },
  { id: 'toolbox', label: '工具箱', bar: false, tile: true, palette: true },
  // v3.5.0 终端（docs/terminal-module-design.md）：工作台内模块（左栏书签进，同笔记/日程形态）
  { id: 'terminal', label: '终端', bar: false, tile: true, palette: true },
  // 记账：工作台内模块（左栏书签进，同笔记/日程形态）
  { id: 'accounting', label: '记账', bar: false, tile: true, palette: true },
  // v3.17.0 背单词：工作台内模块（左栏书签进），嵌入 qwerty-learner。
  // 本版入口由 `featureFlags.ts` 的 VOCAB_ENTRY_ENABLED 关闭（书签 / 磁贴 / 权限行在消费处过滤）；
  // 这里保留 tile/palette 标记，适配完成后置 true 自动恢复。
  { id: 'vocab', label: '背单词', bar: false, tile: true, palette: true },
  // v3.12.0 情报：工作台内模块（左栏书签进，同笔记/日程形态；docs/intel-module-plan.md §6.1）
  { id: 'intel', label: '情报', bar: false, tile: true, palette: true },
  // v3.67.0：插件市场迁入独立设置窗口。保留路由身份（旧深链 / plugins:open 兜底），
  // 但不再有独立入口（bar / tile / palette 全 false）；openTab('plugins') 在 App 层转设置市场。
  { id: 'plugins', label: '插件', bar: false, tile: false, palette: false },
  // 2026-09-22 书市（S4）：左栏独立整窗模块，与工具箱 / 插件平级（方案 §1.2 第 5 条、拍板 ⑤）。
  // 排在 bar 段末尾是有意的 —— 活动栏图标条（ActivityBar 的 RAIL_BUTTONS）按同一顺序追加，
  // 现有四项的位置一个不动。
  { id: 'bookMarket', label: '书市', bar: true, tile: true, palette: true },
  // v3.9.0 用量：图标条最左窄列整窗模块（用户拍板）——全 app AI token 用量 + 账户额度。
  { id: 'usage', label: '用量', bar: true, tile: true, palette: true },
  // 2026-09-27 看板：2026-11-14 起升为**应用顶层视图**（图标条最上面固定那枚），
  // 不再挂在书签里；仍不做磁贴、不进命令面板 —— tile / palette 保持 false。
  { id: 'dashboard', label: '看板', bar: false, tile: false, palette: false },
  // 回收站：**在图标条上**（RAIL_MODULE_IDS 成员），但刻意不做磁贴之外的其他入口
  // （「刻意去才会去的目的地」——不进命令面板的是「帮助」那类，回收站保留面板入口）
  { id: 'recycle', label: '回收站', bar: true, tile: true, palette: true },
  { id: 'help', label: '帮助', bar: false, tile: true, palette: true },
  // v3.4.0 新增「入口产生型」Tab：只能由工作台入口产生（书架=左栏书签、AI对话=⤢、图谱=知识库跳转），
  // 不进命令面板——关掉后想再开，从对应入口再点一次即可（幂等哲学）
  { id: 'bookshelf', label: '书架', bar: false, tile: false, palette: false },
  { id: 'aiChat', label: 'AI对话', bar: false, tile: false, palette: false },
  { id: 'graph', label: '知识图谱', bar: false, tile: false, palette: false },
  { id: 'releaseNotes', label: '更新说明', bar: false, tile: true, palette: false },
  { id: 'settings', label: '设置', bar: false, tile: true, palette: true },
  { id: 'devtools', label: '开发者工具', bar: false, tile: false, palette: false },
] as const satisfies readonly AppModuleDef[]

type CoveredId = (typeof APP_MODULES)[number]['id']
/**
 * 编译期兜底：`TabName` 加了新成员却忘了进 `APP_MODULES` 时，**这里会直接报错**
 * （错误信息会带上漏掉的 id），而不是等运行时表现成「某个清单里莫名少一项」。
 */
type _AllTabNamesCovered = Exclude<TabName, CoveredId> extends never
  ? true
  : ['APP_MODULES 遗漏了这些 TabName：', Exclude<TabName, CoveredId>]
export const __ALL_TAB_NAMES_COVERED: _AllTabNamesCovered = true

const byFlag = (k: 'bar' | 'tile' | 'palette'): TabName[] =>
  APP_MODULES.filter((m) => m[k]).map((m) => m.id)

/** 活动栏图标位模块（bar:true；顺序语义已死 —— 旧 activityBarOrder 键与旧八模块图标条随
 *  v3.4.0 三栏外壳退役，现只剩成员资格被契约脚本当 APP_MODULES 快照锚用） */
export const BAR_MODULE_IDS = byFlag('bar')
/** 可钉成桌面磁贴的模块 */
export const TILE_MODULE_IDS = byFlag('tile')
/** 命令面板「打开模块」的清单（带名称） */
export const PALETTE_MODULES: Array<{ id: TabName; label: string }> =
  APP_MODULES.filter((m) => m.palette).map((m) => ({ id: m.id, label: m.label }))

const KNOWN_IDS: string[] = APP_MODULES.map((m) => m.id)

export function isTabName(v: unknown): v is TabName {
  return typeof v === 'string' && KNOWN_IDS.includes(v)
}

export function labelOf(id: TabName): string {
  return APP_MODULES.find((m) => m.id === id)?.label ?? id
}

/** 陈年 id 归一：`immersive` 是 aiTeaching 的旧名（AI教学 P0 改名时留下一批存量数据） */
export function normalizeModuleId(id: string): string {
  return id === 'immersive' ? 'aiTeaching' : id
}

function parseIdList(raw: string | undefined, fallback: TabName[]): string[] {
  try {
    const v = JSON.parse(String(raw ?? ''))
    if (Array.isArray(v)) return v.map((x) => normalizeModuleId(String(x)))
  } catch { /* 坏数据当空处理，走 fallback */ }
  return fallback.slice()
}

/**
 * **图标条（最左窄列）**的成员与规范顺序。
 *
 * ⚠️ 这不是 `bar: true` 那几个：图标条只放「整窗独占」的入口，笔记 / 博客 / 日程 / 工具箱
 * 现在是左栏书签的形态、不在图标条上（`recycle` 反过来是 `bar: false` 却在条上）。
 * 顶部「看板 / 工作台 / AI 教学」三枚固定（看板与 AI 教学见 `RAIL_PINNED_IDS`，工作台由组件写死）
 * 与底部「设置」按钮不参与排序与显隐。
 *
 * 顺序与显隐走 settings 的 `railOrder` / `railHidden`（2026-09-26 起图标条是顺序/显隐的
 * 唯一承载 —— 旧 `activityBarOrder` / `activityBarHidden` 已随旧八模块图标条退役删除）。
 * `ActivityBar` 的图标表按 id 取，成员与顺序一律来自这里。
 */
export const RAIL_MODULE_IDS: TabName[] = ['recycle', 'moments', 'bookMarket', 'usage']

/**
 * 图标条顶部固定组（2026-11-14 看板首页重做）：看板 → 工作台 → AI 教学，与下面的
 * 功能面板用一条分隔线断开。工作台不是 TabName（它 = activeTab 为空 / 非整窗模块），
 * 由 `ActivityBar` 直接渲染；这里只列两枚真模块。
 */
export const RAIL_PINNED_IDS: readonly TabName[] = ['dashboard', 'aiTeaching']

/** 图标条归一化顺序（含被隐藏的项）—— 拖拽后写回 `railOrder` 用的就是它 */
export function railOrder(rawOrder?: string): TabName[] {
  const stored = parseIdList(rawOrder, [])
  const order = stored.filter((id) => RAIL_MODULE_IDS.includes(id as TabName)) as TabName[]
  for (const id of RAIL_MODULE_IDS) if (!order.includes(id)) order.push(id)
  return order
}

/** 图标条里真正显示出来的按钮，顺序同 railOrder */
export function railVisibleOrder(rawOrder?: string, rawHidden?: string): TabName[] {
  const hidden = parseIdList(rawHidden, [])
  return railOrder(rawOrder).filter((id) => !hidden.includes(id))
}

/** 图标条被隐藏的按钮 id（右键菜单勾选态用；与 railVisibleOrder 同一份解析口径） */
export function railHiddenIds(rawHidden?: string): string[] {
  return parseIdList(rawHidden, [])
}
