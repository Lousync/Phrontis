# 单文件阅读器窗口（v3.66.0）实现方案

> 状态：已确认原型，进入实现。
> 原型：`/home/lousync/Projects/Phrontis/tmp/reader-window-proto/index.html`（用户已验收）。
> 分支：`v3.66.0`（从 `v3.64.1` 切出；导图 v3.65.0 已先提交）。
> 版本拆分（2026-12-09 拍板）：思维导图 = v3.65.0，单文件阅读器 = v3.66.0。
> F-7 note-load 诊断已作为单独 chore 提交，不再与阅读器混提。

## 1. 目标与边界

### 1.1 目标

在 Windows 资源管理器里对 `.md` / `.txt` / `.pdf` / `.epub` / `.fb2` / `.fbz` / `.cbz` 使用「打开方式 → Phrontis」，弹出一个独立阅读器窗口：

- 一个窗口只显示一个文件；可同时开多个窗口；同一文件重复打开时聚焦已有窗口。
- 窗口内没有 Tab 栏、没有 ActivityBar、没有模块切换、没有仓库选择页。
- `.md` 默认 Typora 式即时渲染，可切源码；`.txt` 可编辑；`.pdf` 是 PDF 阅读器（左侧缩略图）；`.epub` 等是电子书阅读器（左侧章节大纲）。
- 保存沿用 1s 防抖 + `expectedMtimeMs` 冲突检测；磁盘被外部修改时给行内冲突条，不弹模态。
- 外部 PDF/EPUB 的阅读进度、缩放、页码存全局 `userData`，不进仓库。
- 窗口内零说明性文字：只保留文件名/书名/章节名、页码等数据、菜单命令、以及用户明确要求的「文件 / 大纲」导航词。

### 1.2 非目标（第一版不做）

- 不做 docx / pptx / 图片 / xmind 的独立阅读器；只注册上述文本与电子书格式。
- 不做「外部文件导入仓库」。
- 不做外部文件的摘录、书签、AI 检索、反链、知识库索引。
- 不做 macOS `open-file` / Linux MIME 的完整适配（Windows 为主；`fileAssociations` 配置本身跨平台，但验收只要求 Windows）。
- 不把外部文件写进 `.knowbase`，不补 frontmatter，不改写正文之外的任何文件。
- 不在阅读器窗口里放 AI 助手、模块导航、更新入口、主题常驻按钮。

### 1.3 已拍板的关键决策

| 决策 | 结论 |
|---|---|
| 冷启动 | 只弹阅读器窗口；不创建主窗口、不建托盘；关掉最后一个阅读器且从未显示过主窗口 → 退出 |
| 窗口关闭 | **阅读器窗口 close = 彻底销毁 BrowserWindow + 释放 session/watcher，绝不 `hide()` 挂后台**；只有主窗口保留现有「关闭到托盘」行为 |
| 仓库内文件 | 按入口区分：系统「打开方式」= 独立窗口；应用内双击 = 主窗口 |
| md 默认形态 | Typora 式即时渲染，菜单可切源码 |
| TXT | 可编辑 |
| 外部文件进度 | 全局 `userData`，按文件 key 存 |
| 注册格式 | `.md .markdown .txt .pdf .epub .fb2 .fbz .cbz` |
| 链接/侧栏 | MD 顶部「文件 / 大纲」两个按钮，同一时间只显示一种；文件态是同目录其他零散文件块状列表；PDF 左侧缩略图；EPUB 左侧章节大纲 |
| 文件列表点击 | 在当前窗口切换文档（Typora 式），不新开窗口 |
| 窗口外观 | 自绘无边框；三个圆点 + 居中文件名 + 一个「…」；无更新/主题/置顶常驻入口 |

## 2. 架构总览

```
资源管理器 / 命令行
  └─ Phrontis.exe <file...>
       ├─ 首次启动：app.whenReady → parseReaderFileArgs(argv)
       │    ├─ 有支持的文件 → 仅创建 ReaderWindow（readerOnlyMode = true）
       │    └─ 无文件 → 走现有主窗口流程
       └─ 已有实例：second-instance(event, argv) → parseReaderFileArgs(argv)
            ├─ 有文件 → openReaderWindow(file)（主窗口保持原状）
            └─ 无文件 → showMainWindow()

ReaderWindow（N 个 BrowserWindow，同一主进程）
  ├─ preload 读取 --reader-window / --reader-session=<id>
  ├─ additionalArguments 注入 sessionId（不传绝对路径）
  ├─ ReaderWindowApp（App.tsx 根部早退）
  └─ reader:* IPC → 主进程 ReaderSession 注册表
       ├─ 会话校验：sessionId + event.sender.id
       ├─ 文件读写：复用 workspaceManager 的 read/write/range/detectConflict
       ├─ 目录同级：reader:listSiblings / reader:switchTo（只回 opaque id）
       ├─ 外部进度：userData/reader-external-state.json
       └─ 文件监听：fs.watch(dir) → reader:external-change
```

### 2.1 三条硬约束

1. **渲染层不接触绝对路径。** 阅读器窗口只拿到 `sessionId`、`fileKey`、文件名、扩展名、目录名（basename of dir）和不透明的同级 id；绝对路径只在主进程 `ReaderSession` 里。
2. **单进程多窗口。** 保持 `requestSingleInstanceLock()`；不开多进程，避免仓库写盘与广播分裂。
3. **不改仓库数据。** 外部文件读写走独立 `reader:*` 通道，不经过 `requireInside`，也不进 `.knowbase`；AI 工具没有这些通道。

## 3. 分支、版本与工作区

- 分支：`v3.66.0`（已从 `v3.64.1` 切出；v3.65.0 为导图版本）。
- 版本：收尾时把 `package.json` 的 `version` 抬到 `3.66.0`。
- `CHANGELOG.md` 新增 `3.66.0` 段；重跑 `.AGENT/scripts/release-notes/build-release-notes.mjs`。
- 帮助手册新增 `resources/help/单文件阅读器.md`；跑 `.AGENT/scripts/help-kb/verify-help-retrieval.mjs`。
- 不 push；本地 commit 可做。

## 4. 主进程实现

### 4.1 新增文件

| 文件 | 职责 |
|---|---|
| `electron/lib/readerArgs.ts` | 纯函数：从 `process.argv` / `second-instance` argv 提取支持的文件路径；`--reader-file <path>` 测试入口 |
| `electron/lib/readerSession.ts` | ReaderSession 注册表、文件读写、同级列表、切换、外部进度、看守 |
| `electron/lib/readerExternalState.ts` | `userData/reader-external-state.json` 读写（纯函数 + 防抖 flush） |
| `electron/main/readerWindow.ts` | 创建/聚焦/关闭 ReaderWindow；处理 reader IPC；绑定窗口生命周期；窗口 bounds 持久化 |
| `electron/lib/readerFileWatch.ts`（可选，合并进 session） | 外部文件监听与 self-write 抑制 |

### 4.2 `electron/lib/readerArgs.ts`

```ts
export const READER_EXTS = ['.md', '.markdown', '.txt', '.pdf', '.epub', '.fb2', '.fbz', '.cbz'] as const

export interface ParseReaderArgsOptions {
  isPackaged: boolean
  exists?: (p: string) => boolean
  cwd?: string
}

/** 返回去重后的绝对路径；不存在/不支持/参数开关一律忽略 */
export function parseReaderFileArgs(argv: string[], opts: ParseReaderArgsOptions): string[]
```

规则：

- packaged：`argv.slice(1)`；dev：`argv.slice(2)`。
- 支持 `--reader-file <path>` / `--reader-file=<path>`（仅用于开发与自动化测试）。
- 过滤以 `-` 开头的开关、Electron 注入参数、空串。
- 绝对路径优先；相对路径按 `cwd` 解析（仅 `--reader-file` 允许，系统关联总是绝对）。
- 扩展名大小写不敏感；`existsSync` 为真；`statSync().isFile()` 为真。
- 去重（Windows 大小写不敏感；用 `path.resolve` + `toLowerCase()` 作为 key）。
- 不做支持范围外的兜底；不支持的文件直接忽略，不报错。

### 4.3 `electron/lib/readerSession.ts`

```ts
export interface ReaderSession {
  id: string                 // randomUUID
  absPath: string            // realpath 后
  fileKey: string            // sha1(realpath).slice(0, 16)
  meta: ReaderFileMeta
  siblings: Map<string, string> // opaque siblingId -> absPath
  ownerWebContentsId: number
  watcher: fs.FSWatcher | null
  watchDebounce: NodeJS.Timeout | null
  selfWriteUntil: number
  lastKnownMtimeMs: number
}
```

职责：

- `createSession(absPath, ownerWebContentsId)`：`realpathSync`、`lstat` 拒绝目录/非普通文件/符号链接；生成 id/fileKey；读 meta；启动 watcher。
- `getMeta(sessionId)`：返回 `ReaderFileMeta`（含 siblings）。
- `read(sessionId)`：复用 `readWorkspaceFile(absPath)`；返回内容、mtime、size、editable、truncated；不拆分 frontmatter。
- `write(sessionId, content, expectedMtimeMs)`：`detectConflict(absPath, expectedMtimeMs)`；冲突返回 `{ ok:false, conflict:true, diskMtimeMs, diskSize }`；成功走 `writeWorkspaceFile(absPath, content)`；更新 `lastKnownMtimeMs`、`selfWriteUntil = Date.now() + 1200`。
- `readRange` / `readRangeBytes`：复用 `readWorkspaceRange` / `readWorkspaceRangeBytes`；扩展名白名单必须与仓库侧一致；限制单次长度。
- `listSiblings(sessionId)`：读同目录，过滤目录、隐藏文件（`.` 开头）、符号链接、不支持扩展名、当前文件；按文件名排序；为每个文件生成 opaque id（`sha1(absPath).slice(0, 16)`），写入 `siblings`。
- `switchTo(sessionId, siblingId)`：先 flush? 渲染层负责写盘；主进程只切换 `absPath/fileKey/meta`，重新 list，重启 watcher，更新窗口标题与 registry；返回新 meta。
- `getState(sessionId)` / `patchState(sessionId, patch)`：读写外部进度；`expectedUpdatedAt` 乐观锁；冲突时返回磁盘状态。
- `showInFolder(sessionId)`：`shell.showItemInFolder(absPath)`。
- `disposeSession(sessionId)`：关 watcher、清 timer、删 registry。
- `assertOwner(sessionId, sender)`：`session.ownerWebContentsId === sender.id`；否则拒绝。
- watcher：监听 `dirname(absPath)`，`fs.watch(dir, { persistent: false })`，回调按 basename 过滤，300ms 防抖；`selfWriteUntil` 内忽略；发送 `reader:external-change`，payload `{ mtimeMs, size, missing? }`。
- 单文件删除：发送 `missing: true`；渲染层显示冲突条或只读态。

### 4.4 `electron/lib/readerExternalState.ts`

- 路径：`join(app.getPath('userData'), 'reader-external-state.json')`。
- 结构：

```json
{
  "version": 1,
  "files": {
    "<fileKey>": {
      "name": "示例.md",
      "kind": "md",
      "updatedAt": "2026-12-08T10:00:00.000Z",
      "page": 3,
      "zoom": 1.2,
      "scrollTop": 0,
      "cursorOffset": 0,
      "cfi": null,
      "fontScale": 1
    }
  }
}
```

- 读：启动时懒加载；写：内存更新 + 500ms 防抖 flush，退出前 flush。
- 读路径不抛错；写失败只 `console.warn`，不打断阅读。
- 用 phrontis-core 的全局 jsonStore 口径（`readJson` / `writeJsonOrThrow`），不要自造第二套原子写。
- key 只存 `fileKey`，不存绝对路径；`name` 仅用于调试。

### 4.5 `electron/main/readerWindow.ts`

#### 4.5.1 窗口创建

```ts
new BrowserWindow({
  width, height,
  minWidth: 640, minHeight: 480,
  frame: false,
  titleBarStyle: 'hidden',
  transparent: true,
  backgroundColor: '#00000000',
  show: false,
  skipTaskbar: false,             // 阅读器要在任务栏出现
  icon: loadAppIconSync().img,
  webPreferences: {
    preload: join(__dirname, '../preload/index.js'),
    sandbox: true,
    contextIsolation: true,
    nodeIntegration: false,
    spellcheck: false,
    additionalArguments: ['--reader-window', `--reader-session=${sessionId}`],
  },
})
```

- 首次 `ready-to-show` 后 `show()` 并 `focus()`。
- 加载：
  - dev：`${process.env.ELECTRON_RENDERER_URL}#/reader`
  - prod：`loadFile(join(__dirname, '../renderer/index.html'), { hash: 'reader' })`
  - hash 只用于 URL 形态；渲染层靠 `window.api.isReaderWindow` 分流。
- `setWindowOpenHandler(() => ({ action: 'deny' }))`；`will-navigate` 阻止任意导航；http(s) 交 `shell.openExternal`。
- 标题：`${meta.name} — Phrontis`；切换文件时 `win.setTitle(...)`。
- 窗口 bounds：`userData/reader-window-bounds.json`；首次默认 1100×800 居中，后续每开一个窗口 +24/+24 级联；用 `screen.getDisplayMatching` 夹紧到可见区域；最大化状态不持久化。
- 关闭：
  - `win.on('close', e => { if (forceClose) return; e.preventDefault(); win.webContents.send('reader:close-requested') })`
  - 渲染层 flush 后 `reader:closeNow` → `forceClose = true; win.close()`。
  - 2s 超时兜底：`forceClose = true; win.close()`（可能丢最后 1s 输入，记录 warn）。
  - `win.on('closed')`：dispose session、删 registry、若 readerOnlyMode 且无其他窗口 → `app.quit()`。
  - **性能硬要求（2026-12-08 用户追加）**：阅读器窗口 close 必须走 `BrowserWindow` 销毁路径，释放 renderer 进程、session、watcher、timer；**绝不 `win.hide()`、绝不 `show:false` 挂后台、不保留隐藏窗口**。只有主窗口保留现有的 `close → hide` 到托盘逻辑。验收时 `BrowserWindow.getAllWindows()` 不得再包含已关闭的阅读器。
- `win.on('maximize'/'unmaximize'/'enter-full-screen'/'leave-full-screen')`：发送对应事件到该窗口（按 sender 修复）。

#### 4.5.2 窗口注册与聚焦

```ts
const readerByPath = new Map<string, BrowserWindow>() // 规范化绝对路径 -> win
const sessionByWin = new WeakMap<BrowserWindow, string>()
```

- `openReaderWindow(absPath)`：规范化路径；若已有窗口且未销毁 → `restore/focus`；否则创建。
- 同一文件在切换后：`readerByPath` 删除旧路径、写入新路径。
- 多个文件：逐个开窗口，级联位置。

#### 4.5.3 IPC 注册

所有 `reader:*` handler 第一行：`const session = readerSession.assertOwner(sessionId, event.sender)`；失败返回 `{ ok:false, error:'未授权的阅读会话' }`。

| 通道 | 参数 | 返回 |
|---|---|---|
| `reader:getMeta` | `sessionId` | `ReaderFileMeta` |
| `reader:read` | `sessionId` | `ReaderReadResult` |
| `reader:write` | `sessionId`, `content`, `expectedMtimeMs?` | `ReaderWriteResult` |
| `reader:readRange` | `sessionId`, `offset`, `length` | `ReaderRangeResult` |
| `reader:readRangeBytes` | `sessionId`, `offset`, `length` | `ReaderRangeBytesResult` |
| `reader:listSiblings` | `sessionId` | `ReaderSibling[]` |
| `reader:switchTo` | `sessionId`, `siblingId` | `ReaderFileMeta` |
| `reader:stateGet` | `sessionId` | `ReaderExternalState \| null` |
| `reader:statePatch` | `sessionId`, `patch`, `expectedUpdatedAt?` | `{ ok, state?, conflict? }` |
| `reader:showInFolder` | `sessionId` | `void` |
| `reader:closeNow` | `sessionId` | `void` |
| `reader:flush` | `sessionId` | `{ clean: boolean, conflict?: boolean }`（仅用于主进程等待，不落盘） |

主进程 → 渲染层：

| 事件 | 触发 |
|---|---|
| `reader:close-requested` | 窗口 close 被拦截 |
| `reader:external-change` | watcher 发现当前文件变化 |
| `reader:maximize-change` / `reader:fullscreen-change` | 窗口状态变化（或复用现有 `window:maximizeChange` / `window:fullscreenChange`，按 sender 发送） |

#### 4.5.4 `window:*` IPC 改为按发送方

现状所有 `window:*` handler 硬编码 `mainWindow`。新增：

```ts
function winForEvent(e: IpcMainInvokeEvent | IpcMainEvent): BrowserWindow | null {
  const win = BrowserWindow.fromWebContents(e.sender)
  return win && !win.isDestroyed() ? win : mainWindow
}
```

替换范围（`electron/main/index.ts`）：

- `window:minimize` / `window:maximize` / `window:close` / `window:isMaximized`
- `window:setAlwaysOnTop` / `window:isAlwaysOnTop`
- `window:set-fullscreen` / `window:reload`
- `window:edgeResizeStart` / `window:edgeResizeEnd`（有则按 sender；仅主窗使用）
- `window:resizeForSidebar`（仅主窗；阅读器调用 no-op）
- `window:maximizeChange` / `window:fullscreenChange` 的发送目标改为 `win.webContents.send`

回归要求：主窗口标题栏、日程小窗、密码填充浮窗都不受影响。日程小窗/填充窗目前可能因硬编码 `mainWindow` 而误操作主窗；这次一并修正。

#### 4.5.5 启动模式与生命周期

- `app.whenReady` 后：
  - `const files = parseReaderFileArgs(process.argv, { isPackaged: app.isPackaged })`
  - 有文件：`readerOnlyMode = !mainWindowEverCreated`；逐个 `openReaderWindow`；**不** `createWindow()`；**不** `createTray()`。
  - 无文件：保持现有 `createWindow()` / `createTray()`。
- `second-instance`：
  - `const files = parseReaderFileArgs(argv, { isPackaged: app.isPackaged, cwd: workingDirectory })`
  - 有文件：逐个 `openReaderWindow`；不强行 `showMainWindow`。
  - 无文件：`showMainWindow()`。
- `window-all-closed`：若 `readerOnlyMode` 且没有主窗口/日程小窗 → `app.quit()`；否则保持现有逻辑。
- `before-quit`：
  - 先 `flushAllReaders()`（发送 `reader:close-requested`，等待 `reader:closeNow` 或 2s 超时）。
  - 再执行现有清理（销毁托盘、密码窗、日程小窗、WebPane 等）。
  - 注意：`isQuitting` 现有语义不能破坏；flush 期间阻止重复进入。
- `activate`（macOS）：如果 readerOnlyMode 且无窗口，保持现有行为即可；第一版不处理 macOS 文件打开事件。
- 托盘：readerOnlyMode 不创建；正常模式下保持现有托盘。

### 4.6 `package.json` 文件关联

在 `build` 顶层增加 `fileAssociations`（不在 `win` 里）：

```json
"fileAssociations": [
  {
    "ext": ["md", "markdown"],
    "name": "Phrontis.Markdown",
    "description": "Markdown 文档",
    "role": "Editor",
    "icon": "build/icon.ico"
  },
  {
    "ext": "txt",
    "name": "Phrontis.Text",
    "description": "文本文件",
    "role": "Editor",
    "icon": "build/icon.ico"
  },
  {
    "ext": "pdf",
    "name": "Phrontis.PDF",
    "description": "PDF 文档",
    "role": "Viewer",
    "icon": "build/icon.ico"
  },
  {
    "ext": ["epub", "fb2", "fbz", "cbz"],
    "name": "Phrontis.Ebook",
    "description": "电子书",
    "role": "Viewer",
    "icon": "build/icon.ico"
  }
]
```

说明：

- Windows 10/11 不允许安装器静默抢默认程序；`fileAssociations` 只让 Phrontis 出现在「打开方式」候选。
- `nsis.perMachine` 保持 `false`（per-user 安装），不写 HKLM。
- 若 electron-builder 要求 `name` 无点号，改用 `PhrontisMarkdown` 等；以打包不报错为准。
- 不需要 `protocols`，不做 `phrontis://`。

### 4.7 预加载

`electron/preload/index.ts`：

```ts
const isReaderWindow = process.argv.includes('--reader-window')
const readerSessionArg = process.argv.find(a => a.startsWith('--reader-session='))
const readerSessionId = readerSessionArg ? readerSessionArg.slice('--reader-session='.length) : ''
```

暴露：

```ts
isReaderWindow,
readerSessionId,
readerGetMeta: () => ipcRenderer.invoke('reader:getMeta', readerSessionId),
readerRead: () => ipcRenderer.invoke('reader:read', readerSessionId),
readerWrite: (content, expectedMtimeMs) => ipcRenderer.invoke('reader:write', readerSessionId, content, expectedMtimeMs),
readerReadRange: (offset, length) => ipcRenderer.invoke('reader:readRange', readerSessionId, offset, length),
readerReadRangeBytes: (offset, length) => ipcRenderer.invoke('reader:readRangeBytes', readerSessionId, offset, length),
readerListSiblings: () => ipcRenderer.invoke('reader:listSiblings', readerSessionId),
readerSwitchTo: (siblingId) => ipcRenderer.invoke('reader:switchTo', readerSessionId, siblingId),
readerStateGet: () => ipcRenderer.invoke('reader:stateGet', readerSessionId),
readerStatePatch: (patch, expectedUpdatedAt) => ipcRenderer.invoke('reader:statePatch', readerSessionId, patch, expectedUpdatedAt),
readerShowInFolder: () => ipcRenderer.invoke('reader:showInFolder', readerSessionId),
readerCloseNow: () => ipcRenderer.invoke('reader:closeNow', readerSessionId),
onReaderCloseRequested: (cb) => { ... },
onReaderExternalChange: (cb) => { ... },
```

注意：`sessionId` 由 preload 闭包注入，渲染层不传；这样渲染层无法访问其他窗口的会话。

### 4.8 `src/types/index.ts` 契约

新增（放在 ElectronAPI 与导出类型区，避免再开第二个类型文件）：

```ts
export type ReaderExt = 'md' | 'markdown' | 'txt' | 'pdf' | 'epub' | 'fb2' | 'fbz' | 'cbz'

export interface ReaderSibling {
  id: string
  name: string
  ext: ReaderExt
  mtimeMs: number
  size: number
}

export interface ReaderFileMeta {
  sessionId: string
  fileKey: string
  name: string
  dirName: string
  ext: ReaderExt
  mtimeMs: number
  size: number
  editable: boolean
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

export interface ReaderExternalState {
  updatedAt: string
  page?: number
  zoom?: number
  scrollTop?: number
  cursorOffset?: number
  cfi?: string | null
  fontScale?: number
}
```

`ElectronAPI` 增加上述 `isReaderWindow` / `readerSessionId` / `reader*` 方法。

### 4.9 `src/lib/ipc.ts` 包装

只做转发，不写业务：

```ts
export const readerGetMeta = () => a().readerGetMeta()
export const readerRead = () => a().readerRead()
// ... 其余同签名
```

`reader*` 通道只在阅读器窗口使用；主窗口不调用。

## 5. 渲染层实现

### 5.1 根分支

`src/App.tsx:109` 的早退顺序改为：

```ts
if (window.api.isFillPopup) return <FillPopup />
if (window.api.isDayPanel) return <DayPanelWindowApp />
if (window.api.isReaderWindow) return <ReaderWindowApp />
```

放在所有 hooks 之前。ReaderWindowApp 内部再使用 hooks（它在 `SettingsProvider` 内，`main.tsx` 已包裹）。

### 5.2 新增目录 `src/reader/`

| 文件 | 职责 |
|---|---|
| `ReaderWindowApp.tsx` | 根壳：主题、字体、Toast/TooltipHost/GlobalConfirm、会话加载、错误态 |
| `ReaderTitleBar.tsx` | 三圆点 + 文件名 + 类型标记 + 保存圆点 +「…」菜单 |
| `ReaderShell.tsx` | 标题栏 + 侧栏开关 + 内容区 + 键盘快捷键 |
| `ReaderSidebar.tsx` | MD 的「文件 / 大纲」单态侧栏 |
| `ReaderMarkdownView.tsx` | NoteSurface 即时渲染/源码 + 自动保存 + 大纲跳转 |
| `ReaderTextView.tsx` | MonacoPane 纯文本编辑 |
| `ReaderPdfView.tsx` | PdfReaderView 外部源 + 缩略图 + 进度 |
| `ReaderEpubView.tsx` | EpubReaderView 外部源 + 左侧大纲 + 进度 |
| `useReaderFile.ts` | 读/写/切换/冲突/保存状态/每窗口缓存 |
| `readerOutline.ts` | Markdown 标题解析（行号 + 层级） |
| `readerSource.ts` | 外部/仓库统一的 source adapter（C 也用，A 负责先落接口） |

### 5.3 Topic 1：主题与宿主

- 复制 `/home/lousync/Projects/Phrontis/src/daypanel/DayPanelWindowApp.tsx:17-42` 的模式：
  - `getAllSettings()` → `applyThemeClass(theme)`、`applyFont`（`FONT_CSS_MAP`）。
  - `useDataChanged('settings', () => void applyAppearance())`。
- 渲染：

```tsx
<div className="kb-app-root kb-theme-gradient-img flex h-screen flex-col">
  <ReaderShell ... />
  <Toast />
  <TooltipHost />
  <GlobalConfirm />
</div>
```

- 不要渲染 `VaultPicker`、`AssistantPanel`、`WorkbenchStatusBar`、`ActivityBar`、`WorkbenchShell`。
- 窗口根节点必须 `h-full`（不能用 `flex-1` 依赖块级槽位）。

### 5.4 Topic 2：标题栏

- 新组件，不复用主 `TitleBar`（后者含更新、主题、置顶、Dev 入口）。
- 左侧三个圆点：`window.api.close/minimize/maximize`；最大化图标用 `isMaximized` 状态（`onMaximizeChange`）。
- 中间：文件名（`meta.name`）；旁边一个 4px 保存圆点：
  - `saved`：透明/淡出；
  - `saving`：accent 脉动；
  - `dirty`：静止半亮；
  - `conflict`：警告色。
- 右侧「…」菜单：
  - md：源码模式 / 在系统中显示 / 关闭；
  - txt：在系统中显示 / 关闭；
  - pdf/epub：在系统中显示 / 关闭；
  - 菜单项是动作，不写说明。
- 标题栏 `drag-region`；按钮 `no-drag`。
- 不显示仓库名、模块名、更新入口、主题按钮、置顶按钮。

### 5.5 Topic 3：MD 侧栏（文件 / 大纲）

- 一个侧栏容器，宽度 240px；默认展开；标题栏一个纯图标按钮切换显示/隐藏。
- 顶部两个按钮：`文件`、`大纲`，图标 + 文字；同一时间只显示一个面板（`hidden` 互斥），默认「文件」。
- 文件面板：
  - 数据来自 `meta.siblings`（`reader:listSiblings`）。
  - 块状卡片：类型图标 + 文件名；不显示当前文件、不显示文件夹、不显示说明。
  - 点击 → `readerSwitchTo(id)`；先 flush 当前文件；成功后更新 meta/content/outline；160ms 淡入。
  - 无其他文件时纯留白，不写空态句子。
- 大纲面板：
  - 从当前 md 内容解析 ATX 标题（`#` 1-6），记录 `{ level, text, line }`。
  - 点击 → `NoteSurfaceRef.revealLine(line)`；当前标题随滚动高亮（可用 `revealLine` 前后行号或编辑器滚动事件；第一版只需点击跳转 + 简单 active 标记）。
  - 不显示「大纲」重复标题。
- 侧栏与正文 1px 分隔线。
- **侧栏动效口径（2026-12-08 原型实测后定，勿再用 width / grid-columns 过渡）**：
  - 侧栏 `position: absolute` 固定在左，宽 240px；开启 `translateX(0)`，关闭 `translateX(-100%)`，220ms `cubic-bezier(0.22,0.68,0.32,1)`；只动 transform。
  - 正文区始终 `width: calc(100% - 240px)` 并居中；开启时整体 `translateX(120px)`，关闭时 `translateX(0)`；这样正文在侧栏打开后恰好从 240px 处开始，关闭后左右各留 120px 呼吸边。全程不改变正文宽度，Monaco/CM6 不需要 relayout。
  - 侧栏保持挂载，关闭时 `pointer-events: none` + `aria-hidden`（不要 unmount、不要 opacity 淡出、不要 `usePresence` 退场）；否则会看到内容瞬间消失的闪烁。
  - 不要在 `toggleSidebar` 里 bump `layoutKey` 触发编辑器重排；正文容器宽度没变，重排只会制造卡顿。
  - `prefers-reduced-motion` 由全局规则把 transition 压到 1ms；不要另写动画。
  - 验收：折叠/展开期间 DevTools Performance 只有 Composite，不出现 Layout / Recalculate Style 尖峰；没有一卡一闪。

### 5.6 Topic 4：MD 编辑与保存

- 文档：

```ts
const paneDoc: PaneDoc = {
  relPath: meta.fileKey,            // onChange 键
  modelPath: `reader://${meta.fileKey}`,
  content,
  language: 'markdown',
  binary: false,
  editable: meta.editable,
  truncated: meta.truncated,
  size: meta.size,
}
```

- 使用 `NoteSurface mode={liveMode ? 'live' : 'source'}`；外部 md 默认 `live`，菜单可切。
- `NoteSurface` 需要新增 `external?: boolean`（或 `disableVaultFeatures?: boolean`）：
  - 跳过 `[[` wiki 补全（`MonacoPane` 的 `loadWikiTargets` 不再调用）；
  - 跳过 AI 内联建议（`inlineSuggestEnabled={false}`）；
  - 跳过图片粘贴/拖拽（外部文件没有附件目录；或直接禁用）。
  - 不改 `MonacoPane` 的既有行为，只加可选开关。
- 自动保存：
  - 1s 防抖；`readerWrite(content, mtimeMs)`。
  - 成功：更新 mtime、`saved`；失败：`dirty` + Toast。
  - 冲突：保留本地内容，`conflict` 状态，标题栏圆点变警告色；正文上方 36px 行内条：「文件已被外部修改」+「保留我的版本」/「重新载入」两个按钮。按钮文案是功能动作，允许。
  - `保留我的版本`：用磁盘 mtime 作为新基线强制写（或先读磁盘、二次确认？第一版直接覆盖，用户已明确选择）。
  - `重新载入`：读盘、替换内容、清冲突。
- 关闭/切换前 flush：`readerCloseNow` 前等待写盘完成；切换文件同理。
- 卸载时清 timer，不 fire-and-forget 丢失。

### 5.7 Topic 5：TXT

- 使用 `MonacoPane`，`language='plaintext'`，`editable=true`，`modelPath='reader://<fileKey>'`。
- 无侧栏、无格式工具条、无大纲。
- 保存/冲突与 MD 同一套 `useReaderFile`。
- 大于 10MB：Monaco 只读 + 顶部细条提示（或直接只读；按 `meta.editable`）。
- 大于 50MB：显示只读的轻量文本视图或错误态；不阻塞窗口。

### 5.8 Topic 6：PDF

- `ReaderPdfView` 挂 `PdfReaderView`，新增 props：
  - `source: ReaderSource`（外部 session）；
  - `chromeVariant?: 'default' | 'reader-window'`；
  - `showThumbnails?: boolean`（阅读器窗口默认 true）；
  - `showExcerpts?: boolean`（外部 false）。
- `reader-window` chrome：
  - 顶部浮动胶囊：页码输入 `3 / 12`、缩小、放大、适合宽度、旋转；
  - 静止 2.5s 淡出，鼠标移动淡入；
  - 不显示搜索/书签/护眼/沉浸/大纲等知识库专用按钮；
  - 顶部 2px 进度线。
- **侧栏动效与 5.5 同一口径**：内容区固定宽度（`100% - 152px`），缩略图栏 `translateX(-100%)` 滑出，正文 `translateX(76px)` 让位；不要在 `toggleSidebar` 后 `setTimeout(relayout, 230)`。`fitWidth` 基于固定内容宽度计算，折叠不改变页面尺寸，因此无需重排。
- 缩略图：
  - 新组件 `src/components/shared/pdf/PdfThumbnails.tsx`。
  - 152px 左栏；每页一个 canvas 缩略图 + 页码数字；`IntersectionObserver` 懒渲染；当前页高亮；点击 `goToPage`。
  - 100+ 页只渲染视口附近 ±10 页；卸载时取消 render task。
- 进度：
  - 外部：`readerExternalStateGet/Patch`（IPC 通道仍是 `reader:stateGet` / `reader:statePatch`），字段 `page`、`zoom`、`scrollTop`；
  - 仓库：保持现有 `pdfReaderGet/Patch`。
- 外部模式隐藏摘录/书签/阅读上下文；不调用 `excerpt*`。

### 5.9 Topic 7：EPUB / FB2 / FBZ / CBZ

- `ReaderEpubView` 挂 `EpubReaderView`，新增 props：
  - `source: ReaderSource`；
  - `chromeVariant?: 'default' | 'reader-window'`；
  - `showOutline?: boolean`（默认 true）；
  - `showExcerpts?: boolean`（外部 false）。
- `reader-window` chrome：
  - 40px 细栏：书名 + 当前章节（居中）、`Aa` 字号（右）；
  - 无目录按钮/浮层；目录改左侧 230px 大纲；
  - 底部 2px 进度条 + `5 / 9` 数据。
- **侧栏动效与 5.5 同一口径**：内容区固定宽度（`100% - 230px`），大纲 `translateX(-100%)` 滑出，正文 `translateX(115px)` 让位；不要在 `toggleSidebar` 后 `setTimeout(layout, 230)`。栏宽不变，foliate 分页不会因折叠而重排。
- 大纲：
  - 从 foliate 的 `toc` 生成树；h2/h3 层级缩进；当前章节淡底 + 左侧细线。
  - 点击 → `goTo(href)`；折叠时保持当前章节。
  - 可复用 `EpubRailPanel` 的列表渲染，但不要复用它的书架外壳。
- 进度：
  - 外部：`readerExternalStateGet/Patch`（IPC 通道仍是 `reader:stateGet` / `reader:statePatch`），字段 `cfi`、`fontScale`、`scrollTop`；
  - 仓库：保持现有 `readerStateGet/Patch`。
- 大书确认：`showGlobalConfirm` 宿主已在 ReaderShell 挂载，不能缺。
- 外部模式隐藏摘录；不调用 `excerpt*`。
- `.cbz` 固定版式：保持现有 foliate 路径；大纲可用页列表或章节列表，第一版按 foliate 的 toc。
- `.fb2` / `.fbz` 与 epub 同引擎。

### 5.10 Topic 8：文件切换与每窗口缓存

- `useReaderFile` 维护：

```ts
interface ReaderBuffer {
  fileKey: string
  content: string
  savedContent: string
  mtimeMs: number
  dirty: boolean
  scrollTop: number
  cursorOffset: number
}
const cache = useRef(new Map<string, ReaderBuffer>())
```

- 切换前：`flush()` 当前文件；保存 buffer。
- 切换后：若 cache 有且 `mtimeMs === meta.mtimeMs` → 直接恢复；否则读盘。
- 切换回旧文件：恢复 buffer；Monaco `modelPath` 用同一个 key，`applyTextDiff` 会同步内容；CM6 内容 effect 同步。
- 关闭窗口不保留缓存；下次打开重新读盘。
- 切换失败（文件被删/无权限）：Toast + 留在当前文件。

## 6. `ReaderSource` 适配层

新增 `src/reader/readerSource.ts`：

```ts
export type ReaderSource =
  | { kind: 'vault'; rootId: string; relPath: string; name: string }
  | { kind: 'external'; sessionId: string; fileKey: string; name: string; ext: ReaderExt }
```

提供：

```ts
export async function sourceReadRange(src: ReaderSource, offset: number, length: number): Promise<...>
export async function sourceReadRangeBytes(src: ReaderSource, offset: number, length: number): Promise<...>
export async function sourceStateGet(src: ReaderSource): Promise<ReaderExternalState | VaultReaderState | null>
export async function sourceStatePatch(src: ReaderSource, patch, expectedUpdatedAt?): Promise<...>
export function sourceKey(src: ReaderSource): string
```

- vault 分支：调用现有 `workspaceReadRange` / `workspaceReadRangeBytes` / `pdfReader*` / `readerState*`。
- external 分支：调用 `readerReadRange` / `readerReadRangeBytes` / `readerStateGet/Patch`。
- 不要让 viewer 内部出现 `if (external)` 分支；所有差异集中在 adapter。

`PdfReaderView` / `EpubReaderView` 改为接受 `source`；保留原 `rootId/relPath` 作为 fallback（兼容书架/AI 教学/知识库调用）：

```ts
const src: ReaderSource = source ?? { kind: 'vault', rootId, relPath, name }
```

调用点全部改成传 `source`；旧调用点可暂不迁移，但组件内部必须只走 `src`。

## 7. 安全与权限

- `readerSession.assertOwner`：sessionId + `event.sender.id` 双校验。
- `realpathSync` + `lstat`：拒绝目录、非普通文件、符号链接；文件必须在打开时存在。
- 扩展名白名单：主进程再次校验，不能只信渲染层。
- `reader:readRange` / `readRangeBytes`：复用 `RANGE_EXT_WHITELIST`；单次 length 上限；offset 非负。
- `reader:write`：只接受当前 session 的文件；不经过 `pathGuard`，但 session 已由主进程授权。
- 不暴露 `reader` 通道给主窗口：preload 只在 `isReaderWindow` 时绑定？可以都绑定，但主窗口没有 sessionId，调用会失败；更稳妥是只在 reader 窗口暴露。保持简单：全部暴露，主进程校验。
- AI 工具没有 reader 通道；不要给 `builtinTools.ts` 加。
- `will-navigate` / `setWindowOpenHandler` 与主窗口同规。

## 8. 测试与契约

### 8.1 新增脚本

| 脚本 | 内容 |
|---|---|
| `.AGENT/scripts/reader-window/verify-reader-args.mjs` | `stripTypeScriptTypes` 导入 `electron/lib/readerArgs.ts`；用例：packaged/dev、`--reader-file`、相对路径、大小写、去重、不存在、目录、不支持扩展名 |
| `.AGENT/scripts/reader-window/verify-reader-window.mjs` | 静态断言：`App.tsx` reader 分支在 vault 逻辑前；preload 有 reader 标记；主进程 `winForEvent`；`reader:*` 通道清单；`fileAssociations` 覆盖七种扩展名；`ReaderWindowApp` 不含 Tabs/ActivityBar/VaultPicker；reader 通道不出现绝对路径参数 |
| `.AGENT/scripts/reader-window/probe-reader-window.mjs` | 真机 CDP：启动带临时 md/pdf/epub 的 app，检查窗口数、标题、编辑保存、切换文件、关闭、多窗口、外部修改冲突条（若可行） |

### 8.2 既有门禁

- `npx tsc --noEmit -p tsconfig.node.json`
- `npx tsc --noEmit -p tsconfig.web.json`
- `npm run build`
- `.AGENT/scripts/ai-teaching/verify-mindmap.mjs`（不受影响，但要跑）
- `.AGENT/scripts/release-notes/verify-release-notes.mjs`（收尾）
- `.AGENT/scripts/help-kb/verify-help-retrieval.mjs`（收尾）

### 8.3 手工验收

1. 未运行 Phrontis，双击 `.md`（已选 Phrontis 打开）→ 只出现阅读器窗口，无主窗口/托盘。
2. 关闭最后一个阅读器 → 进程退出。
3. 运行主窗口，再从资源管理器打开 `.pdf` → 新阅读器窗口，主窗口保持原状。
4. 同一文件再次打开 → 聚焦已有窗口，不新建。
5. 同时打开 `.md` / `.pdf` / `.epub` → 三个窗口，任务栏可见。
6. `.md` 输入 → 1s 后保存；`…` 切源码；切换同目录文件；再切回，内容保留。
7. `.txt` 输入 → 保存；关闭重开，内容在。
8. `.pdf` 缩略图跳页、缩放、旋转、自动隐藏工具条；重开恢复页码。
9. `.epub` 左侧大纲跳章、字号、翻页；重开恢复位置。
10. 外部用记事本改文件 → 阅读器出现冲突条 / 自动重载。
11. 主窗口标题栏的最小化/最大化/关闭仍只作用于主窗口；日程小窗、密码浮窗不再误操作主窗。
12. 侧栏折叠/展开：MD / PDF / EPUB 都是 220ms 平滑滑动，无闪白、无一卡一闪；DevTools Performance 折叠期间只有 Composite，没有 Layout / Recalculate Style 尖峰。
13. Windows 安装包安装后，右键「打开方式」出现 Phrontis；不抢默认。

## 9. 文档、版本与收尾

- `package.json`：`version` → `3.66.0`；`build.fileAssociations` 落地。
- `CHANGELOG.md`：新增 3.66.0 段（单文件阅读器、TXT 编辑、MD 侧栏、PDF 缩略图、EPUB 大纲、文件关联）。
- 重跑 `.AGENT/scripts/release-notes/build-release-notes.mjs`。
- `resources/help/单文件阅读器.md`：怎么从资源管理器打开、一个文件一个窗口、md/txt 编辑与保存、PDF/EPUB 侧栏、进度存哪、改名后的限制。
- 若用户可见行为变化，更新 `docs/ui-updates.md`。
- 不更新 `AGENTS.md`（除非新增铁律；本方案遵守现有三条不变量）。
- 提醒：Windows 安装器需要真机验证「打开方式」；Linux 不维护 help 手册的例外不适用于本功能。

## 10. 并行编码分工

> 硬约束：同一文件禁止并行编辑；下列 ownership 之外的文件不要改。每个子代理完成后跑自己范围的 tsc（至少 node/web 各一次）并回报。

### Wave 0（契约冻结，1 个代理或主线）

- `src/types/index.ts` 新增 Reader 类型与 ElectronAPI 方法。
- `src/lib/ipc.ts` 新增 reader 包装。
- `electron/preload/index.ts` 新增 reader 标记与方法。
- `src/reader/readerSource.ts` 接口与空实现。
- `electron/lib/readerArgs.ts` 纯函数 + 用例。
- 产出后，Wave 1 的 A/B 可以并行。

### Wave 1（2 个代理并行）

**代理 A：主进程 + 会话 + 文件关联 + 窗口 IPC**

Ownership：

- `electron/lib/readerArgs.ts`（若 Wave 0 未完成）
- `electron/lib/readerSession.ts`
- `electron/lib/readerExternalState.ts`
- `electron/lib/readerFileWatch.ts`（可选）
- `electron/main/readerWindow.ts`
- `electron/main/index.ts`
- `electron/preload/index.ts`
- `package.json`
- `src/types/index.ts`
- `src/lib/ipc.ts`
- `src/reader/readerSource.ts`

交付：

- 文件关联、argv/second-instance、readerOnlyMode、窗口生命周期。
- session IPC、同级列表、切换、外部进度、watcher。
- `window:*` 按 sender。
- 自测：`node --experimental-strip-types` 跑 readerArgs 用例；`tsc --noEmit -p tsconfig.node.json`。

**代理 B：渲染层壳 + MD/TXT + 侧栏**

Ownership：

- `src/App.tsx`
- `src/reader/ReaderWindowApp.tsx`
- `src/reader/ReaderTitleBar.tsx`
- `src/reader/ReaderShell.tsx`
- `src/reader/ReaderSidebar.tsx`
- `src/reader/ReaderMarkdownView.tsx`
- `src/reader/ReaderTextView.tsx`
- `src/reader/useReaderFile.ts`
- `src/reader/readerOutline.ts`
- `src/components/shared/MonacoPane.tsx`
- `src/components/shared/NoteSurface.tsx`
- `src/components/shared/LiveMarkdownPane.tsx`（只在需要 external 开关时）
- `src/components/shared/TitleBar.tsx`（仅当需要抽出 TrafficLight）

交付：

- `App.tsx` 根部 reader 分支。
- 标题栏、主题、Toast/Tooltip/GlobalConfirm。
- MD 单态侧栏（文件/大纲）、文件切换、自动保存/冲突、源码切换。
- TXT 可编辑。
- 不碰 PDF/EPUB 组件。
- 自测：`tsc --noEmit -p tsconfig.web.json`；有浏览器/无头可点时先跑原型逻辑。

### Wave 2（1 个代理，Wave 1 任一完成后）

**代理 C：PDF/EPUB 外部源 + 侧栏**

Ownership：

- `src/components/shared/pdf/PdfReaderView.tsx`
- `src/components/shared/pdf/PdfThumbnails.tsx`（新）
- `src/components/shared/epub/EpubReaderView.tsx`
- `src/components/shared/epub/EpubOutline.tsx`（新，可从 `EpubRailPanel` 抽）
- `src/components/shared/epub/EpubRailPanel.tsx`（仅在抽组件时）
- `src/reader/ReaderPdfView.tsx`
- `src/reader/ReaderEpubView.tsx`

交付：

- `source` 适配（vault/external）。
- PDF `reader-window` chrome、浮动工具栏、缩略图、外部进度。
- EPUB `reader-window` chrome、左侧大纲、外部进度、大书确认。
- 外部模式隐藏摘录/书签/知识库专用控件。
- 自测：`tsc --noEmit -p tsconfig.web.json`；构建通过。

### Wave 3（收尾，1 个代理）

- `.AGENT/scripts/reader-window/*` 三个脚本。
- `CHANGELOG.md`、`resources/help/单文件阅读器.md`、版本号、release notes 生成。
- 全量 tsc / build / 契约。

## 11. 风险与已知限制

- **文件关联默认程序**：Windows 只能进「打开方式」；用户需手动设为默认。安装器不写 HKLM。
- **外部 md 图片/双链**：第一版不解析仓库附件协议和知识库 wiki 索引；图片可能不显示，`[[` 不提供候选。帮助文档要写明。
- **外部进度**：按 `fileKey`（绝对路径 hash）存；文件改名/移动后进度丢失。第一版接受，不做重命名跟踪。
- **多窗口内存**：每个 BrowserWindow 独立 renderer；主题/设置通过 `data:notify` 广播；阅读进度各自写主进程 JSON。
- **文件监听**：`fs.watch` 在部分网络盘/同步盘上可能不触发；冲突检测仍在保存时兜底。
- **TXT 大文件**：>10MB 只读；>50MB 拒绝编辑，显示只读态。
- **PDF 缩略图**：大文档懒渲染；首屏只渲染当前页附近；避免一次渲染全部页面。
- **EPUB 大纲**：固定版式（cbz）的 toc 可能为空；空时侧栏留白，不报错。
- **F-7 诊断**：已作为单独 chore 提交，不再与阅读器混提；后续根因定案后整条通道删除。
- **分支**：`v3.66.0` 已先含 v3.65.0 导图提交；本版只提交阅读器。

## 12. 验收定义（Done）

- 七个扩展名的文件关联配置存在，Windows 安装后「打开方式」出现 Phrontis。
- 冷启动只开阅读器；最后一个阅读器关闭后进程退出；正常模式托盘/主窗不受影响。
- 阅读器关闭后窗口被彻底销毁：`BrowserWindow.getAllWindows()` 不再包含它，进程内没有隐藏的阅读器窗口，renderer/session/watcher 全部释放；只有主窗口保留关闭到托盘。
- 多窗口可同时存在；同文件聚焦；任务栏可见；窗口可拖动/最大化。
- MD 侧栏单态切换、文件列表切换、PDF 缩略图、EPUB 大纲、TXT 编辑全部可用。
- 自动保存、冲突条、关闭前 flush、外部变更监听可用。
- 渲染层没有任何绝对路径；reader IPC 有 owner 校验。
- 主窗口/日程小窗/密码浮窗的窗口控制回归通过。
- tsc node/web、build、reader 契约脚本全部 PASS。
- CHANGELOG、release notes、help 手册同步。

## 13. 追加需求（2026-12-08）：侧栏拖拽 / Ctrl+B + PDF 阅读模式

### 13.1 侧栏拖拽 + Ctrl+B（所有阅读器）

新增共享 hook `src/reader/useResizableSidebar.ts`，MD / PDF / EPUB 三处共用：

```ts
interface UseResizableSidebarOptions {
  kind: 'md' | 'pdf' | 'epub'
  defaultWidth: number
  min: number
  max: number
  /** 只在 reader-window 开启 Ctrl+B；书架/知识库里的 PDF/EPUB 仍用固定宽度 */
  enabled?: boolean
  /** 拖拽结束（pointerup / 双击复位）后回调，用于 PDF fitWidth / EPUB 重新分页 */
  onCommit?: (width: number) => void
}

interface ResizableSidebar {
  width: number
  open: boolean
  setOpen: (v: boolean) => void
  toggle: () => void
  resizing: boolean
  reset: () => void
  resizerProps: {
    onPointerDown: (e: React.PointerEvent) => void
    onPointerMove: (e: React.PointerEvent) => void
    onPointerUp: (e: React.PointerEvent) => void
    onDoubleClick: () => void
  }
}
```

规则：

- 宽度存 `localStorage['reader.sidebar.<kind>.width']`；缺省 / 非法值回 `defaultWidth`；clamp `[min,max]`。
- Ctrl+B / Cmd+B：`window.addEventListener('keydown', handler, true)`；`preventDefault` + `stopPropagation`；忽略 `repeat`；只在 `enabled` 时绑定。即使 Monaco / 输入框聚焦也生效（捕获阶段先于编辑器）。
- 拖拽：手柄 5px，`cursor: col-resize`，`touch-action:none`，`setPointerCapture`；拖动期间直接改宽度、**不加 transition**；双击复位默认宽度。
- 侧栏关闭时手柄不渲染；Ctrl+B / 标题栏 / 栏头按钮仍可打开。
- 拖拽期间 PDF/EPUB 不重排：宽度实时变，但分页/适配在 `pointerup` 的 `onCommit` 里做一次；MD 编辑器宽度可变，Monaco automaticLayout 自己跟。
- 主窗口里的 PDF/EPUB（书架 / 知识库 / AI 教学）保持固定宽度、不绑 Ctrl+B，避免抢主窗口快捷键。

各阅读器：

| 类型 | 默认 | 范围 | 内容区公式 | commit 行为 |
|---|---|---|---|---|
| MD | 240px | 180–360 | `width: calc(100% - w)`，开时 `translateX(w/2)` | Monaco/CM6 自适应，无需重排 |
| PDF | 152px | 120–280 | `left: w/2`、`width: calc(100% - w)`，开时 `translateX(w/2)` | `onCommit` 调 `applyAutoScale()`（fitWidth 时）；`PdfThumbnails` 接宽度 |
| EPUB | 230px | 180–340 | 同上 | `onCommit` 调 `layout(true, currentChapter)` 一次 |

### 13.2 PDF 阅读模式（竖向 / 横向 / 双页 / 翻页）

现有底层已有 `scroll | single | duo`（`PdfBookState.mode`），但 reader-window 浮动胶囊没暴露；且没有横向滚动。扩展为六种：

```ts
export type PdfViewMode = 'scroll' | 'hscroll' | 'vduo' | 'hduo' | 'single' | 'duo'
```

| 值 | 含义 | ScrollMode | SpreadMode |
|---|---|---|---|
| `scroll` | 竖向滚动·单页 | VERTICAL | NONE |
| `hscroll` | 横向滚动·单页 | HORIZONTAL | NONE |
| `vduo` | 竖向滚动·双页 | VERTICAL | ODD |
| `hduo` | 横向滚动·双页 | HORIZONTAL | ODD |
| `single` | 单页翻页 | PAGE | NONE |
| `duo` | 双页翻页 | PAGE | ODD |

实现要点：

- 定义 `isContinuousMode` / `isSpreadMode` / `isHorizontalMode` / `degradeMode`；替换 `viewMode === 'scroll'` / `'duo'` 的散落判断。
- 双页（`vduo/hduo/duo`）容器宽度 < `DUO_MIN_WIDTH`（1240）自动降级：`vduo→scroll`、`hduo→hscroll`、`duo→single`；只 toast 一次。
- 当前页归一：双页模式下 pdf.js 报偶数页时归一到对首（`pageNumber % 2 === 0 ? pageNumber - 1 : pageNumber`）。
- 进度：连续模式（scroll/hscroll/vduo/hduo）记当前轴的滚动比例；翻页模式记 `page / numPages`。顶部 2px 进度线与 EPUB 一致。
- 续读：
  - vault：`PdfBookState.mode` 扩展；`PDF_MODES` 同步；`sanitizeBookPatch` 接受新值；`applyBookState` 恢复并按宽度降级。
  - external：`ReaderExternalState` 增加 `pdfMode?: PdfViewMode`、`scrollLeft?: number`；`readerExternalStateSchema` 白名单；`PdfReaderView` 的 external patch/read 映射。
  - `scrollRatio`（vault）保留，语义改为「当前轴滚动比例」；external 同时存 `scrollTop` / `scrollLeft`。
- 缩放：`fitWidth` / `fitPage` 仍交给 pdf.js 的 `page-width` / `page-fit`；双页时 pdf.js 自己按 spread 对半，不需要手算。
- 翻页/定位：`goPage` 在连续模式用 `scrollPageIntoView`，翻页模式用 `currentPageNumber`；`stepPage` 保持。
- `PdfThumbnails` 当前页高亮不变；点击跳页在六种模式下都可用。

UI：

- 新增共享 `src/components/shared/pdf/PdfLayoutMenu.tsx`：一个图标按钮 + 浮层，六项（图标 + 文字，当前项勾选）：
  - 竖向滚动 · 单页
  - 横向滚动 · 单页
  - 竖向滚动 · 双页
  - 横向滚动 · 双页
  - 单页翻页
  - 双页翻页
- reader-window 浮动胶囊加这个菜单（放在页码/缩放旁）；默认工具栏把现有三按钮组换成同一个菜单（或保留三按钮 + 菜单入口，二选一，优先统一菜单，避免两套模式 UI）。
- 浮层走 `.kb-pop` / 点外部 / Esc 关闭；无说明文字。
- 双页页码显示 `3-4 / 12`；连续模式仍显示当前页。

### 13.3 测试

- `verify-reader-sidebar.mjs`（新建）：宽度 clamp / localStorage 解析 / Ctrl+B 静态接线 / PDF/EPUB 内容区公式 / 主窗口不绑定。
- `verify-pdf-modes.mjs`（新建）：六模式 → ScrollMode/SpreadMode 映射；`degradeMode`；双页页码归一；进度口径；`PDF_MODES` 与 schema 同步。
- 更新 `.AGENT/scripts/pdf-reader/verify-pdf-reader.mjs`：`PDF_MODES` 新值、schema、external state 字段。
- 真机/无头探针：12 页 PDF 切六种模式，读 `viewer.scrollMode/spreadMode`；横向模式滚 `scrollLeft`；双页页码归一；重开恢复 `pdfMode`；侧栏拖拽宽度、Ctrl+B 开关、PDF fitWidth 在 pointerup 后重算、EPUB 只重排一次。
- 门禁：tsc node/web、build、reader 既有契约。

### 13.4 并行分工（受 3 个并发上限约束）

- **R2（先派）**：PDF 阅读模式 + PDF 侧栏拖拽/Ctrl+B + 共享 `useResizableSidebar` + `PdfLayoutMenu` + `types` / `pdfReaderSchema` / `readerExternalState` + 契约。
- **R1（等 M1/M2 任一收尾后派）**：MD + EPUB 侧栏拖拽/Ctrl+B，复用 R2 落的 hook；`ReaderShell` / `ReaderSidebar` / `EpubReaderView` + 侧栏契约。
- 文件边界：R2 拥有 `PdfReaderView` / `PdfThumbnails` / `PdfLayoutMenu` / `useResizableSidebar` / types / schema / external state；R1 拥有 `ReaderShell` / `ReaderSidebar` / `EpubReaderView`。R1 不碰 PDF 与 schema，R2 不碰 MD/EPUB 壳。
- 先派 R2；R1 启动时只需 import 已冻结的 hook，不等待 R2 的 PDF 模式逻辑。

## 14. 性能与不透明窗口修复（2026-12-09）

用户真机（Hyprland）反馈三条：

1. **MD 侧栏关闭时，正文两侧透明**，和桌面混在一起。当前 reader window 是 `transparent: true` + `backgroundColor: '#00000000'`；root 虽有 `bg-[var(--bg-primary)]`，但侧栏关闭后正文区宽度为 `calc(100% - w)` 居中，两侧 gutter 仍被窗口级透明暴露。
2. **PDF 滚动卡顿**：怀疑 `updateviewarea` 每次滚动都 `setState`（`scrollRatio` / `pageNum` / `syncThumb`），导致整个 `PdfReaderView` React 树高频重渲染；缩略图 canvas 也可能在滚动时持续绘制。
3. **侧栏收放动画仍不够顺**：虽然已是 transform-only，但窗口级透明合成、Monaco/PDF canvas/EPUB iframe 的大图层 transform、缺少 `contain`/`translate3d`、以及滚动/动画期间的 React 重渲染都可能是原因。

### 14.1 修复口径

- **窗口不透明优先**：reader window 改 `transparent: false`，给一个主题近似的 `backgroundColor`（dark `#1e1e1e` / light 由 settings 或默认 dark）；`ReaderWindowApp` 不再依赖透明圆角，必要时 `rounded-none`；`readerContentArea` / `readerShell` / gutter 必须有显式不透明背景。主窗口的透明圆角行为不动。
- **侧栏动画**：先在不透明窗口下复测；仍卡则：
  - 用 `translate3d()` + `backface-visibility: hidden`；
  - 给动画容器 `contain: layout paint`（不要 `strict`，PDF 绝对定位需要）；
  - 避免在 `will-change` 的大内容层上同时做 layout；
  - 动画期间不触发 Monaco/PDF/foliate 的 relayout；只动 transform；
  - EPUB iframe 若无法合成，可退为「侧栏滑动、正文静止」的 overlay 方案，但必须保持 Ctrl+B / 拖边 / 宽度记忆。
- **PDF 滚动**：
  - 滚动事件用 rAF 合并；`scrollRatio` 直接写进度条 ref 的 transform，不再每帧 setState；
  - `pageNum` 只在页码变化时 setState；`syncThumb` 只在页码变化时跑；
  - `PdfThumbnails` 在滚动期间暂停 canvas 绘制，停下后再补；
  - 检查 pdf.js `PDFRenderingQueue` / 文本层是否在滚动时重复渲染；
  - 保持六种布局、进度持久化、缩略图点击、侧栏伸缩行为不变。

### 14.2 分工（2 个代理）

- **P1**：`electron/main/readerWindow.ts`、`src/reader/ReaderWindowApp.tsx`、`src/reader/ReaderShell.tsx`、`src/reader/ReaderSidebar.tsx`、`src/reader/useResizableSidebar.ts`、`src/components/shared/epub/EpubReaderView.tsx`、必要时 `src/styles/index.css`。负责窗口不透明 + MD/EPUB 侧栏动画。
- **P2**：`src/components/shared/pdf/PdfReaderView.tsx`、`src/components/shared/pdf/PdfThumbnails.tsx`、`src/components/shared/pdf/PdfLayoutMenu.tsx`（仅性能相关）。负责 PDF 滚动性能 + PDF 侧栏动画。
- 文件不重叠；P2 不改 hook/ReaderShell/EPUB，P1 不改 PDF。最终 build 由主线统一跑。
- 验收：Hyprland 下 MD 侧栏关闭无透明 gutter；MD/PDF/EPUB 侧栏 220ms 收放无明显卡顿；PDF 连续滚动顺滑（4 页与 100+ 页各测一次）；六种布局/进度/缩略图/Ctrl+B/拖边不回归。

### 14.3 追加（2026-12-09）：MD 收起时滚动条贴窗口最右

- 当前 `readerMain` 宽度为 `calc(100% - sidebarWidth)` 居中，侧栏收起时正文滚动条停在内容区右缘（窗口右侧仍有一段 gutter）；用户要求滚动条贴窗口最右。
- 保持正文列居中、侧栏展开时内容贴右、收放/拖边/Ctrl+B/宽度记忆不回归。
- 滚动条位置调整不能引入新的 layout 动画或卡顿；如果必须改变滚动容器宽度，优先在收放动画之外处理（例如容器常驻全宽、内容列单独偏移），不要让滚动条位置随动画每帧重排。
- 若用户实际指的是侧栏拖拽手柄而非正文滚动条，保持「展开时在侧栏右缘、收起时不渲染」即可，并在回报中说明判断。

### 14.4 追加（2026-12-09）：EPUB 翻页判定区贴窗口边缘

- 当前 EPUB 的点击翻页判定在 `viewport` 内（正文内容区宽度），侧栏收起后正文居中，左右 gutter 点击不翻页；用户要求判定区用**窗口宽度**的三分，而不是正文边缘。
- 判定：以 reader 内容区/窗口宽度计算左 1/3 / 右 1/3；点击左右 gutter 也能上一页/下一页。
- 不触发翻页：大纲侧栏、顶部细栏、底部进度、按钮/输入/链接、已有文字选择；iframe 内部仍由 foliate 自己的点击/链接逻辑处理，不强行拦截。
- 保留键盘 ←/→/空格、栏头翻页按钮、边缘提示的现有行为；判定区调整不能引入新的布局/重渲染。
- 若侧栏展开时左 gutter 被大纲占用，点击大纲仍只跳章，不翻页。

### 14.5 追加（2026-12-09）：EPUB 正文在窗口内视觉居中

- 现象：大纲展开时 `epubContent` 被 `left: w/2` + `translateX(w/2)` 推到 `w..window`，书列中心落在剩余区中心（约 705），不是窗口中心（590）；也可能书列在 `epubHost` 内本身左对齐。
- 目标：正文列在窗口内视觉居中。大纲展开时若书列与大纲重叠，优先按最小内缩避让，不能压住大纲文字；1180 宽下 620 列应能居中且避开 230 大纲。
- 诊断：用 `epubHost` / foliate view / paginator 的实际 rect 量 `left/right/center`，区分「外层 content 偏移」与「书列在 host 内左对齐」两种原因。
- 不改翻页判定区、边缘提示、侧栏动画 / 拖边 / Ctrl+B；不引入每帧重排。
- 验收：大纲开/关、窗口 1180 / 900 宽下正文列左右留白对称（或在不压大纲前提下的最小偏移）；EPUB 翻页 / 大纲 / 字号正常。
