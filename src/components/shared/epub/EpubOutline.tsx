import type { ReactNode } from 'react'
import type { EpubTocItem } from '../pdf/pdfEvents'

/**
 * foliate 系目录树（epub / fb2 / fbz / cbz 共用）。
 *
 * 两处渲染共用同一棵树：
 * - `variant='rail'`：书架左栏 `EpubRailPanel`，保持原有行样式与 `kb-item-in` 入场；
 * - `variant='reader'`：单文件阅读器窗口的 230px 大纲，h2/h3 按层级缩进，
 *   当前章节淡底 + 左侧细线（方案 §5.9）。
 *
 * 只画列表，不画外壳（书架外壳 / 阅读器侧栏壳由调用方负责）。
 */

interface Props {
  toc: EpubTocItem[]
  /** 当前章节 href（relocate 的 tocItem.href）；目录项没有 href 的书用 activeLabel 兜底 */
  activeHref?: string
  activeLabel?: string
  onJump: (item: EpubTocItem) => void
  variant?: 'rail' | 'reader'
  /** cbz：toc 的 label 是 zip 内文件名（page_07.png），换成「第 N 页」 */
  pageMode?: boolean
  emptyText?: string
}

export function EpubOutlineList({
  toc,
  activeHref = '',
  activeLabel = '',
  onJump,
  variant = 'rail',
  pageMode = false,
  emptyText = '这本书没有目录',
}: Props) {
  if (toc.length === 0) {
    return <div className="px-3 py-2 text-[12px] text-[var(--text-muted)]">{emptyText}</div>
  }

  /** cbz 页号：按整棵树的前序位置算（cbz 的 toc 实际平铺，嵌套也能对上） */
  const pageNos = new Map<EpubTocItem, number>()
  if (pageMode) {
    let n = 0
    const walk = (items: EpubTocItem[]): void => {
      for (const it of items) {
        n += 1
        pageNos.set(it, n)
        if (it.subitems?.length) walk(it.subitems)
      }
    }
    walk(toc)
  }

  const renderNodes = (items: EpubTocItem[], depth: number): ReactNode => items.map((it, i) => {
    const active = activeHref
      ? it.href === activeHref
      : !!activeLabel && it.label === activeLabel && !it.subitems?.length
    const label = pageMode
      ? `第 ${pageNos.get(it) ?? i + 1} 页`
      : (it.label || '(未命名)')
    return (
      <div key={`${depth}-${i}-${it.href ?? it.label ?? ''}`}>
        {variant === 'reader' ? (
          <button
            onClick={() => onJump(it)}
            disabled={!it.href}
            data-tip={it.href || it.label || ''} aria-label={it.href || it.label || ''}
            className={`relative flex w-full items-center rounded px-2 py-1 text-left text-[12px] leading-snug transition-colors ${
              active
                ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            } disabled:opacity-50`}
            style={{ paddingLeft: 10 + depth * 14 }}
          >
            {/* 当前章节的左细线：绝对定位，不参与文字排版，缩进变化不会带动它 */}
            <span
              aria-hidden="true"
              className={`absolute bottom-1 left-0 top-1 w-[2px] rounded-full ${active ? 'bg-[var(--accent)]' : 'bg-transparent'}`}
            />
            <span className="min-w-0 flex-1 truncate">{label}</span>
          </button>
        ) : (
          <button
            onClick={() => onJump(it)}
            disabled={!it.href}
            data-tip={it.href || it.label || ''} aria-label={it.href || it.label || ''}
            className={`kb-item-in flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left text-[11.5px] leading-snug ${
              active
                ? 'bg-[var(--bg-hover)] text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            } disabled:opacity-50`}
            style={{ paddingLeft: 6 + depth * 12 }}
          >
            <span className="min-w-0 flex-1 truncate">{label}</span>
          </button>
        )}
        {it.subitems?.length ? renderNodes(it.subitems, depth + 1) : null}
      </div>
    )
  })

  return <>{renderNodes(toc, 0)}</>
}
