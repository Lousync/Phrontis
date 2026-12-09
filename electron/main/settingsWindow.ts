import { app, BrowserWindow, screen, shell } from 'electron'
import { globalReadJson, globalWriteJson } from 'phrontis-core/globalJsonStore'
import { readFileSync } from 'fs'
import { join } from 'path'
import { loadAppIconSync } from '../lib/appIcon'
import { applyUiZoomTo, registerUiMinSize } from './uiZoom'
import type { AiTab, SettingsOpenDetail, SettingsPageId } from '../../src/types'

/**
 * 独立设置窗口（v3.67.0）。
 *
 * 与阅读器窗口（readerWindow.ts）共用同一套窗口行为：
 * - 单例、非模态、关闭即销毁（不 hide / 不常驻）；
 * - 位置尺寸记忆（userData/data/settings-window-bounds.json），多显示器 / 拔屏时夹回工作区；
 * - 首次打开居中主窗口（锚点窗口由调用方传入），无锚点时居中主显示器工作区；
 * - frameless + 自绘标题栏，不透明，窗口底色跟 settings.json 的 theme；
 * - `additionalArguments: ['--settings-window']` 是渲染层分流的唯一依据（hash 只是 URL 形态）。
 *
 * 渲染层不接触绝对路径：设置窗口只渲染设置页，不承载仓库文件操作。
 */

const SETTINGS_WINDOW_BOUNDS_FILE = 'settings-window-bounds.json'
const BOUNDS_SAVE_DEBOUNCE_MS = 400

const DEFAULT_WIDTH = 1040
const DEFAULT_HEIGHT = 720
const MIN_WIDTH = 820
const MIN_HEIGHT = 560

/**
 * 窗口底色（与 readerWindow 同口径）：只影响窗口创建到渲染层首帧之间的空窗期。
 * 主题读 `userData/settings.json`（主进程 settingsCache 不对外暴露，直接读盘最省扰动）；
 * 读不到 / 插件主题色板不可枚举 → 深色兜底。
 */
const SETTINGS_WINDOW_BG_DARK = '#1e1e1e'
const SETTINGS_WINDOW_BG_LIGHT = '#ffffff'
const SETTINGS_WINDOW_BG_DAYCYCLE = '#f7faf5'

function settingsWindowBackgroundColor(): string {
  try {
    const raw = JSON.parse(readFileSync(join(app.getPath('userData'), 'settings.json'), 'utf-8')) as { theme?: unknown }
    const theme = String(raw?.theme ?? '')
    if (theme === 'light') return SETTINGS_WINDOW_BG_LIGHT
    if (theme === 'daycycle') return SETTINGS_WINDOW_BG_DAYCYCLE
  } catch {
    // 设置尚未落盘 / 文件损坏：dark 兜底，不阻塞开窗
  }
  return SETTINGS_WINDOW_BG_DARK
}

interface SettingsBoundsState {
  x: number
  y: number
  width: number
  height: number
}

let settingsWindow: BrowserWindow | null = null
let boundsSaveTimer: ReturnType<typeof setTimeout> | null = null
/** 新窗口首帧前要投递的导航目标（已有窗口直接 send，无需暂存） */
let pendingNavigate: SettingsOpenDetail | null = null

function clampBoundsToWorkArea(b: Electron.Rectangle): Electron.Rectangle {
  const wa = screen.getDisplayMatching(b).workArea
  const maxWidth = Math.max(320, wa.width)
  const maxHeight = Math.max(240, wa.height)
  const width = Math.max(Math.min(MIN_WIDTH, maxWidth), Math.min(Math.round(b.width), maxWidth))
  const height = Math.max(Math.min(MIN_HEIGHT, maxHeight), Math.min(Math.round(b.height), maxHeight))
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

/** 首次打开：默认尺寸 + 居中主窗口（锚点不可用时居中主显示器工作区） */
function defaultSettingsBounds(anchor?: BrowserWindow | null): Electron.Rectangle {
  const anchorBounds = anchor && !anchor.isDestroyed() ? anchor.getBounds() : null
  const wa = anchorBounds ? screen.getDisplayMatching(anchorBounds).workArea : screen.getPrimaryDisplay().workArea
  const width = Math.min(DEFAULT_WIDTH, wa.width)
  const height = Math.min(DEFAULT_HEIGHT, wa.height)
  const cx = anchorBounds ? anchorBounds.x + anchorBounds.width / 2 : wa.x + wa.width / 2
  const cy = anchorBounds ? anchorBounds.y + anchorBounds.height / 2 : wa.y + wa.height / 2
  const x = Math.max(wa.x, Math.min(Math.round(cx - width / 2), wa.x + wa.width - width))
  const y = Math.max(wa.y, Math.min(Math.round(cy - height / 2), wa.y + wa.height - height))
  return clampBoundsToWorkArea({ x, y, width, height })
}

function nextSettingsBounds(anchor?: BrowserWindow | null): Electron.Rectangle {
  const saved = globalReadJson<SettingsBoundsState | null>(SETTINGS_WINDOW_BOUNDS_FILE, null)
  const valid = saved && [saved.x, saved.y, saved.width, saved.height].every(n => typeof n === 'number' && Number.isFinite(n))
  if (valid) return clampBoundsToWorkArea(saved as SettingsBoundsState)
  return defaultSettingsBounds(anchor)
}

function saveSettingsBounds(win: BrowserWindow): void {
  if (win.isDestroyed()) return
  if (win.isMaximized() || win.isFullScreen()) return
  try {
    globalWriteJson(SETTINGS_WINDOW_BOUNDS_FILE, win.getBounds() as SettingsBoundsState)
  } catch (e) {
    console.warn('[settings-window] 保存窗口 bounds 失败（不影响设置）:', (e as Error)?.message || e)
  }
}

function scheduleSaveSettingsBounds(win: BrowserWindow): void {
  if (boundsSaveTimer) clearTimeout(boundsSaveTimer)
  boundsSaveTimer = setTimeout(() => {
    boundsSaveTimer = null
    saveSettingsBounds(win)
  }, BOUNDS_SAVE_DEBOUNCE_MS)
  boundsSaveTimer.unref?.()
}

function focusSettingsWindow(win: BrowserWindow): void {
  if (win.isDestroyed()) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

/**
 * 校验 / 归一化导航目标。返回 null = 载荷非法（调用方直接拒绝）；
 * 缺省 / 空对象 = 仅聚焦当前页（不导航）。
 */
export function validateSettingsOpenDetail(raw: unknown): SettingsOpenDetail | null {
  if (raw == null) return {}
  if (typeof raw !== 'object' || Array.isArray(raw)) return null
  const d = raw as Record<string, unknown>
  const out: SettingsOpenDetail = {}
  if (typeof d.page === 'string' && d.page.trim()) out.page = d.page.trim() as SettingsPageId
  if (typeof d.aiTab === 'string' && d.aiTab.trim()) out.aiTab = d.aiTab.trim() as AiTab
  if (typeof d.anchor === 'string' && d.anchor.trim()) out.anchor = d.anchor.trim()
  return out
}

function hasNavigateTarget(detail: SettingsOpenDetail | null): boolean {
  return !!detail && (!!detail.page || !!detail.aiTab || !!detail.anchor)
}

/**
 * 打开（或聚焦）独立设置窗口。
 * 已存在 → restore/show/focus 并投递 `settings:navigate`（空 detail 也发，表示「只聚焦」）。
 * 不存在 → 创建；detail 在 `dom-ready` 投递（preload 已预缓冲，不会丢）。
 */
export function openSettingsWindow(detail?: SettingsOpenDetail, anchor?: BrowserWindow | null): BrowserWindow | null {
  const normalized = validateSettingsOpenDetail(detail)
  if (!normalized) {
    console.warn('[settings-window] 拒绝非法导航载荷:', detail)
    return null
  }

  const existing = settingsWindow
  if (existing && !existing.isDestroyed()) {
    // 新窗口尚在加载时又收到新目标：更新 pending，保证 dom-ready 投递的是最后一次意图
    pendingNavigate = hasNavigateTarget(normalized) ? normalized : null
    focusSettingsWindow(existing)
    try {
      existing.webContents.send('settings:navigate', normalized)
    } catch { /* 窗口正在销毁：聚焦已尽力，导航下次再来 */ }
    return existing
  }
  if (existing) settingsWindow = null

  const bounds = nextSettingsBounds(anchor)
  let win: BrowserWindow
  try {
    win = new BrowserWindow({
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      minWidth: MIN_WIDTH,
      minHeight: MIN_HEIGHT,
      frame: false,
      titleBarStyle: 'hidden',
      transparent: false,
      backgroundColor: settingsWindowBackgroundColor(),
      show: false,
      skipTaskbar: false,
      icon: loadAppIconSync().img,
      title: '设置 — Phrontis',
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        spellcheck: false,
        additionalArguments: ['--settings-window'],
      },
    })
  } catch (e) {
    console.warn('[settings-window] 创建窗口失败:', (e as Error)?.message || e)
    return null
  }

  settingsWindow = win
  pendingNavigate = hasNavigateTarget(normalized) ? normalized : null

  win.webContents.setVisualZoomLevelLimits(1, 1)
  win.setMenuBarVisibility(false)
  // 页面缩放必须在 dom-ready 之后应用（加载前设值会被本次导航覆盖，见 uiZoom.ts 头注释）；
  // 最小尺寸按缩放折算，否则 150% 时 820 DIP 只剩 546 CSS px，双栏会挤坏。
  registerUiMinSize(win, MIN_WIDTH, MIN_HEIGHT)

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
  // 标题只由主进程维护，忽略页面 <title> 覆盖
  win.on('page-title-updated', (e) => e.preventDefault())

  win.once('ready-to-show', () => {
    if (win.isDestroyed()) return
    win.show()
    win.focus()
  })

  // dom-ready：先缩放，再投递首帧导航目标（preload 已提前接住并缓冲）
  win.webContents.on('dom-ready', () => {
    applyUiZoomTo(win)
    if (!pendingNavigate) return
    const payload = pendingNavigate
    pendingNavigate = null
    try {
      win.webContents.send('settings:navigate', payload)
    } catch { /* 窗口加载失败重试时由下一次打开补偿 */ }
  })

  // 关闭即销毁：不 hide、不常驻；bounds 在 close（窗口仍存活）时落盘
  win.on('close', () => {
    saveSettingsBounds(win)
  })
  win.on('closed', () => {
    if (boundsSaveTimer) {
      clearTimeout(boundsSaveTimer)
      boundsSaveTimer = null
    }
    if (settingsWindow === win) settingsWindow = null
    pendingNavigate = null
  })

  // 窗口态：与主窗口 / 阅读器共用 window:maximizeChange / window:fullscreenChange 通道，按 sender 发送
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
  win.on('resize', () => scheduleSaveSettingsBounds(win))
  win.on('move', () => scheduleSaveSettingsBounds(win))

  // 加载：dev 带 hash 便于调试；prod 走 loadFile hash。真正分流靠 preload 的 isSettingsWindow。
  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(`${process.env.ELECTRON_RENDERER_URL}#/settings`)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'), { hash: 'settings' })
  }

  return win
}

export function getSettingsWindow(): BrowserWindow | null {
  return settingsWindow && !settingsWindow.isDestroyed() ? settingsWindow : null
}

export function hasOpenSettingsWindow(): boolean {
  return !!getSettingsWindow()
}

/** 主窗口销毁 / 退出流程：设置窗口没有未提交表单，直接销毁即可 */
export function disposeSettingsWindow(): void {
  pendingNavigate = null
  if (boundsSaveTimer) {
    clearTimeout(boundsSaveTimer)
    boundsSaveTimer = null
  }
  const win = settingsWindow
  settingsWindow = null
  if (win && !win.isDestroyed()) {
    // destroy() 不走 close 事件：这里补一次 bounds 落盘，避免主窗关闭时丢掉最后的位置尺寸
    saveSettingsBounds(win)
    try {
      win.destroy()
    } catch { /* 已在销毁中 */ }
  }
}
