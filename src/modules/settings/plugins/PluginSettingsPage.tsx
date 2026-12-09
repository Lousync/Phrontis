import { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, Loader2, ScrollText, Trash2 } from 'lucide-react'
import { SettingGroup } from '../components/SettingGroup'
import { SettingRow } from '../components/SettingRow'
import { SettingSwitch } from '../../../components/shared/SettingSwitch'
import { HelpHint } from '../../../components/shared/HelpHint'
import { PluginIconImg } from '../../../components/shared/PluginIconImg'
import { LevelBadge } from '../../../components/shared/LevelBadge'
import { PluginSettingsForm } from '../../plugins/PluginSettingsForm'
import { showToast } from '../../../lib/toast'
import {
  bookmarkGetAll, createBookmarkCategory, createBookmarkItem, createHabit,
  knowledgePackGetState, knowledgePackImport, onKnowledgePackProgress,
  pluginAuditClear, pluginAuditWrite, pluginGetContribution,
} from '../../../lib/ipc'
import { loadPluginAudit, usePluginCenter } from './usePluginCenter'
import { navigateToPluginPage } from './pluginNav'
import {
  AUDIT_ACTION_LABELS, CAPABILITY_DESCS, CAPABILITY_LABELS, CONTRIBUTION_HINTS,
  CONTRIBUTION_LABELS,
} from './pluginMeta'
import type { PluginAuditEntry, PluginSettingItem, PluginSummary } from '../../../types'

interface PackState {
  state: string
  chapters?: number
  totalPages?: number
  newPages?: number
  changedPages?: number
  lastImportedAt?: string
}

interface PackConflict {
  title: string
  reason: string
  externalId: string
}

/**
 * 单个插件的设置页（v3.67.0）。
 *
 * 头部（图标 / 名称 / 版本 / 作者 / 等级 / 启停 / 卸载）+ 声明式设置 +
 * 能力与授权 + 提供的内容（含知识包导入）+ 最近活动。
 * 无设置声明时只留一句「该插件没有声明设置」。
 */
export function PluginSettingsPage({ pluginId }: { pluginId: string }) {
  const center = usePluginCenter()
  const plugin = center.installed.find(p => p.id === pluginId)
  const [schema, setSchema] = useState<PluginSettingItem[] | null>(null)
  const [confirmUninstall, setConfirmUninstall] = useState(false)
  const [auditRows, setAuditRows] = useState<PluginAuditEntry[]>([])
  const [importedKeys, setImportedKeys] = useState<Set<string>>(new Set())

  const [packState, setPackState] = useState<PackState | null>(null)
  const [packNotebook, setPackNotebook] = useState('')
  const [packBusy, setPackBusy] = useState(false)
  const [packProgress, setPackProgress] = useState<{ current: number; total: number; title: string } | null>(null)
  const [packConfirm, setPackConfirm] = useState<{ overwrite: boolean } | null>(null)
  const [packConflicts, setPackConflicts] = useState<PackConflict[] | null>(null)
  const [packForceSel, setPackForceSel] = useState<Set<string>>(new Set())

  const enabled = Boolean(plugin?.enabled && !plugin?.broken)

  useEffect(() => { setSchema(null) }, [pluginId])

  useEffect(() => {
    if (!plugin) return
    let alive = true
    loadPluginAudit(plugin.id).then(rows => { if (alive) setAuditRows(rows) })
    return () => { alive = false }
  }, [plugin?.id])

  useEffect(() => {
    if (!plugin || !plugin.contributions.includes('knowledgePages') || plugin.broken) {
      setPackState(null)
      setPackNotebook('')
      return
    }
    let alive = true
    void knowledgePackGetState(plugin.id)
      .then(r => {
        if (!alive) return
        setPackState(r.ok
          ? { state: r.state ?? 'not-imported', chapters: r.chapters, totalPages: r.totalPages, newPages: r.newPages, changedPages: r.changedPages, lastImportedAt: r.lastImportedAt }
          : null)
      })
      .catch(() => { if (alive) setPackState(null) })
    void pluginGetContribution(plugin.id, 'knowledgePages')
      .then(r => {
        if (!alive) return
        const notebook = (r.data as { notebook?: unknown } | undefined)?.notebook
        setPackNotebook(typeof notebook === 'string' ? notebook : '')
      })
      .catch(() => { if (alive) setPackNotebook('') })
    return () => { alive = false }
  }, [plugin?.id, plugin?.enabled, plugin?.contributions.join('|'), plugin?.broken])

  useEffect(() => {
    if (!plugin) return
    return onKnowledgePackProgress(p => {
      if (p.pluginId !== plugin.id) return
      setPackProgress({ current: p.current, total: p.total, title: p.title })
    })
  }, [plugin?.id])

  if (!plugin) {
    return (
      <div className="space-y-[18px]">
        <SettingGroup title="插件设置">
          <div className="px-[18px] py-8 text-center text-[12px] text-[var(--text-muted)]">
            {center.loading ? '正在读取插件…' : center.error ? (
              <>
                {center.error}
                <button type="button" onClick={() => { void center.refreshInstalled() }} className="ml-2 text-[var(--accent)] hover:underline">重试</button>
              </>
            ) : (
              <>
                插件未安装或已被移除
                <button type="button" onClick={() => navigateToPluginPage('market')} className="ml-2 text-[var(--accent)] hover:underline">去插件市场</button>
              </>
            )}
          </div>
        </SettingGroup>
      </div>
    )
  }

  const refreshPackState = () => {
    void knowledgePackGetState(plugin.id)
      .then(r => setPackState(r.ok
        ? { state: r.state ?? 'not-imported', chapters: r.chapters, totalPages: r.totalPages, newPages: r.newPages, changedPages: r.changedPages, lastImportedAt: r.lastImportedAt }
        : null))
      .catch(() => setPackState(null))
  }

  const doUninstall = async () => {
    if (!confirmUninstall) {
      setConfirmUninstall(true)
      window.setTimeout(() => setConfirmUninstall(false), 3000)
      return
    }
    setConfirmUninstall(false)
    const ok = await center.uninstall(plugin.id)
    if (ok) navigateToPluginPage(plugin.builtin ? 'core-plugins' : 'third-party')
  }

  const toggleCapability = (capability: string) => {
    const granted = plugin.grantedCapabilities.includes(capability)
    const next = granted
      ? plugin.grantedCapabilities.filter(c => c !== capability)
      : [...plugin.grantedCapabilities, capability]
    void center.setGranted(plugin.id, next)
  }

  const markImported = (key: string) => setImportedKeys(prev => new Set(prev).add(`${plugin.id}:${key}`))

  const importHabitPresets = async () => {
    const r = await pluginGetContribution(plugin.id, 'habitPresets')
    if (!r.ok || !Array.isArray(r.data)) {
      showToast({ type: 'error', message: r.message || '读取预设失败' })
      return
    }
    let ok = 0
    for (const raw of r.data as Record<string, unknown>[]) {
      if (typeof raw?.name !== 'string' || !raw.name.trim()) continue
      try {
        await createHabit({
          name: raw.name.trim(),
          color: typeof raw.color === 'string' ? raw.color : undefined,
          ruleType: raw.ruleType === 'weekdays' || raw.ruleType === 'flexible' ? raw.ruleType : 'daily',
          ruleDays: Array.isArray(raw.ruleDays) ? (raw.ruleDays as number[]) : undefined,
          weeklyTarget: typeof raw.weeklyTarget === 'number' ? raw.weeklyTarget : undefined,
        })
        ok++
      } catch { /* 单条失败继续 */ }
    }
    void pluginAuditWrite(plugin.id, 'import', { type: 'habitPresets', count: ok })
    if (ok > 0) {
      showToast({ type: 'success', message: `已导入 ${ok} 个习惯` })
      markImported('habitPresets')
    } else {
      showToast({ type: 'error', message: '没有可导入的预设' })
    }
  }

  const importBookmarkPresets = async () => {
    const r = await pluginGetContribution(plugin.id, 'bookmarkPresets')
    if (!r.ok || !Array.isArray(r.data)) {
      showToast({ type: 'error', message: r.message || '读取网址包失败' })
      return
    }
    let existing = new Set<string>()
    try {
      const all = await bookmarkGetAll()
      existing = new Set((all?.bookmarks || []).map((b: { url: string }) => b.url.toLowerCase()))
    } catch { /* 不去重也能继续 */ }
    let catOk = 0
    let bmOk = 0
    let skipped = 0
    for (const group of r.data as Record<string, unknown>[]) {
      const catName = typeof group?.name === 'string' && group.name.trim() ? group.name.trim() : '插件导入'
      const color = typeof group?.color === 'string' ? group.color : undefined
      if (!Array.isArray(group?.bookmarks) || group.bookmarks.length === 0) continue
      try {
        const cat = await createBookmarkCategory({ name: catName, color })
        catOk++
        for (const b of group.bookmarks as Record<string, unknown>[]) {
          if (typeof b?.title !== 'string' || typeof b?.url !== 'string' || !b.title.trim() || !b.url.trim()) { skipped++; continue }
          const normalized = b.url.trim()
          if (existing.has(normalized.toLowerCase())) { skipped++; continue }
          try {
            await createBookmarkItem({ title: b.title.trim(), url: normalized, description: typeof b.description === 'string' ? b.description : undefined, categoryId: cat.id })
            existing.add(normalized.toLowerCase())
            bmOk++
          } catch { skipped++ }
        }
      } catch { /* 单组失败继续 */ }
    }
    void pluginAuditWrite(plugin.id, 'import', { type: 'bookmarkPresets', categories: catOk, bookmarks: bmOk, skipped })
    if (bmOk > 0) {
      showToast({ type: 'success', message: `已导入 ${catOk} 个分类、${bmOk} 个书签${skipped > 0 ? `，跳过重复 ${skipped} 个` : ''}` })
      markImported('bookmarkPresets')
    } else {
      showToast({ type: 'error', message: '没有可导入的书签' })
    }
  }

  const doImportPack = async (overwrite: boolean, forceIds?: string[]) => {
    setPackBusy(true)
    setPackConfirm(null)
    setPackConflicts(null)
    setPackForceSel(new Set())
    setPackProgress({ current: 0, total: packState?.totalPages || 0, title: '' })
    try {
      const r = await knowledgePackImport(plugin.id, overwrite, forceIds)
      if (!r.ok) {
        showToast({ type: 'error', message: r.message || '导入失败' })
        return
      }
      const conflictNote = (forceIds?.length || 0) > 0 ? `，已覆盖所选 ${forceIds!.length} 页` : ''
      showToast({ type: 'success', message: `导入完成：新建 ${r.created || 0} 页，更新 ${r.updated || 0} 页${r.skipped ? `，跳过 ${r.skipped}` : ''}${conflictNote}` })
      if (r.conflicts && r.conflicts.length > 0) {
        setPackConflicts(r.conflicts)
        setPackForceSel(new Set(r.conflicts.map(c => c.externalId)))
      }
      window.dispatchEvent(new CustomEvent('data-imported', { detail: { module: 'knowledge' } }))
      refreshPackState()
      loadPluginAudit(plugin.id).then(setAuditRows).catch(() => null)
    } finally {
      setPackBusy(false)
      setPackProgress(null)
    }
  }

  const overwriteSelected = async () => {
    if (packForceSel.size === 0) { setPackConflicts(null); return }
    await doImportPack(false, [...packForceSel])
  }

  const packStatusText = () => {
    const state = packState?.state
    if (packBusy && packProgress) {
      return `正在导入 ${packProgress.current}/${packProgress.total}${packProgress.title ? `：${packProgress.title}` : ''}`
    }
    if (!enabled) return '插件已禁用'
    if (state === 'not-imported') return '未导入，导入后成为知识库中的完整笔记本'
    if (state === 'update-available') return `有可用更新（新增 ${packState?.newPages || 0} 页，变化 ${packState?.changedPages || 0} 页）`
    if (state === 'imported') return `已导入${packState?.lastImportedAt ? ` · ${packState.lastImportedAt}` : ''}`
    if (state === 'disabled') return '插件已禁用'
    return CONTRIBUTION_HINTS.knowledgePages
  }

  const packActionText = () => {
    if (!enabled) return '已禁用'
    if (packState?.state === 'disabled') return '已禁用'
    if (packState?.state === 'not-imported') return '导入到知识库'
    if (packState?.state === 'update-available') return '检查更新'
    return '重新导入'
  }

  const contentKeys = plugin.contributions.filter(key => key !== 'settings')

  return (
    <div className="space-y-[18px]">
      <PluginHeader
        plugin={plugin}
        busy={center.busy}
        confirmUninstall={confirmUninstall}
        onToggle={() => { void center.setEnabled(plugin.id, !plugin.enabled) }}
        onUninstall={() => { void doUninstall() }}
      />

      <SettingGroup title="设置">
        {plugin.broken ? (
          <div className="px-[18px] py-4 text-[12px] text-[var(--text-muted)]">插件数据损坏，无法读取设置</div>
        ) : (
          <>
            <PluginSettingsForm pluginId={plugin.id} onSchemaChange={setSchema} />
            {schema && schema.length === 0 && (
              <div className="px-[18px] py-5 text-[12px] text-[var(--text-muted)]">该插件没有声明设置</div>
            )}
          </>
        )}
      </SettingGroup>

      {(plugin.type === 'ui' || plugin.type === 'code') && !plugin.broken && (
        <SettingGroup title="能力与授权">
          {plugin.capabilities.length === 0 ? (
            <div className="px-[18px] py-4 text-[12px] text-[var(--text-muted)]">该插件未申请任何能力</div>
          ) : (
            plugin.capabilities.map(c => {
              const granted = plugin.grantedCapabilities.includes(c)
              return (
                <SettingRow
                  key={c}
                  label={(
                    <span className="flex min-w-0 items-center gap-1.5">
                      <CheckCircle2
                        size={13}
                        className={granted ? 'shrink-0 text-[var(--success)]' : 'shrink-0 text-[var(--text-disabled)]'}
                      />
                      <span className="truncate">{CAPABILITY_LABELS[c] || c}</span>
                      <HelpHint text={CAPABILITY_DESCS[c] || ''} />
                    </span>
                  )}
                  control={(
                    <button
                      type="button"
                      onClick={() => toggleCapability(c)}
                      disabled={center.busy}
                      className={`rounded-md px-2.5 py-1 text-[11.5px] transition-colors disabled:opacity-40 ${
                        granted
                          ? 'border border-[var(--border-color)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                          : 'bg-[var(--accent)] text-white hover:opacity-90'
                      }`}
                    >
                      {granted ? '撤销' : '授权'}
                    </button>
                  )}
                />
              )
            })
          )}
        </SettingGroup>
      )}

      <SettingGroup title="提供的内容">
        {plugin.broken ? (
          <div className="px-[18px] py-4 text-[12px] text-[var(--text-muted)]">无法读取</div>
        ) : contentKeys.length === 0 ? (
          <div className="px-[18px] py-4 text-[12px] text-[var(--text-muted)]">无</div>
        ) : (
          contentKeys.map(key => {
            if (key === 'knowledgePages') {
              return (
                <div key={key} className="border-t border-[var(--border-color)] px-[18px] py-[13px] first:border-t-0">
                  <div className="flex items-center gap-3">
                    <CheckCircle2 size={14} className="shrink-0 text-[var(--accent)]" />
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] text-[var(--text-primary)]">
                        知识内容{packState ? ` · ${packState.chapters || 0} 章 · ${packState.totalPages || 0} 页` : ''}
                      </div>
                      <div className="mt-0.5 text-[11.5px] leading-relaxed text-[var(--text-muted)]">{packStatusText()}</div>
                    </div>
                    {packBusy ? (
                      <Loader2 size={14} className="shrink-0 animate-spin text-[var(--accent)]" />
                    ) : (
                      <span className="flex shrink-0 items-center gap-1.5">
                        {packState?.state !== 'not-imported' && packState?.state !== 'disabled' && (
                          <button
                            type="button"
                            onClick={() => window.dispatchEvent(new CustomEvent('knowledge:open'))}
                            className="rounded-md border border-[var(--border-color)] px-2.5 py-1.5 text-[11px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)]"
                          >
                            去知识库查看
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setPackConfirm({ overwrite: false })}
                          disabled={!enabled}
                          className="rounded-md bg-[var(--accent)] px-3 py-1.5 text-[11px] font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          {packActionText()}
                        </button>
                      </span>
                    )}
                  </div>
                  {packBusy && packProgress && packProgress.total > 0 && (
                    <div className="mt-2 h-1.5 overflow-hidden rounded bg-[var(--bg-tertiary)]">
                      <div className="h-full bg-[var(--accent)]" style={{ width: `${Math.round((packProgress.current / packProgress.total) * 100)}%` }} />
                    </div>
                  )}
                </div>
              )
            }

            const imported = importedKeys.has(`${plugin.id}:${key}`)
            const importable = key === 'habitPresets' || key === 'bookmarkPresets'
            return (
              <SettingRow
                key={key}
                label={(
                  <span className="flex min-w-0 items-center gap-1.5">
                    <CheckCircle2 size={13} className="shrink-0 text-[var(--accent)]" />
                    <span className="truncate">{CONTRIBUTION_LABELS[key] || key}</span>
                  </span>
                )}
                description={CONTRIBUTION_HINTS[key] || ''}
                control={importable ? (
                  <button
                    type="button"
                    onClick={() => { void (key === 'habitPresets' ? importHabitPresets() : importBookmarkPresets()) }}
                    disabled={!enabled || imported}
                    className="rounded-md border border-[var(--border-color)] px-3 py-1.5 text-[11px] text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
                  >
                    {imported ? '已导入' : '导入'}
                  </button>
                ) : null}
              />
            )
          })
        )}
      </SettingGroup>

      <SettingGroup title="最近活动">
        {auditRows.length === 0 ? (
          <div className="px-[18px] py-4 text-[12px] text-[var(--text-muted)]">暂无记录</div>
        ) : (
          <>
            {auditRows.map(row => (
              <div key={row.id} className="flex items-center gap-2 border-t border-[var(--border-color)] px-[18px] py-1.5 text-[11px] text-[var(--text-muted)] first:border-t-0">
                <ScrollText size={11} className="shrink-0" />
                <span className="shrink-0 font-mono">{row.createdAt}</span>
                <span className={`shrink-0 ${row.action === 'deny' ? 'text-[var(--warning)]' : ''}`}>{AUDIT_ACTION_LABELS[row.action] || row.action}</span>
                <span className="truncate">{(() => { try { const d = JSON.parse(row.detail); return Object.keys(d).length ? JSON.stringify(d) : '' } catch { return '' } })()}</span>
              </div>
            ))}
            <div className="border-t border-[var(--border-color)] px-[18px] py-2">
              <button
                type="button"
                onClick={() => { void pluginAuditClear(plugin.id); setAuditRows([]) }}
                className="flex items-center gap-1.5 rounded-md border border-[var(--border-color)] px-2.5 py-1 text-[11px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)]"
              >
                <Trash2 size={11} /> 清空活动记录
              </button>
            </div>
          </>
        )}
      </SettingGroup>

      {packConfirm && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 kb-overlay"
          onMouseDown={e => { if (e.target === e.currentTarget) setPackConfirm(null) }}
        >
          <div className="w-[440px] overflow-hidden rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)] shadow-xl">
            <div className="border-b border-[var(--border-color)] px-5 py-4">
              <div className="mb-1 flex items-center gap-2">
                <AlertTriangle size={15} className="text-[var(--warning)]" />
                <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">
                  {packState?.state === 'not-imported' ? '导入到知识库' : packState?.state === 'update-available' ? '插件内容更新' : '重新导入'}
                </h3>
              </div>
              <p className="text-[12px] text-[var(--text-muted)]">
                来源：{plugin.id} v{plugin.version} · 安全等级 <LevelBadge level={plugin.riskLevel} />
              </p>
            </div>
            <div className="space-y-2 px-5 py-4 text-[12px] leading-relaxed text-[var(--text-secondary)]">
              <p>
                将在知识库中创建空间《<span className="font-medium text-[var(--text-primary)]">{packNotebook || plugin.name}</span>》
                （含 {packState?.chapters || 0} 章 · {packState?.totalPages || 0} 页），并可随插件更新维护这些页面。
              </p>
              {packState?.state === 'update-available' && (
                <>
                  <p>检测到内容变化：新增 {packState.newPages || 0} 页，内容变化 {packState.changedPages || 0} 页。</p>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={packConfirm.overwrite}
                      onChange={e => setPackConfirm({ overwrite: e.target.checked })}
                      className="accent-[var(--accent)]"
                    />
                    强制覆盖我本地已修改的页面（默认跳过）
                  </label>
                </>
              )}
              <p className="text-[11px] text-[var(--text-muted)]">卸载插件不会删除已导入的知识库内容。</p>
            </div>
            <div className="flex justify-end gap-2 border-t border-[var(--border-color)] px-5 py-3">
              <button type="button" onClick={() => setPackConfirm(null)} className="rounded-md border border-[var(--border-color)] px-3.5 py-2 text-[12px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)]">取消</button>
              <button
                type="button"
                onClick={() => { void doImportPack(packConfirm.overwrite) }}
                disabled={packBusy}
                className="rounded-md bg-[var(--accent)] px-4 py-2 text-[12px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {packBusy ? <Loader2 size={12} className="animate-spin" /> : '确认导入'}
              </button>
            </div>
          </div>
        </div>
      )}

      {packConflicts && !packBusy && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-6" onClick={() => setPackConflicts(null)}>
          <div
            className="flex max-h-[80vh] w-[520px] max-w-full flex-col rounded-xl border border-[var(--border-color)] bg-[var(--bg-primary)] shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="border-b border-[var(--border-color)] px-5 pb-3 pt-4">
              <div className="flex items-center gap-2">
                <AlertTriangle size={15} className="shrink-0 text-[var(--warning)]" />
                <h3 className="text-[14px] font-semibold text-[var(--text-primary)]">{packConflicts.length} 个页面已跳过</h3>
              </div>
              <p className="mt-1 text-[11.5px] leading-relaxed text-[var(--text-muted)]">
                这些页面在知识库中被你修改过或读取失败，导入时默认跳过以保护本地内容。勾选需要放弃本地改动、以插件内容覆盖的页面。
              </p>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-2">
              {packConflicts.map(c => (
                <label key={c.externalId} className="group flex cursor-pointer items-center gap-2.5 py-1.5">
                  <input
                    type="checkbox"
                    checked={packForceSel.has(c.externalId)}
                    onChange={() => {
                      const next = new Set(packForceSel)
                      if (next.has(c.externalId)) next.delete(c.externalId)
                      else next.add(c.externalId)
                      setPackForceSel(next)
                    }}
                    className="shrink-0 accent-[var(--accent)]"
                  />
                  <span className="min-w-0 flex-1 truncate text-[12.5px] text-[var(--text-primary)]" data-tip={c.title} aria-label={c.title}>{c.title}</span>
                  <span className={`shrink-0 rounded px-1.5 py-px text-[10px] ${c.reason === '本地已修改' ? 'bg-[var(--warning)]/10 text-[var(--warning)]' : 'bg-[var(--danger)]/10 text-[var(--danger)]'}`}>{c.reason}</span>
                </label>
              ))}
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-[var(--border-color)] px-5 py-3">
              <label className="flex cursor-pointer select-none items-center gap-1.5 text-[11.5px] text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={packForceSel.size > 0 && packForceSel.size === packConflicts.length}
                  onChange={() => setPackForceSel(packForceSel.size === packConflicts.length ? new Set() : new Set(packConflicts.map(c => c.externalId)))}
                  className="accent-[var(--accent)]"
                />
                {packForceSel.size === packConflicts.length ? '取消全选' : '全选'}
              </label>
              <div className="flex gap-2">
                <button type="button" onClick={() => setPackConflicts(null)} className="rounded-md border border-[var(--border-color)] px-3.5 py-2 text-[12px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)]">保留我的修改</button>
                <button
                  type="button"
                  onClick={() => { void overwriteSelected() }}
                  disabled={packForceSel.size === 0 || packBusy}
                  className="rounded-md bg-[var(--warning)] px-4 py-2 text-[12px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40"
                >
                  覆盖所选（{packForceSel.size}）
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function PluginHeader({ plugin, busy, confirmUninstall, onToggle, onUninstall }: {
  plugin: PluginSummary
  busy: boolean
  confirmUninstall: boolean
  onToggle: () => void
  onUninstall: () => void
}) {
  return (
    <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] px-[18px] py-4">
      <div className="flex items-start gap-3.5">
        <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${plugin.enabled && !plugin.broken ? 'bg-[var(--accent)]/10' : 'bg-[var(--bg-tertiary)]'}`}>
          <PluginIconImg
            src={plugin.icon}
            size={28}
            className={plugin.enabled && !plugin.broken ? 'text-[var(--accent)]' : 'text-[var(--text-disabled)]'}
          />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[15px] font-medium leading-tight text-[var(--text-primary)]">{plugin.name}</h2>
            <LevelBadge level={plugin.riskLevel} size="lg" />
            {plugin.builtin && <span className="rounded bg-[var(--accent)]/10 px-1.5 py-0.5 text-[10px] text-[var(--accent)]">内置</span>}
            {!plugin.enabled && !plugin.broken && <span className="text-[11px] text-[var(--text-muted)]">插件已禁用</span>}
          </div>
          <div className="mt-1 text-[12px] text-[var(--text-muted)]">
            {plugin.author || '未知作者'} · v{plugin.version} · 安装于 {plugin.installedAt.slice(0, 10)}
          </div>
          {plugin.description && (
            <p className="mt-1.5 text-[12px] leading-relaxed text-[var(--text-secondary)]">{plugin.description}</p>
          )}
          {plugin.broken && (
            <div className="mt-1 flex items-center gap-1.5 text-[12px] text-[var(--danger)]">
              <AlertTriangle size={13} /> 插件数据损坏，建议卸载后重新安装
            </div>
          )}
          {plugin.legacyGrant && (
            <div className="mt-1 text-[11px] text-[var(--text-muted)]">沿用旧版权限，更新时重新确认。</div>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <SettingSwitch
            checked={plugin.enabled && !plugin.broken}
            disabled={busy || Boolean(plugin.broken)}
            onChange={onToggle}
            aria-label={`${plugin.enabled ? '禁用' : '启用'} ${plugin.name}`}
          />
          {!plugin.builtin && (
            <button
              type="button"
              onClick={onUninstall}
              disabled={busy}
              className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11.5px] transition-colors disabled:opacity-40 ${
                confirmUninstall
                  ? 'border-[var(--danger)]/60 bg-[var(--danger)]/10 text-[var(--danger)]'
                  : 'border-[var(--border-color)] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--danger)]'
              }`}
            >
              <Trash2 size={12} /> {confirmUninstall ? '再次点击确认' : '卸载'}
            </button>
          )}
        </div>
      </div>
      {!plugin.builtin && (
        <p className="mt-2.5 text-[11px] text-[var(--text-muted)]">卸载会删除插件文件与全部授权；已导入的知识库内容保留。</p>
      )}
      {plugin.builtin && (
        <p className="mt-2.5 text-[11px] text-[var(--text-muted)]">内置插件只可停用。</p>
      )}
    </div>
  )
}
