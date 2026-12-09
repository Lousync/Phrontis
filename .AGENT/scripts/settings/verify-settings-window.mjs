#!/usr/bin/env node
/**
 * 契约：独立设置窗口（v3.67.0，docs/settings-window-and-plugin-center-plan.md §5 / §11.1）。
 *
 * 这一轮把设置从「主窗口内的整窗 Tab」改成独立 BrowserWindow。窗口类改造的退化**全是静默的**：
 *   · 单例失效 → 每次点设置都开一个新窗，旧窗留在后台；
 *   · 忘记拦截 openTab / handleTabChange → 设置又回到主窗口标签条，而且多一条幽灵 Tab；
 *   · settings:set 不广播 → 设置窗口改完，主窗口主题 / 字体不跟着变（反之亦然）；
 *   · bounds 不记忆 / 不清引用 → 第二次打开位置丢失，或引用已销毁窗口抛错。
 * 这些都不会让 tsc / build 报错，所以钉成契约。
 *
 * 跑法：node .AGENT/scripts/settings/verify-settings-window.mjs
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

/** 取 anchor 之后的窗口文本（函数体 / 代码块断言） */
const sliceFrom = (text, anchor, maxLen = 2400) => {
  const i = text.indexOf(anchor)
  return i < 0 ? '' : text.slice(i, i + maxLen)
}
/** 取 anchor 前后窗口文本（事件处理器里 openSettings 往往在 addEventListener 之前） */
const around = (text, anchor, before = 900, after = 400) => {
  const i = text.indexOf(anchor)
  return i < 0 ? '' : text.slice(Math.max(0, i - before), i + after)
}

// ============================================================
// 1. 主进程：settingsWindow.ts 单例 / 聚焦 / 销毁 / bounds
// ============================================================
console.log('\n[主进程] settingsWindow.ts 单例窗口')
{
  const P = 'electron/main/settingsWindow.ts'
  check('settingsWindow.ts 存在', has(P), P)
  const w = has(P) ? src(P) : ''
  check('单例引用 `let settingsWindow: BrowserWindow | null`', /let\s+settingsWindow\s*:\s*BrowserWindow\s*\|\s*null/.test(w))
  check('导出 openSettingsWindow / getSettingsWindow / disposeSettingsWindow',
    /export\s+function\s+openSettingsWindow/.test(w)
    && /export\s+function\s+getSettingsWindow/.test(w)
    && /export\s+function\s+disposeSettingsWindow/.test(w))
  check('导出 hasOpenSettingsWindow（单例判据的只读入口）', /export\s+function\s+hasOpenSettingsWindow/.test(w))

  const openFn = sliceFrom(w, 'export function openSettingsWindow', 3200)
  const focusFn = sliceFrom(w, 'function focusSettingsWindow', 400)
  check('已存在且未销毁 → restore / show / focus（不重复建窗）',
    /isDestroyed\(\)/.test(openFn) && /focusSettingsWindow\(/.test(openFn)
    && /\.restore\(\)/.test(focusFn) && /\.show\(\)/.test(focusFn) && /\.focus\(\)/.test(focusFn),
    'openSettingsWindow 或 focusSettingsWindow 里缺 restore/show/focus')
  check('聚焦时发 settings:navigate（detail 为空也发，用于聚焦当前页）',
    /settings:navigate/.test(openFn), 'openSettingsWindow 里没有 settings:navigate')
  check('窗口参数 1040×720 / 最小 820×560',
    /DEFAULT_WIDTH\s*=\s*1040/.test(w) && /DEFAULT_HEIGHT\s*=\s*720/.test(w)
    && /MIN_WIDTH\s*=\s*820/.test(w) && /MIN_HEIGHT\s*=\s*560/.test(w))
  check('无边框自绘标题栏（frame:false + titleBarStyle:hidden）',
    /frame:\s*false/.test(w) && /titleBarStyle:\s*'hidden'/.test(w))
  check('不透明窗口（transparent:false）', /transparent:\s*false/.test(w))
  check('主题底色（dark / light / daycycle 三档兜底）',
    /#1e1e1e/.test(w) || /READER_WINDOW_BG_DARK|SETTINGS_WINDOW_BG_DARK/.test(w) || /readerWindowBackgroundColor|settingsWindowBackgroundColor/.test(w))
  check('additionalArguments 注入 --settings-window（preload 据此分流）',
    /additionalArguments[\s\S]{0,120}'--settings-window'/.test(w))
  check('show:false + ready-to-show 再显示（避免白屏）',
    /show:\s*false/.test(w) && /ready-to-show/.test(w))
  check('webPreferences 与主窗一致（sandbox / contextIsolation / nodeIntegration:false）',
    /sandbox:\s*true/.test(w) && /contextIsolation:\s*true/.test(w) && /nodeIntegration:\s*false/.test(w))
  check('位置尺寸记忆到 settings-window-bounds.json',
    /settings-window-bounds\.json/.test(w) && /globalReadJson/.test(w) && /globalWriteJson/.test(w))
  check('bounds 用 clampBoundsToWorkArea 兜多显示器 / 拔屏', /clampBoundsToWorkArea/.test(w))
  check('首次居中主窗（defaultSettingsBounds(anchor) 取主窗中心）',
    /defaultSettingsBounds/.test(w) && /anchor/.test(w) && /getBounds\(\)/.test(w))
  check('close → 直接销毁（注释口径「不 hide」或 destroy 路径）',
    /\.destroy\(\)/.test(w) || /不\s*hide|绝不\s*hide/.test(read(P)))
  check('closed → 清引用（settingsWindow = null）', /on\('closed'[\s\S]{0,400}settingsWindow\s*=\s*null/.test(w))
  check('dom-ready → applyUiZoomTo（设置窗口跟随界面缩放）', /dom-ready[\s\S]{0,300}applyUiZoomTo/.test(w))
  check('maximize / unmaximize / full-screen 事件转发', /window:maximizeChange/.test(w) && /window:fullscreenChange/.test(w))
  check('导航安全：will-navigate 拒绝自身、http(s) 转系统浏览器',
    /will-navigate/.test(w) && /shell\.openExternal/.test(w))
  check('setWindowOpenHandler 一律 deny + 外链', /setWindowOpenHandler/.test(w) && /deny/.test(w))
  check('dev 走 #/settings、prod loadFile hash=settings',
    /#\/settings/.test(w) && /hash:\s*'settings'/.test(w))
}

// ============================================================
// 2. 主进程接线：index.ts / windowBus.ts
// ============================================================
console.log('\n[主进程] index.ts 接线 + 广播')
{
  const M = src('electron/main/index.ts')
  check('index.ts 导入 openSettingsWindow / disposeSettingsWindow',
    /openSettingsWindow/.test(M) && /disposeSettingsWindow/.test(M))
  check('IPC settings-window:open（校验 detail 后开窗）',
    /ipcMain\.handle\('settings-window:open'/.test(M) && /validateSettingsOpenDetail/.test(M))
  check('IPC settings-window:main-command → 主窗口 main:command',
    /ipcMain\.on\('settings-window:main-command'/.test(M) && /main:command/.test(M))
  check('主窗口 closed → disposeSettingsWindow（不留孤儿设置窗）',
    /closed[\s\S]{0,900}disposeSettingsWindow\(\)/.test(M))

  const bus = src('electron/main/windowBus.ts')
  check("BROADCAST_CHANNEL 增加 settingsChanged: 'settings:changed'",
    /settingsChanged:\s*'settings:changed'/.test(bus))

  const setStart = M.indexOf("ipcMain.handle('settings:set'")
  const setEnd = M.indexOf("ipcMain.handle('settings-window:open'", setStart)
  const setBody = setStart >= 0 && setEnd > setStart ? M.slice(setStart, setEnd) : ''
  check('settings:set 代码块可定位（为 0 说明结构变了，断言要跟着改）', setBody.length > 0)
  const broadcastCount = [...setBody.matchAll(/broadcast\(\s*BROADCAST_CHANNEL\.settingsChanged/g)].length
  const returnTrueCount = [...setBody.matchAll(/return\s+true/g)].length
  check('settings:set 每条成功路径都广播 settings:changed',
    broadcastCount > 0 && broadcastCount >= returnTrueCount,
    `广播 ${broadcastCount} 处 / return true ${returnTrueCount} 处`)
  check('广播载荷是 { key, value }',
    /settingsChanged,\s*\{\s*key,\s*value\s*\}/.test(setBody))
  check('aiTeachRootDir 迁移分支也覆盖（迁移成功 return true 前有广播）',
    /migrateAiTeachRootDir[\s\S]{0,1400}settingsChanged/.test(setBody))
  check('zoom / uiZoomMaximizedBoost / bookMarketProxy 副作用分支之后统一广播',
    /uiZoomMaximizedBoost[\s\S]{0,1800}settingsChanged/.test(setBody)
    && /bookMarketProxy[\s\S]{0,1800}settingsChanged/.test(setBody))
}

// ============================================================
// 3. Preload 桥
// ============================================================
console.log('\n[Preload] --settings-window 分流与五个通道')
{
  const P = src('electron/preload/index.ts')
  check('process.argv 识别 --settings-window', /process\.argv\.includes\('--settings-window'\)/.test(P))
  check('暴露 isSettingsWindow 布尔', /isSettingsWindow/.test(P))
  check('openSettingsWindow → ipcRenderer.invoke(settings-window:open)',
    /openSettingsWindow[\s\S]{0,180}ipcRenderer\.invoke\('settings-window:open'/.test(P))
  check('onSettingsNavigate 订阅 settings:navigate（preload 预缓冲首帧 detail）',
    /onSettingsNavigate[\s\S]{0,260}wireSettingsNavigate/.test(P)
    && /ipcRenderer\.on\('settings:navigate'/.test(P)
    && /settingsNavigateBuffer/.test(P))
  check('onSettingsNavigate 返回取消函数（settingsNavigateSubs.delete）',
    /onSettingsNavigate[\s\S]{0,500}settingsNavigateSubs\.delete\(cb\)/.test(P))
  check('onSettingsChanged 订阅 settings:changed 并返回取消函数',
    /onSettingsChanged[\s\S]{0,220}ipcRenderer\.on\('settings:changed'/.test(P)
    && /removeListener\('settings:changed'/.test(P))
  check('sendMainCommand → settings-window:main-command',
    /sendMainCommand[\s\S]{0,220}ipcRenderer\.send\('settings-window:main-command'/.test(P))
}

// ============================================================
// 4. 渲染层：设置窗口壳
// ============================================================
console.log('\n[渲染层] SettingsWindowApp 独立入口')
{
  const P = 'src/settings/SettingsWindowApp.tsx'
  check('SettingsWindowApp.tsx 存在', has(P), P)
  const w = has(P) ? src(P) : ''
  check('复用 SettingsModule（不另造第二套设置页）', /SettingsModule/.test(w))
  check('自绘标题栏 SettingsTitleBar', /SettingsTitleBar/.test(w))
  check('自己 applyAppearance（独立窗口不继承主窗 App 层效果）', /applyAppearance/.test(w))
  check('自己启动 daycycle 引擎', /startDaycycleEngine/.test(w))
  check('订阅 onSettingsChanged：外观类 key 重新 applyAppearance',
    /onSettingsChanged/.test(w) && /key === 'theme'/.test(w))
  check('SettingsProvider 按 key 合并 settings:changed（不整量重拉）',
    /onSettingsChanged/.test(src('src/lib/SettingsContext.tsx'))
    && /\[key\]:\s*value/.test(src('src/lib/SettingsContext.tsx')))
  check('订阅 onSettingsNavigate 并调 navigateToSettingsSection',
    /onSettingsNavigate/.test(w) && /navigateToSettingsSection/.test(w))
  check('跨模块动作桥 sendMainCommand（更新说明 / 引导 / 打开标签）', /sendMainCommand/.test(w))
  check('plugins:open 在设置窗口内落 market（不转发主窗）',
    /plugins:open/.test(w) && /market/.test(w))
  check('Toast / TooltipHost / GlobalConfirm 三件套在场',
    /<Toast/.test(w) && /TooltipHost/.test(w) && /GlobalConfirm/.test(w))
  const T = 'src/settings/SettingsTitleBar.tsx'
  check('SettingsTitleBar.tsx 存在', has(T), T)
}

{
  const A = src('src/App.tsx')
  check('App.tsx 有 isSettingsWindow 早退', /window\.api\.isSettingsWindow/.test(A) && /<SettingsWindowApp/.test(A))
  const readerAt = A.indexOf('isReaderWindow')
  const settingsAt = A.indexOf('isSettingsWindow')
  check('早退在 isReaderWindow 之后（阅读器窗口优先）', readerAt >= 0 && settingsAt > readerAt,
    `reader@${readerAt} settings@${settingsAt}`)

  const openFn = sliceFrom(A, 'const openSettings =', 1800)
  check('openSettings 走 openSettingsWindow（ipc 封装或 window.api 均可）',
    /openSettingsWindow\(/.test(openFn))
  check('openSettings 不再 setActiveTab(settings) / 不登记 openTabs',
    openFn.length > 0 && !/setActiveTab\('settings'\)/.test(openFn) && !/setOpenTabs/.test(openFn))
  check('负向：App 里已无 setActiveTab(settings)（设置不再是主窗 Tab）', !/setActiveTab\('settings'\)/.test(A))

  const openTabFn = sliceFrom(A, 'const openTab = useCallback', 1400)
  check("openTab 拦截 'settings' → openSettings()", /tab\s*===\s*'settings'[\s\S]{0,200}openSettings\(/.test(openTabFn))
  check("openTab 拦截 'plugins' → openSettings({ page: 'market' })",
    /tab\s*===\s*'plugins'[\s\S]{0,240}openSettings\(\s*\{\s*page:\s*'market'\s*\}\s*\)/.test(openTabFn))

  const changeFn = sliceFrom(A, 'const handleTabChange', 1400)
  check("handleTabChange 拦截 'settings'", /tab\s*===\s*'settings'[\s\S]{0,200}openSettings\(/.test(changeFn))
  check("handleTabChange 拦截 'plugins' → market",
    /tab\s*===\s*'plugins'[\s\S]{0,240}openSettings\(\s*\{\s*page:\s*'market'\s*\}\s*\)/.test(changeFn))

  const onSettingsOpen = around(A, "addEventListener('settings:open'", 900, 300)
  check('settings:open 事件改为 openSettings(detail)（不再切主窗 Tab）', /openSettings\(/.test(onSettingsOpen))
  const onPluginsOpen = around(A, "addEventListener('plugins:open'", 600, 300)
  check('plugins:open 事件打开设置 market', /openSettings\(\s*\{\s*page:\s*'market'\s*\}\s*\)/.test(onPluginsOpen))

  const WL = src('src/lib/workbenchLayout.ts')
  check("设置仍在 WORKBENCH_TABBAR_EXCLUDED（路由身份保留，不登记 openTabs）",
    /WORKBENCH_TABBAR_EXCLUDED[\s\S]{0,220}'settings'/.test(WL))
  check("兜底 case 'settings' 仍保留（正常路径不达，避免删 import 引发大改）",
    /case\s+'settings':\s*return\s*<SettingsModule/.test(A))
  check("兜底 case 'plugins' 仍保留（旧模块不删）",
    /case\s+'plugins':\s*return\s*<PluginsModule/.test(A))
  check("标题栏「去设置页管理」修到 about（不再传不存在的 advanced）",
    /section:\s*'about'/.test(src('src/components/shared/TitleBar.tsx'))
    && !/section:\s*'advanced'/.test(src('src/components/shared/TitleBar.tsx')))
}

// ============================================================
// 5. 类型与 IPC 封装
// ============================================================
console.log('\n[类型] SettingsOpenDetail / SettingsChangedPayload / SettingsPageId')
{
  const T = src('src/types/index.ts')
  check('SettingsPageId 覆盖 market / core-plugins / third-party / plugin:<id>',
    /SettingsPageId[\s\S]{0,260}'market'/.test(T)
    && /core-plugins/.test(T) && /third-party/.test(T) && /plugin:\$\{string\}/.test(T))
  check('SettingsOpenDetail { page?, aiTab?, anchor? }',
    /interface\s+SettingsOpenDetail[\s\S]{0,220}page\?/.test(T)
    && /aiTab\?/.test(T) && /anchor\?/.test(T))
  check('SettingsChangedPayload { key, value }', /interface\s+SettingsChangedPayload[\s\S]{0,120}key:\s*string[\s\S]{0,80}value:\s*unknown/.test(T))
  check('ElectronAPI 暴露 isSettingsWindow / openSettingsWindow / 两个订阅',
    /isSettingsWindow:\s*boolean/.test(T)
    && /openSettingsWindow/.test(T) && /onSettingsNavigate/.test(T) && /onSettingsChanged/.test(T))
}

// ============================================================
// 6. 快捷键 Ctrl+,（设置窗口的唯一全局入口）
// ============================================================
console.log('\n[快捷键] Ctrl+, 打开设置')
{
  const C = src('src/lib/commandRegistry.ts')
  check('命令真源登记 open-settings', /id:\s*'open-settings'/.test(C))
  check('键位是 Ctrl+,', /keys:\s*\[\[\s*'Ctrl',\s*','\s*\]\]/.test(C))
  check('App 全局 keydown 处理 Ctrl+, 并调 openSettings',
    /ctrlKey[\s\S]{0,120}key\s*===\s*','|key\s*===\s*','[\s\S]{0,160}ctrlKey/.test(src('src/App.tsx')))
}

console.log(`\n断言: ${pass} PASS, ${fail} FAIL`)
process.exit(fail > 0 ? 1 : 0)
