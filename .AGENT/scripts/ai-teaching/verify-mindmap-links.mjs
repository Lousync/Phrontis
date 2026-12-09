#!/usr/bin/env node
/**
 * 契约验证：思维导图节点链接（docs/mindmap-interaction-plan.md §3.2 / §4.1 / §8.1）。
 *
 * 失败模式：选择器把当前导图自己也列出来、排序按名字而不是 updatedAt、id 优先被写成
 * path 优先（改名即断链）、解析抛错直接冒泡。这里用纯函数真实实现 + mock IPC 依赖覆盖，
 * 并补几条接线静态断言（三字段写入 / 移除、220ms 单击窗口、折叠箭头独立）。
 *
 * 运行（仓库根）：
 *   node .AGENT/scripts/ai-teaching/verify-mindmap-links.mjs [仓库路径]
 * 期望：全部 PASS 且 exit=0
 */
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { pathToFileURL } from 'node:url'
import { stripTypeScriptTypes } from 'node:module'

const ROOT = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(new URL('../../..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))

const checks = []
const check = (name, pass, detail = '') => checks.push({ name, pass, detail })
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

const REL = 'src/lib/mindmapLink.ts'
const src = read(REL)
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mindmap-links-'))
const tmpFile = path.join(tmpDir, 'mindmapLink.mjs')
fs.writeFileSync(tmpFile, stripTypeScriptTypes(src, { mode: 'strip' }))
const {
  normalizeRelPath, mindMapLinkKind, suggestMindMapLinkTargets, resolveMindMapLink,
} = await import(pathToFileURL(tmpFile).href)

const page = (id, title, p, updatedAt, fileType = '') => ({
  id, title, path: p, updatedAt, fileType,
  contentMd: '', contentHtml: '', categoryId: null, isStarred: false, sortOrder: 0,
  attachmentId: '', createdAt: updatedAt,
})

console.log('\n=== 1. 源码口径 ===')
check('文件存在且导出三个纯函数 + 类型推导',
  /export function suggestMindMapLinkTargets\(/.test(src)
  && /export async function resolveMindMapLink\(/.test(src)
  && /export function mindMapLinkKind\(/.test(src))
check('零运行时依赖（IPC 由调用方注入，strip-types 可直接 import）',
  !/from\s+['"]\.\/ipc['"]/.test(src) && !/from\s+['"]react['"]/.test(src)
  && (/import type \{ KnowledgePage \}/.test(src) || /import type\s+\{/.test(src)))
check('normalizeRelPath：反斜杠 → 正斜杠并去前导斜杠',
  normalizeRelPath('a\\b\\c.md') === 'a/b/c.md' && normalizeRelPath('/a/b.md') === 'a/b.md')

console.log('\n=== 2. 候选：过滤 / 排除自身 / 查询 / 排序 / 上限 ===')
const PAGES = [
  page('id-read', '如何阅读一本书', '阅读/如何阅读一本书.md', '2026-01-02T00:00:00Z', 'md'),
  page('id-feynman', '费曼学习法', '学习/费曼学习法.md', '2026-03-01T00:00:00Z', 'md'),
  page('id-pdf', '认知负荷', '学习/认知负荷.pdf', '2026-02-01T00:00:00Z', 'pdf'),
  page('id-mind', '探针导图', 'AI教学/探针导图.json', '2026-04-01T00:00:00Z', 'json'),
  page('id-image', '记忆曲线', '图片/记忆曲线.png', '2025-12-01T00:00:00Z', 'png'),
  page('id-nopath', '没有路径的条目', undefined, '2026-05-01T00:00:00Z'),
]

check('过滤无 path 的条目',
  !suggestMindMapLinkTargets('', PAGES).some(p => p.id === 'id-nopath'))
check('默认按 updatedAt 倒序',
  suggestMindMapLinkTargets('', PAGES).map(p => p.id).join(',') === 'id-mind,id-feynman,id-pdf,id-read,id-image')
check('排除当前导图自身（正斜杠口径）',
  suggestMindMapLinkTargets('', PAGES, { excludePath: 'AI教学/探针导图.json' }).every(p => p.id !== 'id-mind'))
check('排除当前导图自身（反斜杠口径也认）',
  suggestMindMapLinkTargets('', PAGES, { excludePath: 'AI教学\\探针导图.json' }).every(p => p.id !== 'id-mind'))
check('查询匹配标题（大小写不敏感）',
  suggestMindMapLinkTargets('费曼', PAGES).map(p => p.id).join(',') === 'id-feynman')
check('查询匹配路径片段',
  suggestMindMapLinkTargets('AI教学/', PAGES).map(p => p.id).join(',') === 'id-mind')
check('查询无命中 → 空数组（不产生副作用）',
  suggestMindMapLinkTargets('不存在的关键词', PAGES).length === 0)
check('上限 2 → 只返回前两条（仍按 updatedAt）',
  suggestMindMapLinkTargets('', PAGES, { limit: 2 }).map(p => p.id).join(',') === 'id-mind,id-feynman')
const MANY = Array.from({ length: 60 }, (_, i) => page(`bulk-${i}`, `页面 ${i}`, `批量/页面${i}.md`, `2026-01-01T00:00:${String(i).padStart(2, '0')}Z`))
check('默认上限 50', suggestMindMapLinkTargets('', MANY).length === 50)
check('返回的 path 已归一（反斜杠输入 → 正斜杠）',
  suggestMindMapLinkTargets('', [page('id-bs', '反斜杠', '学习\\反斜杠.md', '2026-01-01')])[0].path === '学习/反斜杠.md')

console.log('\n=== 3. 类型图标口径 ===')
check('md / 空 fileType → md',
  mindMapLinkKind({ path: 'a/b.md' }) === 'md' && mindMapLinkKind({ path: 'a/b' }) === 'md')
check('txt / pdf',
  mindMapLinkKind({ path: 'a/b.txt' }) === 'txt' && mindMapLinkKind({ path: 'a/b.PDF' }) === 'pdf')
check('图片扩展名 → image',
  ['png', 'jpg', 'jpeg', 'webp', 'svg'].every(ext => mindMapLinkKind({ path: `a/b.${ext}` }) === 'image'))
check('json → mindmap（导图条目）', mindMapLinkKind({ path: 'AI教学/x.json', fileType: 'json' }) === 'mindmap')
check('其他 → file', mindMapLinkKind({ path: 'a/b.docx' }) === 'file')
check('无扩展名时回退 fileType',
  mindMapLinkKind({ path: '附件/无扩展名', fileType: 'pdf' }) === 'pdf')

console.log('\n=== 4. 链接解析：id 优先 / path 回退 ===')
let calls = []
const deps = (byId, byRel) => ({
  getPageById: async (id) => { calls.push(['id', id]); return byId ? byId(id) : null },
  findByRel: async (rel) => { calls.push(['rel', rel]); return byRel ? byRel(rel) : null },
})
{
  calls = []
  const r = await resolveMindMapLink(
    { ref: '旧路径/笔记.md', refId: 'page-1', refTitle: '旧标题' },
    deps(id => ({ id, path: '新路径/笔记.md', title: '新标题' }), () => ({ id: 'x', path: '旧路径/笔记.md', title: '旧标题' })),
  )
  check('id 命中 → 用新路径（改名不断链）',
    !!r && r.id === 'page-1' && r.path === '新路径/笔记.md' && r.title === '新标题')
  check('id 命中时不再查 path', calls.filter(c => c[0] === 'rel').length === 0)

  calls = []
  const r2 = await resolveMindMapLink(
    { ref: '旧路径/笔记.md', refId: 'gone', refTitle: '旧标题' },
    deps(() => null, (rel) => ({ id: 'page-2', path: rel, title: '旧标题' })),
  )
  check('id 未命中 → path 回退', !!r2 && r2.id === 'page-2' && r2.path === '旧路径/笔记.md')

  const r3 = await resolveMindMapLink(
    { ref: '旧路径/笔记.md', refId: 'gone' },
    deps(() => { throw new Error('索引坏了') }, () => { throw new Error('索引坏了') }),
  )
  check('两路 IPC 抛错 → 不冒泡，返回 null（调用方 Toast）', r3 === null)

  const r3b = await resolveMindMapLink(
    { ref: '旧路径/笔记.md', refId: 'gone' },
    deps(() => null, () => null),
  )
  check('id 与 path 都查不到（断链）→ null', r3b === null)

  const r4 = await resolveMindMapLink(
    { refId: 'only-id' },
    deps(() => ({ id: 'only-id', path: '', title: '空路径' }), null),
  )
  check('id 命中但没有 path → null（调用方 Toast）', r4 === null)

  const r5 = await resolveMindMapLink({ ref: '', refId: '', refTitle: 'x' }, deps(null, null))
  check('三字段都空 → null', r5 === null)

  const r6 = await resolveMindMapLink(
    { ref: 'AI教学\\导图.json' },
    deps(null, () => ({ id: 'page-3', path: 'AI教学/导图.json', title: '导图' })),
  )
  check('path 查询前先归一（反斜杠 → 正斜杠）',
    !!r6 && r6.id === 'page-3' && calls.some(c => c[0] === 'rel' && c[1] === 'AI教学/导图.json'))
}

// ---------------------------------------------------------------- 接线静态断言
console.log('\n=== 5. 接线静态断言（MindMapView / 选择器） ===')
const srcMMV = read('src/components/shared/MindMapView.tsx')
const srcPicker = read('src/components/shared/mindmap/MindMapLinkPicker.tsx')
const srcMenu = read('src/components/shared/mindmap/MindMapContextMenu.tsx')
check('MindMapView 使用 id 优先解析（resolveMindMapLink）',
  srcMMV.includes('resolveMindMapLink') && srcMMV.includes('LINK_DEPS'))
check('选择后三字段同时写入（ref / refId / refTitle）',
  /node\.ref = pick\.path/.test(srcMMV) && /node\.refId = pick\.id/.test(srcMMV) && /node\.refTitle = pick\.title/.test(srcMMV))
check('移除链接清空三字段',
  srcMMV.includes('delete node.ref') && srcMMV.includes('delete node.refId') && srcMMV.includes('delete node.refTitle'))
check('解析失败 Toast「找不到链接指向的页面」',
  srcMMV.includes("message: '找不到链接指向的页面'"))
check('链接跳转仍只传 path（onRef 签名不变）',
  /if \(onRef\) onRef\(resolved\.path\)/.test(srcMMV)
  && /relPath: resolved\.path, from: 'knowledge'/.test(srcMMV))
check('节点 onContextMenu → 右键菜单', srcMMV.includes('onContextMenu={e => onNodeContextMenu(e, n)}'))
check('菜单含重命名 / 添加子节点 / 添加链接 / 移除链接 / 删除',
  ['rename', 'add-child', 'add-link', 'remove-link', 'delete'].every(k => srcMenu.includes(`key: '${k}'`)))
check('折叠箭头独立且 stopPropagation',
  srcMMV.includes('data-mm-toggle') && /onClick=\{e => \{ e\.stopPropagation\(\); toggleFold\(n\) \}\}/.test(srcMMV))
check('单击动作进 220ms 计时器，双击先清计时器',
  srcMMV.includes('CLICK_DELAY = 220')
  && /clickTimerRef\.current = setTimeout\(/.test(srcMMV)
  && /const onNodeDoubleClick[\s\S]{0,200}clearClickTimer\(\)/.test(srcMMV))
check('链接视觉：右上角 12px 图标 + title=refTitle||ref',
  srcMMV.includes('data-mm-link-badge') && srcMMV.includes('title={linkTitle(n)}')
  && /h-3 w-3/.test(srcMMV))
check('未使用 HTML5 drag', !/draggable=/.test(srcMMV) && !/onDragStart/.test(srcMMV) && !/onDrop=/.test(srcMMV))
check('选择器 380×440 且用纯函数候选 + 只读索引',
  srcPicker.includes('h-[440px]') && srcPicker.includes('w-[380px]')
  && srcPicker.includes('suggestMindMapLinkTargets') && srcPicker.includes('getKnowledgePages'))
check('选择器排除当前导图（excludePath）', /excludePath/.test(srcPicker) && /excludePath=\{relPath\}/.test(srcMMV))
check('选择器无空态句子（只有列表 / 输入框）', !/无匹配|没有匹配|暂无/.test(srcPicker))

// ---------------------------------------------------------------- 汇总
const failed = checks.filter((c) => !c.pass)
for (const c of checks) {
  console.log(`  ${c.pass ? 'PASS' : 'FAIL'}  ${c.name}${c.pass || !c.detail ? '' : '  —— ' + c.detail}`)
}
console.log(`\n${failed.length === 0 ? 'PASS' : 'FAIL'}  ${checks.length - failed.length}/${checks.length} checks passed`)
process.exit(failed.length === 0 ? 0 : 1)
