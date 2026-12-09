import { useSettings } from '../../../lib/SettingsContext'
import { SETTINGS } from '../../../lib/settings'
import { SettingGroup, SettingsPageHeader } from '../components/SettingGroup'
import { SettingRow } from '../components/SettingRow'
import { NumberFieldControl } from '../components/fields/NumberFieldControl'
import { SettingSwitch } from '../../../components/shared/SettingSwitch'

/** 设置 → 通用：启动 / 缩放 / 外壳布局 / 自动保存（v3.67.0 行式设置项） */
export function GeneralView() {
  const { s, update } = useSettings()

  const zoomPct = Math.round(s.zoom * 100)

  return (
    <div>
      <SettingsPageHeader title="通用" />

      <SettingGroup title="启动">
        <SettingRow
          anchor="startup.vaultPicker"
          label="每次启动选择仓库"
          description="进入应用时先显示仓库选择页；关闭后直连上次的仓库。"
          control={
            <SettingSwitch checked={!!s.startupVaultPicker} onChange={(v) => update('startupVaultPicker', v)} aria-label="每次启动选择仓库" />
          }
        />
      </SettingGroup>

      <SettingGroup title="界面缩放">
        <SettingRow
          anchor="advanced.zoom"
          label="界面缩放"
          description={`文字、控件与间距一起缩放，当前 ${zoomPct}%。`}
          control={
            <NumberFieldControl
              value={zoomPct}
              onCommit={(pct) => update('zoom', pct / 100)}
              min={SETTINGS.zoom.min}
              max={SETTINGS.zoom.max}
              step={SETTINGS.zoom.step}
              unit="%"
              presets={[100, 110, 125, 150]}
              defaultValue={Math.round(SETTINGS.zoom.default * 100)}
              label="界面缩放"
            />
          }
        />
        <SettingRow
          anchor="advanced.zoomMaxBoost"
          label="最大化时自动放大"
          description="窗口最大化或全屏时，在基础缩放上再放大 30%。"
          control={
            <SettingSwitch checked={s.uiZoomMaximizedBoost !== false} onChange={(v) => update('uiZoomMaximizedBoost', v)} aria-label="最大化时自动放大" />
          }
        />
      </SettingGroup>

      <SettingGroup title="外壳">
        <SettingRow
          anchor="advanced.workbench"
          label="启用 Workbench 布局"
          description="实验性 VS Code 外壳布局，可随时切回。"
          control={
            <SettingSwitch checked={!!s.uiWorkbench} onChange={(v) => update('uiWorkbench', v)} aria-label="启用 Workbench 布局" />
          }
        />
      </SettingGroup>

      <SettingGroup title="保存">
        <SettingRow
          anchor="advanced.autosave"
          label="自动保存延迟"
          description={`停止输入后 ${s.autoSaveDebounceMs / 1000} 秒自动保存。`}
          control={
            <NumberFieldControl
              value={s.autoSaveDebounceMs}
              onCommit={(v) => update('autoSaveDebounceMs', v)}
              min={100}
              max={30000}
              step={100}
              unit="ms"
              presets={[500, 1000, 2000, 5000]}
              defaultValue={2000}
              label="自动保存延迟"
            />
          }
        />
      </SettingGroup>
    </div>
  )
}
