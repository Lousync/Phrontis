import { useState, useEffect, useCallback } from 'react'
import { Plus, Trash2, PencilLine, Check, X, CalendarCheck2 } from 'lucide-react'
import type { BlogTemplate } from '../../../types'
import {
  getSetting, setSetting,
  listBlogTemplates, createBlogTemplate, updateBlogTemplate, deleteBlogTemplate,
} from '../../../lib/ipc'
import { SettingGroup } from '../components/SettingGroup'
import { SettingRow } from '../components/SettingRow'
import { SettingSelectControl } from '../components/SettingSelectControl'
import { NumberFieldControl } from '../components/fields/NumberFieldControl'

const WEEKDAY_LABELS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const WEEKDAY_OPTIONS = WEEKDAY_LABELS.map((label, i) => ({ id: String(i), label: `每周${label}`, isDefault: i === 0 }))
type MonthlyMode = 'first' | 'last' | 'fixed'

/**
 * 设置 → 博客：周期总结日规则（从总结面板迁出）+ 博客模板管理。
 * v3.67.0：行式设置项；模板管理作为分组卡内的自定义区块。
 */
export function BlogView() {
  // ---- 总结日设置 ----
  const [weeklyDay, setWeeklyDay] = useState(0)
  const [monthlyMode, setMonthlyMode] = useState<MonthlyMode>('last')
  const [monthlyFixedDay, setMonthlyFixedDay] = useState(1)

  useEffect(() => {
    void Promise.all([
      getSetting('summaryWeeklyDay'),
      getSetting('summaryMonthlyMode'),
      getSetting('summaryMonthlyFixedDay'),
    ]).then(([w, m, f]) => {
      setWeeklyDay(Number(w ?? 0))
      setMonthlyMode((m as MonthlyMode) || 'last')
      setMonthlyFixedDay(Number(f ?? 1))
    }).catch(console.error)
  }, [])

  // ---- 模板管理 ----
  const [templates, setTemplates] = useState<BlogTemplate[]>([])
  const [editing, setEditing] = useState<{ id: string | null; name: string; contentMd: string } | null>(null)

  const loadTemplates = useCallback(() => {
    void listBlogTemplates().then(setTemplates).catch(console.error)
  }, [])

  useEffect(() => { loadTemplates() }, [loadTemplates])

  const startCreate = () => setEditing({ id: null, name: '', contentMd: '' })
  const startEdit = (t: BlogTemplate) => setEditing({ id: t.id, name: t.name, contentMd: t.contentMd })

  const saveEditing = async () => {
    if (!editing || !editing.name.trim()) return
    try {
      if (editing.id) await updateBlogTemplate(editing.id, { name: editing.name, contentMd: editing.contentMd })
      else await createBlogTemplate({ name: editing.name, contentMd: editing.contentMd })
      setEditing(null)
      loadTemplates()
    } catch (e) { console.error(e) }
  }

  const removeTemplate = async (id: string) => {
    try {
      await deleteBlogTemplate(id)
      loadTemplates()
    } catch (e) { console.error(e) }
  }

  return (
    <>
      <SettingGroup
        title="周期总结"
        description="命中总结日的博文会在文末附上周 / 月统计与下期任务面板；同一天同时命中周、月总结时优先显示月总结。"
      >
        <SettingRow
          anchor="blog.summaryWeeklyDay"
          label={
            <span className="flex items-center gap-1.5">
              <CalendarCheck2 size={14} className="text-[var(--text-muted)]" /> 周总结日
            </span>
          }
          control={
            <SettingSelectControl
              label="周总结日"
              value={String(weeklyDay)}
              onChange={(v) => { const n = Number(v); setWeeklyDay(n); void setSetting('summaryWeeklyDay', n) }}
              options={WEEKDAY_OPTIONS}
            />
          }
        />
        <SettingRow
          anchor="blog.summaryMonthlyMode"
          label="月总结日"
          control={
            <SettingSelectControl
              label="月总结日"
              value={monthlyMode}
              onChange={(v) => { const mode = v as MonthlyMode; setMonthlyMode(mode); void setSetting('summaryMonthlyMode', mode) }}
              options={[
                { id: 'first', label: '每月第一天', desc: '总结上个自然月' },
                { id: 'last', label: '每月最后一天', desc: '总结当月', isDefault: true },
                { id: 'fixed', label: '每月固定日', desc: '统计近 30 天' },
              ]}
            />
          }
        />
        {monthlyMode === 'fixed' && (
          <SettingRow
            anchor="blog.summaryMonthlyFixedDay"
            label="固定日期"
            description={`每月 ${monthlyFixedDay} 号为月总结日（1–28）。`}
            control={
              <NumberFieldControl
                value={monthlyFixedDay}
                onCommit={(v) => { setMonthlyFixedDay(v); void setSetting('summaryMonthlyFixedDay', v) }}
                min={1}
                max={28}
                step={1}
                unit="号"
                presets={[1, 5, 10, 15, 20, 25, 28]}
                defaultValue={1}
                label="月总结固定日期"
              />
            }
          />
        )}
      </SettingGroup>

      <div data-setting-anchor="blog.templates">
        <SettingGroup title="博客模板" description="写日记时点工具栏「模板」一键套用。">
          <div className="px-[18px] pb-[14px] pt-1">
            {/* 编辑 / 新建表单 */}
            {editing && (
              <div className="mb-3 space-y-3 rounded-lg border border-[var(--accent)]/40 bg-[var(--bg-primary)] p-3">
                <div className="flex items-center gap-2">
                  <input
                    autoFocus
                    value={editing.name}
                    onChange={e => setEditing(prev => prev ? { ...prev, name: e.target.value } : prev)}
                    placeholder="模板名称，如：简单日记"
                    maxLength={30}
                    className="h-[30px] min-w-0 flex-1 rounded-md border border-[var(--border-color)] bg-[var(--input-bg)] px-2.5 text-[12.5px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-disabled)] focus:border-[var(--accent)]"
                  />
                  <button onClick={() => void saveEditing()} disabled={!editing.name.trim()} className="flex h-[30px] items-center gap-1 rounded-md bg-[var(--accent)] px-3 text-[12px] text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-40">
                    <Check size={13} /> 保存
                  </button>
                  <button onClick={() => setEditing(null)} className="grid size-[30px] place-items-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]" aria-label="取消编辑">
                    <X size={14} />
                  </button>
                </div>
                <textarea
                  value={editing.contentMd}
                  onChange={e => setEditing(prev => prev ? { ...prev, contentMd: e.target.value } : prev)}
                  placeholder={'模板内容（Markdown）…\n例如：\n## 今日完成\n- \n\n## 明日计划\n- '}
                  rows={10}
                  className="w-full resize-y rounded-md border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2.5 font-mono text-[13px] leading-6 text-[var(--text-primary)] outline-none placeholder:text-[var(--text-disabled)] focus:border-[var(--accent)]"
                />
              </div>
            )}

            {/* 模板列表 */}
            <div className="space-y-1.5">
              {!editing && (
                <button
                  onClick={startCreate}
                  className="mb-2 flex items-center gap-1.5 rounded-md border border-dashed border-[var(--border-color)] px-3 py-1.5 text-[12px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <Plus size={13} /> 新建模板
                </button>
              )}
              {templates.length === 0 && !editing ? (
                <p className="py-2 text-[12px] text-[var(--text-disabled)]">还没有模板。</p>
              ) : (
                templates.map(t => (
                  <div key={t.id} className="group flex items-center gap-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] px-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] text-[var(--text-primary)]">{t.name}</div>
                      <div className="truncate text-[10px] text-[var(--text-muted)]">
                        {(t.contentMd || '').replace(/[#*`>\-\n]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || '空模板'}
                      </div>
                    </div>
                    <button onClick={() => startEdit(t)} className="shrink-0 rounded p-1.5 text-[var(--text-muted)] opacity-0 transition-opacity hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] group-hover:opacity-100" data-tip="编辑" aria-label="编辑模板">
                      <PencilLine size={14} />
                    </button>
                    <button onClick={() => void removeTemplate(t.id)} className="shrink-0 rounded p-1.5 text-[var(--text-muted)] opacity-0 transition-opacity hover:bg-[#e8112320] hover:text-[var(--danger)] group-hover:opacity-100" data-tip="删除" aria-label="删除模板">
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </SettingGroup>
      </div>
    </>
  )
}
