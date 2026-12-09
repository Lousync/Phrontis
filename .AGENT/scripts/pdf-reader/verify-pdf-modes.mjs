// 契约验证：PDF 六种阅读模式（v3.66.0 §13.2 / §13.3，方案 docs/single-file-reader-plan.md）。
//
// 覆盖：
//   ① 六模式 → pdf.js ScrollMode/SpreadMode 映射（PDF_MODE_SPEC 唯一真相源）
//   ② isContinuousMode / isSpreadMode / isHorizontalMode 真值表
//   ③ degradeMode：<1240px 时 vduo→scroll、hduo→hscroll、duo→single，其余原样
//   ④ 双页页码归一（normalizeSpreadStart）+ 页码显示（pdfPageLabel → `3-4 / 12`）
//   ⑤ 进度口径（pdfDocProgress：连续轴比例 / 翻页 page÷numPages）
//   ⑥ 同步面：core PDF_MODES ↔ 渲染层 types union ↔ electron external patch 白名单
//      以及渲染层真实接线（PdfReaderView / PdfLayoutMenu / PdfThumbnails / useResizableSidebar）
//
// 运行（项目根目录）：
//   node --experimental-strip-types --no-warnings .AGENT/scripts/pdf-reader/verify-pdf-modes.mjs
// 期望：全部 ok + exit=0

import { stripComments } from '../shared/strip-comments.mjs'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = process.cwd()
let pass = true
const check = (name, ok, extra = '') => {
  console.log(`${ok ? '  ok  ' : ' fail '} ${name}${extra ? `  [${extra}]` : ''}`)
  if (!ok) pass = false
}

const S = await import('../../../../phrontis-core/src/kbStore/pdfReaderSchema.ts')

// ===== ① 六模式映射 =====
console.log('\n--- ① 六模式 → ScrollMode / SpreadMode ---')
const EXPECTED_MODES = ['scroll', 'hscroll', 'vduo', 'hduo', 'single', 'duo']
check('PDF_MODES：六值 + 顺序', JSON.stringify([...S.PDF_MODES]) === JSON.stringify(EXPECTED_MODES), JSON.stringify([...S.PDF_MODES]))
const EXPECTED_SPEC = {
  scroll: { scroll: 'VERTICAL', spread: 'NONE' },
  hscroll: { scroll: 'HORIZONTAL', spread: 'NONE' },
  vduo: { scroll: 'VERTICAL', spread: 'ODD' },
  hduo: { scroll: 'HORIZONTAL', spread: 'ODD' },
  single: { scroll: 'PAGE', spread: 'NONE' },
  duo: { scroll: 'PAGE', spread: 'ODD' },
}
for (const m of EXPECTED_MODES) {
  const spec = S.PDF_MODE_SPEC[m]
  check(`映射 ${m} = ${EXPECTED_SPEC[m].scroll}+${EXPECTED_SPEC[m].spread}`,
    !!spec && spec.scroll === EXPECTED_SPEC[m].scroll && spec.spread === EXPECTED_SPEC[m].spread,
    spec ? `${spec.scroll}+${spec.spread}` : 'missing')
}

// ===== ② 模式类别 helper 真值表 =====
console.log('\n--- ② isContinuous / isSpread / isHorizontal ---')
const CONTINUOUS = new Set(['scroll', 'hscroll', 'vduo', 'hduo'])
const SPREAD = new Set(['vduo', 'hduo', 'duo'])
const HORIZONTAL = new Set(['hscroll', 'hduo'])
for (const m of EXPECTED_MODES) {
  check(`isContinuousMode(${m}) = ${CONTINUOUS.has(m)}`, S.isContinuousMode(m) === CONTINUOUS.has(m))
  check(`isSpreadMode(${m}) = ${SPREAD.has(m)}`, S.isSpreadMode(m) === SPREAD.has(m))
  check(`isHorizontalMode(${m}) = ${HORIZONTAL.has(m)}`, S.isHorizontalMode(m) === HORIZONTAL.has(m))
}
check('未知值：三个 helper 均返回 false（不抛错）',
  S.isContinuousMode('bogus') === false && S.isSpreadMode('bogus') === false && S.isHorizontalMode('bogus') === false)

// ===== ③ 降级 =====
console.log('\n--- ③ degradeMode（< 1240px）---')
check('PDF_DUO_MIN_WIDTH = 1240', S.PDF_DUO_MIN_WIDTH === 1240)
check('degrade(1239, vduo) = scroll', S.degradeMode(1239, 'vduo') === 'scroll')
check('degrade(1239, hduo) = hscroll', S.degradeMode(1239, 'hduo') === 'hscroll')
check('degrade(1239, duo) = single', S.degradeMode(1239, 'duo') === 'single')
for (const m of ['scroll', 'hscroll', 'single']) {
  check(`degrade(400, ${m}) 原样`, S.degradeMode(400, m) === m)
}
for (const m of EXPECTED_MODES) {
  check(`degrade(1240, ${m}) 不降级`, S.degradeMode(1240, m) === m)
}
check('degrade(Width=NaN) 不降级（不误判）', S.degradeMode(Number.NaN, 'duo') === 'duo')
// 与旧纯函数文件保持同一常量（旧文件不在 R2 边界内，靠断言防漂移）
const L = await import('../../../src/lib/pdfLayout.ts')
check('PDF_DUO_MIN_WIDTH 与 src/lib/pdfLayout.DUO_MIN_WIDTH 一致', S.PDF_DUO_MIN_WIDTH === L.DUO_MIN_WIDTH)

// ===== ④ 双页页码归一 / 显示 =====
console.log('\n--- ④ 跨页页码归一 + 显示 ---')
check('normalizeSpreadStart(1)=1', S.normalizeSpreadStart(1) === 1)
check('normalizeSpreadStart(2)=1', S.normalizeSpreadStart(2) === 1)
check('normalizeSpreadStart(7)=7', S.normalizeSpreadStart(7) === 7)
check('normalizeSpreadStart(12)=11', S.normalizeSpreadStart(12) === 11)
check('normalizeSpreadStart(0)=1（兜底）', S.normalizeSpreadStart(0) === 1)
check('页码 scroll：3 / 12', S.pdfPageLabel('scroll', 3, 12) === '3 / 12')
check('页码 duo：3-4 / 12', S.pdfPageLabel('duo', 3, 12) === '3-4 / 12')
check('页码 duo：输入偶数 4 归一到 3-4 / 12', S.pdfPageLabel('duo', 4, 12) === '3-4 / 12')
check('页码 duo：末页 12 → 11-12 / 12', S.pdfPageLabel('duo', 12, 12) === '11-12 / 12')
check('页码 vduo：2 → 1-2 / 12', S.pdfPageLabel('vduo', 2, 12) === '1-2 / 12')
check('页码 hduo：11 → 11-12 / 12', S.pdfPageLabel('hduo', 11, 12) === '11-12 / 12')

// ===== ⑤ 进度口径 =====
console.log('\n--- ⑤ 顶部 2px 进度线口径 ---')
for (const m of ['scroll', 'hscroll', 'vduo', 'hduo']) {
  check(`进度 ${m}：取当前轴滚动比例`, S.pdfDocProgress(m, 0.42, 9, 12) === 0.42)
}
check('进度 single：3/12', Math.abs(S.pdfDocProgress('single', 0.99, 3, 12) - 3 / 12) < 1e-9)
check('进度 duo：3/12（按对首页）', Math.abs(S.pdfDocProgress('duo', 0.99, 3, 12) - 3 / 12) < 1e-9)
check('进度：numPages=0 → 0', S.pdfDocProgress('scroll', 0.5, 1, 0) === 0)
check('进度：比例越界 clamp 到 1', S.pdfDocProgress('scroll', 1.7, 1, 12) === 1)
check('进度：负比例 clamp 到 0', S.pdfDocProgress('hscroll', -0.3, 1, 12) === 0)
check('进度：页号越界 clamp（999/12 → 1）', S.pdfDocProgress('single', 0, 999, 12) === 1)

// ===== ⑥ 同步面 + 真实接线 =====
console.log('\n--- ⑥ 同步面（core ↔ types ↔ electron ↔ renderer）---')
const typesSrc = stripComments(readFileSync(join(ROOT, 'src/types/index.ts'), 'utf8'))
const unionMatch = typesSrc.match(/export type PdfViewMode\s*=\s*([^\n]+)/)
const union = unionMatch ? [...unionMatch[1].matchAll(/'([a-z]+)'/g)].map((m) => m[1]) : []
check('渲染层 PdfViewMode union 与 core PDF_MODES 同步', JSON.stringify(union) === JSON.stringify([...S.PDF_MODES]), union.join(','))
check('PdfBookState.mode 用 PdfViewMode', /mode:\s*PdfViewMode/.test(typesSrc))
check('ReaderExternalState 含 pdfMode?: PdfViewMode', /pdfMode\?:\s*PdfViewMode/.test(typesSrc))
check('ReaderExternalState 含 scrollLeft?: number', /scrollLeft\?:\s*number/.test(typesSrc))

const extSrc = stripComments(readFileSync(join(ROOT, 'electron/lib/readerExternalState.ts'), 'utf8'))
check('external patch：pdfMode 走 PDF_MODES 白名单', extSrc.includes('patch.pdfMode') && extSrc.includes('PDF_MODES.includes') && extSrc.includes('next.pdfMode'))
check('external patch：scrollLeft 白名单', extSrc.includes('patch.scrollLeft') && extSrc.includes('next.scrollLeft'))
check('external patch：pdfMode 类型来自 PdfViewMode', extSrc.includes('PdfViewMode'))

const pdfSrc = stripComments(readFileSync(join(ROOT, 'src/components/shared/pdf/PdfReaderView.tsx'), 'utf8'))
check('PdfReaderView：映射走 PDF_MODE_SPEC', pdfSrc.includes('PDF_MODE_SPEC[m]') && pdfSrc.includes('kit.ScrollMode[spec.scroll]') && pdfSrc.includes('kit.SpreadMode[spec.spread]'))
check('PdfReaderView：散落 duo/scroll 判断已收口',
  !/viewMode(Ref\.current)?\s*===\s*'duo'/.test(pdfSrc) && !/viewMode(Ref\.current)?\s*!==\s*'scroll'/.test(pdfSrc))
check('PdfReaderView：恢复时按宽度降级（degradeMode）', pdfSrc.includes('const mode = degradeMode(availWRef.current, requested)'))
check('PdfReaderView：跨页页码归一（normalizeSpreadStart）', pdfSrc.includes('normalizeSpreadStart('))
check('PdfReaderView：进度走 pdfDocProgress', pdfSrc.includes('pdfDocProgress(viewMode, scrollRatio, pageNum, numPages)'))
check('PdfReaderView：goPage 连续 scrollPageIntoView / 翻页 currentPageNumber', pdfSrc.includes('viewer.scrollPageIntoView({ pageNumber: shown })') && pdfSrc.includes('viewer.currentPageNumber = shown'))
check('PdfReaderView：external 写 pdfMode', pdfSrc.includes('ext.pdfMode = patch.mode') && pdfSrc.includes('ext.pdfMode = patch.pdfMode'))
check('PdfReaderView：external 读 pdfMode（坏值回落 scroll）/ 写 scrollLeft', pdfSrc.includes('const savedMode') && pdfSrc.includes('mode: savedMode') && pdfSrc.includes('ext.scrollLeft'))
check('PdfReaderView：侧栏接共享 hook（kind=pdf、仅 reader-window 启用）',
  pdfSrc.includes('useResizableSidebar({') && pdfSrc.includes("kind: 'pdf'") && pdfSrc.includes('enabled: isReaderWindow'))
check('PdfReaderView：onCommit 按 fitWidth 重算一次', pdfSrc.includes('onCommit: () => { if (fitWidthRef.current) applyAutoScale() }'))
check('PdfReaderView：拖拽期间跳过 fitWidth 重排', pdfSrc.includes('if (railResizing) return'))
check('PdfReaderView：PDF 侧栏参数 152 / 120–280', pdfSrc.includes('defaultWidth: 152') && pdfSrc.includes('min: 120') && pdfSrc.includes('max: 280'))
check('PdfReaderView：正文几何用 width（left w/2、calc(100% − w)、translateX(w/2)）',
  pdfSrc.includes('left: railW / 2') && pdfSrc.includes('width: `calc(100% - ${railW}px)`') && pdfSrc.includes('translateX(${railW / 2}px)'))
check('PdfReaderView：手柄 5px / col-resize / touch-none', pdfSrc.includes('w-[5px]') && pdfSrc.includes('cursor-col-resize') && pdfSrc.includes('touch-none'))
check('PdfReaderView：侧栏关闭时手柄不渲染', /railOpen && \(\s*<div\s*\{\.\.\.railResizerProps\}/.test(pdfSrc))
check('PdfReaderView：不再有固定 RAIL_W', !pdfSrc.includes('RAIL_W'))
check('PdfReaderView：PdfThumbnails 收宽度', pdfSrc.includes('width={railW}'))
check('PdfReaderView：浮动胶囊 + 默认工具栏共用 PdfLayoutMenu', (pdfSrc.match(/<PdfLayoutMenu /g) || []).length === 2)

const menuSrc = stripComments(readFileSync(join(ROOT, 'src/components/shared/pdf/PdfLayoutMenu.tsx'), 'utf8'))
const labels = [...menuSrc.matchAll(/label: '([^']+)'/g)].map((m) => m[1])
check('PdfLayoutMenu：六项齐全', labels.length === 6, labels.join(' / '))
check('PdfLayoutMenu：标签顺序（竖/横 × 单/双 → 翻页）',
  JSON.stringify(labels) === JSON.stringify(['竖向滚动 · 单页', '横向滚动 · 单页', '竖向滚动 · 双页', '横向滚动 · 双页', '单页翻页', '双页翻页']))
check('PdfLayoutMenu：.kb-pop + portal + 点外部/Esc 收口',
  menuSrc.includes('kb-pop') && menuSrc.includes('createPortal') && menuSrc.includes('useAnchoredMenu'))

const thumbSrc = stripComments(readFileSync(join(ROOT, 'src/components/shared/pdf/PdfThumbnails.tsx'), 'utf8'))
check('PdfThumbnails：宽度 prop（默认 152）', /width\?:\s*number/.test(thumbSrc) && thumbSrc.includes('width = DEFAULT_WIDTH'))
check('PdfThumbnails：容器宽度读 prop', thumbSrc.includes('style={{ width: railW }}'))

const hookSrc = stripComments(readFileSync(join(ROOT, 'src/reader/useResizableSidebar.ts'), 'utf8'))
check('useResizableSidebar：localStorage 键 reader.sidebar.<kind>.width', hookSrc.includes("'reader.sidebar.'") && hookSrc.includes('.width'))
check('useResizableSidebar：Ctrl/Cmd+B capture 阶段', hookSrc.includes("addEventListener('keydown', onKey, true)"))
check('useResizableSidebar：忽略 repeat + preventDefault', hookSrc.includes('e.repeat') && hookSrc.includes('preventDefault()'))
check('useResizableSidebar：enabled 才绑定快捷键', hookSrc.includes('if (!enabled) return'))
check('useResizableSidebar：pointer capture + 双击复位', hookSrc.includes('setPointerCapture') && hookSrc.includes('onDoubleClick'))

console.log(pass ? '\nPASS: pdf-modes 契约全部通过' : '\nFAIL: 存在失败断言')
process.exit(pass ? 0 : 1)
