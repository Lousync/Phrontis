import { useSettings } from '../../../lib/SettingsContext'
import { FONT_OPTIONS, FONT_CSS_MAP } from '../../../lib/settings'
import { HelpHint } from '../../../components/shared/HelpHint'
import { SettingGroup, SettingsPageHeader } from '../components/SettingGroup'
import { SettingRow } from '../components/SettingRow'
import { SettingSelectControl } from '../components/SettingSelectControl'
import { NumberFieldControl } from '../components/fields/NumberFieldControl'
import { SettingSwitch } from '../../../components/shared/SettingSwitch'

/** 设置 → 编辑器与阅读：字体 / 字号 / 写作模式 / 显示辅助（v3.67.0 行式设置项） */
export function EditorView() {
  const { s, update } = useSettings()

  return (
    <div>
      <SettingsPageHeader title="编辑器与阅读" />

      <SettingGroup title="字体">
        <SettingRow
          anchor="editor.font"
          label="字体样式"
          description="编辑器正文使用的字体。"
          control={
            <SettingSelectControl
              label="字体样式"
              value={s.editorFont}
              onChange={id => {
                update('editorFont', id)
                if (FONT_CSS_MAP[id]) {
                  document.documentElement.style.setProperty('--font-sans', FONT_CSS_MAP[id])
                }
              }}
              options={FONT_OPTIONS.map(f => ({
                id: f.id,
                label: f.label,
                desc: FONT_CSS_MAP[f.id].split(',')[0].replace(/'/g, ''),
                // 用该字体本身渲染预览字样，直观展示效果
                icon: <span className="text-[13px]" style={{ fontFamily: FONT_CSS_MAP[f.id] }}>Aa</span>,
                isDefault: f.id === 'system',
              }))}
            />
          }
        />
        <SettingRow
          anchor="editor.fontSize"
          label={
            <span className="flex items-center gap-1.5">
              字号
              <HelpHint text="本项只作用于源码档编辑器；即时渲染档跟随界面正文字号，与阅读态预览保持一致（整体缩放走 Ctrl +/−）。" />
            </span>
          }
          description="源码档编辑器字号（10–40px）。"
          control={
            <NumberFieldControl
              value={s.editorFontSize}
              onCommit={(v) => update('editorFontSize', v)}
              min={10}
              max={40}
              step={1}
              unit="px"
              presets={[12, 13, 14, 15, 16, 18, 20]}
              defaultValue={13}
              label="编辑器字号"
            />
          }
        />
      </SettingGroup>

      <SettingGroup title="显示">
        <SettingRow
          anchor="editor.writingMode"
          label={
            <span className="flex items-center gap-1.5">
              写作模式
              <HelpHint text="源码 = 编辑 Markdown 原文（配合标记淡化）；即时渲染 = 按排版显示，光标所在段落回到原文。两档各自记住光标位置，撤销历史不跨档。" />
            </span>
          }
          description="源码编辑原文，即时渲染按排版显示。"
          control={
            <SettingSelectControl
              label="写作模式"
              value={(s.editorWritingMode as string) ?? 'source'}
              onChange={(v) => update('editorWritingMode', v)}
              options={[
                { id: 'source', label: '源码', desc: 'Markdown 原文 + 标记淡化（既有手感）', isDefault: true },
                { id: 'live', label: '即时渲染', desc: '标题 / 加粗 / 图片 / 公式 / 表格直接出效果' },
              ]}
            />
          }
        />
        <SettingRow
          anchor="editor.lineNumbers"
          label="显示行号"
          control={
            <SettingSwitch checked={s.showLineNumbers} onChange={(v) => update('showLineNumbers', v)} aria-label="显示行号" />
          }
        />
        <SettingRow
          anchor="editor.markdownDim"
          label="Markdown 标记淡化"
          description="光标行之外的格式标记淡化显示。"
          control={
            <SettingSwitch checked={s.markdownDim} onChange={(v) => update('markdownDim', v)} aria-label="Markdown 标记淡化" />
          }
        />
        <SettingRow
          anchor="editor.treeGuides"
          label="侧栏层级参考线"
          description="编辑器 / 知识库 / AI 教学左栏多层树的层级竖线。"
          control={
            <SettingSelectControl
              label="侧栏层级参考线"
              value={(s.sidebarTreeGuides as string) ?? 'line'}
              onChange={(v) => update('sidebarTreeGuides', v)}
              options={[
                { id: 'line', label: '实线', isDefault: true },
                { id: 'dashed', label: '虚线' },
                { id: 'none', label: '关闭' },
              ]}
            />
          }
        />
        <SettingRow
          anchor="editor.folderFocus"
          label="目录聚焦样式"
          description="目录聚焦时，非当前路径分支的呈现方式。"
          control={
            <SettingSelectControl
              label="目录聚焦样式"
              value={(s.folderFocusStyle as string) ?? 'skeleton'}
              onChange={(v) => update('folderFocusStyle', v)}
              options={[
                { id: 'skeleton', label: '骨架式', desc: '其余分支保留占位条，悬停显示原名', isDefault: true },
                { id: 'hidden', label: '隐藏式', desc: '只保留当前目录链，更干净' },
              ]}
            />
          }
        />
      </SettingGroup>

      {/* AI 内联建议设置已迁往「AI 工具 → 模型」页（2026-09-20 反馈：统一设置管理） */}
    </div>
  )
}
