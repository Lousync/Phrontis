import { useEffect, useState } from 'react'
import { Sun, Moon, Flame } from 'lucide-react'
import { useSettings } from '../../../lib/SettingsContext'
import { THEME_OPTIONS, BLOG_SIZE_OPTIONS, KNOWLEDGE_SIDEBAR_SIZE_OPTIONS, applyThemeClass } from '../../../lib/settings'
import { formatMinute, phaseFor } from '../../../lib/daycycleTheme'
import { setDaycycleTimeOverride } from '../../../lib/daycycleEngine'
import { PluginIcon, IconPreview } from '../../../components/shared/ModuleIcons'
import { HelpHint } from '../../../components/shared/HelpHint'
import { ensurePluginThemeStyles, type PluginThemeWithVars } from '../../../lib/pluginService'
import { readFxKind, type ThemeFxKind } from '../../../components/shared/ThemeFxLayer'
import { BUILTIN_ICON_PACKS, usePluginIconPacks, type IconModuleId } from '../../../lib/sidebarIcons'
import { pluginListDeleteFxSkins } from '../../../lib/ipc'
import { SettingGroup, SettingsPageHeader } from '../components/SettingGroup'
import { SettingRow } from '../components/SettingRow'
import { SettingSelectControl } from '../components/SettingSelectControl'
import { SettingSwitch } from '../../../components/shared/SettingSwitch'
import type { DeleteFxSkin } from '../../../types'

const THEME_ICONS: Record<string, React.ReactNode> = {
  dark:  <Moon size={24} />,
  light: <Sun size={24} />,
}
const THEME_DESCS: Record<string, string> = {
  dark:  'VS Code 风格深色配色，适合夜间使用',
  light: '明亮清爽的浅色配色，适合日间使用',
}

const DENSITY_OPTIONS = [
  { id: 'low', label: '疏' },
  { id: 'mid', label: '中' },
  { id: 'high', label: '密' },
] as const

/** 行内分段控件（右列 260px 内自适应；不复用旧版下方控件形态） */
function Segmented<T extends string>({
  value, options, onChange, ariaLabel, width = 160,
}: {
  value: T
  options: readonly { id: T; label: string }[]
  onChange: (v: T) => void
  ariaLabel: string
  width?: number
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="flex max-w-full items-center gap-0.5 rounded-md border border-[var(--border-color)] bg-[var(--input-bg)] p-0.5"
      style={{ width }}
    >
      {options.map(o => {
        const active = value === o.id
        return (
          <button
            key={o.id}
            type="button"
            onClick={() => onChange(o.id)}
            aria-pressed={active}
            className={`h-[24px] min-w-0 flex-1 rounded px-1 text-[11.5px] transition-colors ${
              active
                ? 'bg-[var(--bg-selected)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/** 设置 → 外观：主题 / 特效 / 皮肤 / 图标 / 密度 / 彩蛋（v3.67.0 行式设置项） */
export function AppearanceView() {
  const { s, update } = useSettings()
  const [pluginThemes, setPluginThemes] = useState<PluginThemeWithVars[]>([])
  const [eggInput, setEggInput] = useState('')
  // 昼夜主题预览时间：拖动时只更新引擎（立即看到效果），松手 / 失焦 / 按键结束才落盘，
  // 避免 range 的每次 input 都走一次 settings IPC 写文件。
  const [timeDraft, setTimeDraft] = useState<number | null>(null)
  // 彩蛋:输入正确口令激活角标;输入其他值确认则还原(隐式开关),界面无任何标注
  const applyEgg = () => { update('badgeEggActivated', eggInput === 'YHAz'); setEggInput('') }
  const pluginIconPacks = usePluginIconPacks()

  const [fxSkins, setFxSkins] = useState<DeleteFxSkin[]>([])
  useEffect(() => {
    let alive = true
    pluginListDeleteFxSkins().then(list => alive && setFxSkins(list)).catch(() => {})
    return () => { alive = false }
  }, [])
  const fxSkinOptions = [
    { id: 'builtin', name: '内置红色进度条', desc: '纯红色吞噬进度条 · 与删除进度同步' },
    ...fxSkins.map(s => ({ id: s.id || s.pluginId || '', name: s.name || s.pluginId || '', desc: `来自插件「${s.pluginId}」` })),
  ]

  const iconPacks = [
    ...BUILTIN_ICON_PACKS.map(p => ({ id: p.id, label: p.label, desc: '' })),
    ...pluginIconPacks.map(p => ({ id: p.id, label: p.label, desc: `来自插件「${p.pluginName}」` })),
  ]
  // 预览用的模块抽样
  const PREVIEW_MODULES: IconModuleId[] = ['blog', 'schedule', 'knowledge', 'toolbox', 'moments']

  useEffect(() => {
    ensurePluginThemeStyles().then(setPluginThemes).catch(() => {})
    // 插件模块安装/启禁/卸载主题插件后同步刷新
    const refresh = () => { ensurePluginThemeStyles().then(setPluginThemes).catch(() => {}) }
    window.addEventListener('plugins-changed', refresh)
    return () => window.removeEventListener('plugins-changed', refresh)
  }, [])

  const allThemes: { id: string; label: string; desc: string; icon: React.ReactNode }[] = [
    ...THEME_OPTIONS.map(t => ({ id: t.id, label: t.label, desc: THEME_DESCS[t.id] || '', icon: THEME_ICONS[t.id] || <Sun size={24} /> })),
    ...pluginThemes.map(t => ({ id: t.id, label: t.name, desc: `来自插件「${t.pluginName}」`, icon: <PluginIcon size={24} /> })),
  ]

  // 主题氛围特效（docs/theme-fx-design.md §4.3）：仅当前激活主题声明了 --theme-fx 时显示。
  // 真相源 = html 计算样式（readFxKind，与 ThemeFxLayer 同一份判定）—— 不再用 pluginThemes
  // 异步列表 find(s.theme)：插件列表未就绪/查询失败时区块会消失（2026-09-28 用户报「时有时无」），
  // 且那套判定不随主题切换重查。主题 class 是 settings 载入后异步挂上的，MutationObserver 跟拍。
  const [fxKind, setFxKind] = useState<ThemeFxKind | null>(null)
  useEffect(() => {
    const read = () => setFxKind(readFxKind())
    read()
    const mo = new MutationObserver(read)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    window.addEventListener('plugins-changed', read)
    return () => { mo.disconnect(); window.removeEventListener('plugins-changed', read) }
  }, [])
  const fxOn = s.themeFxEnabled !== false

  // 昼夜主题预览时间：-1 = 跟随本机时间；拖动时用 draft 立即反馈，松手才写设置。
  // 存量 settings.json 没有该键时按 -1（实时）处理，避免 range 的 value 变成 undefined。
  const nowMinute = (): number => {
    const d = new Date()
    return d.getHours() * 60 + d.getMinutes()
  }
  const timeOverride = typeof s.daycycleTimeOverride === 'number' ? s.daycycleTimeOverride : -1
  const timeLive = timeOverride < 0
  const shownMinute = timeDraft ?? (timeLive ? nowMinute() : timeOverride)
  const previewDaycycleTime = (minute: number): void => {
    setTimeDraft(minute)
    setDaycycleTimeOverride(minute)
  }
  const commitDaycycleTime = (minute: number): void => {
    setTimeDraft(null)
    update('daycycleTimeOverride', minute)
  }
  const followRealTime = (): void => {
    setTimeDraft(null)
    setDaycycleTimeOverride(null)
    update('daycycleTimeOverride', -1)
  }

  return (
    <div>
      <SettingsPageHeader title="外观" />

      <SettingGroup title="主题">
        <SettingRow
          anchor="appearance.theme"
          label="应用主题"
          description="深色 / 浅色配色，以及插件提供的主题包。"
          control={
            <SettingSelectControl
              label="应用主题"
              value={s.theme}
              onChange={id => { update('theme', id); applyThemeClass(id) }}
              options={allThemes.map(t => ({
                id: t.id,
                label: t.label,
                desc: t.desc,
                icon: <span className="[&>svg]:h-[18px] [&>svg]:w-[18px]">{t.icon}</span>,
                isDefault: t.id === 'dark',
              }))}
            />
          }
        />

        {/* 昼夜动态 · 专注模式降特效（2026-11-11）+ 预览时间（仅开发版）：只在 daycycle 主题下出现 */}
        {s.theme === 'daycycle' && (
          <>
            <SettingRow
              anchor="appearance.daycycleFocusDim"
              label="专注模式降低特效"
              description="禅模式与番茄钟专注阶段自动降低粒子强度。"
              control={
                <SettingSwitch checked={s.daycycleFocusDim !== false} onChange={(v) => update('daycycleFocusDim', v)} aria-label="专注模式降低特效" />
              }
            />

            {import.meta.env.DEV && (
              <SettingRow
                anchor="appearance.daycycleTime"
                label={
                  <span className="flex items-center gap-1.5">
                    预览时间
                    <HelpHint text="拖动可把昼夜主题冻结在任意时刻，检查黄昏、黎明等时段的天空暖光与文字可读性；点「实时」恢复跟随本机时间。" />
                  </span>
                }
                description={`${formatMinute(shownMinute)} · ${phaseFor(shownMinute)}${timeLive && timeDraft === null ? ' · 实时' : ''}`}
                control={
                  <div className="flex w-full items-center gap-2">
                    <input
                      type="range"
                      min={0}
                      max={1439}
                      step={1}
                      value={shownMinute}
                      onChange={(e) => previewDaycycleTime(Number(e.target.value))}
                      onPointerUp={(e) => commitDaycycleTime(Number(e.currentTarget.value))}
                      onKeyUp={(e) => {
                        if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End') {
                          commitDaycycleTime(Number(e.currentTarget.value))
                        }
                      }}
                      onBlur={(e) => {
                        if (timeDraft !== null) commitDaycycleTime(Number(e.currentTarget.value))
                      }}
                      className="min-w-0 flex-1 cursor-pointer accent-[var(--accent)]"
                      aria-label="昼夜主题预览时间"
                    />
                    <button
                      type="button"
                      onClick={followRealTime}
                      disabled={timeLive && timeDraft === null}
                      className={`shrink-0 rounded border px-2 py-1 text-[11px] transition-colors ${
                        timeLive && timeDraft === null
                          ? 'cursor-default border-[var(--border-color)] text-[var(--text-muted)]'
                          : 'border-[var(--border-color)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      实时
                    </button>
                  </div>
                }
              />
            )}
          </>
        )}
      </SettingGroup>

      {/* 主题氛围特效：仅激活主题声明了 --theme-fx（四季主题）时出现 —— docs/theme-fx-design.md §4.3 */}
      {fxKind && (
        <SettingGroup title="主题特效">
          <SettingRow
            anchor="appearance.themeFx"
            label="启用主题特效"
            description="当前主题的四季氛围粒子（工作台 / 看板）。"
            control={
              <SettingSwitch checked={fxOn} onChange={(v) => update('themeFxEnabled', v)} aria-label="启用主题特效" />
            }
          />
          {fxOn && (
            <SettingRow
              label="粒子密度"
              control={
                <Segmented
                  value={(s.themeFxDensity || 'mid') as 'low' | 'mid' | 'high'}
                  options={DENSITY_OPTIONS}
                  onChange={(v) => update('themeFxDensity', v)}
                  ariaLabel="粒子密度"
                />
              }
            />
          )}
        </SettingGroup>
      )}

      <SettingGroup title="皮肤与图标">
        <SettingRow
          anchor="appearance.deleteFx"
          label="删除动画皮肤"
          description="知识库删除条目时的吞噬特效外观。"
          control={
            <SettingSelectControl
              label="删除动画皮肤"
              value={s.deleteFxSkin}
              onChange={id => update('deleteFxSkin', id)}
              options={fxSkinOptions.map(fx => ({
                id: fx.id,
                label: fx.name,
                desc: fx.desc,
                icon: <Flame size={14} />,
                isDefault: fx.id === 'builtin',
              }))}
            />
          }
        />
        <SettingRow
          anchor="appearance.sidebarIcons"
          label="侧边栏图标风格"
          description="活动栏模块图标风格。"
          control={
            <SettingSelectControl
              label="侧边栏图标风格"
              value={s.sidebarIconStyle}
              onChange={id => update('sidebarIconStyle', id)}
              options={iconPacks.map(pack => ({
                id: pack.id,
                label: pack.label,
                desc: pack.desc || undefined,
                icon: (
                  <span className="flex items-center gap-1.5">
                    {PREVIEW_MODULES.map(m => (
                      <IconPreview key={m} moduleId={m} packId={pack.id} size={14} />
                    ))}
                  </span>
                ),
                isDefault: pack.id === 'default',
              }))}
            />
          }
        />
        <SettingRow
          anchor="appearance.assistantInputStyle"
          label="AI 助手输入样式"
          description="对话输入框的外观方案。"
          control={
            <SettingSelectControl
              label="AI 助手输入样式"
              value={typeof s.assistantInputStyle === 'string' ? s.assistantInputStyle : 'v10'}
              onChange={id => update('assistantInputStyle', id)}
              options={[
                { id: 'v10', label: '浮卡', desc: '16px 圆角 + 抬升底色 + 三层阴影；聚焦时整层阴影替换，不位移（默认）', isDefault: true },
                { id: 'v1', label: '浅灰填充', desc: '无边框浅灰底，聚焦时底色加深' },
                { id: 'v2', label: '白卡描边', desc: '白底细边框，聚焦时描边转主题色' },
                { id: 'v3', label: '白卡描边 + 光晕', desc: '描边外发光，聚焦状态最醒目' },
                { id: 'v4', label: '白卡投影', desc: '无边框靠阴影分层，聚焦时投影抬升' },
                { id: 'v5', label: '灰底胶囊', desc: '大圆角胶囊形，聚焦底色加深' },
                { id: 'v6', label: '透明底描边（内凹）', desc: '默认嵌入页面，聚焦浮现浅底' },
                { id: 'v7', label: '双层嵌套', desc: '外灰壳 + 内白输入条，聚焦内条描边' },
                { id: 'v8', label: '下划线极简', desc: '无底无框只留底线，聚焦线变主题色' },
                { id: 'v9', label: '灰底聚焦描边', desc: '平时无边框，聚焦时才显描边' },
              ]}
            />
          }
        />
      </SettingGroup>

      <SettingGroup title="密度与尺寸">
        <SettingRow
          anchor="appearance.blogCardSize"
          label="博客卡片大小"
          control={
            <Segmented
              value={s.blogCardSize}
              options={BLOG_SIZE_OPTIONS}
              onChange={(v) => update('blogCardSize', v)}
              ariaLabel="博客卡片大小"
            />
          }
        />
        <SettingRow
          anchor="appearance.knowledgeSidebarItemSize"
          label="笔记侧栏条目"
          description="最近 / 主题 / 结构三视图通用的行高与字号。"
          control={
            <Segmented
              value={s.knowledgeSidebarItemSize}
              options={KNOWLEDGE_SIDEBAR_SIZE_OPTIONS}
              onChange={(v) => update('knowledgeSidebarItemSize', v)}
              ariaLabel="笔记侧栏条目大小"
            />
          }
        />
      </SettingGroup>

      {/* 隐藏彩蛋：保持原实现「界面无任何标注」——裸输入 + 确定，不设分组标题 / 行标签。 */}
      <div className="flex items-center gap-2 px-[18px] py-[13px]">
        <input
          value={eggInput}
          onChange={e => setEggInput(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') applyEgg() }}
          placeholder="输入口令"
          aria-label="隐藏彩蛋口令"
          spellCheck={false}
          className="h-[30px] w-[180px] max-w-full rounded-md border border-[var(--border-color)] bg-[var(--input-bg)] px-2 text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
        />
        <button
          type="button"
          onClick={applyEgg}
          className="h-[30px] shrink-0 rounded-md border border-[var(--border-color)] px-2.5 text-[11.5px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)]"
        >
          确定
        </button>
      </div>
    </div>
  )
}
