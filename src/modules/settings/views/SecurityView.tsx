import { useMemo } from 'react'
import { useSettings } from '../../../lib/SettingsContext'
import { SettingGroup, SettingsPageHeader } from '../components/SettingGroup'
import { SettingRow } from '../components/SettingRow'
import { SettingSwitch } from '../../../components/shared/SettingSwitch'

/**  插件安全等级（固定顺序，UI toggle 写入时也按此序拼接） */
const LEVEL_ORDER = ['S', 'A', 'B', 'C'] as const
type LevelKey = typeof LEVEL_ORDER[number]

/** 设置 → 安全与隐私：删除确认 / 插件安全（v3.67.0 行式设置项） */
export function SecurityView() {
  const { s, update } = useSettings()

  /** 当前启用的等级集合（来自 settings 字符串 'S,A,B'） */
  const levelsStr = s.pluginAllowedLevels ?? 'S,A,B'
  const selectedLevels = useMemo(
    () => new Set<LevelKey>(levelsStr.split(',').map(t => t.trim().toUpperCase()).filter(t => (LEVEL_ORDER as readonly string[]).includes(t)) as LevelKey[]),
    [levelsStr],
  )
  const toggleLevel = (lv: LevelKey) => {
    const next = new Set(selectedLevels)
    if (next.has(lv)) next.delete(lv); else next.add(lv)
    void update('pluginAllowedLevels', LEVEL_ORDER.filter(l => next.has(l)).join(','))
  }

  return (
    <div>
      <SettingsPageHeader title="安全与隐私" />

      <div data-setting-anchor="advanced.deleteConfirm">
        <SettingGroup title="删除确认" description="关闭「跳过」即恢复删除前的确认弹窗，防止误删。">
          <SettingRow
            label="跳过博客删除确认"
            control={<SettingSwitch checked={s.skipDeleteConfirm_blog} onChange={(v) => update('skipDeleteConfirm_blog', v)} aria-label="跳过博客删除确认对话框" />}
          />
          <SettingRow
            label="跳过知识库页面删除确认"
            control={<SettingSwitch checked={s.skipDeleteConfirm_knowledge} onChange={(v) => update('skipDeleteConfirm_knowledge', v)} aria-label="跳过知识库页面删除确认对话框" />}
          />
          <SettingRow
            label="跳过目录 / 笔记本删除确认"
            control={<SettingSwitch checked={s.skipDeleteConfirm_knowledgeCategory} onChange={(v) => update('skipDeleteConfirm_knowledgeCategory', v)} aria-label="跳过目录或笔记本删除确认对话框" />}
          />
          <SettingRow
            label="跳过章节删除确认"
            control={<SettingSwitch checked={s.skipDeleteConfirm_chapter} onChange={(v) => update('skipDeleteConfirm_chapter', v)} aria-label="跳过章节删除确认对话框" />}
          />
          {/* v3.2.0 第 20 项：AI 教学「画像更新建议」里删除类条目的二次确认 */}
          <SettingRow
            label="跳过画像更新删除确认"
            control={<SettingSwitch checked={s.skipProfileDeleteConfirm} onChange={(v) => update('skipProfileDeleteConfirm', v)} aria-label="跳过画像更新删除确认对话框" />}
          />
        </SettingGroup>
      </div>

      <SettingGroup title="插件安全">
        <SettingRow
          anchor="security.pluginLevels"
          label="允许的插件安全等级"
          description={selectedLevels.has('C')
            ? 'C 级能力插件将按模块逐项申请授权。'
            : '勾上 C 表示愿意逐项授权能力插件。'}
          control={
            <div role="group" aria-label="允许的插件安全等级" className="flex w-[200px] max-w-full items-center gap-1">
              {LEVEL_ORDER.map(lv => {
                const on = selectedLevels.has(lv)
                return (
                  <button
                    key={lv}
                    type="button"
                    onClick={() => toggleLevel(lv)}
                    aria-pressed={on}
                    className={`h-[28px] min-w-0 flex-1 rounded border text-[11.5px] transition-colors ${
                      on
                        ? lv === 'C'
                          ? 'border-[var(--warning)] bg-[var(--warning)]/10 text-[var(--warning)]'
                          : 'border-[var(--accent)] bg-[var(--bg-selected)] text-[var(--text-primary)]'
                        : 'border-[var(--border-color)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                    }`}
                    data-tip={
                      lv === 'C' ? 'C 级能力插件需逐项授权' :
                      lv === 'S' ? 'S 级（系统级）' :
                      lv === 'A' ? 'A 级（高权限）' : 'B 级（普通）'
                    }
                  >
                    {lv} 级
                  </button>
                )
              })}
            </div>
          }
        />
        <SettingRow
          anchor="security.pluginSignature"
          label="市场插件强制签名校验"
          control={<SettingSwitch checked={!!s.pluginRequireSignature} onChange={(v) => update('pluginRequireSignature', v)} aria-label="市场插件强制签名校验" />}
        />
        <div data-setting-anchor="security.pluginKeys" className="border-t border-[var(--border-color)] px-[18px] py-[13px]">
          <div className="text-[13.5px] leading-snug text-[var(--text-primary)]">受信公钥 keyring</div>
          <div className="mt-0.5 text-[11.5px] leading-relaxed text-[var(--text-muted)]">JSON 或 keyId=公钥 列表，用于校验插件签名。</div>
          <textarea
            value={s.pluginTrustedKeys ?? ''}
            onChange={(e) => update('pluginTrustedKeys', e.target.value)}
            rows={3}
            spellCheck={false}
            placeholder='JSON（如 {"author1":"公钥"}）或 keyId=公钥 逗号分隔'
            className="mt-2 w-full resize-y rounded-md border border-[var(--border-color)] bg-[var(--input-bg)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            aria-label="受信公钥 keyring"
          />
        </div>
      </SettingGroup>
    </div>
  )
}
