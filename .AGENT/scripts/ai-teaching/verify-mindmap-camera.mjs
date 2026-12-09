#!/usr/bin/env node
/**
 * 契约验证：思维导图相机纯函数（docs/mindmap-interaction-plan.md §6.1 / §8.1）。
 *
 * 为什么需要它：相机计算全是「差几个像素」的算术 —— 方向写反 / padding 漏乘 /
 * drift 符号反了，肉眼只表现为「点一下折叠加视角莫名跳一下」，在开发机上几乎撞不到。
 * 这里用纯数学用例把每个分支钉死；同时静态断言该库零 DOM 依赖（能被 strip-types 直接 import）。
 *
 * 运行（仓库根）：
 *   node .AGENT/scripts/ai-teaching/verify-mindmap-camera.mjs [仓库路径]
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

const REL = 'src/lib/mindmapCamera.ts'
const src = read(REL)
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mindmap-camera-'))
const tmpFile = path.join(tmpDir, 'mindmapCamera.mjs')
fs.writeFileSync(tmpFile, stripTypeScriptTypes(src, { mode: 'strip' }))
const { ensureVisibleDelta, centerDelta, driftDelta } = await import(pathToFileURL(tmpFile).href)

const VIEW = { x: 0, y: 0, s: 1 }
const CANVAS = { left: 0, top: 0, right: 800, bottom: 600 }
const rect = (left, top, right, bottom) => ({ left, top, right, bottom })
const eq = (a, b) => a !== null && Math.abs(a.dx - b.dx) < 1e-9 && Math.abs(a.dy - b.dy) < 1e-9

console.log('\n=== 1. 源码口径（零 DOM / 纯函数） ===')
check('文件存在且导出三个纯函数',
  /export function ensureVisibleDelta\(/.test(src)
  && /export function centerDelta\(/.test(src)
  && /export function driftDelta\(/.test(src))
check('无 React / DOM / IPC 依赖（可被 strip-types 直接 import）',
  !/\bfrom\s+['"]react['"]/.test(src)
  && !/\bdocument\./.test(src) && !/\bwindow\./.test(src)
  && !/from\s+['"]\.\/ipc['"]/.test(src))
check('默认 padding = 50（方案 §1.3）', /padding = 50/.test(src))

console.log('\n=== 2. ensureVisibleDelta：已可见 → null ===')
check('完全在视口中央 → null', ensureVisibleDelta(VIEW, rect(300, 200, 476, 240), CANVAS) === null)
check('恰好留 50px 边距（左/上边界相等）→ null',
  ensureVisibleDelta(VIEW, rect(50, 50, 226, 90), CANVAS) === null)
check('恰好留 50px 边距（右/下边界相等）→ null',
  ensureVisibleDelta(VIEW, rect(800 - 50 - 176, 600 - 50 - 40, 800 - 50, 600 - 50), CANVAS) === null)

console.log('\n=== 3. ensureVisibleDelta：单边出界 → 最小位移 ===')
check('左出界 → dx 正（内容右移），dy=0',
  eq(ensureVisibleDelta(VIEW, rect(-30, 200, 146, 240), CANVAS), { dx: 80, dy: 0 }))
check('右出界 → dx 负',
  eq(ensureVisibleDelta(VIEW, rect(700, 200, 876, 240), CANVAS), { dx: 800 - 50 - 876, dy: 0 }))
check('上出界 → dy 正',
  eq(ensureVisibleDelta(VIEW, rect(300, -20, 476, 20), CANVAS), { dx: 0, dy: 70 }))
check('下出界 → dy 负',
  eq(ensureVisibleDelta(VIEW, rect(300, 580, 476, 620), CANVAS), { dx: 0, dy: 600 - 50 - 620 }))
check('左侧 10px 内（视觉上仍可见）也补到 50px 边距',
  eq(ensureVisibleDelta(VIEW, rect(12, 200, 188, 240), CANVAS), { dx: 38, dy: 0 }))

console.log('\n=== 4. ensureVisibleDelta：双边 / 大节点 ===')
check('左上同时出界 → dx、dy 都正',
  eq(ensureVisibleDelta(VIEW, rect(-10, -10, 166, 30), CANVAS), { dx: 60, dy: 60 }))
check('比视口还大的节点 → 取 left / top 分支（不会来回抖）',
  eq(ensureVisibleDelta(VIEW, rect(-100, -100, 900, 700), CANVAS), { dx: 150, dy: 150 }))
check('缩放不参与平移换算（屏幕矩形口径，translate 在 scale 外层）',
  eq(ensureVisibleDelta({ x: 0, y: 0, s: 2 }, rect(-30, 200, 146, 240), CANVAS), { dx: 80, dy: 0 }))

console.log('\n=== 5. centerDelta：居中且保持缩放 ===')
check('节点中心 → 画布中心',
  eq(centerDelta(VIEW, rect(0, 0, 100, 100), CANVAS), { dx: 350, dy: 250 }))
check('节点偏右下 → 位移为负',
  eq(centerDelta(VIEW, rect(700, 500, 800, 600), CANVAS), { dx: 800 / 2 - 750, dy: 600 / 2 - 550 }))
check('已在中心 → 0 / 0',
  eq(centerDelta(VIEW, rect(350, 250, 450, 350), CANVAS), { dx: 0, dy: 0 }))
check('centerDelta 不返回 scale 字段（保持缩放由调用方负责）',
  Object.keys(centerDelta(VIEW, rect(0, 0, 10, 10), CANVAS)).sort().join(',') === 'dx,dy')

console.log('\n=== 6. driftDelta：展开 / 折叠锚点补偿 ===')
check('节点未移动 → 0 / 0', eq(driftDelta(rect(100, 100, 276, 140), rect(100, 100, 276, 140)), { dx: 0, dy: 0 }))
check('重排后节点左移 30 / 上移 12 → 相机右移 30 / 下移 12（补回原位）',
  eq(driftDelta(rect(100, 100, 276, 140), rect(70, 88, 246, 128)), { dx: 30, dy: 12 }))
check('重排后节点右移 → 补偿为负',
  eq(driftDelta(rect(100, 100, 276, 140), rect(140, 130, 316, 170)), { dx: -40, dy: -30 }))
check('driftDelta 不依赖缩放 / 视口', driftDelta(rect(1, 2, 3, 4), rect(1, 2, 3, 4)).dx === 0)

// ---------------------------------------------------------------- 汇总
const failed = checks.filter((c) => !c.pass)
for (const c of checks) {
  console.log(`  ${c.pass ? 'PASS' : 'FAIL'}  ${c.name}${c.pass || !c.detail ? '' : '  —— ' + c.detail}`)
}
console.log(`\n${failed.length === 0 ? 'PASS' : 'FAIL'}  ${checks.length - failed.length}/${checks.length} checks passed`)
process.exit(failed.length === 0 ? 0 : 1)
