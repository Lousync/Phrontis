import { useState } from 'react'
import { RefreshCw, Loader2 } from 'lucide-react'
import { useSettings } from '../../../lib/SettingsContext'
import { showToast } from '../../../lib/toast'
import { aiTeachSrcSofficeProbe } from '../../../lib/ipc'
import { HelpHint } from '../../../components/shared/HelpHint'
import { SettingRow } from '../components/SettingRow'

/**
 * 设置 → AI → 工具 · 高级。
 *
 * 三项低频配置：LibreOffice 路径（pptx / docx 视觉转写的前置）、网页抓取页数、抓取间隔。
 * 外层由「高级」折叠组提供标题；这里只负责行式控件。
 *
 * ★ `data-setting-anchor` 仍以字面量写在视图里：契约脚本扫源码文本数锚点，
 *   走 props 传值两边都认不出来。
 */
const SOFFICE_SOURCE_LABEL: Record<string, string> = {
  setting: '此处填写的路径',
  env: '环境变量 SOFFICE_PATH',
  registry: 'Windows 注册表（安装器写入）',
  candidate: '常见安装位置',
  path: '系统 PATH',
}

export function AiToolsAdvanced() {
  const { s, update } = useSettings()
  // LibreOffice 探测结果：纯即时反馈，不持久化（路径本身存在设置里）
  const [sofficeProbe, setSofficeProbe] = useState<{ ok: boolean; path?: string; source?: string } | null>(null)
  const [sofficeTesting, setSofficeTesting] = useState(false)

  const testSoffice = async () => {
    if (sofficeTesting) return
    setSofficeTesting(true)
    try {
      setSofficeProbe(await aiTeachSrcSofficeProbe(s.sofficePath ?? ''))
    } catch (e) {
      showToast({ type: 'error', message: `检测失败：${(e as Error).message}` })
    } finally {
      setSofficeTesting(false)
    }
  }

  const probeText = sofficeProbe
    ? sofficeProbe.ok
      ? <>已找到：<span className="break-all text-[var(--text-secondary)]">{sofficeProbe.path}</span>（来源：{SOFFICE_SOURCE_LABEL[sofficeProbe.source ?? ''] ?? sofficeProbe.source}）</>
      : '未找到：请确认已安装 LibreOffice，或在上方填写 soffice.exe 完整路径后重新检测'
    : undefined

  return (
    <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-secondary)]">
      <div data-setting-anchor="aiTools.sofficePath">
        <SettingRow
          label={<RowLabel label="LibreOffice 路径" hint="AI 教学素材（pptx / docx）的视觉转写需先经本机 LibreOffice 转换为 PDF。留空表示自动探测（Windows 注册表、常见安装位置、系统 PATH）；安装在自定义目录时填写 soffice.exe 的绝对路径，填写后点击「检测」即可验证。" />}
          description={probeText}
          control={(
            <span className="flex w-full items-center gap-1.5">
              <input
                value={s.sofficePath ?? ''}
                onChange={e => { void update('sofficePath', e.target.value); setSofficeProbe(null) }}
                placeholder="D:\tools\LibreOffice\program\soffice.exe"
                spellCheck={false}
                className="min-w-0 flex-1 rounded border border-[var(--border-color)] bg-[var(--input-bg)] px-2.5 py-1.5 text-[12px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-disabled)] focus:border-[var(--accent)]"
              />
              <button
                type="button"
                onClick={() => { void testSoffice() }}
                disabled={sofficeTesting}
                className="flex shrink-0 items-center gap-1 rounded-md border border-[var(--border-color)] px-2.5 py-1.5 text-[12px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-50"
              >
                {sofficeTesting ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />} 检测
              </button>
            </span>
          )}
        />
      </div>

      <div data-setting-anchor="aiTools.crawlPages">
        <SettingRow
          label={<RowLabel label="单次抓取页数上限" hint="用于「展开网页」批量抓取素材；1 ~ 200。" />}
          control={(
            <input
              type="number"
              min={1}
              max={200}
              value={String(s.webCrawlMaxPages ?? 80)}
              onChange={e => { void update('webCrawlMaxPages', Math.min(200, Math.max(1, Math.floor(Number(e.target.value) || 80)))) }}
              className="w-[160px] rounded border border-[var(--border-color)] bg-[var(--input-bg)] px-2 py-1 text-right text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
          )}
        />
      </div>

      <div data-setting-anchor="aiTools.crawlDelay">
        <SettingRow
          label={<RowLabel label="每页间隔（毫秒）" hint="默认值 300，范围 0 ~ 5000；抓取间隔不宜设为 0，否则易被目标站点限流。" />}
          control={(
            <input
              type="number"
              min={0}
              max={5000}
              value={String(s.webCrawlDelayMs ?? 300)}
              onChange={e => { void update('webCrawlDelayMs', Math.min(5000, Math.max(0, Math.floor(Number(e.target.value) || 0)))) }}
              className="w-[160px] rounded border border-[var(--border-color)] bg-[var(--input-bg)] px-2 py-1 text-right text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
          )}
        />
      </div>
    </div>
  )
}

function RowLabel({ label, hint }: { label: string; hint?: string }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <span className="truncate">{label}</span>
      {hint ? <HelpHint text={hint} /> : null}
    </span>
  )
}
