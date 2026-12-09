/**
 * 思维导图 · 相机纯函数（零依赖、无 DOM）—— docs/mindmap-interaction-plan.md §6.1。
 *
 * 相机 = `{ x, y, s }`，作用于画布舞台的 `transform: translate(x,y) scale(s)`。
 * 所有「节点 / 画布」矩形都是**屏幕坐标**（getBoundingClientRect 口径），返回的
 * `dx / dy` 也是屏幕像素，直接加到 `view.x / view.y` 上即可（translate 在 scale 外层，
 * 平移量不需要再乘缩放）。
 *
 * 单独成文件的原因：契约脚本（.AGENT/scripts/ai-teaching/verify-mindmap-camera.mjs）
 * 用 strip-types 直接 import 本文件，不能拖任何 React / IPC 依赖进来。
 */

export interface CameraView {
  x: number
  y: number
  s: number
}

/** 屏幕坐标矩形（与 DOMRect 的四个边界同口径） */
export interface ScreenRect {
  left: number
  top: number
  right: number
  bottom: number
}

/**
 * 目标节点已在视口（含 padding）内 → null；否则返回把节点最小平移进视口所需的屏幕位移。
 * padding 是屏幕像素（默认 50，口径见方案 §1.3「新建/拖拽落点」）。
 */
export function ensureVisibleDelta(
  view: CameraView,
  node: ScreenRect,
  canvas: ScreenRect,
  padding = 50,
): { dx: number; dy: number } | null {
  void view // 屏幕矩形已含相机结果；参数保留是为了调用点语义清晰与后续扩展
  let dx = 0
  let dy = 0
  if (node.left < canvas.left + padding) dx = canvas.left + padding - node.left
  else if (node.right > canvas.right - padding) dx = canvas.right - padding - node.right
  if (node.top < canvas.top + padding) dy = canvas.top + padding - node.top
  else if (node.bottom > canvas.bottom - padding) dy = canvas.bottom - padding - node.bottom
  return dx || dy ? { dx, dy } : null
}

/** 把节点中心移到画布中心（保持缩放）。 */
export function centerDelta(view: CameraView, node: ScreenRect, canvas: ScreenRect): { dx: number; dy: number } {
  void view
  const canvasCx = (canvas.left + canvas.right) / 2
  const canvasCy = (canvas.top + canvas.bottom) / 2
  const nodeCx = (node.left + node.right) / 2
  const nodeCy = (node.top + node.bottom) / 2
  return { dx: canvasCx - nodeCx, dy: canvasCy - nodeCy }
}

/**
 * 展开/折叠前后同一节点的屏幕位移，补偿回相机。
 * 返回 +before - after：加到 `view.x / view.y` 后，节点回到操作前的位置。
 */
export function driftDelta(before: ScreenRect, after: ScreenRect): { dx: number; dy: number } {
  return { dx: before.left - after.left, dy: before.top - after.top }
}
