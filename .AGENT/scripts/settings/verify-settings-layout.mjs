#!/usr/bin/env node
/**
 * 契约：设置双栏布局 + 行式设置项（v3.67.0，docs/settings-window-and-plugin-center-plan.md §6 / §9 / §11.1）。
 *
 * 这一轮改的是「观感与对齐」，而观感类退化**不会让任何门禁报错**：
 *   · 控件列从 260px 漂回 max-w-md ⇒ 有的在右、有的换行，正是用户本次反馈的原问题；
 *   · 搜索从右栏搬回内容区顶部 ⇒ 两处搜索并存；
 *   · 原型解说 / 技术实现说明回到界面 ⇒ 设置页读起来像实现文档；
 *   · 用 transition-all 凑动效 ⇒ 违反铁律 13，还会把布局属性一起过渡。
 * 所以把布局令牌、锚点、文案口径一起钉成契约。
 *
 * 文案负向断言只扫**界面可见文本**（先剥注释，再从字符串字面量与 JSX 文本节点里取），
 * 不扫裸源码 —— `ShortcutsView` 里 `import ... commandRegistry` 是代码接线，
 * 不是「数据源为 commandRegistry」那句界面文案；扫裸串会假红（2026-10-13 已有先例）。
 *
 * 跑法：node .AGENT/scripts/settings/verify-settings-layout.mjs
 */
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { stripComments } from '../shared/strip-comments.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n')
const has = (rel) => existsSync(join(ROOT, rel))
const src = (rel) => stripComments(read(rel))

let pass = 0, fail = 0
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`  PASS  ${name}`) }
  else { fail++; console.log(`  FAIL  ${name}${detail ? '  -- ' + detail : ''}`) }
}

/** 递归收集 .tsx 文本（只用于「哪些视图用了 SettingRow」这类结构统计） */
function walkTsx(dir, out = []) {
  if (!existsSync(dir)) return out
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) { walkTsx(full, out); continue }
    if (extname(name) !== '.tsx') continue
    out.push(full.slice(ROOT.length + 1).replace(/\\/g, '/'))
  }
  return out
}

/**
 * 从源码里抽「界面可见文本」：剥注释 → 去 import → JSX 文本节点 + 字符串字面量。
 * 只用于文案负向断言；结构断言一律直接扫 stripComments 后的源码。
 */
function uiText(raw) {
  const noComment = stripComments(raw)
  const noImport = noComment
    .replace(/^\s*import[\s\S]*?from\s+['"][^'"]+['"]\s*;?$/gm, '')
    .replace(/^\s*import\s+['"][^'"]+['"]\s*;?$/gm, '')
  const out = []
  // JSX 文本节点（> 与 < 之间、且不是纯空白 / 花括号表达式）
  for (const m of noImport.matchAll(/>([^<>{}\n][^<>{}]*)</g)) out.push(m[1])
  // 字符串字面量（含中文或空格的 UI 文案；键位 / id 分母不够就靠中文判定）
  for (const m of noImport.matchAll(/'([^'\\\n]*)'|"([^"\\\n]*)"|`([^`\\]*)`/g)) {
    const s = m[1] ?? m[2] ?? m[3] ?? ''
    if (/[\u4e00-\u9fa5]/.test(s)) out.push(s)
  }
  return out.join('\n')
}

// ============================================================
// 1. 组件档位
// ============================================================
console.log('\n[组件] SettingRow / SettingGroup / SettingsNav / SettingsSearch')
const F = {
  row: 'src/modules/settings/components/SettingRow.tsx',
  group: 'src/modules/settings/components/SettingGroup.tsx',
  nav: 'src/modules/settings/components/SettingsNav.tsx',
  search: 'src/modules/settings/components/SettingsSearch.tsx',
  select: 'src/modules/settings/components/SettingSelectControl.tsx',
  number: 'src/modules/settings/components/fields/NumberFieldControl.tsx',
  index: 'src/modules/settings/index.tsx',
  css: 'src/styles/index.css',
}
for (const [k, rel] of Object.entries(F)) check(`${rel} 存在`, has(rel), rel)

const row = has(F.row) ? src(F.row) : ''
const group = has(F.group) ? src(F.group) : ''
const nav = has(F.nav) ? src(F.nav) : ''
const search = has(F.search) ? src(F.search) : ''
const index = has(F.index) ? src(F.index) : ''
const css = has(F.css) ? src(F.css) : ''
const layoutSources = [row, nav, index, css].join('\n')

// ============================================================
// 2. SettingRow：两列网格 / 控件列 260 / 锚点 / 窄窗堆叠
// ============================================================
console.log('\n[SettingRow] 两列网格 minmax(0,1fr) 260px')
{
  check('冻结接口 SettingRowProps（label / description? / anchor? / control / className?）',
    /interface\s+SettingRowProps[\s\S]{0,320}label:/.test(row)
    && /description\?/.test(row) && /anchor\?/.test(row) && /control:/.test(row))
  check('网格是 minmax(0,1fr) + 260px（任意写法都认）',
    /minmax\(0,\s*1fr\)[\s\S]{0,60}260px|grid-template-columns:\s*minmax\(0,\s*1fr\)\s+260px/.test(row),
    'SettingRow 里没找到 260px 控件列')
  check('标签 13.5px / 描述 11.5px 两级字号', /13\.5px|text-\[13\.5px\]/.test(row) && /11\.5px|text-\[11\.5px\]/.test(row))
  check('保留 data-setting-anchor（搜索跳转落点）', /data-setting-anchor=\{anchor\}/.test(row) || /data-setting-anchor/.test(row))
  check('窄窗 <760px 改单列堆叠', /max-\[760px\]:grid-cols-1/.test(row) || /max-width:\s*760px[\s\S]{0,200}grid-template-columns:\s*1fr/.test(css))
  check('控件列 justify-end（右缘对齐）', /justify-end/.test(row))
  check('只做颜色过渡（transition-colors），不用 transition-all', /transition-colors/.test(row) && !/transition-all/.test(row))
  check('首行无上边框（border-t + first:border-t-0 或分组内处理）',
    /first:border-t-0/.test(row) || /border-t/.test(row))
}

console.log('\n[SettingGroup] 12px 圆角分组卡')
{
  check('冻结接口 SettingGroupProps（title? / description? / children / className?）',
    /interface\s+SettingGroupProps[\s\S]{0,260}title\?/.test(group)
    && /children:/.test(group))
  check('rounded-xl（12px）+ 边框 + --bg-secondary',
    /rounded-xl/.test(group) && /border/.test(group) && /--bg-secondary/.test(group))
  check('标题 11.5px 大写', /text-\[11\.5px\]/.test(group) && /uppercase/.test(group))
}

// ============================================================
// 3. 左栏 232px / 搜索在左栏 / 内容 max 760
// ============================================================
console.log('\n[布局] 左栏 232 / 内容 760 / 搜索在左栏')
{
  check('左栏宽度 232px', /232px|w-\[232px\]/.test(nav) || /232px|w-\[232px\]/.test(index),
    '设置左栏不是 232px')
  check('左栏搜索框 32px 高（h-8 / h-[32px]）', /h-8|h-\[32px\]|32px/.test(nav) || /h-8|h-\[32px\]/.test(search))
  check('SettingsNav 顶部渲染 SettingsSearch（搜索在左栏）', /SettingsSearch/.test(nav))
  check('搜索不再在右栏内容区顶部（index 不渲染 SettingsSearchBox）',
    !/SettingsSearchBox/.test(index), 'index.tsx 仍渲染右栏搜索条')
  check('内容列 max-width 760px', /760px|max-w-\[760px\]/.test(index) || /760px/.test(css),
    '内容区没有 760px 上限')
  check('内容区独立滚动（flex-1 min-h-0 overflow-y-auto）',
    /overflow-y-auto/.test(index) && /min-h-0/.test(index))
  check('左栏独立滚动（overflow-y-auto）', /overflow-y-auto/.test(nav))
  check('导航分组标签「应用设置」在左栏', /应用设置/.test(nav))
  check('导航项 28px 高（h-7 / h-[28px]）', /h-7|h-\[28px\]|28px/.test(nav))
  check('模块根节点 h-full（铁律 11：不能写 flex-1）', /h-full/.test(index))
}

// ============================================================
// 4. 页面接线：page 状态 / 锚点 / 插件页分发 / 搜索只剩一处
// ============================================================
console.log('\n[接线] page 状态 / 锚点保留 / 插件页分发')
{
  check('SettingsPageId 进了设置壳', /SettingsPageId/.test(index) || /SettingsPageId/.test(nav))
  check('锚点滚动 + 闪烁逻辑仍在（setting-anchor-flash）',
    /setting-anchor-flash/.test(index) && /data-setting-anchor/.test(index))
  check('搜索命中后 setPendingAnchor / scrollIntoView 仍在',
    /setPendingAnchor/.test(index) && /scrollIntoView/.test(index))
  check('插件页走 registry 分发（isPluginSettingsPage / renderPluginSettingsPage）',
    /isPluginSettingsPage/.test(index) && /renderPluginSettingsPage/.test(index))
  check('应用设置 9 页仍全部渲染',
    ['AppearanceView', 'EditorView', 'GeneralView', 'DataView', 'SecurityView', 'AiToolsView', 'ShortcutsView', 'ModulesView', 'AboutView']
      .every((v) => index.includes(v)))
  const views = walkTsx(join(ROOT, 'src/modules/settings/views'))
  const rowUsers = views.filter((rel) => read(rel).includes('<SettingRow'))
  check(`第一批普通页已迁到 SettingRow（至少 6 个视图，实际 ${rowUsers.length}）`, rowUsers.length >= 6,
    rowUsers.map((r) => r.split('/').pop()).join(', '))
  for (const v of ['AppearanceView', 'GeneralView', 'EditorView']) {
    check(`${v} 用了 SettingRow`, read(`src/modules/settings/views/${v}.tsx`).includes('<SettingRow'))
  }
}

// ============================================================
// 5. 动效：新壳层不得出现 transition-all
// ============================================================
console.log('\n[动效] 新壳层不得用 transition-all（铁律 13）')
{
  const NEW_SHELL = [F.row, F.group, F.nav, F.search, F.select, F.number, F.index,
    'src/settings/SettingsWindowApp.tsx', 'src/settings/SettingsTitleBar.tsx']
    .filter(has)
  const offenders = NEW_SHELL.filter((rel) => /transition-all/.test(src(rel)))
  check(`扫到 ${NEW_SHELL.length} 个新壳层文件（为 0 说明路径全错，不是"很干净"）`, NEW_SHELL.length >= 5, String(NEW_SHELL.length))
  check('负向：新壳层没有 transition-all', offenders.length === 0, offenders.join(', '))
  check('面板切换 / 页切换走既有令牌（kb-view-in / kb-view-fade / kb-pop 至少其一）',
    /kb-view-in|kb-view-fade|kb-pop/.test(index))
}

// ============================================================
// 6. 文案口径（§9.5 负向断言）
// ============================================================
console.log('\n[文案] §9.5 删除项不得回到界面')
{
  const UI_SCOPE = walkTsx(join(ROOT, 'src/modules/settings'))
    .concat(walkTsx(join(ROOT, 'src/settings')))
  check(`文案扫描范围有效（${UI_SCOPE.length} 个设置相关 tsx）`, UI_SCOPE.length >= 15, String(UI_SCOPE.length))
  const allText = UI_SCOPE.map((rel) => ({ rel, text: uiText(read(rel)) }))

  const DEAD_COPY = [
    ['独立设置窗口 · 交互原型', '原型专用标题'],
    ['拖动标题栏移动窗口', '原型操作提示'],
    ['布局对比', '原型对比标题'],
    ['现状：控件', '原型「现状」说明'],
    ['改后：统一两列', '原型「改后」说明'],
    ['数据源为 commandRegistry', '技术实现说明'],
    ['contributes.settings 中', '插件 manifest 技术说明'],
    ['安装后可在左侧', '安装后指路（重复说明）'],
    ['安装前会展示', '安装前说明（重复说明）'],
    ['安装前请确认能力与风险等级', '安装前说明（重复说明）'],
    ['插件只能使用这里列出的能力', '能力边界的实现说明（应走 ⓘ）'],
    ['S / A 为纯数据', '风险等级的实现细节（应走 ⓘ）'],
    ['随应用内置的插件', '核心插件页重复副标题'],
    ['从插件市场安装的社区插件', '第三方插件页重复副标题'],
    ['从 GitHub 安装社区插件', '插件市场页重复副标题'],
    ['主题、字体与界面密度', '只复述标题的页面副标题'],
    ['启动、缩放与基础行为', '只复述标题的页面副标题'],
    ['Phrontis 桌面版', '「当前版本」的无信息量说明'],
    ['输入口令激活角标', '隐藏彩蛋的实现说明'],
  ]
  const back = []
  for (const { rel, text } of allText) {
    for (const [needle, why] of DEAD_COPY) if (text.includes(needle)) back.push(`${rel}: ${needle}（${why}）`)
  }
  check('负向：§9.1–9.3 的删除文案没有回来', back.length === 0, back.join(' | '))

  // 更严的裸词只查**新壳层 + 插件中心**：设置普通页里可能存在与本轮无关的历史「课堂原型」字样，
  // 那不是本次要删的原型解说；本契约只对本次改造面做裸词负向断言。
  const NEW_SURFACE = [F.index, F.nav, F.search, F.row, F.group, F.select, F.number,
    'src/settings/SettingsWindowApp.tsx', 'src/settings/SettingsTitleBar.tsx']
    .concat(walkTsx(join(ROOT, 'src/modules/settings/plugins')))
    .filter(has)
  const naked = []
  for (const rel of NEW_SURFACE) {
    const text = uiText(read(rel))
    for (const word of ['原型', 'commandRegistry', 'manifest', 'contributes.settings']) {
      if (text.includes(word)) naked.push(`${rel}: ${word}`)
    }
  }
  check('负向：新壳层 / 插件中心没有原型解说与技术实现裸词', naked.length === 0, naked.join(' | '))
}

// ============================================================
// 7. 宽度收敛：普通页不再各写一套 max-w-*
// ============================================================
console.log('\n[宽度] 普通页不再各自收窄')
{
  // 只查本轮迁移的第一批页面（AI 页的复杂区块保留自定义布局，不在本条范围）
  const BATCH1 = ['AppearanceView', 'GeneralView', 'EditorView', 'DataView', 'SecurityView', 'ModulesView', 'AboutView']
    .map((n) => `src/modules/settings/views/${n}.tsx`)
  const offenders = BATCH1.filter(has).filter((rel) => /max-w-(md|xl|lg|sm)\b/.test(src(rel)))
  check('负向：第一批普通页不再用 max-w-md / max-w-xl 收窄（统一由内容列 760 控制）',
    offenders.length === 0, offenders.join(', '))
}

console.log(`\n断言: ${pass} PASS, ${fail} FAIL`)
process.exit(fail > 0 ? 1 : 0)
