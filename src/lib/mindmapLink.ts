/**
 * 思维导图 · 节点链接（纯函数 + 可注入解析依赖）—— docs/mindmap-interaction-plan.md §3.2 / §4.1。
 *
 * 数据侧：一个链接同时写 `ref`（仓库相对路径，兼容旧数据 / AI 工具）、`refId`（页面 id，
 * 改名后优先用它找回）与 `refTitle`（提示 / 选择器回显）。渲染层从不接触绝对路径。
 *
 * ★ 本文件**零运行时依赖**（只有 import type）：契约脚本
 *   `.AGENT/scripts/ai-teaching/verify-mindmap-links.mjs` 用 strip-types 直接 import。
 *   因此 IPC 依赖由调用方注入（MindMapView 传 `getKnowledgePageById` / `knowledgeFindByRel`），
 *   不要在文件里 import `./ipc` —— 那会把 settings / window 绑定拖进 Node 契约。
 */
import type { KnowledgePage } from '../types/index'

export type MindMapLinkKind = 'md' | 'txt' | 'pdf' | 'image' | 'mindmap' | 'file'

/** 选择器选中的页面（不持久化 kind；点击时按路径扩展名重新推导） */
export interface MindMapLinkPick {
  id: string
  path: string
  title: string
  kind: MindMapLinkKind
}

/** 节点上实际存储的三字段（phrontis-core `MindMapNode` 的兼容视图） */
export interface MindMapLinkRef {
  ref?: string | null
  refId?: string | null
  refTitle?: string | null
}

export interface ResolvedMindMapLink {
  id?: string
  path: string
  title?: string
}

export interface MindMapLinkDeps {
  getPageById: (id: string) => Promise<{ id?: string; path?: string | null; title?: string | null } | null>
  findByRel: (rel: string) => Promise<{ id?: string; path?: string | null; title?: string | null } | null>
}

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'avif', 'heic', 'ico'])

/** 仓库相对路径归一：反斜杠 → 正斜杠、去前导斜杠（比较 / 落库统一口径） */
export function normalizeRelPath(rel: string): string {
  return String(rel ?? '').replace(/\\/g, '/').replace(/^\/+/, '')
}

function extOf(path: string): string {
  const clean = normalizeRelPath(path)
  const dot = clean.lastIndexOf('.')
  return dot >= 0 ? clean.slice(dot + 1).toLowerCase() : ''
}

/** 选择器类型图标口径：优先按路径扩展名，缺失时退回页面的 fileType。 */
export function mindMapLinkKind(page: { path?: string | null; fileType?: string | null }): MindMapLinkKind {
  const ext = extOf(page.path ?? '') || String(page.fileType ?? '').toLowerCase()
  if (!ext || ext === 'md' || ext === 'markdown') return 'md'
  if (ext === 'txt') return 'txt'
  if (ext === 'pdf') return 'pdf'
  if (ext === 'json') return 'mindmap'
  if (IMAGE_EXTS.has(ext)) return 'image'
  return 'file'
}

/**
 * 选择器候选：只读知识索引（不建页 / 不建标签）。
 * - 过滤无 path 的条目；排除当前导图自身；
 * - 查询按标题 + 路径子串匹配（大小写不敏感）；
 * - 按 updatedAt 倒序；上限默认 50。
 */
export function suggestMindMapLinkTargets(
  query: string,
  pages: KnowledgePage[],
  opts: { excludePath?: string; limit?: number } = {},
): KnowledgePage[] {
  const limit = opts.limit && opts.limit > 0 ? opts.limit : 50
  const exclude = opts.excludePath ? normalizeRelPath(opts.excludePath) : ''
  const needle = query.trim().toLowerCase()
  const hits: Array<{ page: KnowledgePage; path: string }> = []
  for (const page of pages) {
    if (!page.path) continue
    const path = normalizeRelPath(page.path)
    if (!path) continue
    if (exclude && path === exclude) continue
    if (needle && !`${page.title ?? ''}\n${path}`.toLowerCase().includes(needle)) continue
    hits.push({ page, path })
  }
  hits.sort((a, b) => String(b.page.updatedAt ?? '').localeCompare(String(a.page.updatedAt ?? '')))
  return hits.slice(0, limit).map(({ page, path }) => ({ ...page, path }))
}

/**
 * 点击链接时解析目标：`refId` 优先（改名后仍能找回），`ref` 路径回退。
 * - id 命中但无 path / 已删除 → 尝试 ref；
 * - ref 在索引里找不到（目标被删 / 走过名的非 md 条目 / AI 旧数据改名）→ null
 *   （调用方 Toast「找不到链接指向的页面」，节点上的旧字段保留不自动清空）；
 * - 两者都没有 → null。
 */
export async function resolveMindMapLink(
  link: MindMapLinkRef,
  deps: MindMapLinkDeps,
): Promise<ResolvedMindMapLink | null> {
  if (link.refId) {
    try {
      const page = await deps.getPageById(link.refId)
      if (page?.path) {
        return { id: page.id, path: normalizeRelPath(page.path), title: page.title ?? undefined }
      }
    } catch { /* 索引不可用 / 页面已删 → 回退路径 */ }
  }
  if (link.ref) {
    const rel = normalizeRelPath(link.ref)
    if (!rel) return null
    try {
      const hit = await deps.findByRel(rel)
      if (hit?.path) {
        return { id: hit.id, path: normalizeRelPath(hit.path), title: hit.title ?? link.refTitle ?? undefined }
      }
    } catch { /* 索引不可用 → 视为断链 */ }
  }
  return null
}
