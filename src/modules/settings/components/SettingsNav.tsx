import { useMemo } from 'react'
import { Info } from 'lucide-react'
import {
  SECTIONS, searchSettings,
  type SettingItem, type SettingsPageId, type SettingsPluginNavGroup,
} from '../sections'
import type { PluginSearchItem } from '../plugins/registry'
import { SettingsSearch, SettingsSearchResults, matchPluginItems } from './SettingsSearch'

/**
 * 设置左栏（v3.67.0）。
 *
 * 结构：搜索框固定顶部 → 可滚动的分类 / 搜索结果 → 版本号固定底部。
 * 左栏宽 232px、与内容区各自独立滚动（铁律 11：根节点不滚，滚动落在这一列上）。
 *
 * 应用设置 9 项来自 `SECTIONS`；插件分组由 C 的 `usePluginNavGroups()` 注入，
 * 本组件只认冻结结构（label / items / status），不反向依赖插件实现。
 */
interface Props {
  page: SettingsPageId
  query: string
  onQueryChange: (q: string) => void
  onNavigate: (page: SettingsPageId) => void
  onPickItem: (item: SettingItem) => void
  onPickPluginItem: (item: PluginSearchItem) => void
  pluginGroups: SettingsPluginNavGroup[]
  pluginItems: PluginSearchItem[]
  appVersion: string
  className?: string
}

export function SettingsNav({
  page, query, onQueryChange, onNavigate, onPickItem, onPickPluginItem, pluginGroups, pluginItems, appVersion, className = '',
}: Props) {
  const searching = query.trim().length > 0
  const hits = useMemo(() => searchSettings(query), [query])
  const pluginHits = useMemo(
    () => (searching ? matchPluginItems(query, pluginItems) : []),
    [searching, query, pluginItems],
  )
  const resultCount = hits.length + pluginHits.length

  return (
    <aside className={`relative z-[1] flex w-[232px] shrink-0 flex-col border-r border-[var(--border-color)] bg-[var(--bg-secondary)] ${className}`}>
      <div className="shrink-0 px-3 pb-2 pt-3">
        <SettingsSearch
          query={query}
          onQueryChange={onQueryChange}
          resultCount={searching ? resultCount : undefined}
        />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {searching ? (
          <SettingsSearchResults
            query={query}
            hits={hits}
            pluginItems={pluginItems}
            onPickItem={onPickItem}
            onPickPlugin={onPickPluginItem}
          />
        ) : (
          <nav aria-label="设置分类">
            <div className="px-2 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              应用设置
            </div>
            {SECTIONS.map(s => {
              const active = page === s.id
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onNavigate(s.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-[12.5px] transition-colors ${
                    active
                      ? 'bg-[var(--bg-selected)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className={active ? 'shrink-0 text-[var(--accent)]' : 'shrink-0 text-[var(--text-muted)]'}>
                    {s.icon}
                  </span>
                  <span className="truncate">{s.label}</span>
                </button>
              )
            })}

            {pluginGroups.map(group => (
              <div key={group.label} className="mt-4">
                <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  {group.label}
                </div>
                {group.items.map(item => {
                  const active = page === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onNavigate(item.id as SettingsPageId)}
                      aria-current={active ? 'page' : undefined}
                      className={`flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-[12.5px] transition-colors ${
                        active
                          ? 'bg-[var(--bg-selected)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span className={active ? 'shrink-0 text-[var(--accent)]' : 'shrink-0 text-[var(--text-muted)]'}>
                        {item.icon ?? <span className="inline-block size-1.5 rounded-full bg-current opacity-60" />}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      {item.badge && (
                        <span className="shrink-0 rounded-full bg-[var(--bg-hover)] px-1.5 text-[9.5px] tabular-nums text-[var(--text-muted)]">
                          {item.badge}
                        </span>
                      )}
                      {item.status && (
                        <span
                          aria-label={item.status === 'on' ? '已启用' : '已禁用'}
                          className={`size-1.5 shrink-0 rounded-full ${item.status === 'on' ? 'bg-[var(--success)]' : 'bg-[var(--text-disabled)]'}`}
                        />
                      )}
                    </button>
                  )
                })}
              </div>
            ))}
          </nav>
        )}
      </div>

      <div className="shrink-0 border-t border-[var(--border-color)] px-4 py-2.5">
        <span className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
          <Info size={13} />
          Phrontis v{appVersion || '…'}
        </span>
      </div>
    </aside>
  )
}
