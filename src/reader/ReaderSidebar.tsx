/**
 * Markdown 阅读器侧栏：一个容器，顶部「文件 / 大纲」两个单态页签。
 *
 * - 文件：同目录其他零散文件（`meta.siblings`），点击在当前窗口切换；
 * - 大纲：当前 md 的 ATX 标题，点击 `NoteSurfaceHandle.revealLine` 跳转。
 *
 * 零说明性文字：没有空态句子、没有分组标题、没有「当前文件」提示。
 *
 * 宽度由外层 `ReaderShell` 的侧栏 slot 控制（拖拽调宽见 useResizableSidebar），
 * 本组件只负责填满 slot，不另写固定宽度。
 */

import { useState } from 'react'
import { AlignLeft, BookOpen, FileText, Files, ListTree } from 'lucide-react'
import type { ReaderExt, ReaderFileMeta, ReaderSibling } from '../types'
import type { ReaderOutlineEntry } from './readerOutline'

interface Props {
  meta: ReaderFileMeta
  outline: ReaderOutlineEntry[]
  /** 由 ReaderShell 根据最近点击的大纲行推导；-1 = 无高亮 */
  activeOutlineIndex: number
  switching: boolean
  onSwitch: (siblingId: string) => void
  onReveal: (line: number) => void
}

type SideTab = 'files' | 'outline'

function iconOf(ext: ReaderExt) {
  if (ext === 'epub' || ext === 'fb2' || ext === 'fbz' || ext === 'cbz') return <BookOpen size={15} />
  if (ext === 'txt') return <AlignLeft size={15} />
  return <FileText size={15} />
}

function FileCard({ sibling, disabled, onSwitch }: {
  sibling: ReaderSibling
  disabled: boolean
  onSwitch: (siblingId: string) => void
}) {
  return (
    <button
      type="button"
      data-wb="readerFileCard"
      data-ext={sibling.ext}
      disabled={disabled}
      onClick={() => onSwitch(sibling.id)}
      title={sibling.name}
      className="kb-item-in flex min-h-[37px] w-full items-center gap-2 rounded-[9px] px-2.5 py-2 text-left text-[12.5px] leading-snug text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:pointer-events-none disabled:opacity-50"
    >
      <span className="shrink-0 opacity-70">{iconOf(sibling.ext)}</span>
      <span className="min-w-0 truncate">{sibling.name}</span>
    </button>
  )
}

export function ReaderSidebar({ meta, outline, activeOutlineIndex, switching, onSwitch, onReveal }: Props) {
  const [tab, setTab] = useState<SideTab>('files')
  /** 每次切页签 +1：给当前面板换 key，让 .kb-view-fade 重新播一次（隐藏面板一并重挂，成本很小） */
  const [tabPulse, setTabPulse] = useState(0)

  const selectTab = (next: SideTab): void => {
    if (next === tab) return
    setTab(next)
    setTabPulse((v) => v + 1)
  }

  const tabCls = (on: boolean): string =>
    `relative flex h-[31px] flex-1 items-center justify-center gap-1.5 rounded-[5px] text-[11.5px] transition-colors ${
      on
        ? 'text-[var(--text-primary)]'
        : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
    }`

  return (
    <aside
      data-wb="readerSidebar"
      className="flex h-full min-h-0 w-full shrink-0 flex-col border-r border-[var(--border-color)] bg-[var(--bg-secondary)]"
    >
      <div className="flex h-[43px] shrink-0 items-center gap-1 border-b border-[var(--border-color)] px-2" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'files'}
          data-wb="readerSidebarTab"
          data-tab="files"
          onClick={() => selectTab('files')}
          className={tabCls(tab === 'files')}
          title="文件"
        >
          <Files size={14} className="opacity-85" />
          <span>文件</span>
          {tab === 'files' && <span className="absolute -bottom-[6px] left-[23%] right-[23%] h-[1.5px] rounded bg-[var(--accent)] opacity-65" />}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'outline'}
          data-wb="readerSidebarTab"
          data-tab="outline"
          onClick={() => selectTab('outline')}
          className={tabCls(tab === 'outline')}
          title="大纲"
        >
          <ListTree size={14} className="opacity-85" />
          <span>大纲</span>
          {tab === 'outline' && <span className="absolute -bottom-[6px] left-[23%] right-[23%] h-[1.5px] rounded bg-[var(--accent)] opacity-65" />}
        </button>
      </div>

      <div className="relative min-h-0 flex-1">
        <div
          key={`files-${tabPulse}`}
          data-wb="readerSidebarFiles"
          hidden={tab !== 'files'}
          className={tab === 'files' ? 'kb-view-fade absolute inset-0 overflow-y-auto px-2 py-2.5' : 'hidden'}
        >
          {meta.siblings.length > 0 && (
            <div className="flex flex-col gap-2">
              {meta.siblings.map((s) => (
                <FileCard key={s.id} sibling={s} disabled={switching} onSwitch={onSwitch} />
              ))}
            </div>
          )}
        </div>

        <div
          key={`outline-${tabPulse}`}
          data-wb="readerSidebarOutline"
          hidden={tab !== 'outline'}
          className={tab === 'outline' ? 'kb-view-fade absolute inset-0 overflow-y-auto px-2 py-2.5' : 'hidden'}
        >
          {outline.length > 0 && (
            <div className="flex flex-col gap-px">
              {outline.map((entry, index) => {
                const active = index === activeOutlineIndex
                return (
                  <button
                    key={`${entry.line}:${entry.text}`}
                    type="button"
                    data-wb="readerOutlineItem"
                    data-level={entry.level}
                    onClick={() => onReveal(entry.line)}
                    title={entry.text}
                    style={{ paddingLeft: `${8 + (entry.level - 1) * 14}px` }}
                    className={`kb-item-in min-h-[30px] w-full overflow-hidden text-ellipsis whitespace-nowrap rounded-[5px] py-1.5 pr-2 text-left text-[12.5px] leading-[1.45] transition-colors ${
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] shadow-[inset_2px_0_0_var(--accent)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                    } ${entry.level === 2 ? 'text-[12px]' : entry.level >= 3 ? 'text-[11.5px]' : ''}`}
                  >
                    {entry.text}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </aside>
  )
}
