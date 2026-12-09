import { useState, useEffect, type ReactNode } from 'react'
import { FolderTree, GraduationCap, Trash2 } from 'lucide-react'
import { useSettings } from '../../../lib/SettingsContext'
import { HelpHint } from '../../../components/shared/HelpHint'
import { SettingGroup } from '../components/SettingGroup'
import { SettingRow } from '../components/SettingRow'

/**
 * 设置 → AI → 教学。
 *
 * 迁入理由：它们本来就是 AI 设置（会话产物目录、删除联动），
 * 留在「模块设置」里造成 AI 设置分散在两处，找模型配置的人不会往模块设置翻。
 * 同时补 anchor —— 此前 aiTeachRootDir / aiTeachDeleteSessionFolder 是 ui:true 却无 anchor，
 * 被设置搜索静默排除（搜不到等于不存在）。
 *
 * 视觉转写模型不在本页：它是「模型」页「场景分配」里的一个槽位，
 * 和另外几个模型放在一起才看得懂（见页尾指路）。
 */
export function AiTeachingView() {
  const { s, update } = useSettings()
  const [rootDir, setRootDir] = useState(s.aiTeachRootDir || 'AI教学')

  useEffect(() => { setRootDir(s.aiTeachRootDir || 'AI教学') }, [s.aiTeachRootDir])

  const commitRootDir = () => {
    const v = rootDir.trim()
    if (!v || v === s.aiTeachRootDir) { setRootDir(s.aiTeachRootDir); return }
    // 合法性（单段目录名）由主进程最终校验；这里先行拦截明显非法输入并回退显示
    if (/[\\/:*?"<>|]/.test(v) || v === '.' || v === '..') { setRootDir(s.aiTeachRootDir); return }
    update('aiTeachRootDir', v)
  }

  return (
    <div className="space-y-3">
      <SettingGroup
        title={(
          <span className="flex items-center gap-1.5">
            AI 教学
            <HelpHint text="每个对话在仓库中拥有独立的产物文件夹，AI 生成的讲义与产物均存放于此。" />
          </span>
        )}
      >
        <div data-setting-anchor="aiTeach.rootDir">
          <SettingRow
            label={<RowLabel icon={<FolderTree size={14} />} label="产物根目录" hint="位于当前仓库根目录下；重命名会一并迁移已有文件夹，迁移失败时保留原目录并给出提示。" />}
            control={(
              <input
                value={rootDir}
                onChange={e => setRootDir(e.target.value)}
                onBlur={commitRootDir}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLInputElement).blur() } }}
                placeholder="AI教学"
                className="w-full max-w-[260px] rounded-md border border-[var(--border-color)] bg-[var(--input-bg)] px-2.5 py-1.5 text-[13px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            )}
          />
        </div>

        <div data-setting-anchor="aiTeach.deleteSessionFolder">
          <SettingRow
            label={<RowLabel icon={<Trash2 size={14} />} label="删除会话时文件夹处理" hint="仅管理仓库中的产物文件夹；删除操作移入系统回收站，可还原。" />}
            control={(
              <select
                value={s.aiTeachDeleteSessionFolder}
                onChange={e => update('aiTeachDeleteSessionFolder', e.target.value)}
                className="w-full max-w-[260px] rounded-md border border-[var(--border-color)] bg-[var(--input-bg)] px-2.5 py-1.5 text-[13px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              >
                <option value="ask">每次询问</option>
                <option value="keep">保留文件夹</option>
                <option value="delete">一并删除（进回收站）</option>
              </select>
            )}
          />
        </div>

        <div data-setting-anchor="aiTeach.lectureStyle">
          <SettingRow
            label={<RowLabel icon={<GraduationCap size={14} />} label="讲课节奏" hint="小步引导：每条回答只讲一个台阶，讲完给一个具体检查问题并停下，等学生回答后再继续；整段精讲：一个知识点一次讲完（旧行为）。" />}
            control={(
              <select
                value={s.aiTeachLectureStyle}
                onChange={e => update('aiTeachLectureStyle', e.target.value)}
                className="w-full max-w-[260px] rounded-md border border-[var(--border-color)] bg-[var(--input-bg)] px-2.5 py-1.5 text-[13px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              >
                <option value="stepwise">小步引导（推荐）</option>
                <option value="expanded">整段精讲</option>
              </select>
            )}
          />
        </div>
      </SettingGroup>

      {/* 指路句刻意常显：收进 ⓘ 就等于没指 —— 用户不会去悬停一个他不知道自己该找什么的提示。 */}
      <p className="px-1 text-[11.5px] leading-relaxed text-[var(--text-muted)]">
        图片视觉转写模型不在本页 —— 它是「模型」页「场景分配」里的一个槽位，和另外几个模型放在一起才看得懂。
      </p>
    </div>
  )
}

/** 行标签：图标 + 名称 + 行级 ⓘ（不套 `<label>`：ⓘ 是按钮，套在 label 里点它会连带聚焦控件） */
function RowLabel({ icon, label, hint }: { icon: ReactNode; label: string; hint?: string }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <span className="shrink-0 text-[var(--text-muted)]">{icon}</span>
      <span className="truncate">{label}</span>
      {hint ? <HelpHint text={hint} /> : null}
    </span>
  )
}
