import { useState, useEffect } from 'react'
import { BellRing, AlarmClock } from 'lucide-react'
import { useSettings } from '../../../lib/SettingsContext'
import { HelpHint } from '../../../components/shared/HelpHint'
import { SettingGroup } from '../components/SettingGroup'
import { SettingRow } from '../components/SettingRow'
import { SettingSelectControl } from '../components/SettingSelectControl'
import { SettingSwitch } from '../../../components/shared/SettingSwitch'

const TIME_INPUT_CLASS =
  'h-[30px] rounded-md border border-[var(--border-color)] bg-[var(--input-bg)] px-2 text-[12.5px] tabular-nums text-[var(--text-primary)] outline-none focus:border-[var(--accent)] disabled:opacity-40'

/** 设置 → 模块 › 提醒：应用内提醒 + 日程截止系统通知类功能开关（v3.67.0 行式设置项） */
export function ReminderView() {
  const { s, update } = useSettings()
  const [time, setTime] = useState(s.checkinReminderTime || '20:00')
  const [quietStart, setQuietStart] = useState(s.scheduleReminderQuietStart || '22:30')
  const [quietEnd, setQuietEnd] = useState(s.scheduleReminderQuietEnd || '07:30')

  useEffect(() => { setTime(s.checkinReminderTime || '20:00') }, [s.checkinReminderTime])
  useEffect(() => { setQuietStart(s.scheduleReminderQuietStart || '22:30') }, [s.scheduleReminderQuietStart])
  useEffect(() => { setQuietEnd(s.scheduleReminderQuietEnd || '07:30') }, [s.scheduleReminderQuietEnd])

  return (
    <>
      <SettingGroup title="打卡提醒" description="到点后若当天仍有计划内习惯未打卡，会在应用内提醒（每天至多一次）。">
        <SettingRow
          anchor="reminder.enable"
          label={
            <span className="flex items-center gap-2">
              <BellRing size={14} className={s.checkinReminderEnabled ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'} />
              启用打卡提醒
            </span>
          }
          control={<SettingSwitch checked={s.checkinReminderEnabled} onChange={(v) => update('checkinReminderEnabled', v)} aria-label="启用打卡提醒" />}
        />
        <SettingRow
          anchor="reminder.time"
          label={
            <span className="flex items-center gap-1.5">
              提醒时间
              <HelpHint text="仅统计「今天计划内且未打卡」的习惯（按各自周期规则判断），已勾选或非计划日不会触发。提醒只在应用运行时弹出；若打开应用时已过提醒时间，会立即补一次提醒。" />
            </span>
          }
          description="每天触发打卡提醒的时间点。"
          control={
            <input
              type="time"
              value={time}
              disabled={!s.checkinReminderEnabled}
              onChange={e => {
                setTime(e.target.value)
                if (/^\d{1,2}:\d{2}$/.test(e.target.value)) void update('checkinReminderTime', e.target.value)
              }}
              aria-label="打卡提醒时间"
              className={TIME_INPUT_CLASS}
            />
          }
        />
      </SettingGroup>

      {/* ---- 日程截止提醒（系统通知） ---- */}
      <SettingGroup title="任务截止提醒" description="任务临近截止时通过系统通知提醒，点击通知跳回日程模块。">
        <SettingRow
          anchor="reminder.ddlEnable"
          label={
            <span className="flex items-center gap-2">
              <AlarmClock size={14} className={s.scheduleReminderEnabled ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'} />
              启用截止提醒
            </span>
          }
          control={<SettingSwitch checked={s.scheduleReminderEnabled} onChange={(v) => update('scheduleReminderEnabled', v)} aria-label="启用截止提醒" />}
        />

        <div className={s.scheduleReminderEnabled ? '' : 'pointer-events-none select-none opacity-40'}>
          <SettingRow
            anchor="reminder.ddlLead"
            label="提前多久提醒"
            description="在任务截止时刻之前多久发出提醒。"
            control={
              <SettingSelectControl
                label="提前多久提醒"
                value={String(s.scheduleReminderLead ?? '30')}
                onChange={v => update('scheduleReminderLead', v)}
                options={[
                  { id: '15', label: '提前 15 分钟', desc: '临近截止的最后冲刺提醒' },
                  { id: '30', label: '提前 30 分钟', desc: '留出准备时间的推荐档位', isDefault: true },
                  { id: '60', label: '提前 1 小时', desc: '适合会议、提交等需要提前安排的事项' },
                  { id: '1440', label: '提前 1 天', desc: '跨天提前提醒，适合期限较远的任务' },
                ]}
              />
            }
          />
          <SettingRow
            anchor="reminder.ddlOverdue"
            label="逾期后重复提醒"
            description="任务已过截止仍未完成时，继续在后续巡检中提醒。"
            control={<SettingSwitch checked={s.scheduleReminderOverdueRepeat} onChange={(v) => update('scheduleReminderOverdueRepeat', v)} aria-label="逾期后重复提醒" />}
          />
          <div data-setting-anchor="reminder.ddlQuiet" className="border-t border-[var(--border-color)] px-[18px] py-[13px]">
            <div className="text-[13.5px] leading-snug text-[var(--text-primary)]">免打扰时段</div>
            <div className="mt-0.5 text-[11.5px] leading-relaxed text-[var(--text-muted)]">
              该时段内不发送提醒（支持跨天）；错过的提醒会在时段结束后补发一次。
            </div>
            <div className="mt-2 flex items-center gap-2">
              <input
                type="time"
                value={quietStart}
                onChange={e => {
                  setQuietStart(e.target.value)
                  if (/^\d{1,2}:\d{2}$/.test(e.target.value)) void update('scheduleReminderQuietStart', e.target.value)
                }}
                aria-label="免打扰开始时间"
                className={TIME_INPUT_CLASS}
              />
              <span className="text-[12px] text-[var(--text-muted)]">至</span>
              <input
                type="time"
                value={quietEnd}
                onChange={e => {
                  setQuietEnd(e.target.value)
                  if (/^\d{1,2}:\d{2}$/.test(e.target.value)) void update('scheduleReminderQuietEnd', e.target.value)
                }}
                aria-label="免打扰结束时间"
                className={TIME_INPUT_CLASS}
              />
            </div>
          </div>
          <SettingRow
            anchor="reminder.ddlExternal"
            label="同时推送外部通道"
            description="复用「远程监督」已配置的 webhook 推送。"
            control={<SettingSwitch checked={s.scheduleReminderExternalPush} onChange={(v) => update('scheduleReminderExternalPush', v)} aria-label="同时推送外部通道" />}
          />
        </div>
      </SettingGroup>
    </>
  )
}
