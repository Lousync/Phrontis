import { useEffect, useRef } from 'react'
import { Search, X } from 'lucide-react'
import { SECTIONS, type SearchHit, type SettingItem } from '../sections'
import type { PluginSearchItem } from '../plugins/registry'
import { Highlight, highlightTokens } from './Highlight'

/**
 * 设置左栏搜索（v3.67.0）。
 *
 * 与旧 `SettingsSearchBox` 的区别：不再做右侧内容区的下拉候选 / 结果视图，
 * 输入后由左栏把分类列表换成「按页面分组」的结果，右栏保持当前页；
 * 点击结果再切页 + 滚动 + `setting-anchor-flash` 高亮。
 *
 * 键盘：Ctrl / Cmd + K 聚焦；Esc 清空（有文字时）——`stopPropagation` 保证
 * 设置窗口「Esc 再按一次关窗」的链路不被这一次按键提前吃掉。
 */
interface SettingsSearchProps {
  query: string
  onQueryChange: (q: string) => void
  /** 命中总数（用于输入框右侧角标） */
  resultCount?: number
}

export function SettingsSearch({ query, onQueryChange, resultCount }: SettingsSearchProps) {
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'k') return
      e.preventDefault()
      inputRef.current?.focus()
      inputRef.current?.select()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="kb-field kb-field-strong flex h-8 items-center gap-[6px] rounded-md px-2">
      <Search size={13} className="shrink-0 text-[var(--text-muted)]" />
      <input
        ref={inputRef}
        value={query}
        onChange={e => onQueryChange(e.target.value)}
        onKeyDown={e => {
          if (e.key !== 'Escape') return
          if (query) {
            e.preventDefault()
            e.stopPropagation()
            onQueryChange('')
            return
          }
          inputRef.current?.blur()
        }}
        placeholder="搜索设置"
        spellCheck={false}
        role="searchbox"
        aria-label="搜索设置"
        className="kb-field-control min-w-0 flex-1 text-[12.5px] leading-5 text-[var(--text-primary)] placeholder:text-[var(--text-disabled)]"
      />
      {query ? (
        <button
          type="button"
          onMouseDown={e => e.preventDefault()}
          onClick={() => { onQueryChange(''); inputRef.current?.focus() }}
          data-tip="清除搜索" aria-label="清除搜索"
          className="grid size-[20px] shrink-0 place-items-center rounded text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <X size={11} />
        </button>
      ) : (
        <kbd className="kb-kbd shrink-0 px-1 py-0 text-[9.5px] leading-[15px]">Ctrl K</kbd>
      )}
      {query && typeof resultCount === 'number' && (
        <span className="shrink-0 text-[10px] tabular-nums text-[var(--text-disabled)]">{resultCount}</span>
      )}
    </div>
  )
}

/** 插件搜索项匹配（label / desc / 父级分组 / keywords 的整串包含，去空格容错） */
export function matchPluginItems(query: string, items: PluginSearchItem[]): PluginSearchItem[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, '')
  const needle = norm(q)
  return items.filter(item => {
    const haystack = [item.label, item.desc ?? '', item.group, ...item.keywords].join('\n')
    return norm(haystack).includes(needle)
  })
}

interface ResultsProps {
  query: string
  hits: SearchHit[]
  pluginItems: PluginSearchItem[]
  onPickItem: (item: SettingItem) => void
  onPickPlugin: (item: PluginSearchItem) => void
}

/** 左栏搜索结果：应用设置按页面分组；插件按「核心插件 / 第三方插件 / 插件市场 / 插件名」分组 */
export function SettingsSearchResults({ query, hits, pluginItems, onPickItem, onPickPlugin }: ResultsProps) {
  const tokens = highlightTokens(query)

  const pageGroups = SECTIONS
    .map(sec => ({ sec, items: hits.filter(h => h.item.section === sec.id) }))
    .filter(g => g.items.length > 0)

  const matchedPluginItems = matchPluginItems(query, pluginItems)

  // 按父级分组（核心插件 / 第三方插件 / 插件市场 / 插件名）
  const pluginGroups = new Map<string, PluginSearchItem[]>()
  for (const item of matchedPluginItems) {
    const list = pluginGroups.get(item.group) ?? []
    list.push(item)
    pluginGroups.set(item.group, list)
  }

  const total = hits.length + matchedPluginItems.length

  if (total === 0) {
    return (
      <p className="px-2 py-4 text-center text-[11.5px] leading-relaxed text-[var(--text-muted)]">
        没有找到匹配的设置
      </p>
    )
  }

  return (
    <div className="pb-2">
      {pageGroups.length > 0 && (
        <div className="mb-3">
          <div className="px-2 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            应用设置
          </div>
          {pageGroups.map(({ sec, items }) => (
            <div key={sec.id} className="mb-1.5">
              <div className="flex items-center gap-1.5 px-2 py-0.5 text-[10.5px] text-[var(--text-muted)]">
                <span className="shrink-0 [&>svg]:h-3 [&>svg]:w-3">{sec.icon}</span>
                <span className="truncate">
                  <Highlight text={sec.label} tokens={tokens} />
                </span>
                <span className="ml-auto shrink-0 tabular-nums text-[var(--text-disabled)]">{items.length}</span>
              </div>
              <div>
                {items.map(({ item }) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onPickItem(item)}
                    className="flex w-full flex-col items-start gap-0 rounded px-2 py-1 text-left transition-colors hover:bg-[var(--bg-hover)]"
                  >
                    <span className="w-full truncate text-[12.5px] text-[var(--text-primary)]">
                      <Highlight text={item.label} tokens={tokens} />
                    </span>
                    {item.desc && (
                      <span className="w-full truncate text-[10.5px] text-[var(--text-muted)]">
                        <Highlight text={item.desc} tokens={tokens} />
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {[...pluginGroups.entries()].map(([parent, items]) => (
        <div key={parent} className="mb-2">
          <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            {parent}
          </div>
          {items.map(item => (
            <button
              key={item.id}
              type="button"
              onClick={() => onPickPlugin(item)}
              className="flex w-full flex-col items-start gap-0 rounded px-2 py-1 text-left transition-colors hover:bg-[var(--bg-hover)]"
            >
              <span className="flex w-full items-center gap-1.5">
                <span className="min-w-0 flex-1 truncate text-[12.5px] text-[var(--text-primary)]">
                  <Highlight text={item.label} tokens={tokens} />
                </span>
                {item.status && (
                  <span
                    aria-label={item.status === 'on' ? '已启用' : '已禁用'}
                    className={`size-1.5 shrink-0 rounded-full ${item.status === 'on' ? 'bg-[var(--success)]' : 'bg-[var(--text-disabled)]'}`}
                  />
                )}
              </span>
              {item.desc && (
                <span className="w-full truncate text-[10.5px] text-[var(--text-muted)]">
                  <Highlight text={item.desc} tokens={tokens} />
                </span>
              )}
            </button>
          ))}
        </div>
      ))}
    </div>
  )
}
