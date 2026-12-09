import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  AlertTriangle, CheckCircle2, Download, FolderOpen, Loader2, RefreshCw, Search, ShieldAlert, X,
} from 'lucide-react'
import { PluginIconImg } from '../../../components/shared/PluginIconImg'
import { LevelBadge } from '../../../components/shared/LevelBadge'
import { usePluginCenter } from './usePluginCenter'
import { openPluginSettings } from './pluginNav'
import {
  CAPABILITY_DESCS, CAPABILITY_LABELS, CONTRIBUTION_LABELS, DATA_TARGETS, LEVEL_META,
} from './pluginMeta'
import type { PluginRegistryEntry, PluginRiskLevel } from '../../../types'

const RISK_LEVELS: PluginRiskLevel[] = ['S', 'A', 'B', 'C']

/**
 * 插件市场（v3.67.0 迁入设置窗口）。
 *
 * 搜索 / 分类 / 风险等级筛选 → 插件卡片 → 安装、更新、已安装 / 已禁用状态。
 * 安装授权沿用既有分级流程：S 级直装；A 级确认数据写入；B / C 级逐能力勾选。
 */
export function PluginMarketPage() {
  const center = usePluginCenter()
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [risk, setRisk] = useState<PluginRiskLevel | ''>('')

  useEffect(() => { void center.refreshMarket() }, [center.refreshMarket])

  const categories = useMemo(
    () => Array.from(new Set(center.market.map(p => p.category || '其他'))),
    [center.market],
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return center.market.filter(p => {
      if (category && (p.category || '其他') !== category) return false
      if (risk && (p.riskLevel || 'S') !== risk) return false
      if (!q) return true
      return p.name.toLowerCase().includes(q)
        || (p.description || '').toLowerCase().includes(q)
        || p.id.includes(q)
    })
  }, [center.market, category, risk, search])

  return (
    <div className="space-y-[18px]">
      <div className="flex flex-wrap items-center gap-2">
        <div className="kb-field flex h-[32px] min-w-[180px] flex-1 items-center gap-1.5 rounded-lg px-2.5">
          <Search size={13} className="shrink-0 text-[var(--text-muted)]" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            onKeyDown={e => {
              if (e.key !== 'Escape') return
              if (search) {
                e.preventDefault()
                e.stopPropagation()
                setSearch('')
              }
            }}
            placeholder="搜索插件"
            className="kb-field-control min-w-0 flex-1 text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-disabled)]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              data-tip="清除"
              aria-label="清除"
              className="shrink-0 rounded p-0.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <X size={12} />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => { void center.refreshMarket(true) }}
          disabled={center.marketLoading}
          data-tip="刷新市场"
          aria-label="刷新市场"
          className="grid h-[32px] w-[32px] shrink-0 place-items-center rounded-lg border border-[var(--border-color)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)]"
        >
          <RefreshCw size={12} className={center.marketLoading ? 'animate-spin' : ''} />
        </button>
        <button
          type="button"
          onClick={() => { void center.installFromFile() }}
          disabled={center.busy}
          className="flex h-[32px] shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border-color)] px-2.5 text-[12px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-40"
        >
          <FolderOpen size={13} /> 从本地 ZIP 安装
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <FilterChip active={category === ''} onClick={() => setCategory('')}>全部分类</FilterChip>
        {categories.map(c => (
          <FilterChip key={c} active={category === c} onClick={() => setCategory(category === c ? '' : c)}>{c}</FilterChip>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <FilterChip active={risk === ''} onClick={() => setRisk('')}>全部等级</FilterChip>
        {RISK_LEVELS.map(level => (
          <FilterChip key={level} active={risk === level} onClick={() => setRisk(risk === level ? '' : level)}>
            {level} · {LEVEL_META[level].label}
          </FilterChip>
        ))}
      </div>

      {center.marketLoading && center.market.length === 0 ? (
        <div className="flex items-center justify-center gap-2 py-12 text-[12px] text-[var(--text-muted)]">
          <Loader2 size={14} className="animate-spin" />正在获取…
        </div>
      ) : center.marketError ? (
        <div className="flex flex-col items-center gap-2 py-12 text-center text-[12px] leading-relaxed text-[var(--text-muted)]">
          <AlertTriangle size={16} className="text-[var(--warning)]" />
          {center.marketError}
          <button type="button" onClick={() => { void center.refreshMarket(true) }} className="text-[var(--accent)] hover:underline">重试</button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-12 text-center text-[12px] text-[var(--text-muted)]">
          {search || category || risk ? '没有找到匹配的插件' : '插件仓库还没有上架任何插件'}
        </div>
      ) : (
        <div className="grid gap-3 min-[600px]:grid-cols-2">
          {filtered.map(entry => (
            <MarketCard key={entry.id} entry={entry} center={center} />
          ))}
        </div>
      )}

      <p className="px-1 text-[11px] leading-relaxed text-[var(--text-muted)]">
        插件来自 Lousync/Phrontis-plugins。卸载插件不会删除已导入的知识库内容。
      </p>

      {center.consent && <ConsentDialog center={center} />}
    </div>
  )
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-2.5 py-0.5 text-[10.5px] transition-colors ${
        active
          ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
          : 'border-[var(--border-color)] text-[var(--text-muted)] hover:bg-[var(--bg-hover)]'
      }`}
    >
      {children}
    </button>
  )
}

function MarketCard({ entry, center }: { entry: PluginRegistryEntry; center: ReturnType<typeof usePluginCenter> }) {
  const installed = center.installedMap.get(entry.id)
  const updatable = Boolean(installed && installed.version !== entry.version)
  const installing = center.installingId === entry.id
  const level = entry.riskLevel || 'S'

  return (
    <article className="flex flex-col gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-4">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)]/10">
          <PluginIconImg src={entry.iconUrl} size={24} className="text-[var(--accent)]" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-[13.5px] font-medium text-[var(--text-primary)]">{entry.name}</span>
            <span className="shrink-0 font-mono text-[10px] text-[var(--text-disabled)]">v{entry.version}</span>
            <LevelBadge level={level} />
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
            {entry.author && <span className="truncate">{entry.author}</span>}
            {entry.category && <span className="shrink-0 rounded bg-[var(--accent)]/10 px-1.5 py-px text-[10px] text-[var(--accent)]">{entry.category}</span>}
            {entry.engineVersion && (
              <span className="shrink-0 rounded border border-[var(--warning)]/30 bg-[var(--warning)]/10 px-1 py-px text-[10px] text-[var(--warning)]">
                需 {entry.engineVersion.replace(/^>=/, '≥')}
              </span>
            )}
          </div>
        </div>
      </div>

      {entry.description && (
        <p className="line-clamp-3 text-[12px] leading-relaxed text-[var(--text-secondary)]">{entry.description}</p>
      )}

      <div className="mt-auto flex items-center justify-between gap-2 pt-0.5">
        <span className="truncate text-[10.5px] text-[var(--text-disabled)]">
          {entry.size ? `${(entry.size / 1024).toFixed(1)} KB` : ''}
          {entry.updatedAt ? `${entry.size ? ' · ' : ''}${entry.updatedAt}` : ''}
        </span>
        {installing ? (
          <span className="flex shrink-0 items-center gap-1.5 text-[12px] text-[var(--accent)]">
            <Loader2 size={13} className="animate-spin" /> 安装中
          </span>
        ) : updatable ? (
          <button
            type="button"
            onClick={() => center.requestInstall(entry)}
            disabled={center.busy}
            className="flex shrink-0 items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-1.5 text-[11.5px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <Download size={12} /> 更新
          </button>
        ) : installed ? (
          installed.enabled && !installed.broken ? (
            <span className="flex shrink-0 items-center gap-1 text-[11.5px] text-[var(--success)]">
              <CheckCircle2 size={13} /> 已安装
            </span>
          ) : (
            <button
              type="button"
              onClick={() => openPluginSettings(entry.id)}
              className="flex shrink-0 items-center gap-1 rounded-md border border-[var(--border-color)] px-2.5 py-1 text-[11.5px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)]"
            >
              已禁用
            </button>
          )
        ) : (
          <button
            type="button"
            onClick={() => center.requestInstall(entry)}
            disabled={center.busy}
            className="flex shrink-0 items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-1.5 text-[11.5px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <Download size={12} /> 安装
          </button>
        )}
      </div>
    </article>
  )
}

function ConsentDialog({ center }: { center: ReturnType<typeof usePluginCenter> }) {
  const consent = center.consent
  if (!consent) return null
  const { entry, level, isUpdate, newContributions, newCapabilities, granted } = consent
  const dataTargets = (entry.contributions || []).filter(k => DATA_TARGETS[k])

  const toggleCap = (cap: string, on: boolean) => {
    center.setConsentGranted(on ? [...granted, cap] : granted.filter(c => c !== cap))
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 kb-overlay"
      onMouseDown={e => { if (e.target === e.currentTarget) center.cancelConsent() }}
    >
      <div className="w-[440px] overflow-hidden rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] shadow-xl">
        <div className="border-b border-[var(--border-color)] px-5 py-4">
          <div className="mb-1 flex items-center gap-2">
            <ShieldAlert size={15} className="text-[var(--warning)]" />
            <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
              {isUpdate ? '更新插件' : '安装插件'}
            </h3>
          </div>
          <p className="flex flex-wrap items-center gap-1 text-[12px] text-[var(--text-muted)]">
            「{entry.name}」v{entry.version} · 安全等级 <LevelBadge level={level} />
          </p>
        </div>

        <div className="space-y-3 px-5 py-4 text-[12px] leading-relaxed text-[var(--text-secondary)]">
          {level === 'A' && (
            <>
              {(entry.contributions || []).includes('knowledgePages') && (
                <p className="rounded-md border border-[var(--warning)]/40 bg-[var(--warning)]/10 p-2.5 text-[var(--text-primary)]">
                  将在知识库<strong>新建学习空间</strong>
                  {center.consentPackInfo?.spaceName ? <>《{center.consentPackInfo.spaceName}》</> : null}
                  {center.consentPackInfo ? <>（含 {center.consentPackInfo.notebookCount ?? 1} 笔记本 · {center.consentPackInfo.totalPages ?? '?'} 页）</> : null}
                  ，卸载后内容保留。
                </p>
              )}
              {dataTargets.length > 0 && (
                <>
                  <p>该插件的数据导入功能将写入以下模块：</p>
                  <ul className="space-y-1">
                    {dataTargets.map(k => (
                      <li key={k} className="flex items-center gap-2">
                        <AlertTriangle size={12} className="shrink-0 text-[var(--warning)]" />
                        {DATA_TARGETS[k]}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {isUpdate && newContributions.length > 0 && (
                <p className="text-[var(--warning)]">
                  本次更新新增了写入能力（{newContributions.map(k => CONTRIBUTION_LABELS[k] || k).join('、')}），需重新确认。
                </p>
              )}
            </>
          )}

          {(level === 'B' || level === 'C') && (
            <>
              <p>允许该插件使用以下能力：</p>
              <div className="space-y-2">
                {(entry.capabilities || []).map(c => (
                  <label key={c} className="flex cursor-pointer items-start gap-2.5 rounded-md border border-[var(--border-color)] p-2.5 hover:bg-[var(--bg-hover)]">
                    <input
                      type="checkbox"
                      checked={granted.includes(c)}
                      onChange={e => toggleCap(c, e.target.checked)}
                      className="mt-0.5 accent-[var(--accent)]"
                    />
                    <span>
                      <span className="block text-[12px] font-medium text-[var(--text-primary)]">{CAPABILITY_LABELS[c] || c}</span>
                      <span className="block text-[11px] text-[var(--text-muted)]">{CAPABILITY_DESCS[c] || ''}</span>
                    </span>
                  </label>
                ))}
              </div>
              {isUpdate && newCapabilities.length > 0 && (
                <p className="text-[11px] text-[var(--warning)]">
                  新增能力：{newCapabilities.map(c => CAPABILITY_LABELS[c] || c).join('、')}，需重新授权。
                </p>
              )}
            </>
          )}

          {level === 'A' && <p className="text-[11px] text-[var(--text-muted)]">卸载插件不会删除已导入的知识库内容。</p>}
        </div>

        <div className="flex justify-end gap-2 border-t border-[var(--border-color)] px-5 py-3">
          <button
            type="button"
            onClick={center.cancelConsent}
            className="rounded-md border border-[var(--border-color)] px-3.5 py-2 text-[12px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)]"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => { void center.confirmConsent() }}
            disabled={center.busy}
            className="rounded-md bg-[var(--accent)] px-4 py-2 text-[12px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {center.busy ? <Loader2 size={12} className="animate-spin" /> : isUpdate ? '确认更新' : '确认安装'}
          </button>
        </div>
      </div>
    </div>
  )
}
