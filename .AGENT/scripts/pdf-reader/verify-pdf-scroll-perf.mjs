// 契约验证：PDF 滚动 / 侧栏收放性能接法（v3.66.0 §14，方案 docs/single-file-reader-plan.md）。
//
// 这类改动没有可断言的返回值，全部是「接法与禁项」：
//   ① 滚动事件 rAF 合并、进度条走 ref 直写（不每帧 setState）
//   ② 页码只在变化时 setState；滚动期不重做文本层装饰
//   ③ PdfThumbnails：memo、滚动/折叠期暂停 canvas 绘制、停滚补绘、行列表 memo
//   ④ 侧栏动画：合成器层（translateZ）+ backface + contain + 动画窗口 will-change
//   ⑤ pdf.js 选项：disableAutoFetch 显式 true（range transport 下钉住意图）
//
// 运行（项目根目录）：
//   node --experimental-strip-types --no-warnings .AGENT/scripts/pdf-reader/verify-pdf-scroll-perf.mjs
// 期望：全部 ok + exit=0

import { stripComments } from '../shared/strip-comments.mjs'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = process.cwd()
const PDF = 'src/components/shared/pdf/PdfReaderView.tsx'
const THUMB = 'src/components/shared/pdf/PdfThumbnails.tsx'
const CODE = (rel) => stripComments(readFileSync(join(ROOT, rel), 'utf8'))
const pdf = CODE(PDF)
const thumb = CODE(THUMB)

let pass = true
const check = (name, ok, extra = '') => {
  console.log(`${ok ? '  ok  ' : ' fail '} ${name}${extra ? `  [${extra}]` : ''}`)
  if (!ok) pass = false
}

/** 取 anchor 之后 n 个字符，把断言限制在某个函数 / 分支内部 */
const after = (src, anchor, n = 900) => {
  const i = src.indexOf(anchor)
  return i < 0 ? '' : src.slice(i, i + n)
}
/** 事件桥之后（interface 里也有同名成员声明，必须从 handlersRef 赋值处往后找） */
const handlersAt = pdf.indexOf('handlersRef.current = {')
const fromHandlers = (name, n) => {
  const i = handlersAt < 0 ? -1 : pdf.indexOf(name, handlersAt)
  return i < 0 ? '' : pdf.slice(i, i + n)
}

// ===== ① 滚动处理：rAF 合并 + 进度条 ref =====
console.log('\n--- ① 滚动处理：rAF 合并 / 进度条 ref ---')
check('scrollRatio 不再进 state（无 useState / setScrollRatio）',
  !/const\s*\[\s*scrollRatio\s*,\s*setScrollRatio\s*\]/.test(pdf) && !pdf.includes('setScrollRatio'))
check('scrollRatio 走 ref', pdf.includes('scrollRatioRef'))
check('进度条 fill 走 ref', pdf.includes('progressFillRef') && pdf.includes('ref={progressFillRef}'))
const applyProgress = after(pdf, 'const applyProgressLine', 700)
check('applyProgressLine 直接写 DOM transform',
  applyProgress.includes('el.style.transform') && applyProgress.includes('scaleX('))
check('进度口径仍走 pdfDocProgress（模式/比例/页码/总页数）',
  applyProgress.includes('pdfDocProgress(viewMode, scrollRatio, pageNum, numPages)'))
const updateArea = fromHandlers('onUpdateViewArea:', 2600)
check('onUpdateViewArea 用 requestAnimationFrame 合并', updateArea.includes('requestAnimationFrame(') && updateArea.includes('scrollRafRef.current'))
check('updateviewarea 先存 pending、帧内只读一次滚动容器', updateArea.includes('pendingScrollRef.current') && updateArea.includes('pendingScrollRef.current = null'))
check('进度写回做同值短路（避免空转 patch）', updateArea.includes('lastScrollPatchRef.current'))
check('updateviewarea 不再 setScrollRatio', !updateArea.includes('setScrollRatio'))
check('滚动活动信号只在边界 setState（回缩略图）',
  updateArea.includes('thumbScrollingRef.current') && updateArea.includes('setThumbScrolling(true)') && updateArea.includes('setThumbScrolling(false)'))

// ===== ② 页码 / 文本层装饰 =====
console.log('\n--- ② 页码只在变化时更新 / 滚动期装饰延后 ---')
const pageChanging = fromHandlers('onPageChanging:', 700)
check('pagechanging 同页早退（不重复 setState）',
  pageChanging.includes('if (shown === pageNumRef.current) return') && pageChanging.includes('setPageNum(shown)'))
check('页码变化补写进度线', pageChanging.includes('applyProgressLine()'))
check('滚动期文本层装饰先记账', pdf.includes('pendingTextDecoRef') && pdf.includes('decorateTextLayer'))
const textRendered = fromHandlers('onTextLayerRendered:', 500)
check('onTextLayerRendered 滚动期不读布局（只 add 到 pending）',
  textRendered.includes('thumbScrollingRef.current') && textRendered.includes('pendingTextDecoRef.current.add(pageNumber)') && !textRendered.includes('getBoundingClientRect'))
check('停滚后补做积压装饰（effect 依赖 thumbScrolling）',
  /pendingTextDecoRef\.current[\s\S]{0,200}decorateTextLayer\(n\)/.test(pdf) && /\[thumbScrolling, decorateTextLayer\]/.test(pdf))
check('搜索高亮 effect 滚动期跳过', /if \(loading \|\| thumbScrolling\) return/.test(pdf))

// ===== ③ 缩略图：memo / 暂停绘制 / 停滚补绘 / 行列表 memo =====
console.log('\n--- ③ PdfThumbnails ---')
check('PdfThumbnails 用 memo 包裹', thumb.includes('memo(function PdfThumbnails'))
check('新增 scrolling prop', /scrolling\?:\s*boolean/.test(thumb) && thumb.includes('scrolling = false'))
check('drain 在滚动 / 折叠时提前返回（保留队列）',
  /if \(scrollingRef\.current \|\| pausedRef\.current \|\| animatingRef\.current\) return/.test(thumb))
check('getPage 返回后再次检查滚动 / 折叠', /if \(scrollingRef\.current \|\| pausedRef\.current \|\| animatingRef\.current\) \{[\s\S]{0,120}queueRef\.current\.unshift\(n\)/.test(thumb))
check('恢复时续跑队列', /if \(scrolling \|\| paused \|\| animating\) return[\s\S]{0,80}void drain\(\)/.test(thumb))
check('折叠不再重挂 IntersectionObserver（deps 无 paused）',
  /\[pdf, numPages, drain, clearCanvas\]/.test(thumb) && thumb.includes('pausedRef'))
check('折叠只取消在途任务、不清队列 / wanted',
  /if \(!paused && !animating\) return[\s\S]{0,260}tasksRef\.current\.clear\(\)/.test(thumb) && !/if \(!paused && !animating\) return[\s\S]{0,260}queueRef\.current = \[\]/.test(thumb))
check('行列表 useMemo（scrolling/paused/width 变化不重建 100+ 行）',
  thumb.includes('const rows = useMemo(') && /\[numPages, current, onSelect\]/.test(thumb))
check('不再为每行挂 ref 回调（100+ 行 detach/attach）',
  !thumb.includes('rowRef') && !thumb.includes('canvasRef') && !/ref=\{\(el\)/.test(thumb))
check('按 data-pdf-thumb 查询 canvas', thumb.includes('data-pdf-thumb') && thumb.includes('thumbCanvasOf'))
check('缩略图根节点 contain: layout paint', thumb.includes('[contain:layout_paint]'))
check('收放动画期间同样暂停 canvas 绘制（animating prop）',
  /animating\?:\s*boolean/.test(thumb) && thumb.includes('animatingRef') && pdf.includes('animating={railAnimating}'))
check('滚动态不跟随 scrollIntoView（停滚补一次）',
  /if \(scrolling\) return[\s\S]{0,220}scrollIntoView/.test(thumb))

// ===== ④ 侧栏动画 =====
console.log('\n--- ④ PDF 侧栏收放动画 ---')
check('侧栏 / 正文都提升合成器层（translateZ）', (pdf.match(/translateZ\(0\)/g) || []).length >= 2)
check('backface-visibility hidden', (pdf.match(/backfaceVisibility:\s*'hidden'/g) || []).length >= 2)
check('动画窗口 will-change（非常驻）', pdf.includes('railWillChange') && pdf.includes("railAnimating || railResizing ? 'transform'"))
check('aside 只做 layout containment（拖拽手柄探出 5px 不被裁）',
  /contain:\s*'layout'/.test(pdf))
check('正文层 contain: layout paint', /contain:\s*'layout paint'/.test(pdf))
check('拖拽期间禁用 transition', pdf.includes('railResizing ? \'none\'') || pdf.includes('railResizing ? "none"'))
check('收放只动 transform（不改 width / grid）', pdf.includes('transition: railTransition') && !/transition[^\n]*width/.test(pdf))

// ===== ⑤ viewer 选项 + 接线 =====
console.log('\n--- ⑤ viewer 选项 / 接线 ---')
check('getDocument 显式 disableAutoFetch: true', pdf.includes('disableAutoFetch: true'))
check('PdfThumbnails 收 scrolling（主视图滚动信号）', pdf.includes('scrolling={thumbScrolling}'))
check('缩略图仍收宽度（railW）', pdf.includes('width={railW}'))
check('六模式入口未动（两处 PdfLayoutMenu）', (pdf.match(/<PdfLayoutMenu /g) || []).length === 2)

console.log(pass ? '\nPASS: pdf-scroll-perf 契约全部通过' : '\nFAIL: 存在失败断言')
process.exit(pass ? 0 : 1)
