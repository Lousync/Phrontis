import { useRef, useState, useEffect } from 'react'
import {
  Sparkles, RefreshCw, Download, ExternalLink, Play,
  CheckCircle2, AlertTriangle, Loader2, Pause, X, MonitorUp, FileText,
} from 'lucide-react'
import { useSettings } from '../../../lib/SettingsContext'
import { getAppVersion, listReleaseNotes, openExternal, workspaceImportWelcomeDoc } from '../../../lib/ipc'
import { SettingSwitch } from '../../../components/shared/SettingSwitch'
import { HelpHint } from '../../../components/shared/HelpHint'
import { IN_APP_UPDATE_SUPPORTED } from '../../../lib/platform'
import {
  useUpdateStore, updateCheck, updateDownload, updatePause, updateCancel, updateInstall,
  updateFailKind, updateFailMessage, updateStageText,
} from '../../../lib/updateStore'
import { MarkdownPreview } from '../../../components/shared/MarkdownPreview'
import { ConfirmDialog } from '../../../components/shared/ConfirmDialog'
import { showToast } from '../../../lib/toast'
import { notifyDataChanged } from '../../../lib/dataChanged'
import { SettingGroup, SettingsPageHeader } from '../components/SettingGroup'
import { SettingRow } from '../components/SettingRow'

/**
 * 镜像输入框旁的「常用」快捷填充。
 * 2026-09-15 摘掉 `cdn.gh-proxy.com`：实测是坏节点（对同一资产返回 206 响应头后 0 字节即 terminated），
 * 已同时从主进程 `FALLBACK_MIRRORS` 移除，不宜再作为推荐项出现在 UI 上。
 */
const MIRROR_PRESETS: ReadonlyArray<readonly [string, string]> = [
  ['gh.dpik.top', 'https://gh.dpik.top'],
  ['gh-proxy.com', 'https://gh-proxy.com'],
]

/** 发布页（Linux 版唯一的更新路径：deb 由包管理器 / 手动下载，不提供应用内更新） */
const RELEASES_URL = 'https://github.com/Lousync/Phrontis/releases'

/**
 * 设置 → 关于：版本 / 更新（下载镜像） / 更新说明 / 新手引导。
 * v3.67.0：行式设置项；更新进度与错误面板作为分组卡内的自定义区块。
 */
export function AboutView() {
  const { s, update } = useSettings()
  const upd = useUpdateStore()
  const mirrorInputRef = useRef<HTMLInputElement | null>(null)
  const [appVersion, setAppVersion] = useState('')
  // 导入《欢迎》页面：已存在同名文件时不直接覆盖，先弹应用内确认（该文件用户可自由改写）
  const [importingWelcome, setImportingWelcome] = useState(false)
  const [overwriteAsk, setOverwriteAsk] = useState(false)
  // 更新说明：已积累的版本数（按钮文案用）
  const [notesCount, setNotesCount] = useState(0)

  useEffect(() => { getAppVersion().then(setAppVersion).catch(() => {}) }, [])
  useEffect(() => {
    listReleaseNotes().then(l => setNotesCount(l?.length ?? 0)).catch(() => {})
  }, [])

  /** force=false 首次尝试：仓库无同名文件则直接导入；已有则转为覆盖确认 */
  const runImportWelcome = async (force: boolean) => {
    if (importingWelcome) return
    setImportingWelcome(true)
    try {
      const r = await workspaceImportWelcomeDoc(force)
      if (r.error) { showToast({ type: 'error', message: r.error }); return }
      if (r.exists) { setOverwriteAsk(true); return }
      notifyDataChanged('knowledge')
      showToast({
        type: 'info',
        message: `${r.created ? '《欢迎》页面已导入知识库' : '《欢迎》页面已更新为最新版'}${
          r.hasLegacyMd ? '；仓库根另有旧版「欢迎.md」，知识库会出现两条同名页面，可自行删除其一' : ''
        }`,
      })
    } catch (e) {
      showToast({ type: 'error', message: `导入失败：${(e as Error).message || '未知错误'}` })
    } finally {
      setImportingWelcome(false)
    }
  }

  const failText = upd.check ? updateFailMessage(upd) : (upd.error || '检查失败,请检查网络')
  const failKind = upd.check ? updateFailKind(upd.reason) : 'network'
  // 非进度类阶段提示(校验中/换镜像);downloading 时为 null,按常规进度渲染
  const stageText = updateStageText(upd.stage)

  return (
    <div>
      <SettingsPageHeader title="关于" />

      <SettingGroup
        title="版本与更新"
        description={IN_APP_UPDATE_SUPPORTED ? undefined : '本平台从发布页手动下载安装包，应用数据不会动。'}
      >
        <SettingRow
          anchor="advanced.update"
          label="当前版本"
          control={
            <div className="flex items-center gap-2">
              <span className="text-[12.5px] tabular-nums text-[var(--text-secondary)]">v{appVersion || '…'}</span>
              {IN_APP_UPDATE_SUPPORTED ? (
                <button
                  onClick={() => void updateCheck()}
                  disabled={upd.phase === 'checking' || upd.phase === 'downloading'}
                  className="flex h-[30px] items-center gap-1.5 rounded-md border border-[var(--border-color)] px-2.5 text-[12px] text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {upd.phase === 'checking' ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
                  {upd.phase === 'checking' ? '检查中…' : '检查更新'}
                </button>
              ) : (
                <button
                  onClick={() => { void openExternal(RELEASES_URL) }}
                  className="flex h-[30px] items-center gap-1.5 rounded-md border border-[var(--border-color)] px-2.5 text-[12px] text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                >
                  <ExternalLink size={12} />发布页
                </button>
              )}
            </div>
          }
        />

        <SettingRow
          anchor="advanced.mirror"
          label="下载镜像"
          description={
            <>
              {IN_APP_UPDATE_SUPPORTED ? '仅用于加速下载，失效自动回退直连。' : '仅 Windows 版的应用内更新使用。'}常用：
              {MIRROR_PRESETS.map(([name, url], i) => (
                <span key={url}>
                  <button
                    onClick={() => update('updateMirror', url)}
                    className="font-mono text-[var(--accent)] hover:underline"
                    data-tip={`使用 ${url}`} aria-label={`使用 ${url}`}
                  >
                    {name}
                  </button>
                  {i < MIRROR_PRESETS.length - 1 && ' / '}
                </span>
              ))}
            </>
          }
          control={
            <input
              ref={mirrorInputRef}
              value={String(s.updateMirror ?? '')}
              onChange={e => update('updateMirror', e.target.value.trim())}
              placeholder="留空 = 直连 GitHub"
              spellCheck={false}
              aria-label="下载镜像"
              className="h-[30px] w-full min-w-0 rounded-md border border-[var(--border-color)] bg-[var(--input-bg)] px-2 font-mono text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
          }
        />

        {/* Linux 不提供应用内更新（决策 #6）：deb 交给包管理器 / 手动下载覆盖安装。
            主进程侧 update:check/download/install 也是硬拒（不发网络请求），这里只是把「怎么更新」说清楚。 */}
        {!IN_APP_UPDATE_SUPPORTED && (
          <div className="border-t border-[var(--border-color)] px-[18px] py-[13px] text-[11.5px] leading-relaxed text-[var(--text-muted)]">
            新版本以 <span className="font-mono">.deb</span> 发布在 Releases 页，下载后覆盖安装即可。版本号与更新内容见「更新说明」。
          </div>
        )}

        {upd.phase === 'uptodate' && (
          <div className="flex items-center gap-1.5 border-t border-[var(--border-color)] px-[18px] py-2.5 text-[12px] text-[var(--success)]">
            <CheckCircle2 size={13} />已是最新版本
          </div>
        )}

        {upd.phase === 'error' && (
          <div className="border-t border-[var(--border-color)] px-[18px] py-[13px]">
            <div className="flex items-start gap-1.5">
              <AlertTriangle size={13} className="mt-0.5 shrink-0 text-[var(--danger)]" />
              <span className="text-[12px] leading-relaxed text-[var(--danger)]">{failText}</span>
            </div>
            {upd.check && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button onClick={() => void updateDownload()}
                  className="flex items-center gap-1 rounded bg-[var(--accent)] px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:bg-[var(--accent-hover)]">
                  <RefreshCw size={11} />{failKind === 'integrity' ? '重新下载' : '重试'}
                </button>
                <button onClick={() => {
                  mirrorInputRef.current?.focus()
                  mirrorInputRef.current?.select()
                }}
                  className="flex items-center gap-1 rounded border border-[var(--border-color)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]">
                  <MonitorUp size={11} />更换镜像重试
                </button>
                <span className="text-[11px] text-[var(--text-muted)]">换镜像后点「重新下载」即可断点续传</span>
              </div>
            )}
          </div>
        )}

        {(upd.phase === 'available' || upd.phase === 'downloading' || upd.phase === 'paused' || upd.phase === 'downloaded') && upd.check && (
          <div className="border-t border-[var(--border-color)] px-[18px] py-[13px]">
            <div className="mb-2 flex items-center gap-2">
              <Sparkles size={13} className="text-[var(--accent)]" />
              <span className="text-[13px] font-medium text-[var(--text-primary)]">发现新版本 v{upd.check.latestVersion}</span>
              <button
                onClick={() => openExternal(upd.check!.releaseUrl).catch(() => {})}
                className="ml-auto flex items-center gap-1 text-[11px] text-[var(--accent)] hover:underline"
              >
                <ExternalLink size={11} />发布页
              </button>
            </div>

            {(upd.phase === 'downloading' || upd.phase === 'paused') ? (
              <div>
                <div className="mb-1.5 h-1.5 overflow-hidden rounded bg-[var(--bg-tertiary)]">
                  <div className={`h-full transition-[width] ${upd.phase === 'paused' ? 'bg-[var(--warning)]' : 'bg-[var(--accent)]'}`} style={{ width: `${upd.progress.percent}%` }} />
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {stageText ? (
                    <span className="text-[var(--accent)]">{stageText}</span>
                  ) : (
                    <>
                      {upd.phase === 'paused' ? '已暂停 ' : '正在下载 '}{upd.check.asset?.name} — {upd.progress.percent}%
                      {upd.progress.totalBytes > 0 && `（${(upd.progress.receivedBytes / 1048576).toFixed(1)} / ${(upd.progress.totalBytes / 1048576).toFixed(1)} MB）`}
                      {upd.phase === 'paused' && ',继续下载将从断点续传'}
                    </>
                  )}
                </div>
                <div className="mt-2 flex items-center gap-2">
                  {upd.phase === 'downloading' ? (
                    <button onClick={() => void updatePause()}
                      className="flex items-center gap-1 rounded border border-[var(--border-color)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]">
                      <Pause size={11} />暂停
                    </button>
                  ) : (
                    <button onClick={() => void updateDownload()}
                      className="flex items-center gap-1 rounded bg-[var(--accent)] px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:bg-[var(--accent-hover)]">
                      <Download size={11} />继续下载
                    </button>
                  )}
                  <button onClick={() => void updateCancel()}
                    className="flex items-center gap-1 rounded border border-[var(--border-color)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-red-400">
                    <X size={11} />取消下载
                  </button>
                </div>
              </div>
            ) : upd.phase === 'downloaded' ? (
              <div>
                <div className="mb-2 flex items-center gap-1.5 text-[12px] text-[var(--success)]">
                  <CheckCircle2 size={13} />安装包已下载到系统「下载」目录
                </div>
                {upd.metaMissing && (
                  <div className="mb-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-[var(--warning)]">
                    <AlertTriangle size={12} className="mt-0.5 shrink-0" />
                    更新源文件不完整:latest.yml 缺失,已按文件大小完成校验;若安装时提示 integrity check failed,请到发布页手动下载
                  </div>
                )}
                <button
                  onClick={() => void updateInstall()}
                  className="flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-1.5 text-[12px] font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
                >
                  <Play size={12} />运行安装程序
                </button>
                <p className="mt-2 text-[11px] text-[var(--text-muted)]">重新打开应用即完成更新。</p>
              </div>
            ) : (
              <div>
                {upd.check.asset ? (
                  <button
                    onClick={() => void updateDownload()}
                    className="mb-2 flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-1.5 text-[12px] font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
                  >
                    <Download size={12} />下载更新
                  </button>
                ) : (
                  <p className="mb-2 text-[11px] text-[var(--text-muted)]">该版本未附带安装包，请前往发布页手动下载</p>
                )}
                {upd.check.notes && (
                  <details className="text-[12px]">
                    <summary className="cursor-pointer text-[var(--text-muted)] hover:text-[var(--text-secondary)]">查看更新内容</summary>
                    <div className="mt-2 max-h-48 overflow-y-auto rounded border border-[var(--border-color)] bg-[var(--bg-primary)] p-2">
                      <MarkdownPreview content={upd.check.notes} />
                    </div>
                  </details>
                )}
              </div>
            )}
          </div>
        )}
      </SettingGroup>

      {/* 更新说明（VS Code 式 tab）：开关注册在 src/lib/settings.ts 的 releaseNotesAutoOpen /
          releaseNotesKeepHistory，说明见 docs/release-notes-design.md */}
      <div data-setting-anchor="advanced.releaseNotes">
        <SettingGroup title="更新说明">
          <SettingRow
            label={
              <span className="flex items-center gap-1.5">
                新版本时在看板提醒
                <HelpHint text="中间版本号（x.y）变化后，首页看板右上角出一枚入口，点了才打开这一页；修正版（x.y.z）与全新安装不提醒。关掉则完全静默。" />
              </span>
            }
            control={
              <SettingSwitch
                checked={s.releaseNotesAutoOpen !== false}
                onChange={v => update('releaseNotesAutoOpen', v)}
                aria-label="新版本时在看板提醒"
              />
            }
          />
          <SettingRow
            label={
              <span className="flex items-center gap-1.5">
                在仓库中保留更新说明存档
                <HelpHint text="版本说明与阅读记录写入仓库的 .knowbase/modules/release-notes/，换电脑拷走仓库一并带走。" />
              </span>
            }
            control={
              <SettingSwitch
                checked={s.releaseNotesKeepHistory !== false}
                onChange={v => update('releaseNotesKeepHistory', v)}
                aria-label="在仓库中保留更新说明存档"
              />
            }
          />
          <SettingRow
            anchor="advanced.releaseNotesOpen"
            label="更新说明存档"
            description={`共 ${notesCount} 个版本，可回看历史版本与全部变更条目。`}
            control={
              <button
                onClick={() => window.dispatchEvent(new CustomEvent('release-notes:open'))}
                className="flex h-[30px] items-center gap-1.5 rounded-md border border-[var(--border-color)] px-2.5 text-[12px] text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
              >
                <FileText size={12} />
                打开更新说明
              </button>
            }
          />
        </SettingGroup>
      </div>

      <SettingGroup title="新手引导">
        <SettingRow
          anchor="advanced.onboarding"
          label="新手引导"
          description="重新走一遍首次使用的引导。"
          control={
            <button
              onClick={() => window.dispatchEvent(new CustomEvent('onboarding:show'))}
              className="flex h-[30px] items-center gap-1.5 rounded-md border border-[var(--border-color)] px-2.5 text-[12px] text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
            >
              <Sparkles size={12} />
              重新查看
            </button>
          }
        />
        <SettingRow
          anchor="advanced.welcomeImport"
          label={
            <span className="flex items-center gap-1.5">
              导入《欢迎》页面
              <HelpHint text="把《欢迎》导览页（欢迎.html）写回仓库根目录并收录进知识库，适合误删后恢复。仓库里已有该文件时会先询问，确认后覆盖（你对它的改动将被重置）。" />
            </span>
          }
          description="写回仓库根目录并收录进知识库。"
          control={
            <button
              onClick={() => void runImportWelcome(false)}
              disabled={importingWelcome}
              className="flex h-[30px] items-center gap-1.5 rounded-md border border-[var(--border-color)] px-2.5 text-[12px] text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {importingWelcome ? <Loader2 size={12} className="animate-spin" /> : <FileText size={12} />}
              {importingWelcome ? '导入中…' : '导入到知识库'}
            </button>
          }
        />
      </SettingGroup>

      <ConfirmDialog
        open={overwriteAsk}
        title="覆盖已有的《欢迎》页面？"
        message="仓库根目录已存在 欢迎.html。继续将用最新版导览内容覆盖它，你对这个文件的改动会被重置。"
        confirmLabel="覆盖导入"
        cancelLabel="取消"
        showCheckbox={false}
        variant="default"
        onConfirm={() => { setOverwriteAsk(false); void runImportWelcome(true) }}
        onCancel={() => setOverwriteAsk(false)}
      />
    </div>
  )
}
