import { useRef } from 'react'
import { createPortal } from 'react-dom'
import { BookOpen, Check, Columns2, GalleryHorizontal, GalleryVertical, LayoutGrid, Rows2, Square } from 'lucide-react'
import { useAnchoredMenu } from '../../../lib/useAnchoredMenu'
import type { PdfViewMode } from '../../../types'

/**
 * PDF 阅读模式菜单（方案 docs/single-file-reader-plan.md §13.2）。
 *
 * 六种模式统一收在这一个共享组件里：reader-window 浮动胶囊与书架/知识库默认工具栏
 * 挂同一个菜单，避免两套模式 UI 漂移。
 *
 * 浮层用 `useAnchoredMenu`（锚点翻折 + clamp + 点外部 / Esc 关闭）并 **portal 到 body**：
 * 阅读器胶囊带 `backdrop-blur`，会为 fixed 后代造包含块；不 portal 会定位错乱且被裁剪。
 * 无说明文字（铁律 26），每项 = 图标 + 模式名 + 当前项勾选。
 */

interface PdfLayoutMenuItem {
  mode: PdfViewMode
  label: string
  icon: typeof GalleryVertical
}

/** 顺序 = 竖向/横向 × 单页/双页 → 翻页（方案 §13.2 表格顺序） */
const ITEMS: readonly PdfLayoutMenuItem[] = [
  { mode: 'scroll', label: '竖向滚动 · 单页', icon: GalleryVertical },
  { mode: 'hscroll', label: '横向滚动 · 单页', icon: GalleryHorizontal },
  { mode: 'vduo', label: '竖向滚动 · 双页', icon: Columns2 },
  { mode: 'hduo', label: '横向滚动 · 双页', icon: Rows2 },
  { mode: 'single', label: '单页翻页', icon: Square },
  { mode: 'duo', label: '双页翻页', icon: BookOpen },
]

interface Props {
  mode: PdfViewMode
  onChange: (mode: PdfViewMode) => void
  /** 触发按钮的额外类（默认胶囊 / 工具栏同一套；调用方只调间距） */
  className?: string
}

export function PdfLayoutMenu({ mode, onChange, className = '' }: Props) {
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const { open, pos, toggle, close } = useAnchoredMenu(triggerRef, menuRef, 176)

  const current = ITEMS.find((it) => it.mode === mode) ?? ITEMS[0]

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-wb="pdfLayoutMenuBtn"
        data-mode={mode}
        data-tip={`阅读模式：${current.label}`}
        aria-label={`阅读模式：${current.label}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggle}
        className={`rounded p-1 transition-colors ${open
          ? 'bg-[var(--bg-hover)] text-[var(--accent)]'
          : 'hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'} ${className}`}
      >
        <LayoutGrid size={14} />
      </button>
      {open && pos && createPortal(
        <div
          ref={menuRef}
          data-wb="pdfLayoutMenu"
          role="menu"
          aria-label="阅读模式"
          style={pos}
          className="kb-pop fixed z-50 w-[176px] rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] p-1 shadow-xl"
        >
          {ITEMS.map((it) => {
            const active = it.mode === mode
            const Icon = it.icon
            return (
              <button
                key={it.mode}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                data-wb="pdfLayoutMenuItem"
                data-mode={it.mode}
                onClick={() => { close(); if (!active) onChange(it.mode) }}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] transition-colors ${active
                  ? 'text-[var(--accent)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'}`}
              >
                <Icon size={14} className="shrink-0 opacity-80" />
                <span className="min-w-0 flex-1 truncate">{it.label}</span>
                <Check size={13} className={`shrink-0 ${active ? 'opacity-100' : 'opacity-0'}`} />
              </button>
            )
          })}
        </div>,
        document.body,
      )}
    </>
  )
}
