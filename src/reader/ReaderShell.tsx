/**
 * 阅读器外壳：标题栏 + Markdown 单态侧栏 + 正文区 + 窗口级快捷键 / 关闭前 flush。
 *
 * 文件会话的唯一宿主是 `useReaderFile`：标题栏的保存圆点、正文编辑面、
 * 冲突行内条、侧栏切换文件都读同一份状态，避免「两处各记一份保存态」。
 *
 * 侧栏宽度 / 开合由共享 `useResizableSidebar`（方案 §13.1）统一持有：
 * 宽度持久化、拖拽调宽、双击复位、Ctrl/Cmd+B 都在那里；本文件只消费 width/open。
 */

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { AlertTriangle } from 'lucide-react'
import type { NoteSurfaceHandle } from '../components/shared/NoteSurface'
import type { NoteEngineId } from '../lib/noteEngine'
import type { ReaderSource } from './readerSource'
import { parseMarkdownOutline, outlineIndexAtLine, type ReaderOutlineEntry } from './readerOutline'
import {
  isEbookReaderExt,
  isMarkdownReaderExt,
  isPdfReaderExt,
  isTextReaderExt,
  useReaderFile,
} from './useReaderFile'
import { ReaderTitleBar } from './ReaderTitleBar'
import { ReaderSidebar } from './ReaderSidebar'
import { ReaderPdfView } from './ReaderPdfView'
import { ReaderEpubView } from './ReaderEpubView'
import { useResizableSidebar } from './useResizableSidebar'

/**
 * 编辑面宿主（Monaco / CodeMirror）必须 lazy：ReaderWindowApp 由 App.tsx 静态引入，
 * 若这里静态 import NoteSurface，monaco 会重新回到主窗口首屏静态闭包（铁律 20）。
 * 阅读器窗口真正打开 md/txt 时才取这批 chunk。
 */
const ReaderMarkdownView = lazy(() =>
  import('./ReaderMarkdownView').then((m) => ({ default: m.ReaderMarkdownView })),
)
const ReaderTextView = lazy(() =>
  import('./ReaderTextView').then((m) => ({ default: m.ReaderTextView })),
)

/**
 * 侧栏伸出 / 收起：正文宽度随侧栏宽度走 + 整体平移（方案 §5.5 / §13.1）。
 * 展开时正文 = `calc(100% - 侧栏宽)` 并右移半栏宽，收起时占满并归位；
 * 拖拽调宽期间直接改宽度与位移，**不加 transition**（跟手优先），松手后恢复过渡。
 */
const SLIDE_TRANSITION = 'transform 220ms cubic-bezier(0.22, 0.68, 0.32, 1)'

export function ReaderShell() {
  const file = useReaderFile()
  const { meta, content } = file

  const [sourceMode, setSourceMode] = useState(false)
  const [layoutKey] = useState(0)
  const [activeLine, setActiveLine] = useState<number | null>(null)
  const noteRef = useRef<NoteSurfaceHandle | null>(null)
  const flushRef = useRef(file.flush)
  flushRef.current = file.flush

  const isMarkdown = isMarkdownReaderExt(meta?.ext)
  const isText = isTextReaderExt(meta?.ext)

  /**
   * MD 侧栏：宽度持久化 / 拖拽 / 双击复位 / Ctrl/Cmd+B 全在共享 hook 里。
   * `enabled` 取 `isMarkdown` 而不是恒 true —— 同一个窗口也承载 PDF / EPUB，
   * 那些阅读器各自有自己的 Ctrl+B（R2 的 hook）；若这里恒绑定，一次按键会同时翻转
   * 本组件不可见的 MD 侧栏状态，切回 md 时开合就被带偏。
   * MD 场景（含 Monaco / CM6 聚焦）仍恒可切换 —— hook 用 window 捕获阶段监听。
   */
  const sidebar = useResizableSidebar({
    kind: 'md',
    defaultWidth: 240,
    min: 180,
    max: 360,
    enabled: isMarkdown,
  })
  const sidebarOpen = sidebar.open
  const sidebarWidth = sidebar.width
  const sidebarTransition = sidebar.resizing ? 'none' : SLIDE_TRANSITION

  // 换文件：回到默认即时渲染，并清掉上一条大纲高亮
  useEffect(() => {
    setSourceMode(false)
    setActiveLine(null)
  }, [meta?.fileKey])

  // 大纲解析随输入防抖 220ms：10MB 级 markdown 每击键全量扫标题会拖慢输入（原型也是 250ms 防抖）
  const [outline, setOutline] = useState<ReaderOutlineEntry[]>([])
  useEffect(() => {
    if (!isMarkdown) { setOutline([]); return }
    const timer = window.setTimeout(() => { setOutline(parseMarkdownOutline(content)) }, 220)
    return () => { window.clearTimeout(timer) }
  }, [content, isMarkdown, meta?.fileKey])
  const activeOutlineIndex = outlineIndexAtLine(outline, activeLine)
  const externalSource = useMemo<ReaderSource | null>(() => {
    if (!meta || (!isPdfReaderExt(meta.ext) && !isEbookReaderExt(meta.ext))) return null
    return {
      kind: 'external',
      sessionId: window.api.readerSessionId,
      fileKey: meta.fileKey,
      name: meta.name,
      ext: meta.ext,
    }
    // 只在换文件时换对象：保存会更新 meta.mtimeMs/size，但 PDF/EPUB 的 source 不应因此重建
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta?.fileKey, meta?.name, meta?.ext])

  const revealLine = useCallback((line: number) => {
    setActiveLine(line)
    noteRef.current?.revealLine(line)
  }, [])

  const switchTo = useCallback((siblingId: string) => {
    void file.switchTo(siblingId)
  }, [file])

  // 关闭窗口：主进程拦截 close 后发 reader:close-requested —— 先 flush，再 closeNow
  useEffect(() => {
    let off: (() => void) | undefined
    try {
      off = window.api.onReaderCloseRequested(() => {
        void (async () => {
          try { await flushRef.current() } catch { /* 静默：不允许 flush 失败卡死关窗 */ }
          try { await window.api.readerCloseNow() } catch { /* 静默 */ }
        })()
      })
    } catch { /* 静默 */ }
    return () => { off?.() }
  }, [])

  // Ctrl+S：立即落盘（与 1s 防抖共用同一个 saveNow）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 's' || e.key === 'S')) {
        e.preventDefault()
        void flushRef.current()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const sourceLocked = meta?.editable === false || !!meta?.truncated
  const mode: NoteEngineId = isMarkdown && !sourceMode && !sourceLocked ? 'live' : 'source'

  /**
   * §14.3：MD 即时渲染档（CM6）的滚动容器要贴窗口右缘 —— 侧栏收起时正文列居中、
   * 但滚动条不应停在内容区右缘（窗口右侧还有一段 gutter）。
   *
   * 做法：`readerMain` 常驻整窗宽（滚动条天然贴右），正文列交给 CSS 的两层静态量：
   * - `--kb-reader-md-gutter = 侧栏宽 / 2`：`.cm-content` 左右内边距，收起时正文居中；
   * - `--kb-reader-md-shift = 展开 ? 侧栏宽 / 2 : 0`：`.cm-content` 的 translate，
   *   展开时整列右移半栏宽 → 起点贴侧栏、右缘贴窗口。
   * 收放只动 transform（220ms，与侧栏同一曲线）；拖拽调宽时 `data-md-resizing` 关掉过渡。
   *
   * 只对即时渲染档生效：源码档 Monaco 的滚动条是自绘 DOM，无法在不破坏命中测试的前提下
   * 与编辑区解耦，仍沿用原来的「内容区宽度 + 整体平移」几何。
   */
  const liveScrollLayout = isMarkdown && mode === 'live'
  const mdGutter = sidebarWidth / 2

  const renderBody = () => {
    if (!meta) return <div className="h-full w-full" />
    if (isMarkdownReaderExt(meta.ext)) {
      return (
        <Suspense fallback={<div className="h-full w-full" />}>
          <ReaderMarkdownView
            meta={meta}
            content={content}
            mode={mode}
            onChange={file.onChange}
            surfaceRef={noteRef}
            layoutKey={layoutKey}
          />
        </Suspense>
      )
    }
    if (isTextReaderExt(meta.ext)) {
      return (
        <Suspense fallback={<div className="h-full w-full" />}>
          <ReaderTextView
            meta={meta}
            content={content}
            onChange={file.onChange}
            layoutKey={layoutKey}
          />
        </Suspense>
      )
    }
    if (isPdfReaderExt(meta.ext) || isEbookReaderExt(meta.ext)) {
      const source: ReaderSource = externalSource ?? {
        kind: 'external',
        sessionId: window.api.readerSessionId,
        fileKey: meta.fileKey,
        name: meta.name,
        ext: meta.ext,
      }
      return isPdfReaderExt(meta.ext)
        ? <ReaderPdfView source={source} />
        : <ReaderEpubView source={source} />
    }
    return <div className="h-full w-full" />
  }

  return (
    <div data-wb="readerShell" className="flex min-h-0 flex-1 flex-col bg-[var(--bg-primary)]">
      <ReaderTitleBar
        meta={meta}
        saveState={file.saveState}
        showSaveDot={isText}
        hasSidebar={isMarkdown}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={sidebar.toggle}
        canToggleSource={!!meta && isMarkdown && !sourceLocked}
        sourceMode={sourceMode || sourceLocked}
        onToggleSource={() => setSourceMode((v) => !v)}
      />

      <div data-wb="readerContentArea" className="relative min-h-0 flex-1 overflow-hidden bg-[var(--bg-primary)]">
        {isMarkdown && meta && (
          <div
            data-wb="readerSidebarSlot"
            data-open={sidebarOpen ? 'true' : 'false'}
            data-w={sidebarWidth}
            aria-hidden={!sidebarOpen}
            inert={!sidebarOpen}
            className={`absolute inset-y-0 left-0 z-10 ${sidebarOpen ? '' : 'pointer-events-none'}`}
            style={{
              width: sidebarWidth,
              // §14.1：translateZ(0) 让槽位常驻合成层，收放只走 Composite；
              // contain 把重绘限制在栏内，避免整块内容区跟着重绘（layout+paint，不 strict）。
              transform: sidebarOpen ? 'translateX(0) translateZ(0)' : 'translateX(-100%) translateZ(0)',
              transition: sidebarTransition,
              contain: 'layout paint',
              backfaceVisibility: 'hidden',
              WebkitBackfaceVisibility: 'hidden',
            }}
          >
            <ReaderSidebar
              meta={meta}
              outline={outline}
              activeOutlineIndex={activeOutlineIndex}
              switching={file.loading}
              onSwitch={switchTo}
              onReveal={revealLine}
            />
            {/* 拖拽手柄：5px，压在侧栏右缘外半格；只在展开时可抓（收起时侧栏 inert） */}
            {sidebarOpen && (
              <div
                data-wb="readerSidebarResizer"
                {...sidebar.resizerProps}
                aria-hidden="true"
                className="absolute right-0 top-0 z-30 h-full w-[5px] translate-x-1/2 select-none"
                style={{ cursor: 'col-resize', touchAction: 'none' }}
              />
            )}
          </div>
        )}

        <div
          data-wb="readerMain"
          data-md-resizing={sidebar.resizing ? '1' : '0'}
          className="relative mx-auto flex h-full min-w-0 flex-col bg-[var(--bg-primary)]"
          style={
            isMarkdown
              ? liveScrollLayout
                ? ({
                    // §14.3：滚动容器常驻整窗宽（滚动条贴窗口右边）；
                    // 正文列的居中 / 贴右由 .cm-content 的 padding + translate 承担（见 index.css）。
                    width: '100%',
                    '--kb-reader-md-gutter': `${mdGutter}px`,
                    '--kb-reader-md-shift': sidebarOpen ? `${mdGutter}px` : '0px',
                  } as CSSProperties)
                : {
                    width: `calc(100% - ${sidebarWidth}px)`,
                    // §14.1：正文层同样常驻合成层（translateZ(0)），收放期间不触发 Monaco/CM6 relayout；
                    // 不给它 contain：编辑器注释气泡 / PDF 浮层里有 fixed 定位，layout containment 会改其包含块。
                    transform: sidebarOpen
                      ? `translateX(${sidebarWidth / 2}px) translateZ(0)`
                      : 'translateX(0) translateZ(0)',
                    transition: sidebarTransition,
                    backfaceVisibility: 'hidden',
                    WebkitBackfaceVisibility: 'hidden',
                  }
              : { width: '100%' }
          }
        >
          {file.conflict && isText && (
            <div
              data-wb="readerConflictBar"
              // 即时渲染档正文列用内边距居中（readerMain 是全宽的），冲突条也跟随列的两缘；
              // 否则侧栏展开时左侧图标与文案会被侧栏盖住、收起时按钮又跑到 gutter 里。
              style={liveScrollLayout ? {
                paddingLeft: (sidebarOpen ? sidebarWidth : mdGutter) + 12,
                paddingRight: (sidebarOpen ? 0 : mdGutter) + 12,
              } : undefined}
              className="kb-item-in flex h-9 shrink-0 items-center gap-2 border-b border-[var(--border-color)] bg-[var(--bg-secondary)] px-3 text-[12px]"
            >
              <AlertTriangle size={13} className="shrink-0 text-[var(--warning)]" />
              <span className="min-w-0 truncate text-[var(--text-secondary)]">文件已被外部修改</span>
              <div className="ml-auto flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  data-wb="readerConflictKeepMine"
                  onClick={() => { void file.keepMine() }}
                  className="rounded border border-[var(--border-color)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  保留我的版本
                </button>
                <button
                  type="button"
                  data-wb="readerConflictReload"
                  onClick={() => { void file.reload() }}
                  className="rounded border border-[var(--border-color)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  重新载入
                </button>
              </div>
            </div>
          )}

          <div className="min-h-0 flex-1">{renderBody()}</div>
        </div>
      </div>
    </div>
  )
}
