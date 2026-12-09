import { useEffect, useState, type ReactNode } from 'react'
import { AlertTriangle, FileText, Terminal } from 'lucide-react'
import { useSettings } from '../../../lib/SettingsContext'
import { showToast } from '../../../lib/toast'
import { SettingSwitch } from '../../../components/shared/SettingSwitch'
import { HelpHint } from '../../../components/shared/HelpHint'
import { SettingGroup } from '../components/SettingGroup'
import { SettingRow } from '../components/SettingRow'
import { aiPermissionGet, aiPolicySet, aiTrustRevoke, aiTrustSet } from '../../../lib/ipc'
import { useDataChanged } from '../../../lib/dataChanged'
import { AI_FILE_PRESETS, AI_PRESET_DESCS, AI_PRESET_LABELS, AI_PRESET_WRITE_EXTS } from '../../../lib/aiFilePolicyShared'
import type { AiFilePreset, AiPermissionState } from '../../../types'
// 模块清单、档位语义、解析都在纯模块里（零依赖）—— 契约脚本要真跑那几条规则
import { MODULES, PERM_LABEL, parsePerms, presetModulePerms } from '../../../lib/aiPermPresets'
import type { Perm, PermPreset } from '../../../lib/aiPermPresets'
import { VOCAB_ENTRY_ENABLED } from '../../../lib/featureFlags'

/**
 * 三态分段控件。
 *
 * 原来每个模块都是两步（点开下拉 → 再选一项），8 个模块 + 仓库文件想扫一遍状态
 * 得点开每一行；分段控件一次点击就切换，而且整列状态一眼扫得完。
 */
function PermCtl({ cur, onChange, writeDead }: { cur: Perm; onChange: (p: Perm) => void; writeDead?: boolean }) {
  const opts: Perm[] = ['off', 'read', 'write']
  return (
    <span className="flex shrink-0 items-center overflow-hidden rounded-md border border-[var(--border-color)]">
      {opts.map(o => {
        const on = cur === o
        const dead = o === 'write' && writeDead
        const onCls = o === 'write'
          ? 'bg-amber-500/20 text-amber-300'
          : o === 'off'
            ? 'bg-zinc-500/20 text-[var(--text-secondary)]'
            : 'bg-[var(--accent)]/15 text-[var(--accent)]'
        return (
          <button
            key={o}
            type="button"
            disabled={dead}
            data-tip={dead ? '该模块暂无写操作' : undefined}
            aria-label={dead ? '该模块暂无写操作' : undefined}
            onClick={() => onChange(o)}
            aria-pressed={on}
            className={`border-l border-[var(--border-color)] px-2.5 py-1 text-[11.5px] transition-colors first:border-l-0 ${
              on ? onCls : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            } disabled:cursor-not-allowed disabled:opacity-30`}
          >
            {PERM_LABEL[o]}
          </button>
        )
      })}
    </span>
  )
}

function RowLabel({ icon, label, hint, active = true }: {
  icon?: ReactNode
  label: string
  hint?: ReactNode
  active?: boolean
}) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      {icon ? <span className={`shrink-0 ${active ? 'text-[var(--accent)]' : 'text-[var(--text-disabled)]'}`}>{icon}</span> : null}
      <span className={`truncate ${active ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'}`}>{label}</span>
      {hint ? <HelpHint text={hint} /> : null}
    </span>
  )
}

/** 设置 → AI → 权限：按模块 + 仓库文件域控制 AI 能动什么 */
export function AiPermissionsTab() {
  const { s, update } = useSettings()
  const perms = parsePerms(s.aiModulePermissions ?? '{}')
  // v3.17.0 背单词暂不开放：权限行一并收起；MODULES 仍保留，适配完成后由总闸恢复
  const visibleModules = VOCAB_ENTRY_ENABLED ? MODULES : MODULES.filter(m => m.id !== 'vocab')
  const anyWrite = MODULES.some(m => perms[m.id] === 'write') || s.aiVaultFilePerm === 'write'
  const vaultPerm: Perm = s.aiVaultFilePerm === 'off' || s.aiVaultFilePerm === 'read' || s.aiVaultFilePerm === 'write' ? s.aiVaultFilePerm : 'read'
  const terminalAiExec = s.terminalAiExec === true
  /** 「完全信任」是不可忽视的一步：点一次变成「再点一次确认」（确认行内化，不弹模态） */
  const [confirmAll, setConfirmAll] = useState(false)

  const setPerm = (moduleId: string, perm: Perm) => {
    const next = { ...perms, [moduleId]: perm }
    void update('aiModulePermissions', JSON.stringify(next))
    showToast({ type: 'info', message: `已将「${MODULES.find(m => m.id === moduleId)?.label}」对 AI 设为${PERM_LABEL[perm]}` })
  }

  const setVaultPerm = (perm: Perm) => {
    void update('aiVaultFilePerm', perm)
    showToast({ type: 'info', message: `已将「仓库文件」对 AI 设为${PERM_LABEL[perm]}` })
  }

  /**
   * 权限预设（三个档位）。档位语义住在 lib/aiPermPresets.ts（纯函数，契约脚本真跑）；
   * 「最保守」还要把仓库文件一起收回只读 —— 只改模块不改它等于没保守住。
   */
  const applyPreset = (mode: PermPreset) => {
    void update('aiModulePermissions', JSON.stringify(presetModulePerms(mode)))
    if (mode === 'safe') void update('aiVaultFilePerm', 'read')
    setConfirmAll(false)
    showToast({
      type: mode === 'all' ? 'warning' : 'info',
      message: mode === 'safe' ? '已应用「最保守」预设：全部模块只读，仓库文件一并收回只读'
        : mode === 'daily' ? '已应用「日常」预设：日程与记账可写，其余只读'
          : '已应用「完全信任」预设：有写操作的模块全部可读写',
    })
  }

  const presetBtn = 'px-2.5 py-1.5 rounded-md text-[12px] border transition-colors'

  return (
    <div className="space-y-3">
      <SettingGroup title="权限预设" description="先选择一个档位批量应用，再按模块单独调整。">
        <div className="flex flex-wrap items-center gap-2 px-[18px] pb-3">
          <button type="button" onClick={() => applyPreset('safe')} className={`${presetBtn} border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]`}>
            最保守 · 全部只读
          </button>
          <button type="button" onClick={() => applyPreset('daily')} className={`${presetBtn} border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]`}>
            日常 · 读 + 日程/记账可写
          </button>
          <button
            type="button"
            onClick={() => {
              if (!confirmAll) { setConfirmAll(true); setTimeout(() => setConfirmAll(false), 3000); return }
              applyPreset('all')
            }}
            className={`${presetBtn} ${confirmAll ? 'border-red-500 text-red-400 hover:bg-red-500/10' : 'border-[var(--border-color)] text-[var(--text-secondary)] hover:text-amber-300 hover:bg-[var(--bg-hover)]'}`}
          >
            {confirmAll ? '再点一次：完全信任' : '完全信任 · 全部可读写'}
          </button>
        </div>
        {anyWrite && (
          <div className="mx-[18px] mb-3 flex items-start gap-2 rounded-md border border-yellow-600/40 bg-yellow-500/10 px-3 py-2.5">
            <AlertTriangle size={15} className="mt-0.5 shrink-0 text-yellow-500" />
            <p className="text-[11px] leading-relaxed text-yellow-200/90">
              AI 的写操作将<b>直接生效</b>（新建日记与待办、修改知识库页面），不会逐次请求确认。请仅在可信场景下开启。
            </p>
          </div>
        )}
      </SettingGroup>

      <SettingGroup
        title={(
          <span className="flex items-center gap-1.5">
            AI 能做什么
            <HelpHint text={<><b>禁止</b>：相关工具不进入 AI 的工具列表；<b>只读</b>：仅可查询与阅读；<b>读写</b>：可新建、修改、删除，均记入审计日志。灰色「读写」表示该模块暂无写操作。</>} />
          </span>
        )}
        description="禁止 / 只读 / 读写；灰色「读写」表示该模块暂无写操作。"
      >
        <SettingRow
          label={<RowLabel icon={<FileText size={14} />} active={vaultPerm !== 'off'} label="仓库文件" hint="列目录与阅读仓库内文本类文件；设为读写后可新建、覆写、局部编辑、重命名与移动（删除走回收站）。" />}
          control={<PermCtl cur={vaultPerm} onChange={setVaultPerm} />}
        />
        {visibleModules.map(m => {
          const cur: Perm = perms[m.id] ?? 'read'
          return (
            <SettingRow
              key={m.id}
              label={<RowLabel active={cur !== 'off'} label={m.label} hint={m.writeDesc ? `${m.desc}；设为读写后可${m.writeDesc}。` : `${m.desc}（该模块暂无写操作。）`} />}
              control={<PermCtl cur={cur} onChange={p => setPerm(m.id, p)} writeDead={!m.writeDesc} />}
            />
          )
        })}
      </SettingGroup>

      {/* 安全开关（level:'danger'）：本开关决定工具是否存在，模块权限决定其可读或可写，两者均开启后才可使用。 */}
      <div data-setting-anchor="terminal.aiExec">
        <SettingGroup title="终端执行">
          <SettingRow
            label={<RowLabel icon={<Terminal size={14} />} active={terminalAiExec} label="允许 AI 申请执行终端命令" hint={<>开启后 AI 方可申请 <code>builtin.terminal.exec</code> 执行命令，<b>每条命令均需先在终端模块的「AI 执行记录」中行内确认</b>（高危命令给出严重警告）。本开关与模块权限中的「终端」是两道独立的门：本开关决定工具<b>是否存在</b>，模块权限决定其<b>可读或可写</b>，两者均开启后才可使用。</>} />}
            control={(
              <SettingSwitch
                checked={terminalAiExec}
                onChange={v => {
                  void update('terminalAiExec', v)
                  showToast({ type: v ? 'warning' : 'info', message: v ? '已允许 AI 申请执行终端命令（每条命令仍需行内确认）' : '已禁止 AI 使用终端工具' })
                }}
                aria-label="AI 终端执行"
              />
            )}
          />
        </SettingGroup>
      </div>

      <WorkspaceTrustSection />
    </div>
  )
}

/**
 * 当前工作区的信任与文件策略。
 *
 * 与助手面板顶部的一次性卡是同一份状态：卡负责首次询问，这里负责事后修改与撤销；
 * 撤销后 trust 回到 null，下次写文件会重新出现一次性卡。
 */
function WorkspaceTrustSection() {
  const [state, setState] = useState<AiPermissionState | null>(null)
  const [busy, setBusy] = useState(false)
  const load = () => { void aiPermissionGet().then(setState).catch(() => setState(null)) }
  useEffect(() => { load() }, [])
  useDataChanged('aiAssistant', load)

  const setTrust = async (patch: { fileWrite?: 'allow' | 'deny' | null; shellExec?: 'allow' | 'deny' | null }): Promise<void> => {
    setBusy(true)
    try {
      await aiTrustSet(patch)
      showToast({ type: 'info', message: '工作区授权已更新' })
      load()
    } finally { setBusy(false) }
  }

  const setPreset = async (preset: AiFilePreset): Promise<void> => {
    setBusy(true)
    try {
      await aiPolicySet({ ...(state?.policy.overrides ?? {}), preset })
      showToast({ type: 'success', message: `可写类型已切换为：${AI_PRESET_LABELS[preset]}` })
      load()
    } finally { setBusy(false) }
  }

  const revoke = async (): Promise<void> => {
    setBusy(true)
    try {
      await aiTrustRevoke()
      showToast({ type: 'info', message: '已撤销本工作区授权', detail: '下次使用写文件 / 命令时会重新询问' })
      load()
    } finally { setBusy(false) }
  }

  const levelOf = (v: 'allow' | 'deny' | null, onPick: (n: 'allow' | 'deny' | null) => void): ReactNode => (
    <span className="flex shrink-0 items-center overflow-hidden rounded-md border border-[var(--border-color)]">
      {([['allow', '允许'], ['deny', '禁止'], [null, '未设置']] as const).map(([val, label]) => {
        const on = v === val
        return (
          <button
            key={String(val)}
            type="button"
            onClick={() => onPick(val)}
            disabled={busy}
            aria-pressed={on}
            className={`border-l border-[var(--border-color)] px-2.5 py-1 text-[11.5px] transition-colors first:border-l-0 ${
              on
                ? val === 'allow' ? 'bg-[var(--accent)]/15 text-[var(--accent)]'
                  : val === 'deny' ? 'bg-zinc-500/20 text-[var(--text-secondary)]'
                    : 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            } disabled:opacity-40`}
          >
            {label}
          </button>
        )
      })}
    </span>
  )

  const preset = state?.policy.effective.preset
  const extCount = preset === 'custom'
    ? state?.policy.effective.writeExts.length ?? 0
    : preset
      ? (AI_PRESET_WRITE_EXTS[preset as Exclude<AiFilePreset, 'custom'>]?.length ?? 0)
      : 0

  return (
    <div data-setting-anchor="aiWorkspaceTrust">
      <SettingGroup
        title={(
          <span className="flex items-center gap-1.5">
            当前工作区
            <HelpHint text={<>打开一个仓库后，可在这里单独授权或撤销 AI 的写文件 / 执行命令能力。授权按<b>仓库</b>记录、只存在本机（不随仓库文件走），换电脑会重新询问。写文件受「可写类型」限制；命令即使允许，每条仍会在终端模块逐条确认。撤销后下次使用会重新出现一次性询问。</>} />
          </span>
        )}
        description="授权按仓库记录、只存在本机，换电脑会重新询问。"
      >
        {!state ? (
          <div className="px-[18px] pb-4 text-[11.5px] text-[var(--text-muted)]">尚未打开仓库。</div>
        ) : !state.rootId ? (
          <div className="px-[18px] pb-4 text-[11.5px] text-[var(--text-muted)]">尚未打开仓库。</div>
        ) : (
          <>
            <SettingRow
              label={<span className="flex items-center gap-1.5"><span className="truncate">写文件</span><HelpHint text="写文件受「可写类型」限制；命令即使允许，每条仍会在终端模块逐条确认。" /></span>}
              control={levelOf(state.trust.fileWrite, v => void setTrust({ fileWrite: v }))}
            />
            <SettingRow
              label="执行命令"
              control={levelOf(state.trust.shellExec, v => void setTrust({ shellExec: v }))}
            />
            <div className="border-t border-[var(--border-color)] px-[18px] py-[13px]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1 text-[13.5px] text-[var(--text-primary)]">
                  可写类型
                  <span className="ml-1 text-[11px] text-[var(--text-muted)]">（{extCount} 种扩展名）</span>
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  {AI_FILE_PRESETS.map(p => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => void setPreset(p)}
                      disabled={busy}
                      className={`rounded border px-2 py-0.5 text-[11px] transition-colors ${
                        p === preset
                          ? 'border-[var(--accent)]/40 bg-[var(--accent)]/15 text-[var(--accent)]'
                          : 'border-[var(--border-color)] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-secondary)]'
                      } disabled:opacity-40`}
                      data-tip={AI_PRESET_DESCS[p]}
                    >
                      {AI_PRESET_LABELS[p]}
                    </button>
                  ))}
                </div>
              </div>
              {state.readOnlyMarked && (
                <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                  当前为<b>只读</b>：AI 不会写文件、也不会申请执行命令，不会再打扰你。
                </p>
              )}
            </div>
            <div className="border-t border-[var(--border-color)] px-[18px] py-3">
              {state.trust.fileWrite !== null || state.trust.shellExec !== null ? (
                <button
                  type="button"
                  onClick={() => void revoke()}
                  disabled={busy}
                  className="rounded-md border border-[var(--border-color)] px-2.5 py-1 text-[11.5px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-40"
                >
                  撤销本工作区授权
                </button>
              ) : (
                <p className="text-[11px] text-[var(--text-muted)]">尚未授权写文件或执行命令。</p>
              )}
            </div>
          </>
        )}
      </SettingGroup>
    </div>
  )
}
