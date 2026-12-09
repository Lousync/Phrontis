#!/usr/bin/env node
/**
 * 契约：插件中心迁入设置（v3.67.0，docs/settings-window-and-plugin-center-plan.md §7 / §11.1）。
 *
 * 本轮把「插件」从独立整窗模块降级为设置里的三组页面。退化方式全是静默的：
 *   · 活动栏 / 桌面磁贴 / 命令面板仍留着独立「插件」入口 ⇒ 用户还能打开旧模块，市场页面出现两套；
 *   · `openTab('plugins')` 没拦截 ⇒ 旧模块照开，设置市场永远达不到；
 *   · registry 冻结接口漂移 ⇒ 设置壳与插件中心各写一套导航，左栏出现两份「插件市场」；
 *   · 插件设置锚点从 `plugin:<id>:<key>` 漂成别的形状 ⇒ 设置搜索能搜到、点进去没有落点。
 * 这些都不会报错，所以钉成契约。
 *
 * 跑法：node .AGENT/scripts/settings/verify-plugin-center.mjs
 */
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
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
const sliceFrom = (text, anchor, maxLen = 2200) => {
  const i = text.indexOf(anchor)
  return i < 0 ? '' : text.slice(i, i + maxLen)
}
/** 取 anchor 前后窗口（事件处理器里 openSettings 在 addEventListener 之前） */
const around = (text, anchor, before = 700, after = 300) => {
  const i = text.indexOf(anchor)
  return i < 0 ? '' : text.slice(Math.max(0, i - before), i + after)
}

// ============================================================
// 1. 文件与冻结接口
// ============================================================
console.log('\n[结构] 插件中心文件与 registry 冻结接口')
const F = {
  registry: 'src/modules/settings/plugins/registry.tsx',
  center: 'src/modules/settings/plugins/usePluginCenter.ts',
  overview: 'src/modules/settings/plugins/PluginOverviewPage.tsx',
  market: 'src/modules/settings/plugins/PluginMarketPage.tsx',
  settings: 'src/modules/settings/plugins/PluginSettingsPage.tsx',
  form: 'src/modules/plugins/PluginSettingsForm.tsx',
}
for (const [k, rel] of Object.entries(F)) check(`${rel} 存在`, has(rel), rel)

const reg = has(F.registry) ? src(F.registry) : ''
const center = has(F.center) ? src(F.center) : ''
const index = src('src/modules/settings/index.tsx')
const nav = has('src/modules/settings/components/SettingsNav.tsx')
  ? src('src/modules/settings/components/SettingsNav.tsx')
  : ''
const APP = src('src/App.tsx')
const MODULES = src('src/lib/appModules.ts')
const BAR = src('src/components/shared/ActivityBar.tsx')

{
  check('registry 导出 SettingsPluginNavItem 接口', /interface\s+SettingsPluginNavItem/.test(reg)
    || /export\s+interface\s+SettingsPluginNavItem/.test(reg))
  check('registry 导出 SettingsPluginNavGroup 接口', /interface\s+SettingsPluginNavGroup/.test(reg))
  check('registry 导出 usePluginNavGroups()', /export\s+function\s+usePluginNavGroups/.test(reg))
  check('registry 导出 isPluginSettingsPage(page)', /export\s+function\s+isPluginSettingsPage/.test(reg))
  check('registry 导出 renderPluginSettingsPage(page)', /export\s+function\s+renderPluginSettingsPage/.test(reg))
  check('SettingsModule 只依赖 registry 的三个导出（isPluginSettingsPage / renderPluginSettingsPage）',
    /isPluginSettingsPage/.test(index) && /renderPluginSettingsPage/.test(index))
  check('左栏通过 usePluginNavGroups 取插件分组', /usePluginNavGroups/.test(nav) || /usePluginNavGroups/.test(index))
}

// ============================================================
// 2. 左栏三组：核心插件 / 第三方插件 / 插件市场
// ============================================================
console.log('\n[左栏] 核心插件 / 第三方插件 / 插件市场')
{
  const regText = reg + '\n' + nav + '\n' + index
  check('左栏有「核心插件」', /核心插件/.test(regText))
  check('左栏有「第三方插件」', /第三方插件/.test(regText))
  check('左栏有「插件市场」（id=market）', /插件市场/.test(regText) && /'market'/.test(regText))
  check('核心插件管理页 id = core-plugins', /core-plugins/.test(reg) || /core-plugins/.test(index))
  check('第三方插件管理页 id = third-party', /third-party/.test(reg) || /third-party/.test(index))
  check('插件设置页 id = `plugin:<id>`', /plugin:\$\{/.test(reg) || /plugin:\$/.test(reg))
  check('插件分组项有 status on/off（停用状态在左栏可见）', /status\?/.test(reg) && /'on'/.test(reg) && /'off'/.test(reg))
  check('插件市场是「第三方插件」组底部入口（不单独做一级分组）',
    /market/.test(reg) && !/label:\s*'插件市场'[\s\S]{0,80}items:\s*\[\s*\]/.test(reg))
}

// ============================================================
// 3. 入口收口：plugins 不再是独立模块入口
// ============================================================
console.log('\n[入口] plugins 不再出现在图标条 / 磁贴 / 命令面板')
{
  const pluginLine = (MODULES.match(/\{\s*id:\s*'plugins'[^}]*\}/) ?? [''])[0]
  check('appModules.plugins 三个入口标记全 false',
    /bar:\s*false/.test(pluginLine) && /tile:\s*false/.test(pluginLine) && /palette:\s*false/.test(pluginLine),
    pluginLine || '没找到 plugins 条目')
  check('RAIL_MODULE_IDS 移除 plugins',
    !/RAIL_MODULE_IDS[^=]*=\s*\[[^\]]*'plugins'/.test(MODULES),
    (MODULES.match(/RAIL_MODULE_IDS[^\n]*/) ?? [''])[0])
  check('ActivityBar 的 RAIL_BUTTONS 移除 plugins',
    !/const\s+RAIL_BUTTONS[\s\S]{0,1200}id:\s*'plugins'/.test(BAR))
  check('旧 plugins 模块文件仍保留（兜底，不本次删除）', has('src/modules/plugins/index.tsx'))
  check("App 兜底 case 'plugins' 仍保留", /case\s+'plugins':\s*return\s*<PluginsModule/.test(APP))
  check('命令面板不再手写独立「打开 插件」项', !/id:\s*'plugins',\s*label:\s*'打开 插件'/.test(APP))
}

// ============================================================
// 4. 路由：openTab / handleTabChange / plugins:open → 设置市场
// ============================================================
console.log('\n[路由] 旧入口一律落到设置 → 插件市场')
{
  const openTabFn = sliceFrom(APP, 'const openTab = useCallback', 1400)
  check("openTab('plugins') → openSettings({ page: 'market' })",
    /tab\s*===\s*'plugins'[\s\S]{0,260}openSettings\(\s*\{\s*page:\s*'market'\s*\}\s*\)/.test(openTabFn))
  const changeFn = sliceFrom(APP, 'const handleTabChange', 1400)
  check("handleTabChange('plugins') → 设置市场",
    /tab\s*===\s*'plugins'[\s\S]{0,260}openSettings\(\s*\{\s*page:\s*'market'\s*\}\s*\)/.test(changeFn))
  const pluginsOpen = around(APP, "addEventListener('plugins:open'", 700, 300)
  check('plugins:open 事件 → 设置市场', /openSettings\(\s*\{\s*page:\s*'market'\s*\}\s*\)/.test(pluginsOpen))
}

// ============================================================
// 5. 插件设置页：锚点 / 设置表单 / 启停 / 授权
// ============================================================
console.log('\n[插件设置] 每插件独立页 + plugin:<id>:<key> 锚点')
{
  const setPage = has(F.settings) ? src(F.settings) : ''
  const setForm = has(F.form) ? src(F.form) : ''
  check('插件设置页渲染 PluginSettingsForm', /PluginSettingsForm/.test(setPage))
  check('锚点是 plugin:${pluginId}:${setting.key}（SettingRow anchor 或 data-setting-anchor）',
    /plugin:\$\{[^}]+\}:\$\{[^}]+\}/.test(setPage) || /plugin:\$\{[^}]+\}:\$\{[^}]+\}/.test(setForm),
    '插件设置页与表单里都没有 plugin:<id>:<key>')
  check('插件设置页有启用开关（启停）', /setEnabled|启用/.test(setPage))
  check('插件设置页有卸载（行内确认，非模态）', /uninstall|卸载/.test(setPage))
  check('插件设置页有能力与授权区块', /授权|granted|setGranted/.test(setPage))
  check('无设置时只留标题句「该插件没有声明设置」', /该插件没有声明设置/.test(setPage))
  check('不存在「该插件没有声明设置」的第二行技术解释',
    !/该插件没有声明设置[\s\S]{0,160}(manifest|contributes|未在)/.test(setPage))
  check('插件搜索项 id 与锚点同形（plugin:<id>:<key>）',
    /id:\s*`plugin:\$\{|id:\s*['"`]plugin:\$\{/.test(reg))
  check('插件名称 / 描述 → page: plugin:<id>（无 anchor）', /page:\s*`plugin:\$\{/.test(reg) && /anchor/.test(reg))
  check('插件市场条目 → page: market', /page:\s*'market'/.test(reg))
}

// ============================================================
// 6. 插件市场：安装 / 已安装 / 已禁用 / 更新 / 本地 ZIP
// ============================================================
console.log('\n[市场] 安装 / 已安装 / 已禁用 / 更新')
{
  const market = has(F.market) ? src(F.market) : ''
  const over = has(F.overview) ? src(F.overview) : ''
  check('市场页有「安装」动作', /安装/.test(market))
  check('市场页有「已安装」状态', /已安装/.test(market))
  check('市场页有「已禁用」状态', /已禁用/.test(market))
  check('市场页有「更新」状态', /更新/.test(market))
  check('市场页有搜索', /搜索|query|search/i.test(market))
  check('市场页有分类 chips', /分类|category|chip/i.test(market))
  check('市场页有风险等级', /风险|等级|level/i.test(market))
  check('插件管理页支持「从本地 ZIP 安装」', /本地\s*ZIP|ZIP\s*安装/.test(over))
  check('第三方插件管理页有卸载', /卸载/.test(over))
  check('插件管理页按 kind 区分核心 / 第三方', /kind/.test(over) && /'core'/.test(over) && /'third'/.test(over))
}

// ============================================================
// 7. 数据层：复用现有 IPC，不新增通道
// ============================================================
console.log('\n[数据] usePluginCenter 复用现有插件 IPC')
{
  const IPC = ['pluginListInstalled', 'pluginFetchRegistry', 'pluginInstall', 'pluginInstallFromFile',
    'pluginUninstall', 'pluginSetEnabled', 'pluginSetGranted', 'pluginGetSettingsSchema',
    'pluginGetSettingValues', 'pluginGetAllowedLevels', 'pluginSetAllowedLevels', 'pluginAuditList']
  const missing = IPC.filter((name) => !center.includes(name))
  check('usePluginCenter 覆盖安装 / 卸载 / 启停 / 授权 / 设置读取', missing.length === 0, missing.join(', '))
  const form = has(F.form) ? src(F.form) : ''
  check('插件声明式设置的写入仍在 PluginSettingsForm（不另造第二套保存）',
    /pluginSetSettingValue/.test(form) && /pluginGetSettingsSchema/.test(form) && /pluginGetSettingValues/.test(form))
  check('订阅 onPluginInstalledChanged 自动刷新', /onPluginInstalledChanged/.test(center))
  check('授权确认态（consent / confirmConsent / cancelConsent）', /consent/.test(center))
  check('负向：没有新造插件 IPC 通道', !/ipcRenderer|ipcMain/.test(center))
}

console.log(`\n断言: ${pass} PASS, ${fail} FAIL`)
process.exit(fail > 0 ? 1 : 0)
