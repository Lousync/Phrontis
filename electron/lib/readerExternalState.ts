import { globalReadJson, globalWriteJson } from 'phrontis-core/globalJsonStore'
import { PDF_MODES } from 'phrontis-core/kbStore/pdfReaderSchema'
import type { PdfViewMode, ReaderExternalState, ReaderExt } from '../../src/types'

/**
 * 外部文件阅读进度（userData 全局域，按 `fileKey` 存，不进仓库）。
 *
 * 存储口径：走 phrontis-core 的全局 jsonStore（`globalReadJson` / `globalWriteJson`），
 * 物理位置 = `userData/data/reader-external-state.json`（全局域与 AI 会话等同类数据同级）。
 * 不自己再造一套原子写；写失败由 globalWriteJson 记 console.error，不打断阅读。
 *
 * 防抖：内存更新 + 500ms flush；退出前由主进程显式调 `flushReaderExternalStateNow()`。
 * 读路径永不抛错（坏文件 / 无文件都回落空表）。
 */

const FILE_NAME = 'reader-external-state.json'
const FLUSH_DEBOUNCE_MS = 500

/** 落盘记录 = 渲染层可见的进度 + 仅供人工排障的文件名/类型（key 只存 fileKey，不存绝对路径） */
export interface ReaderExternalStateRecord extends ReaderExternalState {
  name?: string
  kind?: ReaderExt
}

interface ReaderExternalStateFile {
  version: 1
  files: Record<string, ReaderExternalStateRecord>
}

let cache: ReaderExternalStateFile | null = null
let dirty = false
let flushTimer: ReturnType<typeof setTimeout> | null = null

function load(): ReaderExternalStateFile {
  if (cache) return cache
  const raw = globalReadJson<ReaderExternalStateFile | null>(FILE_NAME, null)
  if (raw && raw.version === 1 && raw.files && typeof raw.files === 'object') {
    cache = { version: 1, files: raw.files }
  } else {
    cache = { version: 1, files: {} }
  }
  return cache
}

function strip(rec: ReaderExternalStateRecord): ReaderExternalState {
  const { name: _name, kind: _kind, ...state } = rec
  return state
}

function scheduleFlush(): void {
  dirty = true
  if (flushTimer) return
  flushTimer = setTimeout(() => {
    flushTimer = null
    flushReaderExternalStateNow()
  }, FLUSH_DEBOUNCE_MS)
  // 独立计时器不应阻止进程退出（退出前有显式 flush）
  flushTimer.unref?.()
}

/** 立即落盘（500ms 防抖的强制出口；before-quit 必须调用）。 */
export function flushReaderExternalStateNow(): void {
  if (flushTimer) {
    clearTimeout(flushTimer)
    flushTimer = null
  }
  if (!dirty || !cache) return
  dirty = false
  try {
    globalWriteJson(FILE_NAME, cache)
  } catch (e) {
    // globalWriteJson 内部已兜底；这里只兜意外（例如宿主注入缺失）
    console.warn('[reader-state] 写入外部进度失败（不影响阅读）:', (e as Error)?.message || e)
  }
}

/** 读某个文件的进度；无记录返回 null。 */
export function getReaderExternalState(fileKey: string): ReaderExternalState | null {
  const rec = load().files[fileKey]
  return rec ? strip(rec) : null
}

export interface ReaderExternalStatePatchInput {
  page?: number
  zoom?: number
  scrollTop?: number
  scrollLeft?: number
  pdfMode?: PdfViewMode
  cursorOffset?: number
  cfi?: string | null
  fontScale?: number
}

export interface ReaderExternalStatePatchResult {
  ok: boolean
  state?: ReaderExternalState | null
  conflict?: boolean
  error?: string
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

function sanitizeNumber(v: unknown, min: number, max = Number.POSITIVE_INFINITY, integer = false): number | undefined {
  if (!isNum(v) || v < min || v > max) return undefined
  return integer ? Math.round(v) : v
}

/**
 * 局部写回。`expectedUpdatedAt` 是乐观锁：与当前记录不一致（含记录已被删）→
 * 返回 `conflict:true` 与磁盘状态，由渲染层决定合并还是重读。
 */
export function patchReaderExternalState(
  fileKey: string,
  patch: ReaderExternalStatePatchInput | null | undefined,
  expectedUpdatedAt?: string,
  meta?: { name?: string; kind?: ReaderExt },
): ReaderExternalStatePatchResult {
  if (!fileKey) return { ok: false, error: '缺少文件标识' }
  const file = load()
  const cur = file.files[fileKey] ?? null
  if (expectedUpdatedAt && cur?.updatedAt !== expectedUpdatedAt) {
    return { ok: false, conflict: true, state: cur ? strip(cur) : null }
  }

  const next: ReaderExternalStateRecord = {
    ...(cur ?? { updatedAt: '' }),
    updatedAt: new Date().toISOString(),
  }
  if (meta?.name) next.name = meta.name
  if (meta?.kind) next.kind = meta.kind

  if (patch && typeof patch === 'object') {
    const page = sanitizeNumber(patch.page, 0, 1_000_000, true)
    if (page !== undefined) next.page = page
    const zoom = sanitizeNumber(patch.zoom, 0.05, 10)
    if (zoom !== undefined) next.zoom = zoom
    const scrollTop = sanitizeNumber(patch.scrollTop, 0)
    if (scrollTop !== undefined) next.scrollTop = scrollTop
    const scrollLeft = sanitizeNumber(patch.scrollLeft, 0)
    if (scrollLeft !== undefined) next.scrollLeft = scrollLeft
    // 模式白名单复用 phrontis-core 的 PDF_MODES：新值只改一处，主进程不另行维护副本
    if (typeof patch.pdfMode === 'string' && PDF_MODES.includes(patch.pdfMode as PdfViewMode)) {
      next.pdfMode = patch.pdfMode as PdfViewMode
    }
    const cursorOffset = sanitizeNumber(patch.cursorOffset, 0, 2 ** 31, true)
    if (cursorOffset !== undefined) next.cursorOffset = cursorOffset
    if (patch.cfi === null || typeof patch.cfi === 'string') next.cfi = patch.cfi
    const fontScale = sanitizeNumber(patch.fontScale, 0.5, 5)
    if (fontScale !== undefined) next.fontScale = fontScale
  }

  file.files[fileKey] = next
  scheduleFlush()
  return { ok: true, state: strip(next) }
}
