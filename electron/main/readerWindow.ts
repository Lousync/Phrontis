import { app, BrowserWindow, ipcMain, screen, shell, type IpcMainInvokeEvent } from 'electron'
import { globalReadJson, globalWriteJson } from 'phrontis-core/globalJsonStore'
import { readFileSync } from 'fs'
import { join } from 'path'
import { loadAppIconSync } from '../lib/appIcon'
import {
  assertReaderSessionOwner,
  bindReaderSessionOwner,
  createReaderSession,
  disposeReaderSession,
  getReaderMeta,
  getReaderSessionAbsPath,
  getReaderState,
  listReaderSiblings,
  patchReaderState,
  readReaderFile,
  readReaderRange,
  readReaderRangeBytes,
  showReaderInFolder,
  switchReaderSession,
  writeReaderFile,
} from '../lib/readerSession'
import type { ReaderFileMeta } from '../../src/types'

/**
 * 单文件阅读器窗口（v3.66.0）。
 *
 * 生命周期硬约束（用户 2026-12-08 追加）：
 * - 阅读器关闭 = **彻底销毁**：renderer、session、watcher、timer 全部释放；
 *   绝不 `hide()`、绝不保留隐藏窗口，只有主窗口保留 `close → hide` 到托盘逻辑。
 * - 用户点关闭 → 拦截 close 发 `reader:close-requested` → 渲染层 flush → `reader:closeNow`
 *   → `win.destroy()`（销毁路径）。2s 未回应 / 退出流程超时 → 强制 `destroy()`。
 * - `win.on('closed')` 里 dispose session、从 registry/路径表删除；此后
 *   `BrowserWindow.getAllWindows()` 不再包含该窗口。
 *
 * 渲染层安全：sessionId 由 `additionalArguments` 注入 preload 闭包；窗口内只有
 * 文件名 / 目录名 / 扩展名 / opaque sibling id，绝对路径不出主进程。
 */

const READER_WINDOW_BOUNDS_FILE = 'reader-window-bounds.json'
const BOUNDS_SAVE_DEBOUNCE_MS = 400
/** 关闭前 flush 兜底：超时直接销毁（可能丢最后 1s 输入，记 warn） */
const READER_CLOSE_TIMEOUT_MS = 2000

/**
 * 窗口底色（v3.66.0 §14.1）：**阅读器窗口必须不透明**。
 *
 * 窗口级 `transparent: true` 会让 MD 侧栏收起后正文两侧的 gutter 直接透出桌面
 * （2026-12-09 Hyprland 真机反馈）。这里改为 `transparent: false` + 主题近似底色：
 * 底色只影响窗口创建到渲染层首帧之间、以及 `prefers-reduced-transparency` 之类
 * 边缘路径；渲染层挂载后整窗由 ReaderWindowApp 的不透明根铺满。
 *
 * 主题读 `userData/settings.json`（主进程 settingsCache 不对外暴露，直接读盘最省扰动）；
 * 读不到 / 插件主题色板不可枚举 → 深色（用户口径：读不到就 dark）。
 */
const READER_WINDOW_BG_DARK = '#1e1e1e'
const READER_WINDOW_BG_LIGHT = '#ffffff'
const READER_WINDOW_BG_DAYCYCLE = '#f7faf5' // daycycle 正午兜底（首帧近似色，夜间渲染层会自行铺暗色）

function readerWindowBackgroundColor(): string {
  try {
    const raw = JSON.parse(readFileSync(join(app.getPath('userData'), 'settings.json'), 'utf-8')) as { theme?: unknown }
    const theme = String(raw?.theme ?? '')
    if (theme === 'light') return READER_WINDOW_BG_LIGHT
    if (theme === 'daycycle') return READER_WINDOW_BG_DAYCYCLE
  } catch {
    // 设置尚未落盘 / 文件损坏：dark 兜底，不阻塞开窗
  }
  return READER_WINDOW_BG_DARK
}

const readerWindows = new Set<BrowserWindow>()
const readerByPath = new Map<string, BrowserWindow>()
const sessionByWin = new WeakMap<BrowserWindow, string>()
const closeRequestTimers = new WeakMap<BrowserWindow, ReturnType<typeof setTimeout>>()
const boundsSaveTimers = new WeakMap<BrowserWindow, ReturnType<typeof setTimeout>>()

let handlersRegistered = false
let activeFlush: Promise<void> | null = null

interface ReaderBoundsState {
  x: number
  y: number
  width: number
  height: number
}

function pathKey(absPath: string): string {
  const p = String(absPath || '')
  return process.platform === 'win32' ? p.toLowerCase() : p
}

function clampBoundsToWorkArea(b: Electron.Rectangle): Electron.Rectangle {
  const wa = screen.getDisplayMatching(b).workArea
  const width = Math.max(320, Math.min(Math.round(b.width), wa.width))
  const height = Math.max(240, Math.min(Math.round(b.height), wa.height))
  let x = Math.round(b.x)
  let y = Math.round(b.y)
  // 只要窗口与工作区有可见交集就保留位置；完全跑出屏幕（拔掉副屏）则居中
  const visible = x + width > wa.x + 40 && x < wa.x + wa.width - 40 && y + height > wa.y + 40 && y < wa.y + wa.height - 40
  if (!visible) {
    x = wa.x + Math.round((wa.width - width) / 2)
    y = wa.y + Math.round((wa.height - height) / 2)
  } else {
    x = Math.max(wa.x, Math.min(x, wa.x + wa.width - width))
    y = Math.max(wa.y, Math.min(y, wa.y + wa.height - height))
  }
  return { x, y, width, height }
}

function defaultReaderBounds(): Electron.Rectangle {
  const wa = screen.getPrimaryDisplay().workArea
  const width = Math.min(1100, Math.max(640, Math.round(wa.width * 0.8)))
  const height = Math.min(800, Math.max(480, Math.round(wa.height * 0.8)))
  return clampBoundsToWorkArea({
    x: wa.x + Math.round((wa.width - width) / 2),
    y: wa.y + Math.round((wa.height - height) / 2),
    width,
    height,
  })
}

function nextReaderBounds(): Electron.Rectangle {
  const saved = globalReadJson<ReaderBoundsState | null>(READER_WINDOW_BOUNDS_FILE, null)
  const valid = saved && [saved.x, saved.y, saved.width, saved.height].every(n => typeof n === 'number' && Number.isFinite(n))
  const base = valid ? clampBoundsToWorkArea(saved as ReaderBoundsState) : defaultReaderBounds()
  // 级联：同一次运行里第 N 个窗口相对上次位置 +24（最多叠 6 层，避免跑出屏幕）
  const step = 24 * (readerWindows.size % 6)
  const cascaded = clampBoundsToWorkArea({ ...base, x: base.x + step, y: base.y + step })
  return cascaded
}

function saveReaderBounds(win: BrowserWindow): void {
  if (win.isDestroyed()) return
  if (win.isMaximized() || win.isFullScreen()) return
  try {
    globalWriteJson(READER_WINDOW_BOUNDS_FILE, win.getBounds() as ReaderBoundsState)
  } catch (e) {
    console.warn('[reader] 保存窗口 bounds 失败（不影响阅读）:', (e as Error)?.message || e)
  }
}

function scheduleSaveReaderBounds(win: BrowserWindow): void {
  const prev = boundsSaveTimers.get(win)
  if (prev) clearTimeout(prev)
  const timer = setTimeout(() => {
    boundsSaveTimers.delete(win)
    saveReaderBounds(win)
  }, BOUNDS_SAVE_DEBOUNCE_MS)
  timer.unref?.()
  boundsSaveTimers.set(win, timer)
}

function clearCloseRequestTimer(win: BrowserWindow): void {
  const timer = closeRequestTimers.get(win)
  if (timer) {
    clearTimeout(timer)
    closeRequestTimers.delete(win)
  }
}

/**
 * 彻底销毁阅读器窗口。走 `destroy()` 而不是 `hide()`/`close()`：
 * - 用户关闭不能挂后台（与主窗口托盘逻辑相反）；
 * - `reader:closeNow` 到达时渲染层已 flush，destroy 不会触发 beforeunload 二次阻塞。
 */
function destroyReaderWindow(win: BrowserWindow): void {
  clearCloseRequestTimer(win)
  const boundsTimer = boundsSaveTimers.get(win)
  if (boundsTimer) {
    clearTimeout(boundsTimer)
    boundsSaveTimers.delete(win)
  }
  if (win.isDestroyed()) return
  saveReaderBounds(win)
  win.destroy()
}

/** 拦截式关闭请求：先让渲染层 flush，2s 未回应则强制销毁。 */
function requestReaderClose(win: BrowserWindow): void {
  if (win.isDestroyed()) return
  if (closeRequestTimers.has(win)) return
  try {
    win.webContents.send('reader:close-requested')
  } catch {
    destroyReaderWindow(win)
    return
  }
  const timer = setTimeout(() => {
    closeRequestTimers.delete(win)
    if (win.isDestroyed()) return
    console.warn('[reader] 关闭前 flush 超时，强制销毁窗口（可能丢失最后 1s 输入）')
    destroyReaderWindow(win)
  }, READER_CLOSE_TIMEOUT_MS)
  timer.unref?.()
  closeRequestTimers.set(win, timer)
}

function updateReaderWindowTitle(win: BrowserWindow, meta: ReaderFileMeta): void {
  if (win.isDestroyed()) return
  win.setTitle(`${meta.name} — Phrontis`)
}

function focusReaderWindow(win: BrowserWindow): void {
  if (win.isDestroyed()) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

/** 打开（或聚焦）一个阅读器窗口。文件不存在 / 不支持 / 非法时返回 null。 */
export function openReaderWindow(absPath: string): BrowserWindow | null {
  const requestedKey = pathKey(absPath)
  const existing = readerByPath.get(requestedKey)
  if (existing && !existing.isDestroyed()) {
    focusReaderWindow(existing)
    return existing
  }

  let session
  try {
    session = createReaderSession(absPath, 0)
  } catch (e) {
    console.warn('[reader] 打开文件失败:', (e as Error)?.message || e)
    return null
  }

  const bounds = nextReaderBounds()
  let win: BrowserWindow
  try {
    win = new BrowserWindow({
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      minWidth: 640,
      minHeight: 480,
      frame: false,
      titleBarStyle: 'hidden',
      // ★ 永不透明：透明窗口在 Hyprland 下会让侧栏收起后的 gutter 透出桌面（§14.1）
      transparent: false,
      backgroundColor: readerWindowBackgroundColor(),
      show: false,
      skipTaskbar: false, // 阅读器必须出现在任务栏
      icon: loadAppIconSync().img,
      title: `${session.meta.name} — Phrontis`,
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        spellcheck: false,
        additionalArguments: ['--reader-window', `--reader-session=${session.id}`],
      },
    })
  } catch (e) {
    disposeReaderSession(session.id)
    console.warn('[reader] 创建窗口失败:', (e as Error)?.message || e)
    return null
  }

  readerWindows.add(win)
  sessionByWin.set(win, session.id)
  readerByPath.set(pathKey(session.absPath), win)
  // 请求路径与 realpath 大小写/写法不同时也登记，避免同一文件重复开窗
  if (requestedKey !== pathKey(session.absPath)) readerByPath.set(requestedKey, win)
  bindReaderSessionOwner(session.id, win.webContents.id)

  win.webContents.setVisualZoomLevelLimits(1, 1)
  win.setMenuBarVisibility(false)

  // 导航安全：窗口自身永不导航；http(s) 转系统浏览器；其它一律拒绝
  win.webContents.on('will-navigate', (event, url) => {
    if (!win.isDestroyed() && url === win.webContents.getURL()) return
    event.preventDefault()
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  // 标题只由主进程按文件名维护，忽略页面 <title> 覆盖
  win.on('page-title-updated', (e) => e.preventDefault())

  win.once('ready-to-show', () => {
    if (win.isDestroyed()) return
    win.show()
    win.focus()
  })

  // 关闭：拦截一次，等渲染层 flush 后由 reader:closeNow 销毁；绝不 hide
  win.on('close', (e) => {
    if (win.isDestroyed()) return
    e.preventDefault()
    requestReaderClose(win)
  })

  win.on('closed', () => {
    clearCloseRequestTimer(win)
    const boundsTimer = boundsSaveTimers.get(win)
    if (boundsTimer) {
      clearTimeout(boundsTimer)
      boundsSaveTimers.delete(win)
    }
    for (const [key, mapped] of readerByPath) {
      if (mapped === win) readerByPath.delete(key)
    }
    const sessionId = sessionByWin.get(win)
    if (sessionId) disposeReaderSession(sessionId)
    readerWindows.delete(win)
  })

  // 窗口态：与主窗口共用 window:maximizeChange / window:fullscreenChange 通道，按 sender 发送
  const sendMax = (maxed: boolean): void => {
    if (!win.isDestroyed()) win.webContents.send('window:maximizeChange', maxed)
  }
  win.on('maximize', () => sendMax(true))
  win.on('unmaximize', () => sendMax(false))
  win.on('enter-full-screen', () => {
    if (!win.isDestroyed()) win.webContents.send('window:fullscreenChange', true)
  })
  win.on('leave-full-screen', () => {
    if (!win.isDestroyed()) win.webContents.send('window:fullscreenChange', false)
  })
  win.on('resize', () => scheduleSaveReaderBounds(win))
  win.on('move', () => scheduleSaveReaderBounds(win))

  // 加载：hash 仅用于 URL 形态；渲染层靠 window.api.isReaderWindow 分流
  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(`${process.env.ELECTRON_RENDERER_URL}#/reader`)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'), { hash: 'reader' })
  }

  return win
}

export function getReaderWindowCount(): number {
  return readerWindows.size
}

export function hasOpenReaderWindows(): boolean {
  for (const win of readerWindows) {
    if (!win.isDestroyed()) return true
  }
  return false
}

/**
 * 退出前 flush：给所有阅读器发 `reader:close-requested`，等渲染层回 `reader:closeNow`
 * 或超时强杀。resolve 时所有阅读器窗口都已销毁。
 */
export function flushAllReaders(timeoutMs = READER_CLOSE_TIMEOUT_MS): Promise<void> {
  if (activeFlush) return activeFlush
  const wins = [...readerWindows].filter(w => !w.isDestroyed())
  if (wins.length === 0) return Promise.resolve()

  activeFlush = new Promise<void>((resolve) => {
    let remaining = wins.length
    let settled = false
    const finish = (): void => {
      if (settled) return
      settled = true
      clearTimeout(hardTimer)
      resolve()
    }
    const hardTimer = setTimeout(() => {
      for (const w of wins) {
        if (!w.isDestroyed()) {
          console.warn('[reader] 退出 flush 超时，强制销毁阅读器窗口')
          destroyReaderWindow(w)
        }
      }
      finish()
    }, timeoutMs)
    hardTimer.unref?.()

    for (const win of wins) {
      win.once('closed', () => {
        remaining -= 1
        if (remaining <= 0) finish()
      })
      if (win.isDestroyed()) {
        remaining -= 1
        if (remaining <= 0) finish()
        continue
      }
      // 直接发通道（不走 requestReaderClose 的 2s 单窗兜底；退出由 hardTimer 统一兜底）
      try {
        win.webContents.send('reader:close-requested')
      } catch {
        destroyReaderWindow(win)
      }
    }
  }).finally(() => { activeFlush = null })

  return activeFlush
}

function requireSession(event: IpcMainInvokeEvent, sessionId: unknown) {
  return assertReaderSessionOwner(sessionId, event.sender.id)
}

function unauthorizedWrite() {
  return { ok: false as const, error: '未授权的阅读会话' }
}

/** 注册 reader:* IPC。handler 第一行一律 assertOwner(sessionId + event.sender.id)。 */
export function registerReaderHandlers(): void {
  if (handlersRegistered) return
  handlersRegistered = true

  ipcMain.handle('reader:getMeta', (e, sessionId: unknown) => {
    const session = requireSession(e, sessionId)
    if (!session) return null
    return getReaderMeta(session.id)
  })

  ipcMain.handle('reader:read', (e, sessionId: unknown) => {
    const session = requireSession(e, sessionId)
    if (!session) return { ok: false, error: '未授权的阅读会话' }
    return readReaderFile(session.id)
  })

  ipcMain.handle('reader:write', (e, sessionId: unknown, content: unknown, expectedMtimeMs?: unknown) => {
    const session = requireSession(e, sessionId)
    if (!session) return unauthorizedWrite()
    return writeReaderFile(
      session.id,
      content,
      typeof expectedMtimeMs === 'number' && Number.isFinite(expectedMtimeMs) ? expectedMtimeMs : undefined,
    )
  })

  ipcMain.handle('reader:readRange', (e, sessionId: unknown, offset: unknown, length: unknown) => {
    const session = requireSession(e, sessionId)
    if (!session) return { ok: false, error: '未授权的阅读会话' }
    return readReaderRange(session.id, offset, length)
  })

  ipcMain.handle('reader:readRangeBytes', (e, sessionId: unknown, offset: unknown, length: unknown) => {
    const session = requireSession(e, sessionId)
    if (!session) return { ok: false, error: '未授权的阅读会话' }
    return readReaderRangeBytes(session.id, offset, length)
  })

  ipcMain.handle('reader:listSiblings', (e, sessionId: unknown) => {
    const session = requireSession(e, sessionId)
    if (!session) return []
    return listReaderSiblings(session.id)
  })

  ipcMain.handle('reader:switchTo', (e, sessionId: unknown, siblingId: unknown) => {
    const session = requireSession(e, sessionId)
    if (!session) return null
    const meta = switchReaderSession(session.id, String(siblingId || ''))
    if (!meta) return null
    const newPath = getReaderSessionAbsPath(session.id)
    const win = BrowserWindow.fromWebContents(e.sender)
    if (win && !win.isDestroyed()) {
      const newKey = newPath ? pathKey(newPath) : null
      // 切换后清掉该窗口的所有旧路径（含 realpath 差写的别名键），再登记新路径
      for (const [key, mapped] of readerByPath) {
        if (mapped === win && key !== newKey) readerByPath.delete(key)
      }
      if (newKey && newPath) readerByPath.set(newKey, win)
      updateReaderWindowTitle(win, meta)
    }
    return meta
  })

  ipcMain.handle('reader:stateGet', (e, sessionId: unknown) => {
    const session = requireSession(e, sessionId)
    if (!session) return null
    return getReaderState(session.id)
  })

  ipcMain.handle('reader:statePatch', (e, sessionId: unknown, patch: unknown, expectedUpdatedAt?: unknown) => {
    const session = requireSession(e, sessionId)
    if (!session) return unauthorizedWrite()
    return patchReaderState(
      session.id,
      (patch && typeof patch === 'object' ? patch : null) as Parameters<typeof patchReaderState>[1],
      typeof expectedUpdatedAt === 'string' ? expectedUpdatedAt : undefined,
    )
  })

  ipcMain.handle('reader:showInFolder', (e, sessionId: unknown) => {
    const session = requireSession(e, sessionId)
    if (!session) return
    showReaderInFolder(session.id)
  })

  ipcMain.handle('reader:closeNow', (e, sessionId: unknown) => {
    const session = requireSession(e, sessionId)
    if (!session) return
    const win = BrowserWindow.fromWebContents(e.sender)
    if (!win || win.isDestroyed()) return
    if (sessionByWin.get(win) !== session.id) return
    // 渲染层已 flush：直接走销毁路径（不 hide、不保留隐藏窗口）
    clearCloseRequestTimer(win)
    destroyReaderWindow(win)
  })

  // 方案 §4.5.3 预留通道：第一版主进程不持有渲染层脏态，仅作为退出流程的同步点
  ipcMain.handle('reader:flush', (e, sessionId: unknown) => {
    const session = requireSession(e, sessionId)
    if (!session) return { ok: false, error: '未授权的阅读会话' }
    return { clean: true }
  })
}

/** 测试 / dev bridge 观测：当前阅读器窗口数（只读） */
export function readerWindowSnapshot(): Array<{ id: number; title: string }> {
  return [...readerWindows]
    .filter(w => !w.isDestroyed())
    .map(w => ({ id: w.id, title: w.getTitle() }))
}
