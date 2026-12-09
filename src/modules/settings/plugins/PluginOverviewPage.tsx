import { useState } from 'react'
import { FolderOpen, Store } from 'lucide-react'
import { SettingGroup } from '../components/SettingGroup'
import { SettingRow } from '../components/SettingRow'
import { SettingSwitch } from '../../../components/shared/SettingSwitch'
import { PluginIconImg } from '../../../components/shared/PluginIconImg'
import { LevelBadge } from '../../../components/shared/LevelBadge'
import { usePluginCenter } from './usePluginCenter'
import { openPluginSettings, navigateToPluginPage } from './pluginNav'
import type { PluginSummary } from '../../../types'

/**
 * 核心插件 / 第三方插件管理页（v3.67.0）。
 *
 * 行 = 图标 + 名称 + 版本 + 状态，右侧启停 / 设置 / 卸载。
 * 核心插件不可卸载，只给启停与设置；第三方插件多一个行内确认卸载。
 */
export function PluginOverviewPage({ kind }: { kind: 'core' | 'third' }) {
  const center = usePluginCenter()
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const isCore = kind === 'core'
  const list = center.installed.filter(p => Boolean(p.builtin) === isCore)
  const title = isCore ? '核心插件' : '第三方插件'

  const askUninstall = (p: PluginSummary) => {
    if (confirmId !== p.id) {
      setConfirmId(p.id)
      window.setTimeout(() => setConfirmId(cur => (cur === p.id ? null : cur)), 3000)
      return
    }
    setConfirmId(null)
    void center.uninstall(p.id)
  }

  return (
    <div className="space-y-[18px]">
      {!isCore && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => { void center.installFromFile() }}
            disabled={center.busy}
            className="flex items-center gap-1.5 rounded-md border border-[var(--border-color)] px-2.5 py-1.5 text-[12px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-40"
          >
            <FolderOpen size={13} /> 从本地 ZIP 安装
          </button>
          <button
            type="button"
            onClick={() => navigateToPluginPage('market')}
            className="flex items-center gap-1.5 rounded-md border border-[var(--border-color)] px-2.5 py-1.5 text-[12px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <Store size={13} /> 去插件市场
          </button>
        </div>
      )}

      <SettingGroup title={title}>
        {center.loading ? (
          <div className="px-[18px] py-6 text-[12px] text-[var(--text-muted)]">正在读取插件…</div>
        ) : center.error ? (
          <div className="px-[18px] py-6 text-[12px] text-[var(--text-muted)]">
            {center.error}
            <button type="button" onClick={() => { void center.refreshInstalled() }} className="ml-2 text-[var(--accent)] hover:underline">重试</button>
          </div>
        ) : list.length === 0 ? (
          <div className="px-[18px] py-8 text-center text-[12px] text-[var(--text-muted)]">暂无插件</div>
        ) : (
          list.map(p => (
            <SettingRow
              key={p.id}
              label={(
                <span className="flex min-w-0 items-center gap-2">
                  <PluginIconImg
                    src={p.icon}
                    size={18}
                    className={p.enabled && !p.broken ? 'text-[var(--accent)]' : 'text-[var(--text-disabled)]'}
                  />
                  <span className={`truncate ${p.enabled ? '' : 'text-[var(--text-muted)]'}`}>{p.name}</span>
                  <span className="shrink-0 font-mono text-[10px] text-[var(--text-disabled)]">v{p.version}</span>
                  <LevelBadge level={p.riskLevel} />
                  {p.builtin && <span className="shrink-0 rounded bg-[var(--accent)]/10 px-1 py-px text-[9px] text-[var(--accent)]">内置</span>}
                </span>
              )}
              description={p.broken ? '插件数据损坏，建议卸载后重新安装' : !p.enabled ? '插件已禁用' : (p.description || '未提供描述')}
              control={(
                <span className="flex items-center justify-end gap-1.5">
                  <SettingSwitch
                    checked={p.enabled && !p.broken}
                    disabled={center.busy || Boolean(p.broken)}
                    onChange={v => { void center.setEnabled(p.id, v) }}
                    aria-label={`${p.enabled ? '禁用' : '启用'} ${p.name}`}
                  />
                  <button
                    type="button"
                    onClick={() => openPluginSettings(p.id)}
                    className="rounded-md border border-[var(--border-color)] px-2 py-1 text-[11.5px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    设置
                  </button>
                  {!isCore && (
                    <button
                      type="button"
                      onClick={() => askUninstall(p)}
                      disabled={center.busy}
                      className={`rounded-md border px-2 py-1 text-[11.5px] transition-colors disabled:opacity-40 ${
                        confirmId === p.id
                          ? 'border-[var(--danger)]/60 bg-[var(--danger)]/10 text-[var(--danger)]'
                          : 'border-[var(--border-color)] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--danger)]'
                      }`}
                    >
                      {confirmId === p.id ? '再次点击' : '卸载'}
                    </button>
                  )}
                </span>
              )}
            />
          ))
        )}
      </SettingGroup>

      {!isCore && (
        <SettingGroup title="安装策略">
          <SettingRow
            label="允许 C 级模块插件"
            description="模块级插件可读写自有数据表；启用前确认插件来源可靠。"
            control={(
              <SettingSwitch
                checked={center.allowedLevels.includes('C')}
                onChange={v => { void center.setAllowLevel('C', v) }}
                aria-label="允许 C 级模块插件"
              />
            )}
          />
        </SettingGroup>
      )}
    </div>
  )
}
