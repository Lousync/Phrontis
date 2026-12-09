import type {
  PdfBookPatch,
  PdfBookState,
  ReaderBookState,
  ReaderExternalState,
  ReaderExt,
  ReaderStatePatch,
} from '../types'
import {
  pdfReaderGet,
  pdfReaderPatch,
  readerExternalStateGet,
  readerExternalStatePatch,
  readerReadRange,
  readerReadRangeBytes,
  readerStateGet,
  readerStatePatch,
  workspaceReadRange,
  workspaceReadRangeBytes,
} from '../lib/ipc'

/**
 * 阅读源适配层（v3.66.0 · 方案 §6）。
 *
 * 目标：`PdfReaderView` / `EpubReaderView` 内部只认 `ReaderSource`，不再出现
 * `if (external)` 分支；仓库源与外部单文件源的差异全部集中在这里。
 *
 * - vault：沿用既有 workspace / pdfReader / readerState 通道（rootId + relPath）。
 * - external：走 reader:*（preload 闭包注入 sessionId；绝对路径永不出主进程）。
 *
 * 外部进度包装在本文件里叫 `readerExternalState*` —— `src/lib/ipc.ts` 已有同名的
 * vault 包装 `readerStateGet/Patch(rootId, relPath)`，不能重名。
 */

export type ReaderSource =
  | { kind: 'vault'; rootId: string; relPath: string; name: string }
  | { kind: 'external'; sessionId: string; fileKey: string; name: string; ext: ReaderExt }

/** 两类源可能返回的进度形状（调用方按 `source.kind` + 扩展名窄化） */
export type VaultReaderState = PdfBookState | ReaderBookState
export type ReaderSourceState = ReaderExternalState | VaultReaderState

/** 进度写回载荷：外部进度 / PDF 书状态 / txt-epub 阅读状态（按源分发，原样透传） */
export type ReaderSourceStatePatch =
  | Partial<Omit<ReaderExternalState, 'updatedAt'>>
  | PdfBookPatch
  | ReaderStatePatch

export interface ReaderSourceReadResult {
  ok: boolean
  data?: string
  size?: number
  error?: string
}

export interface ReaderSourceReadBytesResult {
  ok: boolean
  bytes?: Uint8Array
  size?: number
  error?: string
}

export interface ReaderSourceStateResult {
  ok: boolean
  state?: ReaderSourceState | null
  conflict?: boolean
  error?: string
}

const READER_EXT_SET = new Set<ReaderExt>(['md', 'markdown', 'txt', 'pdf', 'epub', 'fb2', 'fbz', 'cbz'])

/** 从相对路径取阅读器扩展名（不带点）；不是阅读器格式返回 null。 */
export function sourceExtFromPath(relPath: string): ReaderExt | null {
  const base = relPath.split(/[\\/]/).pop() || ''
  const dot = base.lastIndexOf('.')
  if (dot <= 0 || dot === base.length - 1) return null
  const ext = base.slice(dot + 1).toLowerCase()
  return READER_EXT_SET.has(ext as ReaderExt) ? (ext as ReaderExt) : null
}

/** 当前源的扩展名（external 直接用 meta.ext；vault 从 relPath 推导）。 */
export function sourceExt(src: ReaderSource): ReaderExt | null {
  return src.kind === 'external' ? src.ext : sourceExtFromPath(src.relPath)
}

/** 稳定的源键：用于组件内缓存 / memo 依赖（不是持久化键）。 */
export function sourceKey(src: ReaderSource): string {
  return src.kind === 'external' ? `external:${src.fileKey}` : `vault:${src.rootId}:${src.relPath}`
}

function errText(e: unknown): string {
  return (e as Error)?.message || String(e)
}

export async function sourceReadRange(
  src: ReaderSource,
  offset: number,
  length: number,
): Promise<ReaderSourceReadResult> {
  try {
    if (src.kind === 'external') {
      const r = await readerReadRange(offset, length)
      return { ok: r.ok, data: r.data, size: r.size, error: r.error }
    }
    const r = await workspaceReadRange(src.rootId, src.relPath, offset, length)
    if ('error' in r && r.error) return { ok: false, error: r.error }
    return { ok: true, data: r.data, size: r.size }
  } catch (e) {
    return { ok: false, error: errText(e) }
  }
}

export async function sourceReadRangeBytes(
  src: ReaderSource,
  offset: number,
  length: number,
): Promise<ReaderSourceReadBytesResult> {
  try {
    if (src.kind === 'external') {
      const r = await readerReadRangeBytes(offset, length)
      return { ok: r.ok, bytes: r.bytes, size: r.size, error: r.error }
    }
    const r = await workspaceReadRangeBytes(src.rootId, src.relPath, offset, length)
    if ('error' in r && r.error) return { ok: false, error: r.error }
    return { ok: true, bytes: r.bytes, size: r.size }
  } catch (e) {
    return { ok: false, error: errText(e) }
  }
}

/** 读进度：外部走 reader:stateGet；vault 的 pdf 走 pdfReader:get，其余走 readerState:get。 */
export async function sourceStateGet(src: ReaderSource): Promise<ReaderSourceState | null> {
  try {
    if (src.kind === 'external') return await readerExternalStateGet()
    const ext = sourceExt(src)
    if (ext === 'pdf') {
      const r = await pdfReaderGet(src.rootId, src.relPath)
      return r.ok ? r.state ?? null : null
    }
    if (!ext) return null
    const r = await readerStateGet(src.rootId, src.relPath)
    return r.ok ? r.state ?? null : null
  } catch {
    return null
  }
}

/** 写进度：按源类型分发；`expectedUpdatedAt` 乐观锁语义由各后端自行实现。 */
export async function sourceStatePatch(
  src: ReaderSource,
  patch: ReaderSourceStatePatch,
  expectedUpdatedAt?: string,
): Promise<ReaderSourceStateResult> {
  try {
    if (src.kind === 'external') {
      const r = await readerExternalStatePatch(
        patch as Partial<Omit<ReaderExternalState, 'updatedAt'>>,
        expectedUpdatedAt,
      )
      return { ok: r.ok, state: r.state, conflict: r.conflict, error: r.error }
    }
    const ext = sourceExt(src)
    if (ext === 'pdf') {
      const r = await pdfReaderPatch(src.rootId, src.relPath, patch as PdfBookPatch, expectedUpdatedAt)
      return { ok: r.ok, state: r.state, conflict: r.conflict, error: r.error }
    }
    if (!ext) return { ok: false, error: '不支持的文件类型' }
    const r = await readerStatePatch(src.rootId, src.relPath, patch as ReaderStatePatch, expectedUpdatedAt)
    return { ok: r.ok, state: r.state, conflict: r.conflict, error: r.error }
  } catch (e) {
    return { ok: false, error: errText(e) }
  }
}
