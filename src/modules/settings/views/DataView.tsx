import { useState } from 'react'
import {
  Download, ExternalLink, Loader2,
} from 'lucide-react'
import { useSettings } from '../../../lib/SettingsContext'
import { ENCODING_OPTIONS } from '../../../lib/settings'
import {
  showExportSaveDialog, vaultBackupExportToZip,
  vaultBackupPickArchive, vaultBackupRestoreArchive,
} from '../../../lib/ipc'
import { showToast } from '../../../lib/toast'
import { SettingGroup, SettingsPageHeader } from '../components/SettingGroup'
import { SettingRow } from '../components/SettingRow'
import { SettingSelectControl } from '../components/SettingSelectControl'
import { NumberFieldControl } from '../components/fields/NumberFieldControl'

/**
 * 设置 → 文件与数据：整仓备份恢复 / 回收站 / 导出编码（v3.67.0 行式设置项）。
 * 备份 = 当前仓库 .knowbase/ 目录整包 zip（md/JSON/附件全量），
 * 恢复时解压到目标目录后作为仓库打开。
 */
export function DataView() {
  const { s, update } = useSettings()
  const [backupBusy, setBackupBusy] = useState(false)

  const doExportFull = async () => {
    try {
      const d = new Date()
      const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      const res = await showExportSaveDialog({ defaultName: `knowbase-export-${stamp}.zip`, filters: [{ name: 'ZIP 压缩包', extensions: ['zip'] }] })
      const filePath = res?.filePath
      if (!filePath) return
      setBackupBusy(true)
      const r = await vaultBackupExportToZip(filePath)
      setBackupBusy(false)
      showToast({ type: 'info', message: `整仓备份完成：${r.fileCount} 个文件` })
    } catch (e) {
      setBackupBusy(false)
      showToast({ type: 'error', message: `导出失败：${(e as Error).message}` })
    }
  }
  const doRestoreArchive = async () => {
    try {
      const archive = await vaultBackupPickArchive()
      if (!archive) return
      setBackupBusy(true)
      const r = await vaultBackupRestoreArchive(archive)
      setBackupBusy(false)
      if (!r.ok) { showToast({ type: 'error', message: r.message || '恢复失败' }); return }
      showToast({ type: 'info', message: `已解压 ${r.written} 个文件到 ${r.target}` })
    } catch (e) {
      setBackupBusy(false)
      showToast({ type: 'error', message: `恢复失败：${(e as Error).message}` })
    }
  }

  return (
    <div>
      <SettingsPageHeader title="文件与数据" />

      <SettingGroup title="备份与恢复">
        <SettingRow
          anchor="advanced.storage"
          label="整仓备份 / 恢复"
          description="把 md、结构化数据与附件打成一个 zip；恢复时解压到目标目录。"
          control={
            <div className="flex w-full flex-col items-stretch gap-1.5">
              <button
                onClick={() => void doExportFull()}
                disabled={backupBusy}
                className="flex h-[30px] items-center justify-center gap-1.5 rounded-md border border-[var(--border-color)] px-2.5 text-[12px] text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {backupBusy ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />}
                导出整仓备份
              </button>
              <button
                onClick={() => void doRestoreArchive()}
                disabled={backupBusy}
                className="flex h-[30px] items-center justify-center gap-1.5 rounded-md border border-[var(--border-color)] px-2.5 text-[12px] text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <ExternalLink size={12} />
                从备份恢复仓库
              </button>
            </div>
          }
        />
      </SettingGroup>

      {/* 回收站 */}
      <SettingGroup title="回收站">
        <SettingRow
          anchor="data.recycleDays"
          label="保留天数"
          description="超过保留天数的内容将被自动清除。"
          control={
            <NumberFieldControl
              value={s.recycleBinRetentionDays}
              onCommit={(v) => update('recycleBinRetentionDays', v)}
              min={1}
              max={3650}
              step={1}
              unit="天"
              presets={[7, 30, 90, 365]}
              defaultValue={30}
              label="回收站保留天数"
            />
          }
        />
      </SettingGroup>

      {/* 导出（默认编码） */}
      <SettingGroup title="导出">
        <SettingRow
          anchor="export.encoding"
          label="默认编码"
          description="导出文件使用的字符编码。"
          control={
            <SettingSelectControl
              label="默认导出编码"
              value={s.exportEncoding}
              onChange={(v) => update('exportEncoding', v)}
              options={ENCODING_OPTIONS.map(e => ({
                id: e.id,
                label: e.label,
                desc: e.desc,
                isDefault: e.id === 'utf-8',
              }))}
            />
          }
        />
      </SettingGroup>
    </div>
  )
}
