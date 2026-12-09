import { createHash, randomUUID } from 'crypto'
import { lstatSync, readdirSync, realpathSync, statSync, watch, type Dirent, type FSWatcher } from 'fs'
import { basename, dirname, join } from 'path'
import { shell, webContents } from 'electron'
import { readerExtName } from './readerArgs'
import {
  detectConflict,
  invalidateIndexIfCurrentVault,
  isInside,
  readWorkspaceFile,
  readWorkspaceRange,
  readWorkspaceRangeBytes,
  writeWorkspaceFile,
} from './workspaceManager'
import { getCurrentVault } from 'phrontis-core/kbStore/vaultContext'
import { broadcastDataChanged } from '../main/windowBus'
import {
  flushReaderExternalStateNow,
  getReaderExternalState,
  patchReaderExternalState,
  type ReaderExternalStatePatchInput,
  type ReaderExternalStatePatchResult,
} from './readerExternalState'
import type {
  ReaderExternalChangePayload,
  ReaderExternalState,
  ReaderExt,
  ReaderFileMeta,
  ReaderRangeBytesResult,
  ReaderRangeResult,
  ReaderReadResult,
  ReaderSibling,
  ReaderWriteResult,
} from '../../src/types'

/**
 * 单文件阅读器会话注册表（主进程唯一持有绝对路径的地方）。
 *
 * 契约（方案 `docs/single-file-reader-plan.md` §4.3 / §7）：
 * - 一个窗口一个 session；`assertOwner(sessionId, senderId)` 双校验，渲染层拿不到别的窗口会话。
 * - 文件读写复用 workspaceManager 的既有实现（不经过 `requireInside`，但 session 本身已由
 *   主进程在打开时授权；外部文件不会进 `.knowbase`）。
 * - 只回文件名 / 目录名 / 扩展名 / opaque sibling id；`absPath` 永不出主进程。
 * - watcher：`fs.watch(dir)`，按 basename 过滤 + 400ms 防抖 + 自写抑制（1200ms）。
 *
 * 类型真源在 `src/types/index.ts`；本文件只 import type，避免主进程复制一套形状。
 */

/** 文本编辑上限：与 `electron/lib/workspaceManager.ts` 的 MAX_EDIT_SIZE 对齐（该常量未导出） */
const READER_MAX_EDIT_SIZE = 10 * 1024 * 1024
/** 文本打开上限：与 workspaceManager 的 MAX_OPEN_SIZE 对齐 */
const READER_MAX_OPEN_SIZE = 50 * 1024 * 1024
/** 单次范围读取上限：与 EpubReaderView 的 READ_CHUNK（8MB）对齐 */
const READER_RANGE_MAX_BYTES = 8 * 1024 * 1024
/** watcher 防抖（用户方案口径 400ms 级；比 fsWatcher 的 300ms 稍宽，编辑器原子写会成对发事件） */
const WATCH_DEBOUNCE_MS = 400
/** 自写抑制窗口：覆盖「临时文件写入 + rename」到事件抵达主进程的时延 */
const SELF_WRITE_SUPPRESS_MS = 1200

const TEXT_EXTS = new Set<ReaderExt>(['md', 'markdown', 'txt'])

export interface ReaderSession {
  id: string
  /** realpath 后的绝对路径（主进程内部字段，绝不跨 IPC） */
  absPath: string
  /** sha1(realpath).slice(0, 16) —— 外部进度存储键 */
  fileKey: string
  meta: ReaderFileMeta
  /** opaque siblingId -> absPath */
  siblings: Map<string, string>
  ownerWebContentsId: number
  watcher: FSWatcher | null
  watchDebounce: ReturnType<typeof setTimeout> | null
  selfWriteUntil: number
  lastKnownMtimeMs: number
  lastKnownSize: number
  missingNotified: boolean
  /** 本次会话是否改过「当前仓库内」的文件（关闭时补一次 knowledge 广播，见 disposeReaderSession） */
  vaultWriteDirty: boolean
}

const sessions = new Map<string, ReaderSession>()

function hashId(absPath: string): string {
  return createHash('sha1').update(absPath).digest('hex').slice(0, 16)
}

function isTextExt(ext: ReaderExt): boolean {
  return TEXT_EXTS.has(ext)
}

/** fs 错误原文可能带绝对路径（ENOENT 等）——只写主进程日志，跨 IPC 的回包一律用安全文案。 */
function readerError(action: string, e: unknown): string {
  console.warn(`[reader] ${action}失败:`, (e as Error)?.message || e)
  const code = (e as NodeJS.ErrnoException)?.code
  return code ? `${action}失败（${code}）` : `${action}失败`
}

/** 把 session 的绝对路径按安全规则归一：拒绝符号链接、目录、非普通文件、白名单外扩展名。 */
function resolveReaderPath(input: string): { absPath: string; ext: ReaderExt } {
  const raw = String(input || '')
  if (!raw) throw new Error('缺少文件路径')
  const lstat = lstatSync(raw)
  if (lstat.isSymbolicLink()) throw new Error('不支持打开符号链接')
  if (lstat.isDirectory()) throw new Error('不能打开文件夹')
  if (!lstat.isFile()) throw new Error('不是普通文件')
  const absPath = realpathSync(raw)
  const extName = readerExtName(absPath)
  if (!extName) throw new Error('不支持的文件类型')
  const st = statSync(absPath)
  if (!st.isFile()) throw new Error('不是普通文件')
  return { absPath, ext: extName as ReaderExt }
}

function buildMeta(sessionId: string, absPath: string, fileKey: string, ext: ReaderExt): ReaderFileMeta {
  const st = statSync(absPath)
  const text = isTextExt(ext)
  return {
    sessionId,
    fileKey,
    name: basename(absPath),
    dirName: basename(dirname(absPath)),
    ext,
    mtimeMs: st.mtimeMs,
    size: st.size,
    editable: text && st.size <= READER_MAX_EDIT_SIZE,
    truncated: text && st.size > READER_MAX_OPEN_SIZE,
    siblings: [],
  }
}

function sendToOwner(session: ReaderSession, channel: string, payload: unknown): void {
  if (!session.ownerWebContentsId) return
  const wc = webContents.fromId(session.ownerWebContentsId)
  if (!wc || wc.isDestroyed()) return
  try {
    wc.send(channel, payload)
  } catch {
    /* 窗口正在销毁：下一次读/写会重建会话，忽略这一拍 */
  }
}

function stopWatcher(session: ReaderSession): void {
  if (session.watchDebounce) {
    clearTimeout(session.watchDebounce)
    session.watchDebounce = null
  }
  if (session.watcher) {
    try { session.watcher.close() } catch { /* ignore */ }
    session.watcher = null
  }
}

function emitExternalChange(session: ReaderSession): void {
  const payload: ReaderExternalChangePayload = { mtimeMs: 0, size: 0, missing: true }
  try {
    const st = statSync(session.absPath)
    payload.mtimeMs = st.mtimeMs
    payload.size = st.size
    payload.missing = false
    session.lastKnownMtimeMs = st.mtimeMs
    session.lastKnownSize = st.size
    session.missingNotified = false
    session.meta = { ...session.meta, mtimeMs: st.mtimeMs, size: st.size }
  } catch {
    payload.missing = true
    session.missingNotified = true
  }
  sendToOwner(session, 'reader:external-change', payload)
}

function startWatcher(session: ReaderSession): void {
  stopWatcher(session)
  const dir = dirname(session.absPath)
  const target = basename(session.absPath)
  try {
    const watcher = watch(dir, { persistent: false }, (_event, filename) => {
      // 目录监听会收到同目录其它文件的变更；只看当前文件（filename 为 null 时交给下面的 stat 兜底）
      if (filename && basename(String(filename)) !== target) return
      if (Date.now() < session.selfWriteUntil) return
      if (session.watchDebounce) clearTimeout(session.watchDebounce)
      session.watchDebounce = setTimeout(() => {
        session.watchDebounce = null
        // filename 为 null（部分平台/网络盘）时，mtime/size 未变则说明不是当前文件
        if (!filename) {
          try {
            const st = statSync(session.absPath)
            if (Math.abs(st.mtimeMs - session.lastKnownMtimeMs) <= 2 && st.size === session.lastKnownSize) return
          } catch {
            // 文件不存在：下面按 missing 上报
          }
        }
        emitExternalChange(session)
      }, WATCH_DEBOUNCE_MS)
    })
    watcher.on('error', (e) => {
      console.warn('[reader] 文件监听失败（保存冲突检测仍在）:', (e as Error)?.message || e)
      stopWatcher(session)
    })
    session.watcher = watcher
  } catch (e) {
    console.warn('[reader] 无法监听文件所在目录（保存冲突检测仍在）:', (e as Error)?.message || e)
  }
}

/** 新建会话。ownerWebContentsId 可先传 0，窗口创建后由 `bindOwner` 绑定。 */
export function createReaderSession(absPath: string, ownerWebContentsId: number): ReaderSession {
  const resolved = resolveReaderPath(absPath)
  const id = randomUUID()
  const fileKey = hashId(resolved.absPath)
  const session: ReaderSession = {
    id,
    absPath: resolved.absPath,
    fileKey,
    meta: buildMeta(id, resolved.absPath, fileKey, resolved.ext),
    siblings: new Map(),
    ownerWebContentsId,
    watcher: null,
    watchDebounce: null,
    selfWriteUntil: 0,
    lastKnownMtimeMs: 0,
    lastKnownSize: 0,
    missingNotified: false,
    vaultWriteDirty: false,
  }
  const st = statSync(resolved.absPath)
  session.lastKnownMtimeMs = st.mtimeMs
  session.lastKnownSize = st.size
  sessions.set(id, session)
  listReaderSiblings(id)
  startWatcher(session)
  return session
}

export function bindReaderSessionOwner(sessionId: string, ownerWebContentsId: number): void {
  const session = sessions.get(sessionId)
  if (session) session.ownerWebContentsId = ownerWebContentsId
}

export function getReaderSession(sessionId: string): ReaderSession | null {
  return sessions.get(sessionId) || null
}

/** 双校验：sessionId 存在且属于发送方 webContents。所有 `reader:*` handler 第一行调用。 */
export function assertReaderSessionOwner(sessionId: unknown, senderId: number): ReaderSession | null {
  if (typeof sessionId !== 'string' || !sessionId) return null
  const session = sessions.get(sessionId)
  if (!session) return null
  if (!session.ownerWebContentsId || session.ownerWebContentsId !== senderId) return null
  return session
}

export function getReaderSessionAbsPath(sessionId: string): string | null {
  return sessions.get(sessionId)?.absPath ?? null
}

function cloneMeta(session: ReaderSession): ReaderFileMeta {
  return { ...session.meta, siblings: session.meta.siblings.map(s => ({ ...s })) }
}

export function getReaderMeta(sessionId: string): ReaderFileMeta | null {
  const session = sessions.get(sessionId)
  return session ? cloneMeta(session) : null
}

export function readReaderFile(sessionId: string): ReaderReadResult {
  const session = sessions.get(sessionId)
  if (!session) return { ok: false, error: '阅读会话不存在' }
  try {
    const r = readWorkspaceFile(session.absPath)
    session.lastKnownMtimeMs = r.mtimeMs
    session.lastKnownSize = r.size
    const text = isTextExt(session.meta.ext)
    const editable = text && r.editable
    // PDF/EPUB 等二进制类型走 range 通道；readWorkspaceFile 的 truncated 只对文本有意义
    const truncated = text ? r.truncated : false
    session.meta = { ...session.meta, mtimeMs: r.mtimeMs, size: r.size, editable, truncated }
    return {
      ok: true,
      content: r.content,
      mtimeMs: r.mtimeMs,
      size: r.size,
      editable,
      truncated,
    }
  } catch (e) {
    return { ok: false, error: readerError('读取', e) }
  }
}

export function writeReaderFile(sessionId: string, content: unknown, expectedMtimeMs?: number): ReaderWriteResult {
  const session = sessions.get(sessionId)
  if (!session) return { ok: false, error: '阅读会话不存在' }
  if (!isTextExt(session.meta.ext)) return { ok: false, error: '该文件类型为只读' }
  if (typeof content !== 'string') return { ok: false, error: '内容格式无效' }
  const conflict = detectConflict(session.absPath, expectedMtimeMs)
  if (conflict.conflict) {
    return {
      ok: false,
      conflict: true,
      missing: conflict.missing,
      mtimeMs: conflict.diskMtimeMs,
      size: conflict.diskSize,
      error: conflict.missing ? '文件已不存在' : '文件已被外部修改',
    }
  }
  try {
    writeWorkspaceFile(session.absPath, content)
    // 仓库内文件经「打开方式」在阅读器里编辑：fsWatcher 会把这次写盘识别为自写并跳过，
    // 因此这里主动失效索引；UI 广播留到窗口销毁时补一次（避免 1s 自动保存变成刷新风暴）。
    const cur = getCurrentVault()
    if (cur && isInside(cur.rootPath, session.absPath)) {
      session.vaultWriteDirty = true
      try { invalidateIndexIfCurrentVault(cur.rootId) } catch { /* 索引未就绪不阻塞保存 */ }
    }
    const st = statSync(session.absPath)
    session.selfWriteUntil = Date.now() + SELF_WRITE_SUPPRESS_MS
    session.lastKnownMtimeMs = st.mtimeMs
    session.lastKnownSize = st.size
    session.missingNotified = false
    session.meta = {
      ...session.meta,
      mtimeMs: st.mtimeMs,
      size: st.size,
      editable: isTextExt(session.meta.ext) && st.size <= READER_MAX_EDIT_SIZE,
      truncated: isTextExt(session.meta.ext) && st.size > READER_MAX_OPEN_SIZE,
    }
    return { ok: true, mtimeMs: st.mtimeMs, size: st.size }
  } catch (e) {
    return { ok: false, error: readerError('写入', e) }
  }
}

export function readReaderRange(sessionId: string, offset: unknown, length: unknown): ReaderRangeResult {
  const session = sessions.get(sessionId)
  if (!session) return { ok: false, error: '阅读会话不存在' }
  const want = Math.min(READER_RANGE_MAX_BYTES, Math.max(0, Math.floor(Number(length) || 0)))
  const r = readWorkspaceRange(session.absPath, offset, want)
  if ('error' in r) {
    console.warn('[reader] 范围读取失败:', r.error)
    return { ok: false, error: '范围读取失败' }
  }
  return { ok: true, data: r.data, size: r.size }
}

export function readReaderRangeBytes(sessionId: string, offset: unknown, length: unknown): ReaderRangeBytesResult {
  const session = sessions.get(sessionId)
  if (!session) return { ok: false, error: '阅读会话不存在' }
  const want = Math.min(READER_RANGE_MAX_BYTES, Math.max(0, Math.floor(Number(length) || 0)))
  const r = readWorkspaceRangeBytes(session.absPath, offset, want)
  if ('error' in r) {
    console.warn('[reader] 范围读取失败:', r.error)
    return { ok: false, error: '范围读取失败' }
  }
  return { ok: true, bytes: r.bytes, size: r.size }
}

/** 同目录零散文件：过滤目录 / 隐藏文件 / 符号链接 / 不支持扩展名 / 当前文件。 */
export function listReaderSiblings(sessionId: string): ReaderSibling[] {
  const session = sessions.get(sessionId)
  if (!session) return []
  const dir = dirname(session.absPath)
  const current = basename(session.absPath)
  const next = new Map<string, string>()
  const items: ReaderSibling[] = []
  let entries: Dirent[]
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch (e) {
    console.warn('[reader] 读取同目录失败:', (e as Error)?.message || e)
    session.siblings = next
    session.meta = { ...session.meta, siblings: [] }
    return []
  }
  for (const dirent of entries) {
    if (!dirent.isFile()) continue
    const name = dirent.name
    if (name.startsWith('.') || name.startsWith('.kb-tmp-')) continue
    if (name === current) continue
    const extName = readerExtName(name)
    if (!extName) continue
    const abs = join(dir, name)
    let st: ReturnType<typeof statSync>
    try {
      st = statSync(abs)
    } catch {
      continue
    }
    if (!st.isFile()) continue
    const id = hashId(abs)
    next.set(id, abs)
    items.push({ id, name, ext: extName as ReaderExt, mtimeMs: st.mtimeMs, size: st.size })
  }
  items.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }))
  session.siblings = next
  session.meta = { ...session.meta, siblings: items }
  return items
}

/** 切换当前文件（Typora 式同窗口切换）。失败保留原文件并返回 null。 */
export function switchReaderSession(sessionId: string, siblingId: string): ReaderFileMeta | null {
  const session = sessions.get(sessionId)
  if (!session) return null
  const target = session.siblings.get(String(siblingId || ''))
  if (!target) return null
  let resolved: { absPath: string; ext: ReaderExt }
  try {
    resolved = resolveReaderPath(target)
  } catch (e) {
    console.warn('[reader] 切换文件失败:', (e as Error)?.message || e)
    return null
  }
  const nextFileKey = hashId(resolved.absPath)
  let nextMeta: ReaderFileMeta
  try {
    nextMeta = buildMeta(session.id, resolved.absPath, nextFileKey, resolved.ext)
  } catch (e) {
    console.warn('[reader] 切换文件失败:', (e as Error)?.message || e)
    return null
  }
  stopWatcher(session)
  session.absPath = resolved.absPath
  session.fileKey = nextFileKey
  session.meta = nextMeta
  session.selfWriteUntil = 0
  session.missingNotified = false
  try {
    const st = statSync(resolved.absPath)
    session.lastKnownMtimeMs = st.mtimeMs
    session.lastKnownSize = st.size
  } catch {
    session.lastKnownMtimeMs = 0
    session.lastKnownSize = 0
  }
  listReaderSiblings(sessionId)
  startWatcher(session)
  return cloneMeta(session)
}

export function getReaderState(sessionId: string): ReaderExternalState | null {
  const session = sessions.get(sessionId)
  if (!session) return null
  return getReaderExternalState(session.fileKey)
}

export function patchReaderState(
  sessionId: string,
  patch: ReaderExternalStatePatchInput | null | undefined,
  expectedUpdatedAt?: string,
): ReaderExternalStatePatchResult {
  const session = sessions.get(sessionId)
  if (!session) return { ok: false, error: '阅读会话不存在' }
  return patchReaderExternalState(
    session.fileKey,
    patch,
    typeof expectedUpdatedAt === 'string' ? expectedUpdatedAt : undefined,
    { name: session.meta.name, kind: session.meta.ext },
  )
}

export function showReaderInFolder(sessionId: string): void {
  const session = sessions.get(sessionId)
  if (!session) return
  try {
    shell.showItemInFolder(session.absPath)
  } catch (e) {
    console.warn('[reader] 在资源管理器中显示失败:', (e as Error)?.message || e)
  }
}

export function disposeReaderSession(sessionId: string): void {
  const session = sessions.get(sessionId)
  if (!session) return
  stopWatcher(session)
  sessions.delete(sessionId)
  // 仓库内文件被阅读器改过：关闭窗口时补一次知识库刷新（自写抑制期间 watcher 不会广播）
  if (session.vaultWriteDirty) {
    try { broadcastDataChanged('knowledge') } catch { /* 刷新失败不影响关闭 */ }
  }
  // 阅读进度：窗口关闭是天然 flush 点（应用继续运行、进程可能随后被强杀）
  flushReaderExternalStateNow()
}

export function disposeAllReaderSessions(): void {
  for (const id of [...sessions.keys()]) disposeReaderSession(id)
}

/** 当前打开的阅读会话数（readerOnlyMode 生命周期判定用） */
export function readerSessionCount(): number {
  return sessions.size
}
