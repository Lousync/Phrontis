# 独立设置窗口 + 插件中心（v3.67.0）实现方案

> 状态：已落码（2026-12-09），契约与偏差见 §16 实施记录。
> 分支：`v3.67.0`（从 `main` 的 `350f1d26` 切出）。
> 原型：`/home/lousync/Projects/Phrontis/tmp/settings-window-proto/index.html`（不再修改）。
> 版本：`v3.67.0`（新功能，抬 minor）。
> 本文是施工图：定死 IA、窗口架构、组件接口、文件所有权与契约。实现期间以本文为准。

---

## 1. 目标与边界

### 1.1 目标

1. **独立设置窗口**：设置从主窗口内的整窗 Tab 改为独立 `BrowserWindow`；单例、非模态、关闭销毁；主窗口与设置窗口可同时存在，改设置能即时预览。
2. **Obsidian 式设置布局**：左栏「搜索 + 分类导航」，右栏「分组卡 + 行式设置项」；控件统一右缘对齐，不再出现「有的在右、有的在下一行、宽度不一致」。
3. **插件市场迁入设置**：原独立「插件」整窗模块不再作为独立入口；插件市场成为设置里的一个页面。
4. **插件设置独立分组**：设置左栏分「核心插件 / 第三方插件 / 插件市场」；每个插件有独立设置页，不再把插件设置混在普通设置或插件详情里。
5. **跨窗口同步**：设置窗口改主题 / 布局 / 字体 / 普通设置，主窗口即时生效；反过来也一样。

### 1.2 非目标

- 不重写 183 个设置项的数据与业务逻辑；只改壳层、布局与页面组织。
- 不实现插件 API v2 的 `settingsPage` 插槽；本次只做宿主内置的插件中心。
- 不删除旧 `src/modules/plugins/index.tsx` 的代码；先隐藏入口、路由到设置，等新中心对齐后再另版本删除。
- 不改插件安全模型、签名、授权、安装来源；继续复用现有 IPC 与确认弹层。
- 不做 macOS `open-file` / Linux MIME 的额外适配。
- 不做设置窗口的多开、父子模态、托盘常驻。

---

## 2. 已拍板决策

| 决策 | 结论 |
|---|---|
| 窗口架构 | **B 方案**：独立窗口 + 复用现有渲染入口（`index.html` / `App.tsx` 早退 + `SettingsWindowApp` 包 `SettingsModule`） |
| 路由身份 | 保留 `settings` 作为 `TabName` / `appModules` / `WORKBENCH_TABBAR_EXCLUDED` 的「路由身份」，只把打开动作改成开窗口 |
| 窗口行为 | 单例、非模态、关闭销毁；默认 `1040×720`，最小 `820×560`；位置尺寸记忆；首次居中主窗 |
| 插件市场 | 从独立整窗模块迁入设置；原 `plugins` 模块保留路由身份，但活动栏 / 左栏书签 / 磁贴 / 命令面板不再作为独立入口 |
| 插件设置 | 核心插件 / 第三方插件 / 插件市场三组；每个插件独立设置页；插件详情内的设置表单改为插件设置页的一部分 |
| 行式布局 | `SettingRow` 两列网格：左标签 + 描述，右控件列固定 `260px`，右缘对齐；窄窗（<760px）上下堆叠 |
| 描述文案 | 短行为描述保留；技术实现、重复副标题、原型对比文字删除；长解释进 `HelpHint` / ⓘ |
| 跨窗口同步 | 主进程 `settings:set` 成功后广播 `{ key, value }`；`SettingsProvider` 订阅并按 key 合并 |
| 导航桥 | 主窗口 `settings:open` → 设置窗口；设置窗口的「更新说明 / 新手引导 / 用量看板」→ 主窗口；插件市场 / 设置内部跳转在设置窗口内完成 |
| 快捷键 | `Ctrl+,` 打开设置；`Esc` 先清搜索、再关窗（设置窗口内） |

---

## 3. 现状与问题（实现依据）

- `settings` 当前是整窗 Tab：`WORKBENCH_TABBAR_EXCLUDED` 成员，打开时左右栏与页面条退场，不登记 `openTabs`，没有独立标题栏与关闭按钮。
- `SETTINGS` 共 **183 个 key**；`ui:true` 且带 anchor 的 **100 个**；搜索索引 = 100 个 schema 项 + 29 条手写入口 = **129 个可搜索项**；一级分类 **9 个**，AI 内部 **6 个页签**。
- 插件市场是独立整窗模块：`src/modules/plugins/index.tsx`（约 1125 行），左侧已安装 / 市场 + 搜索 + 等级筛选，右侧详情；插件设置通过 `contributes.settings` + `PluginSettingsForm.tsx` 内嵌在详情里。
- 设置行结构不统一：`SettingSelect` 是「标题 + 说明 + 下方控件」；开关行是 `max-w-md`；各页还用 `max-w-md` / `max-w-xl` / `max-w-xs`；设置 views 里有 436 处硬编码字号。
- 跨窗口设置同步只覆盖 `theme` / `zoom` / `editorFont`；`settings:set` 不广播，未知 key / 类型不符只静默 `return false`。
- 现存 bug：`TitleBar` 的「去设置页管理」传 `section:'advanced'`，`SettingsSection` 没有该 id，会落到空白内容区。

---

## 4. 目标 IA

```text
设置窗口
├─ 搜索（左栏顶部，Ctrl K）
├─ 应用设置
│  ├─ 通用
│  ├─ 外观
│  ├─ 编辑器与阅读
│  ├─ 文件与数据
│  ├─ 安全与隐私
│  ├─ AI（内容区 6 个子页签：模型 / 权限 / 工具 / 对话 / 用量 / 教学）
│  ├─ 快捷键
│  ├─ 模块（博客 / 日程 / 情报 / 提醒）
│  └─ 关于
├─ 核心插件
│  ├─ 核心插件（管理页：开关 + 设置入口）
│  ├─ 主题合集
│  └─ 官方 AI 技能包
├─ 第三方插件
│  ├─ 第三方插件（管理页：开关 + 设置 + 卸载）
│  ├─ Claude 小螃蟹
│  ├─ 书桌伙伴
│  ├─ 鲸鱼娘 · 大肥鱼
│  └─ 插件市场
```

- 搜索输入后，左栏分类列表整体换成「按页面分组」的结果；右栏内容保持不变，点击结果再跳转并滚动高亮。
- 右栏内容宽度 `max-width: 760px` 居中；分组卡 12px 圆角；行式设置项统一两列。
- AI 的 6 个页签仍是内容区横向子导航，不拆到左栏。
- 模块设置仍是内容区分组（博客 / 日程 / 情报 / 提醒），不拆成 4 个左栏项。
- 插件市场是「第三方插件」组底部的独立入口；不单独做一级分组。

---

## 5. 窗口架构

### 5.1 主进程：`electron/main/settingsWindow.ts`（新增）

参考 `/home/lousync/Projects/Phrontis/electron/main/readerWindow.ts`：

- 单例 `let settingsWindow: BrowserWindow | null`。
- `openSettingsWindow(detail?: SettingsOpenDetail): BrowserWindow`：
  - 已存在且未销毁 → `restore/show/focus`，并 `webContents.send('settings:navigate', detail)`（detail 为空也发，用于聚焦到当前页）。
  - 不存在 → 创建窗口。
- `getSettingsWindow()` / `disposeSettingsWindow()` / `hasOpenSettingsWindow()`。
- `BrowserWindow` 配置：
  - `width: 1040, height: 720, minWidth: 820, minHeight: 560`
  - `frame: false`, `titleBarStyle: 'hidden'`, `transparent: false`
  - `backgroundColor`: 读 `settings.json` 的 `theme`（dark `#1e1e1e` / light `#ffffff` / daycycle `#f7faf5`）；复用/抽取 `readerWindowBackgroundColor()` 的逻辑到 `electron/lib/windowChrome.ts`
  - `show: false`, `skipTaskbar: false`, `icon: loadAppIconSync().img`
  - `webPreferences`: 与主窗口一致（`sandbox: true` / `contextIsolation: true` / `nodeIntegration: false` / `spellcheck: false`）
  - `additionalArguments: ['--settings-window']`
- 位置尺寸记忆：`globalReadJson/globalWriteJson` 写 `userData/data/settings-window-bounds.json`；`clampBoundsToWorkArea()` 处理多显示器 / 拔屏；首次居中主窗。
- `ready-to-show` → `show()` + `focus()`。
- `close` → 直接销毁（不 `hide`）；`closed` → 清引用、清 bounds 定时器。
- `maximize/unmaximize/enter-full-screen/leave-full-screen` → 向本窗口发 `window:maximizeChange` / `window:fullscreenChange`。
- `dom-ready` → `applyUiZoomTo(win)`（设置窗口跟随界面缩放）。
- 导航安全：`will-navigate` 拒绝自身导航，`http(s)` 转系统浏览器；`setWindowOpenHandler` 一律 deny + 外链。
- 加载：dev `${ELECTRON_RENDERER_URL}#/settings`；prod `loadFile(..., { hash: 'settings' })`。hash 只是 URL 形态，真正的分流靠 preload 的 `isSettingsWindow`。

### 5.2 主进程：`electron/main/index.ts` 接线

- 导入 `openSettingsWindow / disposeSettingsWindow`。
- 注册 IPC：
  - `ipcMain.handle('settings-window:open', (_e, detail) => { validateSettingsOpenDetail(detail); openSettingsWindow(detail); return true })`
  - `ipcMain.on('settings-window:main-command', (_e, payload) => { mainWindow?.webContents.send('main:command', payload) })`
- `settings:set` 成功后广播：
  - 在 `electron/main/windowBus.ts` 的 `BROADCAST_CHANNEL` 增加 `settingsChanged: 'settings:changed'`。
  - 在 `settings:set` 的每个成功 `return true` 之前调用 `broadcast(BROADCAST_CHANNEL.settingsChanged, { key, value })`。
  - 注意：`aiTeachRootDir` 的迁移分支、普通分支、`zoom` / `uiZoomMaximizedBoost` / `bookMarketProxy` 副作用分支都要覆盖；统一在写入 `settingsCache` 后、`return true` 前广播。
- 主窗口 `closed` → `disposeSettingsWindow()`（避免主窗销毁后留下孤儿设置窗口）。
- `before-quit` 无需额外 flush：设置写入已有 500ms 防抖 + `flushSettingsToDisk()`；设置窗口关闭即销毁，没有未提交表单。

### 5.3 Preload：`electron/preload/index.ts`

新增：

```ts
const isSettingsWindow = process.argv.includes('--settings-window')
```

暴露：

```ts
isSettingsWindow,
openSettingsWindow: (detail?: SettingsOpenDetail) => ipcRenderer.invoke('settings-window:open', detail),
onSettingsNavigate: (cb: (detail: SettingsOpenDetail) => void) => {
  const handler = (_e: unknown, p: SettingsOpenDetail) => cb(p)
  ipcRenderer.on('settings:navigate', handler)
  return () => { ipcRenderer.removeListener('settings:navigate', handler) }
},
onSettingsChanged: (cb: (p: { key: string; value: unknown }) => void) => {
  const handler = (_e: unknown, p: { key: string; value: unknown }) => cb(p)
  ipcRenderer.on('settings:changed', handler)
  return () => { ipcRenderer.removeListener('settings:changed', handler) }
},
sendMainCommand: (payload: { type: string; tab?: string; tool?: string; detail?: unknown }) => {
  ipcRenderer.send('settings-window:main-command', payload)
},
```

### 5.4 类型：`src/types/index.ts`

新增：

```ts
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

export interface SettingsWindowCommand {
  type: 'release-notes' | 'onboarding' | 'tab'
  tab?: string
  detail?: unknown
}
```

`ElectronAPI` 增加对应方法；`isSettingsWindow: boolean`。

### 5.5 渲染层：`src/settings/SettingsWindowApp.tsx`（新增）

参考 `/home/lousync/Projects/Phrontis/src/reader/ReaderWindowApp.tsx`：

- `applyAppearance()`：`getAllSettings()` → `ensurePluginThemeStyles()` → `applyThemeClass(theme)` → 写 `--font-sans` → `startDaycycleEngine()`（若主题为 daycycle）→ 清理。
- `useDataChanged('settings', applyAppearance)` + `window.api.onSettingsChanged(...)` 合并 key/value。
- 根容器：`h-screen flex flex-col bg-[var(--bg-primary)]`，不挂 `kb-app-root`，不透明。
- `<SettingsTitleBar />`：自绘标题栏（红绿灯 / 标题「设置」/ 拖拽区 / 最大化状态），参考 `ReaderTitleBar`。
- `<SettingsModule />`：复用现有设置模块（本次会改造为双栏 + 插件中心）。
- `<Toast />` + `<TooltipHost />` + `<GlobalConfirm />`。
- `window.api.onSettingsNavigate(detail)` → `navigateToSettingsSection(detail.page ?? 'appearance', detail.aiTab, detail.anchor)`。
- 跨模块动作桥：监听 `release-notes:open` / `onboarding:show` / `tab:open`，转发 `window.api.sendMainCommand(...)`；`plugins:open` 在设置窗口内跳到 `market`。

### 5.6 `src/App.tsx` 接线

- 早退分支（在 `isReaderWindow` 之后）：

```tsx
if (window.api.isSettingsWindow) {
  return <SettingsWindowApp />
}
```

- `openSettings(detail?: SettingsOpenDetail)`：
  - `window.api.openSettingsWindow(detail)`
  - 不 `setActiveTab('settings')`，不登记 `openTabs`。
- `openTab(tab)`：`if (tab === 'settings') { openSettings(); return }`；`if (tab === 'plugins') { openSettings({ page: 'market' }); return }`。
- `handleTabChange(tab)`：同上拦截 `settings` / `plugins`。
- `settings:open` 事件：解析 detail（`section` → `page` 兼容映射），调用 `openSettings(detail)`。
- `onMainCommand`：保留现有 `switch-tab`；新增 `type: 'release-notes'` / `'onboarding'` / `'tab'` 的处理（设置窗口发来的跨模块动作）。
- `case 'settings'` / `case 'plugins'`：保留为兜底（正常路径不会到达）；不删除 `SettingsModule` / `PluginsModule` 的 import，避免本次引入 bundle 结构大改。
- 修正 `src/components/shared/TitleBar.tsx:102` 的 `section:'advanced'` → `section:'about'`。

### 5.7 `src/lib/SettingsContext.tsx`

- 新增订阅：

```ts
useEffect(() => {
  const off = window.api?.onSettingsChanged?.(({ key, value }) => {
    setS(prev => ({ ...prev, [key]: value }))
  })
  return () => off?.()
}, [])
```

- `update()` 保留现有 `dataNotify('settings')`（供 Reader / DayPanel 继续全量重拉）；新通道覆盖所有 key。
- 不做全量 `getAllSettings()` 重拉，避免高频拖动 / 布局写入时抖动。

---

## 6. 设置布局改造

### 6.1 新组件

| 文件 | 职责 |
|---|---|
| `src/modules/settings/components/SettingRow.tsx`（新增） | 行式设置项：`grid-template-columns: minmax(0,1fr) 260px`；左标签 + 描述，右控件；`anchor` 属性；窄窗堆叠 |
| `src/modules/settings/components/SettingGroup.tsx`（新增） | 分组卡：标题 + 可选描述 + 子行；12px 圆角、1px 边框、`--bg-secondary` |
| `src/modules/settings/components/SettingsNav.tsx`（新增） | 左栏：搜索框 + 应用设置分组 + 插件分组 + 版本号；滚动独立 |
| `src/modules/settings/components/SettingsSearch.tsx`（新增/重构） | 左栏搜索：输入、Ctrl K、Esc 清空、按页分组结果、点击跳转 |
| `src/modules/settings/components/SettingSelectControl.tsx`（新增） | 控件版下拉：只渲染 select / 自绘 listbox，不带标题与描述 |
| `src/modules/settings/components/fields/NumberFieldControl.tsx`（新增或重构） | 控件版数值输入：步进 / 预设 / 单位；不带标题与描述 |

`SettingRow` 冻结接口：

```ts
export interface SettingRowProps {
  label: React.ReactNode
  description?: React.ReactNode
  anchor?: string
  control: React.ReactNode
  className?: string
}
export function SettingRow(props: SettingRowProps): React.ReactElement
```

`SettingGroup` 冻结接口：

```ts
export interface SettingGroupProps {
  title?: React.ReactNode
  description?: React.ReactNode
  children: React.ReactNode
  className?: string
}
export function SettingGroup(props: SettingGroupProps): React.ReactElement
```

### 6.2 对齐规格

- 行：`display: grid; grid-template-columns: minmax(0,1fr) 260px; gap: 24px; align-items: center; padding: 13px 18px; border-top: 1px solid var(--border-color);`
- 首行无上边框；hover `--bg-hover`（弱化）。
- 控件列：`display:flex; justify-content:flex-end; align-items:center; min-height:30px;`
- 下拉最大宽 260；数值步进 160；分段控件自适应；开关贴右缘。
- 标签 13.5px；描述 11.5px / `--text-muted` / 最多两行。
- 分组卡：12px 圆角；`--bg-secondary`；标题 11.5px 大写；内边距 14px 18px。
- 内容：`max-width: 760px; margin: 0 auto; padding: 30px 40px 64px;`
- 左栏：232px；搜索框 32px 高；导航项 28px 高；分组标签 10px 大写。
- 窄窗 `<760px`：行改单列，控件在描述下方、左对齐。
- 动效只走既有令牌：`kb-view-in` / `kb-pop` / `kb-chevron` / `kb-collapse`；禁止 `transition-all`。

### 6.3 `SettingsModule` 改造

`src/modules/settings/index.tsx`：

- 状态：`page: SettingsPageId`（替代 `section`）、`query`、`anchor`、`aiTab`。
- 左栏 `<SettingsNav>`；右栏 `<SettingsContent>`。
- 搜索：`query` 非空时左栏显示结果；右栏保持当前页；点击结果 `setPage` + `setAnchor` + 清 query。
- 锚点：保留现有 `setPendingAnchor` / `data-setting-anchor` / 闪烁高亮；新增 `anchor` 参数支持插件设置页。
- 页面渲染：
  - 应用设置：`AppearanceView` / `EditorView` / `GeneralView` / `DataView` / `SecurityView` / `AiToolsView` / `ShortcutsView` / `ModulesView` / `AboutView`。
  - 插件页：通过 `src/modules/settings/plugins/registry.tsx` 的 `isPluginSettingsPage` / `renderPluginSettingsPage` 分发（见 §7.4）。
- 移除右栏顶部搜索条；搜索只保留左栏一处。
- 保留 `ThemeFxLayer`（设置页背景特效）。
- 根节点 `h-full`，内容区 `flex-1 min-h-0 overflow-y-auto`（铁律 11）。

### 6.4 页面迁移清单

第一批（Agent B）：

- `AppearanceView`：主题 / 强调色 / 主题特效 / 字体 / 字号 / 密度 / 删除动画 / 图标 / 彩蛋。
- `GeneralView`：启动 / 缩放 / 最大化放大 / Workbench / 自动保存。
- `EditorView`：字体 / 字号 / 写作模式 / 行号 / 标记淡化 / 层级参考线 / 目录聚焦。
- `DataView`：备份 / 恢复 / 回收站 / 导出编码。
- `SecurityView`：删除确认 5 项 / 插件安全等级 / 强制签名 / keyring。
- `ModulesView` + `BlogView` / `ScheduleView` / `IntelView` / `ReminderView`。
- `AboutView`：版本 / 检查更新 / 镜像 / 更新说明 / 引导 / 欢迎页。
- `ShortcutsView`：保留表格形态；只改外层卡片与标题，不强行行式化。

第二批（Agent C）：

- `AiToolsView` + 6 页签：把现有 `SettingsGroup` / 行卡片统一到 `SettingRow`；复杂模型条目 / MCP / Skill 列表保留自定义区块，但外层宽度与间距对齐。

---

## 7. 插件中心

### 7.1 数据层

新增 `src/modules/settings/plugins/usePluginCenter.ts`：

- 输入：无。
- 输出：

```ts
{
  installed: PluginSummary[]
  market: PluginRegistryEntry[]
  marketLoading: boolean
  marketError: string
  refreshInstalled: () => Promise<void>
  refreshMarket: (force?: boolean) => Promise<void>
  install: (entry: PluginRegistryEntry) => Promise<void>
  installFromFile: () => Promise<void>
  uninstall: (id: string) => Promise<void>
  setEnabled: (id: string, enabled: boolean) => Promise<void>
  setGranted: (id: string, capabilities: string[]) => Promise<void>
  consent: ConsentState | null
  confirmConsent: () => Promise<void>
  cancelConsent: () => void
}
```

- 复用现有 IPC：`pluginListInstalled` / `pluginFetchRegistry` / `pluginInstall` / `pluginInstallFromFile` / `pluginUninstall` / `pluginSetEnabled` / `pluginSetGranted` / `pluginGetSettingsSchema` / `pluginGetSettingValues` / `pluginSetSettingValue` / `pluginAuditList` / `pluginGetAllowedLevels` / `pluginSetAllowedLevels`。
- 订阅 `onPluginInstalledChanged` 自动刷新。
- 从 `src/modules/plugins/index.tsx` 抽出共享元数据到 `src/modules/settings/plugins/pluginMeta.ts`：
  - `CONTRIBUTION_LABELS` / `CONTRIBUTION_HINTS`
  - `CAPABILITY_LABELS` / `CAPABILITY_DESCS`
  - `DATA_TARGETS`
  - `LEVEL_META` / `LevelBadge`（`LevelBadge` 抽到 `src/components/shared/LevelBadge.tsx`）
- 旧 `src/modules/plugins/index.tsx` 改为从新文件 import 这些常量，避免双份漂移。

### 7.2 页面

| 页面 | 文件 | 内容 |
|---|---|---|
| 核心插件管理 | `src/modules/settings/plugins/PluginOverviewPage.tsx` | 内置插件列表：图标 / 名称 / 版本 / 描述 / 启停 / 设置；空态 |
| 第三方插件管理 | 同上（`kind='third'`） | 已安装第三方插件列表：启停 / 设置 / 卸载（行内确认）；「去插件市场」「从本地 ZIP 安装」 |
| 插件市场 | `src/modules/settings/plugins/PluginMarketPage.tsx` | 搜索 / 分类 chips / 风险等级 / 插件卡片 / 安装 / 已安装 / 更新 / 详情；安装授权弹层复用现有 consent |
| 插件设置页 | `src/modules/settings/plugins/PluginSettingsPage.tsx` | 插件头部（图标 / 名称 / 版本 / 作者 / 风险 / 启停 / 卸载）+ `PluginSettingsForm` + 能力与授权 + 提供的内容 / 导入 + 最近活动；无设置时显示「该插件没有声明设置」 |
| 插件中心注册 | `src/modules/settings/plugins/registry.tsx` | 冻结接口：`usePluginNavGroups()` / `isPluginSettingsPage(page)` / `renderPluginSettingsPage(page)` |

冻结接口：

```tsx
export interface SettingsPluginNavItem {
  id: string          // 'market' | 'core-plugins' | 'third-party' | `plugin:${string}`
  label: string
  icon?: React.ReactNode
  badge?: string
  status?: 'on' | 'off'
}
export interface SettingsPluginNavGroup {
  label: string
  items: SettingsPluginNavItem[]
}
export function usePluginNavGroups(): SettingsPluginNavGroup[]
export function isPluginSettingsPage(page: string): boolean
export function renderPluginSettingsPage(page: string): React.ReactNode
```

- `SettingsModule` 只依赖这三个导出；插件内部状态全部留在 `plugins/` 目录。
- 插件设置页的锚点：`data-setting-anchor={`plugin:${pluginId}:${setting.key}`}`；搜索项 id 同锚点。
- 插件市场页的插件卡片：安装 / 已安装 / 已禁用 / 更新；安装后左栏出现该插件设置页。
- 插件设置页的启用开关、卸载、能力授权、知识包导入沿用现有逻辑；不新增 IPC。

### 7.3 搜索

- `SettingsSearch` 的索引 = 应用设置项 + 插件项：
  - 插件名称 / 描述 → `page: 'plugin:<id>'`（无 anchor）。
  - 插件设置项 → `page: 'plugin:<id>'`，`anchor: 'plugin:<id>:<key>'`。
  - 插件市场条目 → `page: 'market'`（无 anchor）。
- `usePluginSearchItems()`（在 `plugins/registry.tsx` 内）加载已安装插件 + `pluginGetSettingsSchema`，返回 `SettingItem` 兼容项；加载失败静默降级为只搜应用设置。
- 搜索结果显示父级：`核心插件` / `第三方插件` / `插件市场` / 插件名。
- 点击结果：设置 `page` + `anchor`，渲染后滚动 + `setting-anchor-flash`。

### 7.4 旧插件模块处理

- `src/lib/appModules.ts`：`plugins` 改为 `{ id:'plugins', label:'插件', bar:false, tile:false, palette:false }`（保留 TabName 覆盖，不再作为入口）。
- `src/lib/appModules.ts`：`RAIL_MODULE_IDS` 移除 `'plugins'`。
- `src/components/shared/ActivityBar.tsx`：`RAIL_BUTTONS` 移除 plugins 项。
- `src/App.tsx`：`openTab('plugins')` / `handleTabChange('plugins')` → `openSettings({ page:'market' })`；`plugins:open` 事件 → 设置窗口 market。
- `src/modules/plugins/index.tsx`：保留，作为兜底；不再有可见入口。等新插件中心验收后，另版本删除。
- `src/lib/workbenchLayout.ts`：`WORKBENCH_TABBAR_EXCLUDED` 保留 `plugins`（路由身份），不影响。
- 契约同步：`verify-startup-tab.mjs` 的 `TILE_MODULE_IDS` / `PALETTE_MODULES` 快照；`verify-workbench-shell.mjs` 的 rail 断言；`verify-plugin-icons.mjs` 如读 `ActivityBar` 的插件图标。

---

## 8. 跨窗口导航与动作

### 8.1 主窗口 → 设置窗口

所有入口改为 `openSettings(detail)`：

| 入口 | detail |
|---|---|
| 活动栏底部设置按钮 | `{}`（打开上次页面或外观） |
| 命令面板「打开 设置」 | `{}` |
| `settings:open` 事件 | `{ page: section, aiTab, anchor }` |
| AI 助手 / 对话 / 划词翻译未配模型 | `{ page:'aiTools', aiTab:'models' }` |
| AI 教学空态「打开设置 · 模型」 | `{ page:'aiTools', aiTab:'models' }` |
| 标题栏更新面板「去设置页管理」 | `{ page:'about' }`（修正 `advanced`） |
| 情报顶栏齿轮 | `{}` |
| 博客模板「管理模板」 | `{ page:'modules' }` |
| `plugins:open` / `openTab('plugins')` | `{ page:'market' }` |

### 8.2 设置窗口 → 主窗口

设置窗口监听并转发：

- `release-notes:open` → `sendMainCommand({ type:'release-notes' })`
- `onboarding:show` → `sendMainCommand({ type:'onboarding' })`
- `tab:open`（用量看板）→ `sendMainCommand({ type:'tab', tab: detail.tab })`
- `plugins:open` → 设置窗口内 `navigateToSettingsSection('market')`，不转发。
- `settings:open` → 设置窗口内导航，不转发。

`App.tsx` 的 `onMainCommand` 增加对应分支：

```ts
if (p?.type === 'release-notes') { openTab('releaseNotes'); return }
if (p?.type === 'onboarding') { window.dispatchEvent(new CustomEvent('onboarding:show')); return }
if (p?.type === 'tab' && isTabName(p.tab)) { openTab(p.tab); return }
```

### 8.3 快捷键

- 在 `src/lib/commandRegistry.ts` 增加全局命令 `open-settings`，键位 `Ctrl+,`。
- `App.tsx` 的全局 keydown / command dispatcher 调用 `openSettings()`。
- 同步 `ShortcutsView`（自动来自 registry）、`verify-commands-registry.mjs`、`verify-shortcuts-table.mjs`、`resources/help/键盘快捷键.md`。
- 设置窗口内 `Esc`：搜索有内容 → 清空；否则关闭窗口（`window.api.close()` 或标题栏关闭按钮同一路径）。

---

## 9. 文案口径（本次执行）

### 9.1 删除：原型专用

- `独立设置窗口 · 交互原型`
- `拖动标题栏移动窗口 · 双击最大化 / Ctrl K 聚焦搜索 · 左上红点关闭窗口`
- `布局对比` + `现状 / 改后`
- `现状：控件宽度与位置不统一，条目左缘 / 右缘都不对齐。`
- `改后：统一两列网格，控件右缘对齐；窄窗自动上下堆叠。`
- 所有 `原型：...` Toast

### 9.2 删除：技术实现细节

- `数据源为 commandRegistry`
- `插件未在 manifest 的 contributes.settings 中提供设置项。`
- `S / A 为纯数据或声明式；B / C 可执行代码或访问仓库。`（改 ⓘ 或删）
- `插件只能使用这里列出的能力；修改需重新授权。`（改 ⓘ 或删）
- `安装后可在左侧「第三方插件」中找到它的设置页。`
- `安装前会展示能力与风险等级。`
- `安装前请确认能力与风险等级；`（保留「卸载插件不会删除已导入的知识库内容」或放 ⓘ）

### 9.3 删除：重复副标题 / 无信息量说明

- 只复述标题的页面副标题：`主题、字体与界面密度`、`启动、缩放与基础行为`、`字体、写作模式与侧栏辅助`、`备份、回收站与导出`、`删除确认与插件安全策略`、`版本、更新与新手引导`。
- `核心插件` 副标题：`随应用内置的插件；可停用，但不会从安装列表中消失。`
- `第三方插件` 副标题：`从插件市场安装的社区插件；可停用或卸载。`
- `插件市场` 副标题：`从 GitHub 安装社区插件；安装前会展示能力与风险等级。`
- `隐藏彩蛋` 的说明：`输入口令激活角标；界面不提供任何提示。`
- `当前版本` 的说明：`Phrontis 桌面版。`
- `插件已禁用：设置仍可编辑，启用后生效。` → 只留状态 `插件已禁用`。
- `该插件没有声明设置` 的第二行技术解释。

### 9.4 保留

- 每个设置项的一行行为描述（例：`深色 / 浅色配色，以及插件提供的主题包。`）——这是原型风格的一部分；控制在一行，长解释进 `HelpHint` / ⓘ。
- 状态 / 数据：`内置`、`第三方`、`S/A/B/C 级`、`已安装`、`已禁用`、版本、作者、插件来源。
- 安全提示：`卸载插件不会删除已导入的知识库内容`（保留一句，放插件市场页脚或 ⓘ）。
- 空态：`暂无插件`、`没有找到匹配的设置`、`该插件没有声明设置`（只留标题句）。

### 9.5 契约负向断言

`verify-settings-layout.mjs` 增加负向断言，防止上述文案回归：

- 不包含 `原型`、`布局对比`、`现状：控件`、`改后：统一两列`。
- 不包含 `commandRegistry`、`manifest`、`contributes.settings`。
- 不包含 `安装后可在左侧`、`安装前会展示`。
- 不包含 `Phrontis 桌面版`、`输入口令激活角标`。

---

## 10. 文件所有权（子代理并行）

> 并行期间不 commit、不切分支、不跑 `npm run build`；各自只跑自己范围的 `tsc`。主会话统一 review + 提交。

| 线 | 独占文件 | 禁止触碰 |
|---|---|---|
| **A · 窗口与路由** | `electron/main/settingsWindow.ts`（新）、`electron/main/index.ts`、`electron/main/windowBus.ts`、`electron/lib/windowChrome.ts`（新，可选）、`electron/preload/index.ts`、`src/types/index.ts`、`src/lib/ipc.ts`、`src/App.tsx`、`src/settings/**`（新）、`src/lib/SettingsContext.tsx` | `src/modules/settings/**`、`src/modules/plugins/**`、`src/styles/index.css`、`.AGENT/scripts/**` |
| **B · 设置壳与普通页** | `src/modules/settings/index.tsx`、`sections.tsx`、`components/SettingRow.tsx`（新）、`components/SettingGroup.tsx`（新）、`components/SettingsNav.tsx`（新）、`components/SettingsSearch.tsx`（新）、`components/SettingSelectControl.tsx`（新）、`components/fields/NumberFieldControl.tsx`（新）、`views/AppearanceView.tsx`、`views/EditorView.tsx`、`views/GeneralView.tsx`、`views/DataView.tsx`、`views/SecurityView.tsx`、`views/ShortcutsView.tsx`、`views/ModulesView.tsx`、`views/BlogView.tsx`、`views/ScheduleView.tsx`、`views/IntelView.tsx`、`views/ReminderView.tsx`、`views/AboutView.tsx`、`src/styles/index.css` | `src/modules/settings/plugins/**`、`src/modules/settings/views/AiToolsView.tsx`、`src/modules/settings/views/Ai*Tab.tsx`、`electron/**`、`src/App.tsx`、`src/types/index.ts`、`src/lib/ipc.ts` |
| **C · 插件中心与 AI 页** | `src/modules/settings/plugins/**`（新）、`src/modules/settings/views/AiToolsView.tsx`、`AiModelsTab.tsx`、`AiPermissionsTab.tsx`、`AiTeachingView.tsx`、`AiToolsAdvanced.tsx`、`AiUsageTab.tsx`、`src/modules/plugins/PluginSettingsForm.tsx`、`src/modules/plugins/pluginMeta.ts`（新）、`src/components/shared/LevelBadge.tsx`（新）、`src/modules/plugins/index.tsx`（仅 import 改为新 meta） | `src/modules/settings/index.tsx`、`src/modules/settings/components/SettingRow.tsx`、`src/modules/settings/components/SettingGroup.tsx`、`src/styles/index.css`、`electron/**`、`src/App.tsx` |
| **D · 文档与契约** | `.AGENT/scripts/settings/**`、`.AGENT/scripts/plugins/**`、`.AGENT/scripts/startup-tab/**`、`.AGENT/scripts/workbench-shell/**`、`docs/settings-window-and-plugin-center-plan.md`、`CHANGELOG.md`、`docs/ui-updates.md`、`resources/help/**`、`electron/lib/releaseNotes/data.ts`（重跑生成） | 所有 `src/**`、`electron/**`（除 releaseNotes 生成物） |

### 10.1 冻结接口（跨线）

```ts
// src/types/index.ts（A 写，B/C 只读）
export type SettingsPageId = SettingsSection | 'market' | 'core-plugins' | 'third-party' | `plugin:${string}`
export interface SettingsOpenDetail { page?: SettingsPageId; aiTab?: AiTab; anchor?: string }
export interface SettingsChangedPayload { key: string; value: unknown }

// src/modules/settings/components/SettingRow.tsx（B 写，C 用）
export interface SettingRowProps {
  label: React.ReactNode
  description?: React.ReactNode
  anchor?: string
  control: React.ReactNode
  className?: string
}
export function SettingRow(props: SettingRowProps): React.ReactElement

// src/modules/settings/components/SettingGroup.tsx（B 写，C 用）
export interface SettingGroupProps {
  title?: React.ReactNode
  description?: React.ReactNode
  children: React.ReactNode
  className?: string
}
export function SettingGroup(props: SettingGroupProps): React.ReactElement

// src/modules/settings/plugins/registry.tsx（C 写，B 用）
export interface SettingsPluginNavItem {
  id: string
  label: string
  icon?: React.ReactNode
  badge?: string
  status?: 'on' | 'off'
}
export interface SettingsPluginNavGroup { label: string; items: SettingsPluginNavItem[] }
export function usePluginNavGroups(): SettingsPluginNavGroup[]
export function isPluginSettingsPage(page: string): boolean
export function renderPluginSettingsPage(page: string): React.ReactNode
```

### 10.2 并行顺序

1. **A 先落窗口壳 + 路由 + 同步**：`SettingsWindowApp` 可以先渲染现有 `SettingsModule`，保证窗口能开、能聚焦、能关、主题正确。
2. **B 落 `SettingRow` / `SettingGroup` / `SettingsNav` / `SettingsSearch`**，先迁 `AppearanceView` / `GeneralView` / `EditorView`，再迁其余普通页。
3. **C 在 B 的 `SettingRow` / `SettingGroup` 接口就绪后落插件中心与 AI 页**；`registry.tsx` 的冻结接口先写空实现，B 可以接上。
4. **D 在 A/B/C 代码基本稳定后补契约、文档、帮助、CHANGELOG、release notes**；契约脚本可以先写骨架，最后统一跑。

---

## 11. 契约与验证

### 11.1 新增

- `.AGENT/scripts/settings/verify-settings-window.mjs`
  - 主进程存在 `--settings-window`、`settingsWindow.ts` 单例 / 聚焦 / 关闭销毁 / bounds。
  - `settings:set` 成功后广播 `settings:changed`。
  - `App.tsx` 有 `isSettingsWindow` 早退；`openTab` / `handleTabChange` 拦截 `settings` / `plugins`。
  - 设置不再登记 `openTabs`。
- `.AGENT/scripts/settings/verify-settings-layout.mjs`
  - `SettingRow` 网格 `minmax(0,1fr) 260px`；内容 `max-width: 760px`；左栏 232px。
  - 搜索在左栏；`data-setting-anchor` 保留；窄窗堆叠。
  - 负向断言：§9.5 的文案不得出现；不得新增 `transition-all`。
- `.AGENT/scripts/settings/verify-plugin-center.mjs`
  - 左栏有 `核心插件` / `第三方插件` / `插件市场`。
  - `registry.tsx` 导出冻结接口；`SettingsModule` 使用它们。
  - `plugins` 不再在 `RAIL_MODULE_IDS` / `RAIL_BUTTONS`；`openTab('plugins')` → `openSettings({ page:'market' })`。
  - 插件设置页有 `plugin:<id>:<key>` 锚点；插件市场有安装 / 已安装 / 已禁用状态。
  - 旧 `plugins` 模块仍保留为兜底。

### 11.2 更新

- `.AGENT/scripts/startup-tab/verify-startup-tab.mjs`：`TILE_MODULE_IDS` / `PALETTE_MODULES` 快照。
- `.AGENT/scripts/workbench-shell/verify-workbench-shell.mjs`：rail 按钮 / 设置按钮断言。
- `.AGENT/scripts/commands/verify-commands-registry.mjs` / `verify-palette-channels.mjs`：新增 `open-settings` 命令。
- `.AGENT/scripts/settings/verify-shortcuts-table.mjs`：新增 `Ctrl+,`。
- `.AGENT/scripts/settings/verify-ai-tab-anchors.mjs` / `verify-ai-views-disclosure.mjs` / `verify-model-page-rework.mjs`：AI 视图路径 / 结构若变化。
- `.AGENT/scripts/daycycle/verify-daycycle.mjs`：设置左栏 `kb-glass-chrome` 若移除。
- `.AGENT/scripts/tooltip/verify-tooltip.mjs`：设置组件路径若移动。
- `.AGENT/scripts/plugins/verify-plugin-selftest.mjs` / `verify-mascot.mjs` / `verify-plugin-icons.mjs`：插件文件移动 / 入口变化。

### 11.3 最终门禁

```bash
npx tsc --noEmit -p tsconfig.node.json
npx tsc --noEmit -p tsconfig.web.json
npm run build
node .AGENT/scripts/settings/verify-settings-window.mjs
node .AGENT/scripts/settings/verify-settings-layout.mjs
node .AGENT/scripts/settings/verify-plugin-center.mjs
node .AGENT/scripts/settings/verify-ai-tab-anchors.mjs
node .AGENT/scripts/settings/verify-ai-views-disclosure.mjs
node .AGENT/scripts/settings/verify-model-page-rework.mjs
node .AGENT/scripts/settings/verify-shortcuts-table.mjs
node .AGENT/scripts/startup-tab/verify-startup-tab.mjs
node .AGENT/scripts/workbench-shell/verify-workbench-shell.mjs
node .AGENT/scripts/ai-teaching/verify-all-p0.mjs
node .AGENT/scripts/release-notes/verify-release-notes.mjs
node .AGENT/scripts/help-kb/verify-help-retrieval.mjs
```

---

## 12. 实施顺序与提交

1. **A**：窗口壳 + 路由 + 同步 + `SettingsWindowApp`（先用现有 `SettingsModule` 渲染）。
2. **B**：`SettingRow` / `SettingGroup` / `SettingsNav` / `SettingsSearch` + 普通页迁移。
3. **C**：插件中心 + AI 页迁移 + 旧插件入口隐藏。
4. **D**：契约、帮助、CHANGELOG、ui-updates、release notes。
5. 主会话：review、tsc、build、全量契约、真机验收、commit（不 push）。

提交拆分建议：

- `feat(settings): 独立设置窗口 + 跨窗口同步（v3.67.0）`
- `feat(settings): Obsidian 式双栏布局 + 行式设置项（v3.67.0）`
- `feat(plugins): 插件市场迁入设置 + 插件设置独立页（v3.67.0）`
- `docs: 设置窗口 / 插件中心帮助与契约（v3.67.0）`

版本号：`package.json` → `3.67.0`；`CHANGELOG.md` 新增 v3.67.0 段；重跑 `.AGENT/scripts/release-notes/build-release-notes.mjs`。

---

## 13. 风险与取舍

1. **`App.tsx` 保活 / `activeTab` 耦合**：保留 `settings` 路由身份，只拦截打开动作；`case 'settings'` 作为兜底，不删 `SettingsModule` import。风险最低。
2. **跨窗口同步**：新通道只做 key/value 合并，不整量重拉；保留旧 `dataNotify('settings')` 给 Reader / DayPanel。避免高频写入抖动。
3. **插件中心与旧模块双份**：旧 `plugins` 模块保留为兜底，新中心复用 IPC 与元数据；等验收后再删旧模块，避免一次性大重构。
4. **插件设置搜索异步**：`usePluginSearchItems` 失败静默降级；不阻塞设置首屏。
5. **AI 页体量大**：先统一外层宽度 / 行式项，复杂模型 / MCP / Skill 区块保留自定义布局；不在本次强行全部行式化。
6. **契约路径快照**：设置 / 插件文件移动会触发多份路径契约；D 统一更新，避免逐个踩。
7. **设置窗口主题 / daycycle / 缩放**：独立窗口不会自动继承主窗口的 App 层效果；`SettingsWindowApp` 必须自己 `applyAppearance` + `applyUiZoomTo` + daycycle engine，否则会出现「设置窗口主题不跟」。
8. **无仓库场景**：设置窗口可以打开；备份 / 欢迎页导入等动作沿用现有降级 / Toast。
9. **`SettingSelect` 改造面**：新增 `SettingSelectControl`，保留旧 `SettingSelect` 兼容；逐页迁移，避免一次性改爆所有 call site。

---

## 14. 验收清单

- [ ] 设置窗口：单例、非模态、关闭销毁、重复打开聚焦、位置尺寸记忆、首次居中。
- [ ] 设置窗口：主题 / 字体 / 插件主题 / UI 缩放 / daycycle 与主窗口一致。
- [ ] `Ctrl+,` 打开；`Esc` 先清搜索再关窗。
- [ ] 左栏：搜索在顶部；应用设置 9 类 + 核心插件 + 第三方插件 + 插件市场；滚动独立。
- [ ] 右栏：`max-width: 760px`；分组卡；行式设置项控件右缘对齐；窄窗堆叠。
- [ ] 搜索：命中应用设置 / 插件 / 插件设置 / 市场；点击跳转 + 滚动高亮。
- [ ] 插件市场：搜索 / 分类 / 风险等级 / 安装 / 已安装 / 已禁用 / 更新 / 本地 ZIP。
- [ ] 插件设置：每个插件独立页；启停 / 卸载 / 能力授权 / 声明式设置 / 知识包导入。
- [ ] 旧插件入口：活动栏 / 左栏书签 / 磁贴 / 命令面板不再出现独立「插件」；`plugins:open` 打开设置市场。
- [ ] 跨窗口：设置窗口改主题 / 普通设置 → 主窗口即时生效；主窗口改设置 → 设置窗口即时生效。
- [ ] 文案：§9 的删除项不出现；短描述保留；长解释进 ⓘ。
- [ ] 契约 / tsc / build / release notes / help retrieval 全绿。
- [ ] 帮助手册同步：设置窗口、插件市场、插件设置路径。
- [ ] 真机验收：Windows 下打开设置窗口、拖动 / 最大化 / 关闭、主题切换、插件安装 / 卸载。

---

## 15. 待确认（实现前必须回答）

> 以下问题在原型讨论中已给默认值；实现时按默认值执行，若用户改口再调整。

1. 左栏 IA：应用设置 / 核心插件 / 第三方插件 / 插件市场 —— **按原型**。
2. 插件市场位置：第三方插件组底部 —— **按原型**。
3. 插件设置页：每插件独立页 —— **按原型**。
4. 旧「插件」模块：保留路由身份、隐藏独立入口、等新中心验收后再删 —— **默认**。
5. 描述文案：短描述常显 + 长解释 ⓘ —— **默认**。
6. 窗口参数：非模态单例、1040×720、最小 820×560、`Ctrl+,` —— **默认**。

---

## 16. 实施记录（2026-12-09，D 线补写）

> 本节只记录落地结果与偏差，不改 §1–§15 的方案结论。

### 16.1 落地文件

| 线 | 文件 |
|---|---|
| 主进程 | `electron/main/settingsWindow.ts`（新）、`electron/main/index.ts`、`electron/main/windowBus.ts`、`electron/preload/index.ts` |
| 渲染入口 | `src/settings/SettingsWindowApp.tsx`（新）、`src/settings/SettingsTitleBar.tsx`（新）、`src/App.tsx`、`src/lib/SettingsContext.tsx`、`src/lib/ipc.ts`、`src/types/index.ts` |
| 设置壳 | `src/modules/settings/index.tsx`、`sections.tsx`、`components/SettingRow.tsx`、`SettingGroup.tsx`、`SettingsNav.tsx`、`SettingsSearch.tsx`、`SettingSelectControl.tsx`、`fields/NumberFieldControl.tsx` |
| 插件中心 | `src/modules/settings/plugins/{registry.tsx,usePluginCenter.ts,PluginOverviewPage.tsx,PluginMarketPage.tsx,PluginSettingsPage.tsx,pluginMeta.ts,pluginNav.ts}`（新）、`src/modules/plugins/{PluginSettingsForm.tsx,index.tsx,pluginMeta.ts}`、`src/components/shared/LevelBadge.tsx` |
| 入口收口 | `src/lib/appModules.ts`（plugins 三标记全 false、RAIL_MODULE_IDS 去 plugins）、`src/components/shared/ActivityBar.tsx`（RAIL_BUTTONS 去 plugins）、`src/lib/commandRegistry.ts`（新增 `open-settings` / `Ctrl+,`） |

### 16.2 契约结果（D 线跑过的）

- `verify-settings-window.mjs`：74 PASS / 0 FAIL。
- `verify-settings-layout.mjs`：45 PASS / 0 FAIL。
- `verify-plugin-center.mjs`：55 PASS / 0 FAIL。
- `verify-ai-tab-anchors.mjs`：107 PASS / 0 FAIL（需按头注先 esbuild 打包）。
- `verify-ai-views-disclosure.mjs`：30 PASS / 0 FAIL（白名单补「尚未授权写文件或执行命令」状态行）。
- `verify-model-page-rework.mjs`：45 PASS / 0 FAIL。
- `verify-shortcuts-table.mjs`：64/64 PASS（新增 J 组 Ctrl+,；修正 ReaderShell `!e.shiftKey` 被误判成 Ctrl+Shift+S 的假阳性）。
- `verify-startup-tab.mjs`：26 PASS / 0 FAIL；`verify-workbench-shell.mjs`：275 PASS / 0 FAIL（rail 去 plugins、N12 窗口放宽）。
- `verify-commands-registry.mjs`：PASS —— 60 条命令 / 16 条 palette / 65 个代码锚（A 线已随 App.tsx 移位重算行号）/ 手册表格同步。
- `verify-plugin-icons.mjs`：19/20，`src/modules/settings/plugins/registry.tsx` 的「第三方插件」组图标用了 lucide `Puzzle`，违反「插件概念图标 = 箱子」契约（应换 `PluginIcon`）。

### 16.3 已知偏差（不改方案结论，交主会话处理）

1. `package.json` 仍为 `3.66.0`；`CHANGELOG` 的 v3.67.0 与 `electron/lib/releaseNotes/data.ts`（124 版本）已就位，抬版本由主会话执行。
2. `verify-plugin-icons.mjs`：19/20，`src/modules/settings/plugins/registry.tsx` 的「第三方插件」组图标用了 lucide `Puzzle`，违反「插件概念图标 = 箱子」契约（应换 `PluginIcon`）。
3. `verify-commands-render.mjs` 在 Linux 下找不到 Windows 版 esbuild（`node_modules/@esbuild/win32-x64`），属环境限制，非本次改动。
