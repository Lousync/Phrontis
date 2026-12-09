import { useEffect, useRef, useState } from 'react'
import { pluginGetSettingsSchema, pluginGetSettingValues, pluginSetSettingValue } from '../../lib/ipc'
import { showToast } from '../../lib/toast'
import { SettingSwitch } from '../../components/shared/SettingSwitch'
import { SettingRow } from '../settings/components/SettingRow'
import type { PluginSettingItem } from '../../types'

/**
 * 插件声明式设置表单（v3.67.0 迁入设置窗口的插件页）。
 *
 * schema 由主进程做类型白名单校验，值落插件私有存储；插件侧用既有读取接口取值。
 * 宿主只负责渲染行式控件，不在插件页另造一套保存逻辑。
 * 无声明时整节不渲染，由插件页显示「该插件没有声明设置」。
 */
export function PluginSettingsForm({ pluginId, onSchemaChange }: {
  pluginId: string
  /** schema 加载完成后的回传（插件页据此显示空态 / 做搜索锚点） */
  onSchemaChange?: (schema: PluginSettingItem[]) => void
}) {
  const [schema, setSchema] = useState<PluginSettingItem[]>([])
  const [values, setValues] = useState<Record<string, unknown>>({})
  const schemaCbRef = useRef(onSchemaChange)
  schemaCbRef.current = onSchemaChange

  useEffect(() => {
    let alive = true
    setSchema([])
    setValues({})
    Promise.all([pluginGetSettingsSchema(pluginId), pluginGetSettingValues(pluginId)])
      .then(([s, v]) => {
        if (!alive) return
        const nextSchema = s.schema ?? []
        setSchema(nextSchema)
        setValues(v.values ?? {})
        schemaCbRef.current?.(nextSchema)
      })
      .catch(() => {
        if (!alive) return
        setSchema([])
        schemaCbRef.current?.([])
      })
    return () => { alive = false }
  }, [pluginId])

  if (schema.length === 0) return null

  const change = (key: string, value: unknown) => {
    setValues(prev => ({ ...prev, [key]: value }))
    void pluginSetSettingValue(pluginId, key, value)
      .then(r => {
        if (!r.ok) {
          showToast({ type: 'error', message: r.error || '保存失败' })
          void pluginGetSettingValues(pluginId).then(v => setValues(v.values ?? {})).catch(() => null)
        }
      })
      .catch(() => null)
  }

  const optionEntry = (o: Record<string, unknown> | string): { value: string; label: string } =>
    typeof o === 'string' ? { value: o, label: o } : { value: String(o.value ?? ''), label: String(o.label ?? o.value ?? '') }

  return (
    <>
      {schema.map(it => {
        const value = values[it.key] ?? it.default
        return (
          <SettingRow
            key={it.key}
            anchor={`plugin:${pluginId}:${it.key}`}
            label={it.label}
            description={it.desc}
            control={it.type === 'boolean' ? (
              <SettingSwitch
                checked={Boolean(value)}
                onChange={next => change(it.key, next)}
                aria-label={it.label}
              />
            ) : it.type === 'select' ? (
              <select
                value={String(value ?? '')}
                onChange={e => change(it.key, e.target.value)}
                className="w-full max-w-[260px] rounded-md border border-[var(--border-color)] bg-[var(--input-bg)] px-2.5 py-1.5 text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              >
                {(it.options ?? []).map((o, i) => {
                  const oe = optionEntry(o)
                  return <option key={`${oe.value}-${i}`} value={oe.value}>{oe.label}</option>
                })}
              </select>
            ) : it.type === 'number' ? (
              <input
                type="number"
                value={String(value ?? '')}
                onChange={e => {
                  const n = Number(e.target.value)
                  if (Number.isFinite(n)) change(it.key, n)
                }}
                className="w-[160px] rounded-md border border-[var(--border-color)] bg-[var(--input-bg)] px-2.5 py-1.5 text-right text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            ) : (
              <input
                type="text"
                value={String(value ?? '')}
                onChange={e => change(it.key, e.target.value)}
                maxLength={200}
                className="w-full max-w-[260px] rounded-md border border-[var(--border-color)] bg-[var(--input-bg)] px-2.5 py-1.5 text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            )}
          />
        )
      })}
    </>
  )
}
