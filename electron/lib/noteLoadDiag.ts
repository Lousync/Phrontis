import { app, ipcMain } from 'electron'
import { appendFileSync, existsSync, readFileSync, renameSync, statSync, unlinkSync } from 'fs'
import { join, resolve, sep } from 'path'
import { getCurrentVault } from 'phrontis-core/kbStore/vaultContext'
import { getKnowledgeIndex } from 'phrontis-core/kbStore/knowledgeIndex'
import { parseMarkdown } from 'phrontis-core/kbStore/mdStore'

/**
 * 笔记区「页面 id 查不到」的真机诊断（F-7，2026-11-26，**临时**）。
 *
 * 背景：黄条「这一页暂时读不到」= PageEditor 调 `knowledge:getPageById` 返回 null。
 * 当时只做了「失败可见 + 重试一次」，真机上到底是哪条路让 id 查不到一直没定案
 * （见 docs/ui-updates.md F-7）。而打包版没有 DevTools（主进程只在 !app.isPackaged 时挂 F12），
 * 所以 console 日志收不到 —— 这里把现场落盘到 `userData/note-load-debug.log`，让用户复现后直接发回。
 *
 * 记录内容（只读，不改任何装载行为）：
 *   pageId / 页签标题 / 渲染层手里的旧列表条目；
 *   当前索引的 generatedAt、页数、byId 命中、按同一 path 的命中、索引 warnings；
 *   磁盘上该文件的真实 frontmatter id / 大小 / 是否读到。
 * 判读口径：
 *   byId=null + byPath=null + disk.exists=true  → 索引没收录这篇（看 warnings 里是否「读取失败/重复 id」）
 *   byId=null + byPath 有另一个 id              → 身份漂移（页签拿的是旧 id，典型 auto: → UUID）
 *   byId 有值                                  → 失败时刻与记录时刻之间索引已变化（时序）
 *
 * ★ 根因定案后整条通道（handler + preload + ipc.ts + PageEditor 调用 + 本文件）应删除。
 */

const LOG_FILE = 'note-load-debug.log'
/** 只留一代；诊断日志只在“查不到”时写，正常一年也涨不到这么大 */
const MAX_BYTES = 512 * 1024
const MAX_WARNINGS = 30

interface SlimPage {
  id: string
  path: string
  title: string
}

interface DiskProbe {
  relPath: string
  exists: boolean
  sizeBytes?: number
  id?: string
  frontmatterParsed?: boolean
  hasBom?: boolean
  readError?: string
  error?: string
}

interface NoteLoadMissInput {
  pageId?: unknown
  tabTitle?: unknown
  staleListEntry?: unknown
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function slimPage(page: { id: string; path: string; title: string } | null | undefined): SlimPage | null {
  return page ? { id: String(page.id), path: String(page.path ?? ''), title: String(page.title ?? '') } : null
}

function slimStaleEntry(value: unknown): SlimPage | null {
  if (!value || typeof value !== 'object') return null
  const row = value as Record<string, unknown>
  const id = asString(row.id)
  if (!id) return null
  return { id, path: asString(row.path), title: asString(row.title) }
}

/** 只读探一下磁盘（越界 / 不存在 / 读失败都记成可读结论，不抛出） */
function probeDisk(relPath: string): DiskProbe | null {
  if (!relPath) return null
  const root = getCurrentVault()?.rootPath
  if (!root) return null
  const norm = relPath.replace(/\\/g, '/').replace(/^\/+/, '')
  if (!norm || norm.includes('..')) return { relPath: norm, exists: false, error: 'invalid-rel' }
  const abs = resolve(root, norm)
  if (abs !== root && !abs.startsWith(root + sep)) return { relPath: norm, exists: false, error: 'outside-root' }
  if (!existsSync(abs)) return { relPath: norm, exists: false }
  try {
    const raw = readFileSync(abs, 'utf-8')
    const fm = parseMarkdown(raw).frontmatter
    return {
      relPath: norm,
      exists: true,
      sizeBytes: raw.length,
      id: fm.id === undefined || fm.id === null ? '' : String(fm.id),
      frontmatterParsed: Object.keys(fm).length > 0,
      // 外部编辑器加的 BOM 会让 parseMarkdown 的 `^---` 失配 → 有 id 也解析不到（F-7 候选之一）
      hasBom: raw.charCodeAt(0) === 0xfeff,
    }
  } catch (e) {
    return { relPath: norm, exists: true, readError: e instanceof Error ? e.message : String(e) }
  }
}

function logFilePath(): string {
  return join(app.getPath('userData'), LOG_FILE)
}

function rotate(file: string): void {
  try {
    if (statSync(file).size < MAX_BYTES) return
  } catch {
    return // 文件不存在 = 不需要轮转
  }
  try {
    const prev = `${file}.1`
    try { unlinkSync(prev) } catch { /* 上一代不存在 */ }
    renameSync(file, prev)
  } catch { /* 轮转失败就继续向原文件追加，留痕优先 */ }
}

function buildSnapshot(input: unknown): Record<string, unknown> {
  const payload = (input && typeof input === 'object' ? input : {}) as NoteLoadMissInput
  const pageId = asString(payload.pageId)
  const staleListEntry = slimStaleEntry(payload.staleListEntry)
  const relPath = staleListEntry?.path ?? ''

  const idx = getKnowledgeIndex()
  const byId = pageId ? idx.byId[pageId] ?? null : null
  const normRel = relPath.replace(/\\/g, '/')
  const byPath = normRel
    ? idx.pages.find((p) => p.path.replace(/\\/g, '/') === normRel) ?? null
    : null

  return {
    at: new Date().toISOString(),
    appVersion: app.getVersion(),
    platform: process.platform,
    pageId,
    pageIdKind: pageId.startsWith('auto:') ? 'auto' : pageId.startsWith('draft:') ? 'draft' : pageId ? 'stable' : 'empty',
    tabTitle: asString(payload.tabTitle),
    staleListEntry,
    index: {
      generatedAt: idx.generatedAt,
      pageCount: idx.pages.length,
      byId: slimPage(byId),
      byPath: slimPage(byPath),
      warnings: idx.warnings.slice(0, MAX_WARNINGS),
    },
    disk: probeDisk(relPath),
  }
}

/** 注册 F-7 真机诊断 IPC（临时；见本文件头注） */
export function registerNoteLoadDiagHandlers(): void {
  ipcMain.handle('debug:noteLoadMiss', (_event, input: unknown) => {
    const snapshot = buildSnapshot(input)
    const file = logFilePath()
    try {
      rotate(file)
      appendFileSync(file, `${JSON.stringify(snapshot)}\n`)
    } catch { /* 留痕失败不影响主流程 */ }
    return { ...snapshot, logPath: file }
  })
}
