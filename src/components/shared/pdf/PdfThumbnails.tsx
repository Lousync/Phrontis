import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'

/**
 * 阅读器窗口左侧 PDF 缩略图栏（方案 §5.8）。
 *
 * 与书架左栏的 `PdfThumbGrid`（dataURL 网格）刻意分开：这里是**常驻 canvas 列表**，
 * 默认宽 152px（reader-window 可拖拽伸缩，见 useResizableSidebar）、单列、当前页高亮、点击跳页；
 * 100+ 页的大文档只渲染视口附近（±约 10 页），离开视口即取消 render task 并释放位图 ——
 * 否则几百页缩略图会把主进程内存吃光。
 *
 * ★ 不做 `content-visibility`：每行高约 190px（图 136×181 + 页码行），
 *   现有 `.kb-cv-*` 估值都对不上，套上去会让滚动条随滚动乱跳（铁律 11 的估值要求）。
 *   真正的省资源手段是 IntersectionObserver + 单队列串行渲染。
 *
 * ★ 性能口径（v3.66.0 §14，P2）：
 *   - 主视图连续滚动期间（`scrolling`）**暂停 canvas 绘制**：队列保留、在途页画完即止，
 *     停滚后再补绘。滚动时每多画一张缩略图都会和 pdf.js 主页面渲染抢主线程。
 *   - 滚动期间不 `scrollIntoView` 跟随当前页（否则会连锁触发 IO / 绘制）；停滚后补一次。
 *   - 行内不再挂 ref 回调：100+ 行在每次父级渲染时会被 React 逐个 detach/attach；
 *     改为按 `data-pdf-thumb` 查询（只在真正需要某个 canvas 时才查）。
 *   - `memo`：父级因页码 / 其它状态重渲染时，只有 `current`、暂停信号、栏宽这些 prop
 *     真正变化才进这里；其中 `scrolling` / `paused` / `width` 变化不会重建行列表。
 */

/** 缩略图目标宽度（CSS px）：栏宽 − 左右内边距 8×2 */
const RAIL_PADDING = 16
const DEFAULT_WIDTH = 152
const DPR_CAP = 2
/** 预取边距：单行约 200px（图 136×181 + 页码行）⇒ 2000px ≈ 视口上下各 10 页 */
const PREFETCH_MARGIN = '2000px 0px'

/** 需要时才从 DOM 取某个页的 canvas（避免为每一行维护 ref 回调） */
function thumbCanvasOf(root: HTMLElement | null, n: number): HTMLCanvasElement | null {
  return root?.querySelector<HTMLCanvasElement>(`[data-pdf-thumb="${n}"] canvas`) ?? null
}

interface Props {
  pdf: PDFDocumentProxy | null
  numPages: number
  current: number
  onSelect: (page: number) => void
  /** 侧栏折叠时暂停观察与渲染（栏保持挂载，只是被 translateX 移出视口） */
  paused?: boolean
  /** 栏宽（reader-window 可拖拽伸缩；默认 152）。缩略图目标宽 = 栏宽 − 16 内边距 */
  width?: number
  /** 主视图正在滚动（rAF 合并后的活动信号）：暂停 canvas 绘制与跟随滚动 */
  scrolling?: boolean
  /** 侧栏收放动画进行中：动画期间同样暂停 canvas 绘制（避免和合成器抢主线程） */
  animating?: boolean
}

export const PdfThumbnails = memo(function PdfThumbnails({
  pdf,
  numPages,
  current,
  onSelect,
  paused = false,
  width = DEFAULT_WIDTH,
  scrolling = false,
  animating = false,
}: Props) {
  const railW = Math.max(60, Math.round(width))
  const thumbW = Math.max(40, railW - RAIL_PADDING)
  /** 渲染队列读最新目标宽（拖动改宽度只影响后续渲染，不重挂 IntersectionObserver） */
  const thumbWRef = useRef(thumbW)
  useEffect(() => { thumbWRef.current = thumbW }, [thumbW])
  const scrollRef = useRef<HTMLDivElement>(null)
  /** 当前「需要」的页号（IntersectionObserver 维护）：队列出队时二次确认 */
  const wantedRef = useRef(new Set<number>())
  const queueRef = useRef<number[]>([])
  const busyRef = useRef(false)
  const tasksRef = useRef(new Map<number, RenderTask>())
  /** 文档代数：换文档 / 卸载后，在途渲染一律丢弃 */
  const genRef = useRef(0)
  /** 滚动态走 ref：drain 是长生命周期回调，不能依赖每次 render 的闭包值 */
  const scrollingRef = useRef(scrolling)
  // layout effect：镜像必须在浏览器绘制前生效，否则收放/滚动第一帧仍可能启动一次绘制
  useLayoutEffect(() => { scrollingRef.current = scrolling }, [scrolling])
  /** 折叠态同理：保持 IO 观察者常驻（重挂 100+ 行 observe 在收放动画里是可见的抖动源） */
  const pausedRef = useRef(paused)
  useLayoutEffect(() => { pausedRef.current = paused }, [paused])
  /** 收放动画期间也暂停绘制 */
  const animatingRef = useRef(animating)
  useLayoutEffect(() => { animatingRef.current = animating }, [animating])

  const clearCanvas = useCallback((n: number) => {
    const canvas = thumbCanvasOf(scrollRef.current, n)
    if (!canvas) return
    // 1×1 是释放后备位图的最小合法尺寸（canvas 不能 0×0）
    canvas.width = 1
    canvas.height = 1
  }, [])

  /** 串行排空：一次一页，避免几十页同时解码把主线程与内存顶满 */
  const drain = useCallback(async () => {
    if (busyRef.current) return
    busyRef.current = true
    const gen = genRef.current
    try {
      while (queueRef.current.length) {
        if (gen !== genRef.current) return
        // 滚动中 / 侧栏折叠中不画：队列原样保留，恢复后由 effect 续跑（在途那一页画完为止）
        if (scrollingRef.current || pausedRef.current || animatingRef.current) return
        const n = queueRef.current.shift() as number
        if (!wantedRef.current.has(n)) continue
        const canvas = thumbCanvasOf(scrollRef.current, n)
        if (!canvas) continue
        try {
          const doc = pdf
          if (!doc) continue
          const page = await doc.getPage(n)
          if (gen !== genRef.current || !wantedRef.current.has(n)) continue
          if (scrollingRef.current || pausedRef.current || animatingRef.current) {
            // getPage 期间开始滚了 / 折叠了 / 开始收放动画：放回队首，恢复后重试（不丢 wanted，不画）
            queueRef.current.unshift(n)
            return
          }
          const base = page.getViewport({ scale: 1 })
          const dpr = Math.min(DPR_CAP, window.devicePixelRatio || 1)
          const scale = (thumbWRef.current * dpr) / Math.max(1, base.width)
          const viewport = page.getViewport({ scale })
          canvas.width = Math.max(1, Math.floor(viewport.width))
          canvas.height = Math.max(1, Math.floor(viewport.height))
          const ctx = canvas.getContext('2d')
          if (!ctx) continue
          const task = page.render({ canvasContext: ctx, viewport })
          tasksRef.current.set(n, task)
          await task.promise
        } catch (e) {
          // RenderingCancelledException / 单页损坏：留空位。
          // ★ 被「暂停（滚动/折叠）」取消、但页仍在 wanted 里：放回队首，恢复后补绘 ——
          //   否则这一页不会再收到 IO 事件，展开/停滚后会一直空白。真损坏的页不放回（避免死循环）。
          const cancelled = (e as { name?: string })?.name === 'RenderingCancelledException'
          if (cancelled && gen === genRef.current && wantedRef.current.has(n)) {
            queueRef.current.unshift(n)
          } else {
            clearCanvas(n)
          }
        } finally {
          tasksRef.current.delete(n)
        }
      }
    } finally {
      busyRef.current = false
      // 队列在 finally 之后可能又被 IO 追加：再叫一次（drain 内部有 busy 闸门）
      if (!scrollingRef.current && !pausedRef.current && !animatingRef.current && queueRef.current.length) void drain()
    }
  }, [pdf, clearCanvas])

  // 换文档 / 卸载：作废在途任务、清队列、释放位图
  useEffect(() => {
    genRef.current += 1
    wantedRef.current.clear()
    queueRef.current = []
    for (const t of tasksRef.current.values()) {
      try { t.cancel() } catch { /* 已结束 */ }
    }
    tasksRef.current.clear()
    return () => {
      genRef.current += 1
      wantedRef.current.clear()
      queueRef.current = []
      for (const t of tasksRef.current.values()) {
        try { t.cancel() } catch { /* 已结束 */ }
      }
      tasksRef.current.clear()
    }
  }, [pdf])

  // 折叠 / 收放动画：暂停绘制并把在途任务收掉；**保留 wanted / queue**（恢复后从原队列续跑，
  // 不需要重挂 IO —— 重挂 100+ 行 observe 本身就是收放动画期间的额外工作量）。
  useEffect(() => {
    if (!paused && !animating) return
    for (const t of tasksRef.current.values()) {
      try { t.cancel() } catch { /* 已结束 */ }
    }
    tasksRef.current.clear()
  }, [paused, animating])

  // 恢复（停滚 / 展开 / 动画结束）：暂停期间队列只进不出，这里续跑一次
  useEffect(() => {
    if (scrolling || paused || animating) return
    void drain()
  }, [scrolling, paused, animating, drain])

  useEffect(() => {
    if (!pdf) return
    const root = scrollRef.current
    if (!root) return
    const io = new IntersectionObserver((entries) => {
      for (const en of entries) {
        const n = Number((en.target as HTMLElement).dataset.pdfThumb)
        if (!Number.isFinite(n) || n <= 0) continue
        if (en.isIntersecting) {
          if (wantedRef.current.has(n)) continue
          wantedRef.current.add(n)
          queueRef.current.push(n)
        } else {
          wantedRef.current.delete(n)
          let pending = false
          for (let i = queueRef.current.length - 1; i >= 0; i--) {
            if (queueRef.current[i] === n) { queueRef.current.splice(i, 1); pending = true }
          }
          if (!pending) {
            const t = tasksRef.current.get(n)
            if (t) {
              try { t.cancel() } catch { /* 已结束 */ }
              tasksRef.current.delete(n)
            }
          }
          clearCanvas(n)
        }
      }
      if (!scrollingRef.current && !pausedRef.current && !animatingRef.current) void drain()
    }, { root, rootMargin: PREFETCH_MARGIN })
    for (const row of root.querySelectorAll('[data-pdf-thumb]')) io.observe(row)
    return () => io.disconnect()
  }, [pdf, numPages, drain, clearCanvas])

  // 当前页变化：把对应行滚进视口（block:nearest，不打断用户正在进行的滚动位置太远）。
  // 主视图滚动期间不跟随（每页都滚一次会连锁触发 IO 与 canvas 绘制）；停滚后补一次。
  useEffect(() => {
    if (scrolling) return
    const el = scrollRef.current?.querySelector<HTMLElement>(`[data-pdf-thumb="${current}"]`)
    if (!el) return
    try { el.scrollIntoView({ block: 'nearest' }) } catch { /* 忽略 */ }
  }, [current, scrolling])

  /**
   * 行列表只在「页数 / 当前页 / 点击回调」变化时重建。`scrolling` / `paused` / `width`
   * 变化（滚动开始停止、侧栏收放、拖宽）不会重走 100+ 个按钮的 JSX —— 复用同一批
   * element 引用，React 在 reconcile 时直接 bail out。
   */
  const rows = useMemo(
    () => Array.from({ length: numPages }, (_, i) => i + 1).map((n) => {
      const active = n === current
      return (
        <button
          key={n}
          data-pdf-thumb={n}
          onClick={() => onSelect(n)}
          data-tip={`第 ${n} 页`}
          aria-label={`第 ${n} 页`}
          aria-current={active ? 'page' : undefined}
          className={`flex w-full flex-col items-center gap-0.5 rounded-md p-0.5 transition-colors ${active ? '' : 'hover:bg-[var(--bg-hover)]'}`}
        >
          <span
            className={`relative flex w-full items-center justify-center overflow-hidden rounded border bg-[var(--bg-primary)] ${active ? 'border-[var(--accent)]' : 'border-[var(--border-color)]'}`}
            style={{ aspectRatio: '3 / 4' }}
          >
            {/* canvas 宽高由串行队列在需要时写入；不挂 ref 回调（100+ 行每次渲染都 detach/attach 太贵） */}
            <canvas className="h-full w-full object-contain" />
          </span>
          <span className={`text-[10px] leading-[14px] ${active ? 'font-medium text-[var(--accent)]' : 'text-[var(--text-tertiary)]'}`}>{n}</span>
        </button>
      )
    }),
    [numPages, current, onSelect],
  )

  return (
    <div
      data-wb="pdfThumbnails"
      style={{ width: railW }}
      className="flex h-full min-h-0 flex-col border-r border-[var(--border-color)] bg-[var(--bg-secondary)] [contain:layout_paint]"
    >
      <div ref={scrollRef} data-wb="pdfThumbList" className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        <div className="flex flex-col gap-1.5">{rows}</div>
      </div>
    </div>
  )
})
