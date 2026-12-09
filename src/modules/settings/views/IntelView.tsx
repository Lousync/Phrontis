import { useCallback, useEffect, useState } from 'react'
import { Radar, Trash2 } from 'lucide-react'
import { useSettings } from '../../../lib/SettingsContext'
import { SettingSwitch } from '../../../components/shared/SettingSwitch'
import { SettingGroup } from '../components/SettingGroup'
import { SettingRow } from '../components/SettingRow'
import { SettingSelectControl } from '../components/SettingSelectControl'
import { NumberFieldControl } from '../components/fields/NumberFieldControl'
import { SOURCE_META, INTEL_SOURCE_KEYS, SECTION_META, SECTIONS } from '../../../lib/intelPure'
import type { IntelCustomSource, IntelSection } from '../../../types'
import { intelAddCustomSource, intelListCustomSources, intelRemoveCustomSource, intelToggleCustomSource } from '../../../lib/ipc'

/**
 * 设置 → 模块 › 情报（v3.12.0 / v3.13.0 报纸化，docs/intel-module-plan.md §8 + D12）。
 * 抓取节奏 / 13 源开关 / 体量控制 / 自定义 RSS 源编辑器；抓取器与 scheduler 一律 getSetting('intel.*') 取值（不硬编码）。
 * 每行挂 data-setting-anchor（模块顶栏 ⚙ 与设置搜索共用锚点）。
 */
export function IntelView() {
  const { s, update } = useSettings()
  const [customs, setCustoms] = useState<IntelCustomSource[]>([])
  const [draft, setDraft] = useState({ name: '', url: '', section: 'tech' as IntelSection })
  const [adding, setAdding] = useState(false)
  const [addError, setAddError] = useState('')

  const reloadCustoms = useCallback(async () => {
    try { setCustoms(await intelListCustomSources()) } catch { /* 无仓库时保持空 */ }
  }, [])
  useEffect(() => { void reloadCustoms() }, [reloadCustoms])

  const addCustom = useCallback(async () => {
    setAdding(true)
    setAddError('')
    try {
      const r = await intelAddCustomSource(draft)
      if (r.ok) { setDraft({ name: '', url: '', section: 'tech' }); await reloadCustoms() }
      else setAddError(r.error)
    } catch (err) {
      setAddError(String((err as Error)?.message ?? err).slice(0, 120))
    } finally {
      setAdding(false)
    }
  }, [draft, reloadCustoms])

  return (
    <>
      <SettingGroup title="抓取与体量">
        <SettingRow
          anchor="intel.interval"
          label="自动抓取间隔"
          description="后台按间隔自动拉新；关闭后仅手动刷新。"
          control={
            <SettingSelectControl
              label="自动抓取间隔"
              value={String(s['intel.interval'] ?? '3h')}
              onChange={v => update('intel.interval', v)}
              options={[
                { id: 'off', label: '关闭', desc: '不自动抓取，仅手动刷新' },
                { id: '1h', label: '每 1 小时', desc: '紧跟热点，请求量也最大' },
                { id: '3h', label: '每 3 小时', desc: '均衡档位（默认）', isDefault: true },
                { id: '1d', label: '每天', desc: '一天一轮，适合固定时段看资讯' },
              ]}
            />
          }
        />
        <SettingRow
          anchor="intel.limit"
          label="每源单轮上限"
          description="单次抓取每个源最多入库的条数；老条目滚动淘汰。"
          control={
            <NumberFieldControl
              value={Number(s['intel.limit'] ?? 20)}
              onCommit={(v) => update('intel.limit', v)}
              min={5}
              max={50}
              step={5}
              unit="条"
              presets={[10, 20, 30, 50]}
              defaultValue={20}
              label="每源单轮上限"
            />
          }
        />
        <SettingRow
          anchor="intel.filter"
          label="拦截营销与低质内容"
          description="命中营销特征词的条目在入库前拦截。"
          control={<SettingSwitch checked={s['intel.filter'] !== false} onChange={(v) => update('intel.filter', v)} aria-label="拦截营销与低质内容" />}
        />
        <SettingRow
          anchor="intel.keep"
          label="条目保留天数"
          description="超期未收藏的条目自动清理。"
          control={
            <NumberFieldControl
              value={Number(s['intel.keep'] ?? 14)}
              onCommit={(v) => update('intel.keep', v)}
              min={1}
              max={90}
              step={1}
              unit="天"
              presets={[7, 14, 30, 90]}
              defaultValue={14}
              label="条目保留天数"
            />
          }
        />
        <SettingRow
          anchor="intel.hfBase"
          label="HF API 基址"
          description="大陆直连不稳时可配镜像（如 hf-mirror.com）。"
          control={
            <input
              type="text"
              value={s['intel.hfBase'] ?? 'https://huggingface.co'}
              onChange={e => update('intel.hfBase', e.target.value)}
              placeholder="https://huggingface.co"
              spellCheck={false}
              aria-label="HF API 基址"
              className="h-[30px] w-full min-w-0 rounded-md border border-[var(--border-color)] bg-[var(--input-bg)] px-2 text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
          }
        />
        <SettingRow
          anchor="intel.translateOn"
          label="卡片英文自动翻译"
          description="英文卡片标题与摘要自动补一行中文（走已配置的 LLM）。"
          control={<SettingSwitch checked={s['intel.translateOn'] !== false} onChange={(v) => update('intel.translateOn', v)} aria-label="卡片英文自动翻译" />}
        />
        <SettingRow
          anchor="intel.translateBudget"
          label="卡片翻译会话上限"
          description="本次运行最多翻译的文本条数，达到后停止。"
          control={
            <NumberFieldControl
              value={Number(s['intel.translateBudget'] ?? 300)}
              onCommit={(v) => update('intel.translateBudget', v)}
              min={50}
              max={2000}
              step={50}
              unit="条"
              presets={[100, 300, 500, 1000]}
              defaultValue={300}
              label="卡片翻译会话上限"
            />
          }
        />
      </SettingGroup>

      <SettingGroup title="数据源" description="全部免 Key 免登录；单源失败不影响其余源。">
        {INTEL_SOURCE_KEYS.map((key) => {
          const k = `intel.source.${key}` as const
          return (
            <SettingRow
              key={key}
              anchor={k}
              label={
                <span className="flex items-center gap-2">
                  <span className="size-2 shrink-0 rounded-full" style={{ background: SOURCE_META[key].fg }} />
                  {SOURCE_META[key].label}
                </span>
              }
              description={SOURCE_DESC[key] ?? ''}
              control={<SettingSwitch checked={s[k] !== false} onChange={(v) => update(k, v)} aria-label={SOURCE_META[key].label} />}
            />
          )
        })}
      </SettingGroup>

      <div data-setting-anchor="intel.customSources">
        <SettingGroup title="自定义 RSS 源" description="添加任意 RSS/Atom 地址并归入版面；随仓库走。上限 20 个，权重低于内置源。">
          <div className="space-y-2 px-[18px] pb-[14px] pt-1">
            {customs.map((c) => (
              <div key={c.id} className="flex items-center gap-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] px-3.5 py-2.5">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex items-center gap-1.5 text-[13px] text-[var(--text-primary)]">
                    <Radar size={12} className="shrink-0 text-[var(--accent)]" />
                    <span className="truncate">{c.name}</span>
                    <span className="shrink-0 rounded bg-[var(--bg-tertiary)] px-1.5 py-[1px] text-[10px] text-[var(--text-muted)]">{SECTION_META[c.section].label}</span>
                  </span>
                  <span className="truncate text-[11px] text-[var(--text-muted)]" data-tip={c.url} aria-label={c.url}>{c.url}</span>
                </span>
                <SettingSwitch
                  checked={c.enabled}
                  onChange={() => { void intelToggleCustomSource(c.id).then(() => reloadCustoms()) }}
                  aria-label={`启用 ${c.name}`}
                />
                <button
                  onClick={() => { void intelRemoveCustomSource(c.id).then(() => reloadCustoms()) }}
                  data-tip="删除该自定义源" aria-label="删除该自定义源"
                  className="flex size-6 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-tertiary)] hover:text-[var(--danger)]"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}

            {/* 行内添加（铁律 25：常规表单不开弹窗） */}
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-[var(--border-color)] px-3.5 py-2.5">
              <input
                type="text"
                value={draft.name}
                onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                placeholder="名称（如 财新·一周）"
                aria-label="自定义源名称"
                className="h-[30px] w-[150px] rounded-md border border-[var(--border-color)] bg-[var(--input-bg)] px-2 text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
              <input
                type="text"
                value={draft.url}
                onChange={(e) => setDraft((d) => ({ ...d, url: e.target.value }))}
                placeholder="https://…/feed.xml（RSS/Atom）"
                aria-label="自定义源地址"
                className="h-[30px] min-w-[220px] flex-1 rounded-md border border-[var(--border-color)] bg-[var(--input-bg)] px-2 text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
              <select
                value={draft.section}
                onChange={(e) => setDraft((d) => ({ ...d, section: e.target.value as IntelSection }))}
                aria-label="归入版面"
                className="h-[30px] rounded-md border border-[var(--border-color)] bg-[var(--input-bg)] px-2 text-[12px] text-[var(--text-primary)] outline-none"
              >
                {SECTIONS.map((sec) => <option key={sec} value={sec}>{SECTION_META[sec].label}</option>)}
              </select>
              <button
                onClick={() => { void addCustom() }}
                disabled={adding || customs.length >= 20}
                data-tip={customs.length >= 20 ? '已达上限 20 个' : '添加该源'} aria-label={customs.length >= 20 ? '已达上限 20 个' : '添加该源'}
                className="h-[30px] shrink-0 rounded-md border border-[var(--accent)] px-3 text-[12px] text-[var(--accent)] transition-colors hover:bg-[var(--accent)]/10 disabled:cursor-default disabled:opacity-40"
              >
                添加
              </button>
            </div>
            {addError && <p className="text-[11.5px] text-[var(--danger)]">{addError}</p>}
            {customs.length === 0 && !addError && (
              <p className="text-[11px] text-[var(--text-muted)]">还没有自定义源；添加后下一轮「刷新」即抓取其内容。</p>
            )}
          </div>
        </SettingGroup>
      </div>
    </>
  )
}

const SOURCE_DESC: Record<string, string> = {
  github: '最近 7 天创建、Star 增长最快的仓库（官方 Search API，免 Key）',
  hn: 'Algolia 官方 API，热门讨论 + Show HN',
  arxiv: 'cs 类目最新论文，摘要走专用提取路径',
  openalex: '全学科开放学术索引，免 Key',
  weekly: 'ruanyf/weekly 最新一期内的文章与工具链接（GitHub API）',
  hf: '社区点赞筛选的每日 AI 论文；API 基址可配镜像',
  labs: 'DeepMind / OpenAI 官方 RSS + Anthropic 页面解析，标题前缀区分',
  qbitai: '中文 AI 资讯（官方 RSS，大陆可达）',
  cnblogs: '首页最新技术博客（官方 Atom）',
  csdn: '人工智能频道最新文章（公开页面解析）',
  chinanews: '时政·国内版面（滚动要闻 RSS）',
  chinanews_world: '国际版面（国际频道 RSS）',
  wallstcn: '财经版面（全球快讯 API，纯文快讯）',
}
