#!/usr/bin/env node
/**
 * 契约：阅读器侧栏拖拽调宽 + Ctrl/Cmd+B（方案 docs/single-file-reader-plan.md §13.1 / §14.3–§14.5）。
 *
 * 覆盖：
 *   ① 共享 hook `src/reader/useResizableSidebar.ts`：宽度 clamp / localStorage 解析（直接跑真实实现），
 *      Ctrl/Cmd+B 的捕获阶段静态接线，拖拽 pointer capture / 双击复位；
 *   ② `ReaderShell.tsx`（MD）：接入 hook，几何公式用 `sidebarWidth`（不再写死 240 / 120），
 *      手柄 5px + col-resize + 仅展开时渲染；
 *   ③ `EpubReaderView.tsx`：仅 reader-window 启用（enabled = isReaderWindow）；正文列封顶 720
 *      并在舞台内居中（§14.5，开合只动 transform），大纲展开时按最小位移避让；onCommit
 *      松手后重排一次，手柄同样仅 reader-window 且展开时渲染；
 *   ④ 负向断言：旧的 240/230 几何字面量不残留、EPUB 主窗口（书架/知识库/AI 教学）不绑 Ctrl+B。
 *
 * 不启真实浏览器：宽度解析跑真实纯函数，其余为源码静态断言。
 *
 * 运行（项目根目录）：node .AGENT/scripts/reader-window/verify-reader-sidebar.mjs
 * 退出码：全部 PASS → 0；任一 FAIL → 1。
 */
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { stripComments } from '../shared/strip-comments.mjs'
import { loadTsModule, ok, report } from '../shared/ts-module.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const READ = (rel) => readFileSync(join(ROOT, rel), 'utf8')
const CODE = (rel) => stripComments(READ(rel))

const HOOK = 'src/reader/useResizableSidebar.ts'
const SHELL = 'src/reader/ReaderShell.tsx'
const SIDEBAR = 'src/reader/ReaderSidebar.tsx'
const EPUB = 'src/components/shared/epub/EpubReaderView.tsx'

/** 工具：取 anchor 之后 n 个字符，用来把断言限制在某个调用/分支内部 */
const after = (src, anchor, n = 600) => {
  const i = src.indexOf(anchor)
  return i < 0 ? '' : src.slice(i, i + n)
}

// ===== ① hook：真实实现的宽度解析 / clamp =====
console.log('\n--- ① useResizableSidebar：宽度持久化与 clamp（真实实现）---')
let hook = null
try {
  const loaded = await loadTsModule(join(ROOT, HOOK), {
    transform: (src) => `${src}\nexport { clampWidth as __clampWidth, readStoredWidth as __readStoredWidth }\n`,
  })
  hook = loaded.mod
  ok('hook 导出 useResizableSidebar', typeof hook.useResizableSidebar === 'function')
  ok('hook 可测内部纯函数（clampWidth / readStoredWidth）',
    typeof hook.__clampWidth === 'function' && typeof hook.__readStoredWidth === 'function')
} catch (e) {
  ok('hook 可载入并导出 useResizableSidebar', false, String(e && e.message ? e.message : e))
}

if (hook && typeof hook.__clampWidth === 'function') {
  const clamp = hook.__clampWidth
  ok('clamp：区间内保留', clamp(300, 180, 360) === 300)
  ok('clamp：低于下限夹到 min', clamp(100, 180, 360) === 180)
  ok('clamp：高于上限夹到 max', clamp(999, 180, 360) === 360)
  ok('clamp：四舍五入到整数', clamp(240.6, 180, 360) === 241)
  ok('clamp：NaN 回落 min', clamp(NaN, 180, 360) === 180)
  ok('clamp：min/max 传反也安全', clamp(200, 360, 180) === 200)

  const store = new Map()
  const fakeLocalStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)) },
  }
  globalThis.window = { localStorage: fakeLocalStorage }
  const read = hook.__readStoredWidth

  store.clear()
  ok('storage：缺省回落 defaultWidth', read('md', 240, 180, 360) === 240)
  store.set('reader.sidebar.md.width', '300')
  ok('storage：合法值原样读回', read('md', 240, 180, 360) === 300)
  store.set('reader.sidebar.md.width', '999')
  ok('storage：越界值 clamp 到 max', read('md', 240, 180, 360) === 360)
  store.set('reader.sidebar.md.width', 'abc')
  ok('storage：非数字回落 defaultWidth', read('md', 240, 180, 360) === 240)
  store.set('reader.sidebar.md.width', '0')
  ok('storage：0 视为非法回落 defaultWidth', read('md', 240, 180, 360) === 240)
  store.set('reader.sidebar.md.width', '-20')
  ok('storage：负数视为非法回落 defaultWidth', read('md', 240, 180, 360) === 240)
  store.set('reader.sidebar.epub.width', '230')
  ok('storage：按 kind 分键（epub 不串 md）', read('epub', 230, 180, 340) === 230 && read('md', 240, 180, 360) === 240)
  globalThis.window = {
    localStorage: {
      getItem: () => { throw new Error('denied') },
      setItem: () => { throw new Error('denied') },
    },
  }
  ok('storage：localStorage 抛异常时回落 defaultWidth', read('md', 240, 180, 360) === 240)
}

// ===== ② hook 源码：Ctrl/Cmd+B 与拖拽接线 =====
console.log('\n--- ② useResizableSidebar：Ctrl/Cmd+B 捕获 + 拖拽 ---')
const hookSrc = CODE(HOOK)
const keyIdx = hookSrc.indexOf("window.addEventListener('keydown'")
const keyBlock = keyIdx < 0 ? '' : hookSrc.slice(Math.max(0, keyIdx - 600), keyIdx + 400)
ok('Ctrl+B：keydown 绑在 window', /window\.addEventListener\(\s*['"]keydown['"]/.test(hookSrc))
ok('Ctrl+B：捕获阶段注册（第三参 true）', /window\.addEventListener\(\s*['"]keydown['"]\s*,\s*onKey\s*,\s*true\s*\)/.test(hookSrc))
ok('Ctrl+B：enabled 才绑定', /if\s*\(!enabled\)\s*return/.test(keyBlock))
ok('Ctrl+B：忽略 repeat', /e\.repeat/.test(keyBlock))
ok('Ctrl+B：键值 b/B 大小写不敏感', /e\.key\.toLowerCase\(\)\s*!==\s*['"]b['"]/.test(keyBlock))
ok('Ctrl+B：preventDefault + stopPropagation', /preventDefault\(\)/.test(keyBlock) && /stopPropagation\(\)/.test(keyBlock))
ok('拖拽：setPointerCapture', /setPointerCapture/.test(hookSrc))
ok('拖拽：pointermove 直接改宽度（无 transition 逻辑）', /onPointerMove/.test(hookSrc) && /applyWidth\(/.test(hookSrc))
ok('拖拽结束：persist + onCommit', /persistWidth\(/.test(hookSrc) && /onCommitRef\.current\?\.\(/.test(hookSrc))
ok('双击复位：onDoubleClick → reset', /onDoubleClick/.test(hookSrc) && /reset\(\)/.test(hookSrc))

// ===== ③ MD：ReaderShell / ReaderSidebar =====
console.log('\n--- ③ Markdown：ReaderShell / ReaderSidebar ---')
const shell = CODE(SHELL)
const shellHook = after(shell, 'useResizableSidebar({', 320)
ok('ReaderShell 使用 useResizableSidebar', /useResizableSidebar\(\{/.test(shell))
ok('MD kind=md', /kind:\s*['"]md['"]/.test(shellHook))
ok('MD 默认 240 / 范围 180-360', /defaultWidth:\s*240/.test(shellHook) && /min:\s*180/.test(shellHook) && /max:\s*360/.test(shellHook))
ok('MD enabled 只在当前文件是 markdown 时绑定（避开 PDF/EPUB 的双 Ctrl+B）', /enabled:\s*isMarkdown/.test(shellHook))
ok('MD 内容宽度公式用 sidebarWidth', /width:\s*`calc\(100% - \$\{sidebarWidth\}px\)`/.test(shell))
ok('MD 开启位移 = sidebarWidth / 2', /translateX\(\$\{sidebarWidth \/ 2\}px\)/.test(shell))
ok('MD 关闭位移 = 0', /translateX\(0\)/.test(shell))
ok('MD 侧栏 slot 宽度 = sidebarWidth', /width:\s*sidebarWidth/.test(shell))
ok('MD 标题栏按钮接 hook.toggle', /onToggleSidebar=\{sidebar\.toggle\}/.test(shell))
ok('MD 侧栏手柄存在', /data-wb="readerSidebarResizer"/.test(shell))
ok('MD 手柄 5px', /w-\[5px\]/.test(shell))
ok('MD 手柄 cursor: col-resize + touch-action: none', /cursor:\s*['"]col-resize['"]/.test(shell) && /touchAction:\s*['"]none['"]/.test(shell))
ok('MD 手柄仅展开时渲染', shell.indexOf('{sidebarOpen && (') >= 0 && shell.indexOf('{sidebarOpen && (') < shell.indexOf('data-wb="readerSidebarResizer"'))
ok('MD 拖动期间不加 transition', /sidebar\.resizing\s*\?\s*['"]none['"]/.test(shell) || /sidebarResizing\s*\?\s*['"]none['"]/.test(shell))
ok('MD 不再写死 calc(100% - 240px)', !/calc\(100%\s*-\s*240px\)/.test(shell))
ok('MD 不再写死 translateX(120px)', !/translateX\(120px\)/.test(shell))
ok('MD 不在壳里另绑 Ctrl+B（交给 hook）', !/toLowerCase\(\)\s*===\s*['"]b['"]/.test(shell))

const sidebarSrc = CODE(SIDEBAR)
ok('ReaderSidebar 宽度由外层 slot 控制（w-full）', /\bw-full\b/.test(sidebarSrc))
ok('ReaderSidebar 不再写死 w-60', !/\bw-60\b/.test(sidebarSrc))

// ===== ④ EPUB =====
console.log('\n--- ④ EPUB：EpubReaderView ---')
const epub = CODE(EPUB)
const epubHook = after(epub, 'useResizableSidebar({', 420)
ok('EpubReaderView 使用 useResizableSidebar', /useResizableSidebar\(\{/.test(epub))
ok('EPUB kind=epub', /kind:\s*['"]epub['"]/.test(epubHook))
ok('EPUB 默认 230 / 范围 180-340', /defaultWidth:\s*230/.test(epubHook) && /min:\s*180/.test(epubHook) && /max:\s*340/.test(epubHook))
ok('EPUB 仅 reader-window 启用（enabled = isReaderWindow）', /enabled:\s*isReaderWindow/.test(epubHook))
ok('EPUB isReaderWindow 由 chromeVariant 推导', /const isReaderWindow\s*=\s*chromeVariant\s*===\s*['"]reader-window['"]/.test(epub))
ok('EPUB onCommit 接松手重排', /onCommit:\s*relayoutAfterResize/.test(epubHook))
ok('EPUB commit 只调 renderer.render() 一次', /renderer\.render\(\)/.test(after(epub, 'const relayoutAfterResize', 600)))
ok('EPUB 没有 pointermove 里重排', !/onPointerMove/.test(epub))
ok('EPUB 书页 iframe 内 Ctrl/Cmd+B 转发到宿主（仅 reader-window）',
  /isReaderWindow && \(e\.ctrlKey \|\| e\.metaKey\)/.test(epub) && /window\.dispatchEvent\(new KeyboardEvent\('keydown'/.test(epub))
ok('EPUB 正文列封顶 720（单栏、约 620 正文列，§14.5）', /EPUB_COLUMN_MAX\s*=\s*720/.test(epub))
ok('EPUB 内容宽度用 epubColW（宽窗保 720；仅窄窗收缩）',
  /width:\s*epubColW/.test(epub) && /epubMaxCol\s*=\s*Math\.min\(EPUB_COLUMN_MAX, stageW\)/.test(epub) && /let epubColW = epubMaxCol/.test(epub))
ok('EPUB 内容居中（left 50% + 负半宽）', /left:\s*['"]50%['"]/.test(epub) && /marginLeft:\s*-epubColW \/ 2/.test(epub))
ok('EPUB 最小避让位移（正文左缘贴大纲右缘；1180 shift=0、900 仍保 720 列）',
  /const neededLeft\s*=.*outlineWidth - epubMaxCol \* EPUB_TEXT_INSET_RATIO/.test(epub)
  && /openLeft\s*=\s*Math\.max\(epubMaxCenteredLeft, neededLeft\)/.test(epub)
  && /epubShift = Math\.max\(0, openLeft - epubMaxCenteredLeft\)/.test(epub)
  && /translateX\(\$\{epubShift\}px\)/.test(epub))
ok('EPUB 窄窗才收缩列宽（右缘贴窗口 + 正文左缘贴大纲）',
  /\(stageW - outlineWidth\) \/ \(1 - EPUB_TEXT_INSET_RATIO\)/.test(epub))
ok('EPUB 正文左缘按舞台实测宽度 + 原生内边距估算', /stageW/.test(epub) && /EPUB_TEXT_INSET_RATIO/.test(epub))
ok('EPUB aside 宽度 = outlineWidth', /width:\s*outlineWidth/.test(epub))
ok('EPUB 栏头按钮接 hook.toggle', /onClick=\{toggleOutline\}/.test(epub))
ok('EPUB 大纲手柄存在', /data-wb="epubOutlineResizer"/.test(epub))
ok('EPUB 手柄 5px', /w-\[5px\]/.test(epub))
ok('EPUB 手柄 cursor: col-resize + touch-action: none', /cursor:\s*['"]col-resize['"]/.test(epub) && /touchAction:\s*['"]none['"]/.test(epub))
ok('EPUB 手柄仅展开时渲染', epub.indexOf('{outlineOpen && (') >= 0 && epub.indexOf('{outlineOpen && (') < epub.indexOf('data-wb="epubOutlineResizer"'))
ok('EPUB 拖动期间不加 transition', /outlineResizing\s*\?\s*['"]none['"]/.test(epub))
ok('EPUB 不再使用 OUTLINE_W 常量', !/OUTLINE_W/.test(epub))
ok('EPUB 不再写死 230 的几何公式', !/calc\(100%\s*-\s*230px\)/.test(epub) && !/translateX\(115px\)/.test(epub))
ok('EPUB 主窗口分支保持原样（contentBody）', /\)\s*:\s*contentBody\}/.test(epub))

const passed = report('reader-sidebar contract (MD + EPUB)')
process.exit(passed ? 0 : 1)
