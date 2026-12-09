#!/usr/bin/env node
/**
 * 真机探针：思维导图（v3.65.0 交互升级版）—— docs/mindmap-interaction-plan.md §8.2。
 *
 * 走 devbridge（`KNOWBASE_DEV_BRIDGE=1` 构建 + `run-probe-app.mjs` 隔离实例）：
 *  1) Node 侧直写 fixture 仓库（导图 JSON + mermaid md）
 *  2) `kb-open-note` 打开导图 → 笔记区 PageEditor 按内容识别 → 共享 MindMapView 渲染
 *  3) 基础：首次 fit / 节点数 / 折叠 / ref 跳转 / 源码切换 / mermaid
 *  4) 编辑：双击改字 / 悬停 + 增子 / Ctrl+Z / 悬停 × 删 / 拖拽重挂
 *  5) 交互升级：拖拽幽灵 + 三区插入线 + 目标高亮 + 防环红 / 右键菜单 / 链接选择器 /
 *     链接节点单击跳转 / 折叠箭头独立 / 相机（折叠锚点、重载不 fit、搜索居中、resize 保持中心）
 *
 * ⚠️ 节点交互一律走 CDP 真实鼠标：devbridge 的 text= 定位器对非交互元素会「下钻到内部第一个
 *    可交互后代」，而节点里藏着 hover 才显示的 +/× 按钮（display:none）→ 会误判不可见。
 *
 * 运行（仓库根）：
 *   node .AGENT/scripts/workbench-shell/probes/run-probe-app.mjs .AGENT/scripts/ai-teaching/probe-mindmap-ui.mjs
 * 前置：① KNOWBASE_DEV_BRIDGE=1 npm run build；② seed 用 --ud "knowbase (dev probe-app)"
 */
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const BASE = 'http://127.0.0.1:' + (process.env.KNOWBASE_DEV_BRIDGE_PORT ?? '7465')
const CDP_PORT = process.env.KNOWBASE_PROBE_PORT ?? '9333'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let fails = 0
const check = (name, ok, detail = '') => {
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : '  -- ' + detail}`)
  if (!ok) fails++
}

async function api(path, body) {
  const res = await fetch(BASE + path, body
    ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
    : undefined)
  const j = await res.json()
  if (!j.ok) throw new Error(`${path} -> ${JSON.stringify(j.error).slice(0, 300)}`)
  return j.data ?? j
}
const act = (name, params) => api('/action', { name, params })
const evalR = async (code) => { const r = await act('ui.eval', { code }); return r?.result?.result ?? r?.result ?? r }
const shot = async (label) => { const r = await api('/ui/screenshot'); console.log(`[SHOT] ${label} -> ${r.file}`) }
const openNote = (rel) => evalR(`window.dispatchEvent(new CustomEvent('kb-open-note', { detail: { relPath: ${JSON.stringify(rel)}, from: 'knowledge' } })); 'ok'`)
const waitText = (text, timeoutMs = 12000) => act('ui.wait', { text, timeoutMs })

// ---- CDP（节点点击 / 悬停 / 右键 / 拖拽需要真实鼠标事件）----
let cdp = null
async function connectCdp() {
  const targets = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`).then(r => r.json())
  const page = targets.find(t => t.type === 'page' && !/devtools/.test(t.url)) ?? targets.find(t => t.type === 'page')
  if (!page) throw new Error('CDP 无 page target')
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('ws open 超时')), 5000); ws.onopen = () => { clearTimeout(t); res() }; ws.onerror = () => { clearTimeout(t); rej(new Error('ws 失败')) } })
  let seq = 0; const pending = new Map()
  ws.onmessage = (ev) => { const m = JSON.parse(String(ev.data)); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) } }
  cdp = (method, params = {}) => new Promise((res, rej) => {
    const i = ++seq; pending.set(i, (m) => res(m))
    setTimeout(() => { if (pending.has(i)) { pending.delete(i); rej(new Error(`CDP ${method} 超时`)) } }, 10000)
    ws.send(JSON.stringify({ id: i, method, params }))
  })
  await cdp('Runtime.enable')
}
const mouse = (type, x, y, extra = {}) => cdp('Input.dispatchMouseEvent', { type, x, y, button: 'left', ...extra })
const nodeBox = async (text) => JSON.parse(await evalR(`JSON.stringify((()=>{ const el=[...document.querySelectorAll('.mm-node')].find(e=>(e.textContent||'').includes(${JSON.stringify(text)})); if(!el) return null; const r=el.getBoundingClientRect(); return {left:r.left,top:r.top,width:r.width,height:r.height,x:r.left+r.width/2,y:r.top+r.height/2} })())`))
const nodeCenter = async (text) => { const b = await nodeBox(text); return b ? { x: b.x, y: b.y } : null }
async function clickNode(text, dbl = false) {
  const a = await nodeCenter(text); if (!a) throw new Error('节点缺失: ' + text)
  await mouse('mousePressed', a.x, a.y, { clickCount: 1 }); await mouse('mouseReleased', a.x, a.y, { clickCount: 1 })
  if (dbl) { await sleep(60); await mouse('mousePressed', a.x, a.y, { clickCount: 2 }); await mouse('mouseReleased', a.x, a.y, { clickCount: 2 }) }
  await sleep(380)
}
async function rightClickNode(text) {
  const a = await nodeCenter(text); if (!a) throw new Error('右键节点缺失: ' + text)
  await mouse('mousePressed', a.x, a.y, { button: 'right', buttons: 2, clickCount: 1 })
  await mouse('mouseReleased', a.x, a.y, { button: 'right', buttons: 0, clickCount: 1 })
  await sleep(350)
}
async function clickSelector(sel) {
  const r = JSON.parse(await evalR(`JSON.stringify((()=>{const el=document.querySelector(${JSON.stringify(sel)}); if(!el) return null; const b=el.getBoundingClientRect(); return {x:b.left+b.width/2,y:b.top+b.height/2}})())`))
  if (!r) throw new Error('选择器缺失: ' + sel)
  await mouse('mousePressed', r.x, r.y, { clickCount: 1 }); await mouse('mouseReleased', r.x, r.y, { clickCount: 1 })
  await sleep(300)
}
async function dragNode(fromText, toText) {
  const a = await nodeCenter(fromText), b = await nodeCenter(toText)
  if (!a || !b) throw new Error(`拖拽靶缺失: ${fromText}->${toText}`)
  await mouse('mousePressed', a.x, a.y, { clickCount: 1 })
  await sleep(60)
  await mouse('mouseMoved', (a.x + b.x) / 2, (a.y + b.y) / 2)
  await sleep(60)
  await mouse('mouseMoved', b.x, b.y)
  await sleep(120)
  await mouse('mouseReleased', b.x, b.y, { clickCount: 1 })
  await sleep(500)
}
/** 带中途判定的拖拽：幽灵 / 源节点透明度 / 插入线 / 目标环 / 虚线预览 */
async function dragNodeRich(fromText, toText) {
  const a = await nodeCenter(fromText)
  const b = await nodeBox(toText)
  if (!a || !b) throw new Error(`拖拽靶缺失: ${fromText}->${toText}`)
  await mouse('mousePressed', a.x, a.y, { clickCount: 1 })
  await sleep(50)
  await mouse('mouseMoved', a.x + 16, a.y + 4) // 越过 5px 阈值 → 进入拖拽
  await sleep(160)
  const mid = JSON.parse(await evalR(`JSON.stringify((()=>{
    const ghost=document.querySelector('[data-mm-ghost] .mm-node');
    const src=[...document.querySelectorAll('.mm-node')].find(e=>(e.textContent||'').includes(${JSON.stringify(fromText)}));
    return { ghost:!!ghost, srcOpacity: src?getComputedStyle(src).opacity:null };
  })())`))
  // 上 28% = before 区 → 3px 插入线
  await mouse('mouseMoved', b.left + b.width / 2, b.top + 6)
  await sleep(180)
  const before = JSON.parse(await evalR(`JSON.stringify((()=>{
    const line=document.querySelector('[data-mm-insert-line]');
    return { line:!!line };
  })())`))
  // 中部 = child → accent 环 + 虚线预览
  await mouse('mouseMoved', b.x, b.y)
  await sleep(180)
  const center = JSON.parse(await evalR(`JSON.stringify((()=>{
    const el=[...document.querySelectorAll('.mm-node')].find(e=>(e.textContent||'').includes(${JSON.stringify(toText)}));
    const path=document.querySelector('.mm-canvas svg path[stroke-dasharray="5 5"]');
    const line=document.querySelector('[data-mm-insert-line]');
    return {
      ring: el?el.className.includes('ring-2'):false,
      accentRing: el?el.className.includes('ring-[var(--accent)]'):false,
      preview: path?parseFloat(path.style.opacity||'0'):0,
      line: !!line
    };
  })())`))
  // 边缘自动滚屏：指针贴画布左缘 150ms，相机 x 应增大
  const cr = await canvasRect()
  const t0 = await stageTransform()
  await mouse('mouseMoved', cr.left + 10, cr.cy)
  await sleep(180)
  const t1 = await stageTransform()
  const xOf = (style) => { const m = String(style || '').match(/translate\((-?[\d.]+)px/); return m ? parseFloat(m[1]) : null }
  const scroll = { x0: xOf(t0), x1: xOf(t1) }
  // 回到目标中部，停 800ms：折叠目标应自动展开（500ms dwell）
  await mouse('mouseMoved', b.x, b.y)
  await sleep(850)
  const dwell = JSON.parse(await evalR(`JSON.stringify((()=>{
    const el=[...document.querySelectorAll('.mm-node')].find(e=>(e.textContent||'').includes(${JSON.stringify(toText)}));
    const real=[...document.querySelectorAll('.mm-node')].filter(e=>!e.closest('[data-mm-ghost]')).length;
    return { count: real, ring: el?el.className.includes('ring-2'):false };
  })())`))
  await mouse('mouseReleased', b.x, b.y, { clickCount: 1 })
  await sleep(520)
  // 离开边缘 + 松手后不能再滚：200ms 内 transform 不变
  const t2 = await stageTransform()
  await sleep(220)
  const t3 = await stageTransform()
  return { mid, before, center, scroll, dwell, stopped: t2 === t3 }
}
/** 非法拖拽（拖进自身子孙 / 根节点的前/后）：幽灵与目标变红，松手不改结构 */
async function dragNodeInvalid(fromText, toText, zone = 'center') {
  const a = await nodeCenter(fromText), bb = await nodeBox(toText)
  if (!a || !bb) throw new Error(`非法拖拽靶缺失: ${fromText}->${toText}`)
  const tx = bb.x
  const ty = zone === 'top' ? bb.top + 6 : bb.y
  await mouse('mousePressed', a.x, a.y, { clickCount: 1 })
  await sleep(50)
  await mouse('mouseMoved', a.x + 16, a.y + 4)
  await sleep(120)
  await mouse('mouseMoved', tx, ty)
  await sleep(220)
  const state = JSON.parse(await evalR(`JSON.stringify((()=>{
    const ghost=document.querySelector('[data-mm-ghost] .mm-node');
    const el=[...document.querySelectorAll('.mm-node')].find(e=>(e.textContent||'').includes(${JSON.stringify(toText)}));
    return {
      ghostDanger: ghost?String(ghost.style.boxShadow||'').includes('danger'):false,
      targetDanger: el?el.className.includes('ring-[var(--danger)]'):false
    };
  })())`))
  await mouse('mouseReleased', tx, ty, { clickCount: 1 })
  await sleep(400)
  return state
}
async function hoverNodeBtn(nodeText, which) {
  const a = await nodeCenter(nodeText)
  if (!a) throw new Error('hover 靶缺失: ' + nodeText)
  await mouse('mouseMoved', a.x, a.y)
  await sleep(250)
  const r = JSON.parse(await evalR(`JSON.stringify((()=>{ const el=[...document.querySelectorAll('.mm-node')].find(e=>(e.textContent||'').includes(${JSON.stringify(nodeText)})); const bs=el?el.querySelectorAll('.mm-node-act button'):[]; const b=bs[${which === 'add' ? 0 : 1}]; if(!b) return null; const r=b.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2} })())`))
  if (!r) throw new Error(`节点按钮缺失: ${nodeText}/${which}`)
  await mouse('mousePressed', r.x, r.y, { clickCount: 1 })
  await mouse('mouseReleased', r.x, r.y, { clickCount: 1 })
  await sleep(400)
}

const stageTransform = () => evalR(`(()=>{const c=[...document.querySelectorAll('.mm-canvas')].find(el=>el.offsetWidth>0)||document.querySelector('.mm-canvas'); if(!c) return null; const st=c.querySelector('.origin-top-left')||c.firstElementChild; return st?(st.getAttribute('style')||''):null})()`)
const stageScale = async () => {
  const s = await stageTransform()
  const m = String(s || '').match(/scale\(([^)]+)\)/)
  return m ? parseFloat(m[1]) : null
}
const canvasRect = () => evalR(`(()=>{const c=[...document.querySelectorAll('.mm-canvas')].find(el=>el.offsetWidth>0); if(!c) return null; const r=c.getBoundingClientRect(); return {left:r.left,top:r.top,width:r.width,height:r.height,cx:r.left+r.width/2,cy:r.top+r.height/2}})()`)

/** 导图页签可能被知识库 localStorage 的「上次打开页」恢复抢走激活态：
 *  重复派发 kb-open-note，直到存在**可见**的 .mm-canvas（宽 > 0）。 */
async function openMindmap(rel = 'AI教学/探针导图.json') {
  for (let attempt = 0; attempt < 6; attempt++) {
    await evalR(`window.dispatchEvent(new CustomEvent('kb-open-note', { detail: { relPath: ${JSON.stringify(rel)}, from: 'knowledge' } })); 'ok'`)
    for (let i = 0; i < 20; i++) {
      if (await evalR(`[...document.querySelectorAll('.mm-canvas')].some(el=>el.offsetWidth>0)`)) {
        await sleep(500)
        return true
      }
      await sleep(250)
    }
  }
  return false
}

async function main() {
  // ---- 1. fixture ----
  const root = join(process.cwd(), 'tmp', 'vault-fixture')
  const mmPath = join(root, 'AI教学', '探针导图.json')
  mkdirSync(join(root, 'AI教学'), { recursive: true })
  mkdirSync(join(root, '学习笔记'), { recursive: true })
  const mm = {
    kind: 'mindmap', version: 1, title: '探针导图',
    root: { text: '根节点', children: [
      { text: '分支甲', children: [{ text: '叶子一', ref: '学习笔记/笔记一.md' }, { text: '叶子二' }] },
      { text: '分支乙' },
    ] },
  }
  writeFileSync(mmPath, JSON.stringify(mm, null, 2), 'utf8')
  writeFileSync(join(root, '学习笔记', '探针mermaid.md'),
    '# 探针文档\n\n```mermaid\nmindmap\n  root((测试根))\n    A\n    B\n```\n', 'utf8')
  const readFixture = () => readFileSync(mmPath, 'utf8')

  // ---- 2. 等 devbridge + CDP ----
  let up = false
  for (let i = 0; i < 90; i++) { try { await api('/health'); up = true; break } catch { await sleep(1000) } }
  if (!up) throw new Error('devbridge 未就绪（构建是否带 KNOWBASE_DEV_BRIDGE=1？）')
  await sleep(2500)
  await connectCdp()
  await evalR(`(async()=>{ try{ await window.api.setSetting('onboardingDone', true) }catch(e){}; return 'ok' })()`)
  // 知识库的「上次打开页」存在 localStorage（按仓库 id），首启恢复可能抢走导图激活态 → 清掉
  await evalR(`(()=>{ for (const k of Object.keys(localStorage)) if (k.startsWith('kb.knowledge.pages.')) localStorage.removeItem(k); return 'ok' })()`)

  // ---- 3. 打开导图：基础渲染 + 首次 fit ----
  await openMindmap()
  await waitText('根节点', 20000)
  await sleep(700)
  const n1 = await evalR(`document.querySelectorAll('.mm-node').length`)
  check('导图渲染：节点数 = 5', n1 === 5, 'got ' + n1)
  const fitInside = await evalR(`(()=>{const c=document.querySelector('.mm-canvas'); if(!c) return false; const cr=c.getBoundingClientRect(); return [...document.querySelectorAll('.mm-node')].every(el=>{const r=el.getBoundingClientRect(); return r.left>=cr.left-1&&r.right<=cr.right+1&&r.top>=cr.top-1&&r.bottom<=cr.bottom+1})})()`)
  check('首次打开 fit 一次：全部节点落在画布内', fitInside === true)
  check('底部操作提示条已删除', (await evalR(`!document.body.textContent.includes('滚轮缩放 · 拖拽平移')`)) === true)
  await shot('10-mindmap')

  // ---- 4. 折叠 / 展开：锚点补偿 + 不触发自动 fit ----
  const scaleBeforeFold = await stageScale()
  const foldBoxBefore = await nodeBox('分支甲')
  await clickNode('分支甲')
  await sleep(350)
  check('单击折叠：5 -> 3', (await evalR(`document.querySelectorAll('.mm-node').length`)) === 3)
  const foldBoxAfter = await nodeBox('分支甲')
  const foldDrift = foldBoxBefore && foldBoxAfter ? Math.max(Math.abs(foldBoxBefore.left - foldBoxAfter.left), Math.abs(foldBoxBefore.top - foldBoxAfter.top)) : 999
  check('折叠锚点补偿：被点节点屏幕位置保持（<2px）', foldDrift < 2, 'drift=' + foldDrift.toFixed(2))
  const scaleAfterFold = await stageScale()
  check('折叠不触发自动 fit（scale 不变）', typeof scaleBeforeFold === 'number' && Math.abs(scaleAfterFold - scaleBeforeFold) < 1e-3, `${scaleBeforeFold} -> ${scaleAfterFold}`)
  await clickNode('分支甲')
  await sleep(400)
  check('再点展开：3 -> 5', (await evalR(`document.querySelectorAll('.mm-node').length`)) === 5)
  const scaleAfterExpand = await stageScale()
  check('展开不触发自动 fit（scale 不变）', typeof scaleAfterExpand === 'number' && Math.abs(scaleAfterExpand - scaleBeforeFold) < 1e-3, `${scaleBeforeFold} -> ${scaleAfterExpand}`)

  // ---- 5. 折叠箭头独立：只折叠、不跳链接 ----
  await evalR(`window.__kbRef = []; window.addEventListener('kb-open-note', e => { window.__kbRef.push(e.detail && e.detail.relPath) }); 'ok'`)
  const toggleRect = JSON.parse(await evalR(`JSON.stringify((()=>{const el=[...document.querySelectorAll('.mm-node')].find(e=>(e.textContent||'').includes('分支甲')); const b=el?el.querySelector('[data-mm-toggle]'):null; if(!b) return null; const r=b.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}})())`))
  if (toggleRect) {
    await mouse('mousePressed', toggleRect.x, toggleRect.y, { clickCount: 1 })
    await mouse('mouseReleased', toggleRect.x, toggleRect.y, { clickCount: 1 })
    await sleep(400)
  }
  check('折叠箭头：单击折叠（5 -> 3）', (await evalR(`document.querySelectorAll('.mm-node').length`)) === 3)
  check('折叠箭头：不触发链接跳转', String(await evalR(`JSON.stringify(window.__kbRef || [])`)) === '[]')
  await clickNode('分支甲')
  await sleep(300)

  // ---- 6. ref 节点点击（path 回退） ----
  await clickNode('叶子一')
  await sleep(500)
  check('点 ref 节点触发 kb-open-note(笔记一.md)', String(await evalR(`JSON.stringify(window.__kbRef || [])`)).includes('学习笔记/笔记一.md'))

  await openMindmap()
  await waitText('根节点', 10000)
  await sleep(500)

  // ---- 7. 双击改字 ----
  await clickNode('叶子二', true)
  await act('ui.wait', { target: '.mm-node input', timeoutMs: 6000 })
  await act('ui.type', { target: '.mm-node input', text: '改后叶子', clear: true })
  await act('ui.key', { key: 'Enter' })
  await sleep(1100)
  check('双击改字：节点文字已更新', await evalR(`[...document.querySelectorAll('.mm-node')].some(e => (e.textContent||'').includes('改后叶子'))`))
  check('双击改字：已落盘', readFixture().includes('改后叶子'))
  await shot('50-edited')

  // ---- 8. 悬停 + 增子节点 / Ctrl+Z ----
  const beforeAdd = await evalR(`document.querySelectorAll('.mm-node').length`)
  await hoverNodeBtn('分支乙', 'add')
  await sleep(400)
  const afterAdd = await evalR(`document.querySelectorAll('.mm-node').length`)
  check('悬停 + 增子节点：节点数 +1', afterAdd === beforeAdd + 1, `${beforeAdd} -> ${afterAdd}`)
  await act('ui.key', { key: 'Escape' }) // 结束改名输入，避免 Ctrl+Z 被输入框吃掉
  await sleep(120)
  await act('ui.key', { key: 'z', modifiers: ['ctrl'] })
  await sleep(500)
  check('Ctrl+Z 撤销：节点数回退', (await evalR(`document.querySelectorAll('.mm-node').length`)) === beforeAdd)

  // ---- 9. 悬停 × 删节点 / Ctrl+Z 恢复 ----
  await hoverNodeBtn('分支乙', 'del')
  await sleep(500)
  check('悬停 × 删节点：节点数 -1', (await evalR(`document.querySelectorAll('.mm-node').length`)) === beforeAdd - 1)
  await act('ui.key', { key: 'z', modifiers: ['ctrl'] })
  await sleep(500)
  check('Ctrl+Z 恢复删除：节点数还原', (await evalR(`document.querySelectorAll('.mm-node').length`)) === beforeAdd)

  // ---- 10. 防环拖拽：自身子孙 → 红 + 不改结构 ----
  const nodesBeforeInvalid = await evalR(`document.querySelectorAll('.mm-node').length`)
  const invalid = await dragNodeInvalid('分支甲', '叶子一')
  check('非法拖拽：幽灵变红', invalid.ghostDanger === true)
  check('非法拖拽：目标节点红环', invalid.targetDanger === true)
  check('非法拖拽：松手不改结构', (await evalR(`document.querySelectorAll('.mm-node').length`)) === nodesBeforeInvalid)
  const rootSibling = await dragNodeInvalid('分支乙', '根节点', 'top')
  check('非法拖拽：根节点「前/后」变红', rootSibling.ghostDanger === true && rootSibling.targetDanger === true)
  check('非法拖拽：根节点前/后不改结构', (await evalR(`document.querySelectorAll('.mm-node').length`)) === nodesBeforeInvalid)

  // ---- 11. 拖拽重挂：幽灵跟手 / 插入线 / 目标环 / 虚线预览 / 边缘滚屏 / 折叠自动展开 ----
  // 先把目标折叠：中部悬停 500ms 应自动展开（方案 §5.1）
  await clickNode('分支甲')
  await sleep(300)
  check('拖拽前折叠目标：5 -> 3', (await evalR(`document.querySelectorAll('.mm-node').length`)) === 3)
  const rich = await dragNodeRich('分支乙', '分支甲')
  check('拖拽：出现幽灵克隆', rich.mid.ghost === true)
  check('拖拽：源节点透明度 0.35', rich.mid.srcOpacity === '0.35', String(rich.mid.srcOpacity))
  check('拖拽：上 28% 区出现 3px 插入线', rich.before.line === true)
  check('拖拽：中部目标 accent 外环', rich.center.ring === true && rich.center.accentRing === true)
  check('拖拽：中部虚线预览连接', rich.center.preview > 0.5, String(rich.center.preview))
  check('拖拽：中部不残留插入线', rich.center.line === false)
  check('拖拽：边缘 40px 自动滚屏（相机 x 增大）',
    typeof rich.scroll.x0 === 'number' && typeof rich.scroll.x1 === 'number' && rich.scroll.x1 > rich.scroll.x0 + 10,
    `${rich.scroll.x0} -> ${rich.scroll.x1}`)
  check('折叠目标中部悬停 500ms 自动展开（3 -> 5）', rich.dwell.count === 5, String(rich.dwell.count))
  check('自动展开后仍保持目标环', rich.dwell.ring === true)
  check('离开边缘 / 松手后停止滚屏', rich.stopped === true)
  await sleep(700)
  check('拖拽重挂：分支乙 成为 分支甲 的子节点（已落盘）', /分支甲[\s\S]*children[\s\S]*分支乙/.test(readFixture()))
  await shot('60-dragged')

  // ---- 11b. 拖拽清理：pointercancel / window blur ----
  const ghostCount = async () => await evalR(`document.querySelectorAll('[data-mm-ghost]').length`)
  const p1 = await nodeCenter('叶子一')
  await mouse('mousePressed', p1.x, p1.y, { clickCount: 1 })
  await mouse('mouseMoved', p1.x + 16, p1.y + 4)
  await sleep(160)
  check('拖拽中：幽灵存在（清理用例前置）', (await ghostCount()) === 1)
  await evalR(`(()=>{const el=[...document.querySelectorAll('.mm-node')].find(e=>(e.textContent||'').includes('叶子一')); el.dispatchEvent(new PointerEvent('pointercancel',{bubbles:true,cancelable:true,pointerId:1})); return 'ok'})()`)
  await sleep(250)
  check('pointercancel：幽灵已清理', (await ghostCount()) === 0)
  const emptySpot = await canvasRect()
  await mouse('mouseReleased', emptySpot.left + 20, emptySpot.top + 20, { clickCount: 1 })
  await sleep(150)

  await mouse('mousePressed', p1.x, p1.y, { clickCount: 1 })
  await mouse('mouseMoved', p1.x + 16, p1.y + 4)
  await sleep(160)
  check('拖拽中：幽灵存在（blur 用例前置）', (await ghostCount()) === 1)
  await evalR(`window.dispatchEvent(new Event('blur')); 'ok'`)
  await sleep(250)
  check('窗口失焦：幽灵已清理', (await ghostCount()) === 0)
  // 松手放到画布空白角：避免 pointerdown/up 同节点触发 click（会把视图切去 ref 笔记）
  await mouse('mouseReleased', emptySpot.left + 20, emptySpot.top + 20, { clickCount: 1 })
  await sleep(450) // 等 220ms 单击计时器走完（若仍产生 click）
  await openMindmap()
  await sleep(200)
  check('拖拽取消：结构不变（5 节点）', (await evalR(`document.querySelectorAll('.mm-node').length`)) === 5)

  // ---- 11c. 根节点右键：删除禁用 / Esc 关闭 ----
  await rightClickNode('根节点')
  check('根节点：删除菜单项禁用', (await evalR(`document.querySelector('[data-mm-ctx-item="delete"]')?.disabled`)) === true)
  await act('ui.key', { key: 'Escape' })
  await sleep(250)
  check('右键菜单：Esc 关闭', (await evalR(`!!document.querySelector('[data-mm-ctx]')`)) === false)

  // ---- 12. 右键菜单 + 链接选择器 ----
  await rightClickNode('分支乙')
  const menuOpen = await evalR(`!!document.querySelector('[data-mm-ctx]')`)
  check('右键节点：菜单打开', menuOpen === true)
  const menuItems = String(await evalR(`JSON.stringify([...document.querySelectorAll('[data-mm-ctx-item]')].map(e=>e.getAttribute('data-mm-ctx-item')))`))
  check('右键菜单项：重命名 / 添加子节点 / 添加链接 / 删除（无链接时不显示移除链接）',
    menuItems === JSON.stringify(['rename', 'add-child', 'add-link', 'delete']), menuItems)
  await clickSelector('[data-mm-ctx-item="add-link"]')
  await act('ui.wait', { target: '[data-mm-link-picker]', timeoutMs: 6000 })
  await sleep(300) // 等 kb-pop 进场动画结束（transform 会缩放 getBoundingClientRect）
  const pickerSize = JSON.parse(await evalR(`JSON.stringify((()=>{const el=document.querySelector('[data-mm-link-picker]'); if(!el) return null; return {w:el.offsetWidth,h:el.offsetHeight}})())`))
  check('选择器：380x440 浮层', pickerSize && pickerSize.w === 380 && pickerSize.h === 440, JSON.stringify(pickerSize))
  await sleep(700) // 等 getKnowledgePages 索引结果
  await act('ui.type', { target: '[data-mm-link-search]', text: '探针mermaid', clear: true })
  await sleep(350)
  const pickCount = await evalR(`document.querySelectorAll('[data-mm-pick-index]').length`)
  check('选择器：按标题 / 路径搜索到目标页面', pickCount >= 1, 'hits=' + pickCount)
  check('选择器：排除当前导图自身', (await evalR(`![...document.querySelectorAll('[data-mm-pick-path]')].some(e=>(e.getAttribute('data-mm-pick-path')||'').includes('探针导图.json'))`)) === true)
  await act('ui.key', { key: 'Enter' })
  await sleep(900)
  check('选择器：选中后节点出现链接图标', (await evalR(`!![...document.querySelectorAll('.mm-node')].find(e=>(e.textContent||'').includes('分支乙'))?.querySelector('[data-mm-link-badge]')`)) === true)
  check('链接写入 ref（仓库相对路径）', readFixture().includes('"ref": "学习笔记/探针mermaid.md"'))
  check('链接写入 refId / refTitle（依赖数据模型序列化保留）',
    /"refId"/.test(readFixture()) && /"refTitle"/.test(readFixture()))

  // 链接节点双击 → 改名，不触发跳转（220ms 单击窗口）
  await evalR(`window.__kbRef = []; 'ok'`)
  await clickNode('分支乙', true)
  await act('ui.wait', { target: '.mm-node input', timeoutMs: 4000 })
  check('链接节点双击：进入改名输入', (await evalR(`!!document.querySelector('.mm-node input')`)) === true)
  check('链接节点双击：未触发跳转', String(await evalR(`JSON.stringify(window.__kbRef || [])`)) === '[]')
  await act('ui.key', { key: 'Escape' })
  await sleep(250)

  // 链接节点单击 → 220ms 后跳转
  await evalR(`window.__kbRef = []; 'ok'`)
  await clickNode('分支乙')
  await sleep(500)
  check('链接节点单击：跳转目标页面', String(await evalR(`JSON.stringify(window.__kbRef || [])`)).includes('学习笔记/探针mermaid.md'))
  await openMindmap()
  await waitText('根节点', 10000)
  await sleep(500)

  // 移除链接
  await rightClickNode('分支乙')
  check('有链接时菜单显示「移除链接」', (await evalR(`!!document.querySelector('[data-mm-ctx-item="remove-link"]')`)) === true)
  await clickSelector('[data-mm-ctx-item="remove-link"]')
  await sleep(900)
  check('移除链接：节点图标消失', (await evalR(`![...document.querySelectorAll('.mm-node')].find(e=>(e.textContent||'').includes('分支乙'))?.querySelector('[data-mm-link-badge]')`)) === true)
  check('移除链接：三字段从落盘 JSON 清空',
    !readFixture().includes('探针mermaid.md') && !/"refId"|"refTitle"/.test(readFixture()))

  // ---- 13. 相机：重载不 fit ----
  const scaleBeforeReload = await stageScale()
  await act('ui.click', { target: 'button[data-mm-tool="reload"]' })
  await waitText('根节点', 10000)
  await sleep(500)
  const scaleAfterReload = await stageScale()
  check('重读（doc 重载）不 fit：scale 保持', typeof scaleBeforeReload === 'number' && Math.abs(scaleAfterReload - scaleBeforeReload) < 1e-3, `${scaleBeforeReload} -> ${scaleAfterReload}`)

  // ---- 14. 相机：搜索居中 + 保持缩放 ----
  await act('ui.click', { target: 'button[data-mm-tool="search"]' })
  await sleep(200)
  const scaleBeforeSearch = await stageScale()
  await act('ui.type', { target: '[data-mm-search]', text: '叶子一', clear: true })
  await act('ui.key', { key: 'Enter' })
  await sleep(500)
  const cr = await canvasRect()
  const hitBox = await nodeBox('叶子一')
  const centerErr = cr && hitBox ? Math.hypot((hitBox.left + hitBox.width / 2) - cr.cx, (hitBox.top + hitBox.height / 2) - cr.cy) : 999
  check('搜索定位：命中节点居中（<4px）', centerErr < 4, 'err=' + centerErr.toFixed(2))
  const scaleAfterSearch = await stageScale()
  check('搜索定位：保持缩放', typeof scaleBeforeSearch === 'number' && Math.abs(scaleAfterSearch - scaleBeforeSearch) < 1e-3, `${scaleBeforeSearch} -> ${scaleAfterSearch}`)
  await act('ui.key', { key: 'Escape' })

  // ---- 15. 相机：resize 保持内容中心 ----
  const winInfo = await act('ui.window', { action: 'info' })
  const bounds = winInfo?.result?.bounds ?? winInfo?.bounds ?? null
  const refBefore = await nodeBox('根节点')
  const canvasBefore = await canvasRect()
  const offsetBefore = refBefore && canvasBefore ? { dx: (refBefore.left + refBefore.width / 2) - canvasBefore.cx, dy: (refBefore.top + refBefore.height / 2) - canvasBefore.cy } : null
  if (bounds) {
    await act('ui.window', { action: 'resize', width: bounds.width + 120, height: bounds.height + 80 })
    await sleep(600)
    const refAfter = await nodeBox('根节点')
    const canvasAfter = await canvasRect()
    const offsetAfter = refAfter && canvasAfter ? { dx: (refAfter.left + refAfter.width / 2) - canvasAfter.cx, dy: (refAfter.top + refAfter.height / 2) - canvasAfter.cy } : null
    const drift = offsetBefore && offsetAfter ? Math.max(Math.abs(offsetBefore.dx - offsetAfter.dx), Math.abs(offsetBefore.dy - offsetAfter.dy)) : 999
    check('resize：内容相对画布中心保持（<3px）', drift < 3, 'drift=' + drift.toFixed(2))
    await act('ui.window', { action: 'resize', width: bounds.width, height: bounds.height })
    await sleep(500)
  } else {
    check('resize：内容相对画布中心保持（<3px）', false, '拿不到窗口 bounds')
  }

  // ---- 16. 源码切换 + 滚轮缩放（回归：map⇄source 重建画布，相机不 fit） ----
  const transformBeforeSource = await stageTransform()
  await act('ui.click', { target: 'button[data-mm-tool="source"]' })
  await waitText('保存并重新渲染', 12000)
  check('源码切换：出现「保存并重新渲染」', true)
  const srcBtns = String(await evalR(`JSON.stringify([...document.querySelectorAll('button')].map(b => (b.textContent||'').trim()).filter(t => t === '取消' || t === '保存并重新渲染'))`))
  check('源码页脚含「取消」+「保存并重新渲染」', srcBtns.includes('取消') && srcBtns.includes('保存并重新渲染'), srcBtns)
  await act('ui.click', { target: 'button[data-mm-tool="source"]' })
  for (let i = 0; i < 20; i++) {
    if (await evalR(`[...document.querySelectorAll('.mm-canvas')].some(el=>el.offsetWidth>0)`)) break
    await sleep(150)
  }
  await sleep(450)
  const transformAfterSource = await stageTransform()
  check('源码返回：相机恢复记忆（activeView 切换不 fit）', transformBeforeSource === transformAfterSource, `${transformBeforeSource} -> ${transformAfterSource}`)
  check('源码返回：回到导图', (await evalR(`[...document.querySelectorAll('.mm-canvas')].some(el=>el.offsetWidth>0)`)) === true)
  const zBefore = await stageScale()
  const wheelConsumed = await evalR(`(()=>{const c=document.querySelector('.mm-canvas'); if(!c) return false; const r=c.getBoundingClientRect(); const e=new WheelEvent('wheel',{deltaY:-120,clientX:r.left+r.width/2,clientY:r.top+r.height/2,bubbles:true,cancelable:true}); return !c.dispatchEvent(e)})()`)
  await sleep(200)
  const zAfter = await stageScale()
  check('滚轮缩放：map→source→map 后仍生效（scale 增大）', wheelConsumed === true && typeof zBefore === 'number' && typeof zAfter === 'number' && zAfter > zBefore, `${zBefore} -> ${zAfter} consumed=${wheelConsumed}`)

  // ---- 17. mermaid 渲染 ----
  await openNote('学习笔记/探针mermaid.md')
  await waitText('探针文档', 12000)
  let svgFound = false
  for (let i = 0; i < 40; i++) { if (await evalR(`!!document.querySelector('svg[id^="kb-mermaid-"]')`)) { svgFound = true; break } await sleep(500) }
  check('mermaid：渲染出 SVG', svgFound)
  await shot('40-mermaid')

  console.log(fails === 0 ? '\nPASS —— 思维导图真机探针通过' : `\nFAIL —— ${fails} 项未过`)
  process.exit(fails === 0 ? 0 : 1)
}

main().catch((e) => { console.error('[FAIL]', e.message); process.exit(1) })
