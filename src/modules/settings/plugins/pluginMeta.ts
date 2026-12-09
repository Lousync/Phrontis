import { createElement, type ReactNode } from 'react'
import { Boxes, Shield, ShieldAlert, ShieldCheck } from 'lucide-react'
import type { PluginRiskLevel } from '../../../types'

/**
 * 插件元数据的唯一维护处（v3.67.0 插件中心）。
 *
 * 旧 `src/modules/plugins/index.tsx` 与新的设置插件中心共用这一份；
 * `src/modules/plugins/pluginMeta.ts` 只是转发入口，避免两边各抄一套后文案漂移。
 * 新增贡献类型 / 能力时只改这里。
 */

export const CONTRIBUTION_LABELS: Record<string, string> = {
  blogTemplates: '博客模板',
  theme: '主题',
  habitPresets: '习惯预设',
  bookmarkPresets: '网址包',
  pomodoroPresets: '番茄钟预设',
  helpDocs: '帮助文档',
  tools: '工具卡片',
  automationRule: '自动化规则',
  knowledgePages: '知识内容',
  skills: 'Skill',
  sidebarIcons: '侧边栏图标',
  deleteFx: '删除动画',
  tables: '数据表',
  views: '界面视图',
  dashboardWidgets: '看板控件',
  commands: '命令',
  settings: '插件设置',
  renderers: '代码块渲染',
  pets: '宠物品种',
  mascot: 'AI 吉祥物',
}

export const CONTRIBUTION_HINTS: Record<string, string> = {
  blogTemplates: '写博工具栏「模板」弹层中可见',
  theme: '设置 → 外观 的主题列表中可选',
  habitPresets: '点击导入后进入「习惯打卡」',
  bookmarkPresets: '点击导入后进入「网址导航」，自动去重',
  pomodoroPresets: '番茄钟面板的预设按钮组中可见',
  helpDocs: '帮助模块侧栏「插件」分类中可见',
  tools: '工具箱「插件工具」区可见',
  automationRule: '自动化规则（预留）',
  knowledgePages: '导入到知识库（创建空间 / 笔记本 / 章节 / 页面）',
  skills: '提示词技能，在「AI → 工具」中查看、停用与独立安装',
  sidebarIcons: '外观设置中的侧边栏图标风格',
  deleteFx: '外观设置中的删除动画',
  tables: '插件自有数据表，不进入宿主模块',
  views: '插件界面入口，挂载在宿主指定槽位',
  dashboardWidgets: '工作台看板中的插件控件',
  commands: '命令面板中的插件命令',
  settings: '本页的插件设置',
  renderers: '编辑器中的围栏代码块',
  pets: '桌面宠物中的插件品种',
  mascot: 'AI 输入区的吉祥物角色',
}

export const CAPABILITY_LABELS: Record<string, string> = {
  clipboard: '剪贴板写入',
  theme: '主题变量注入',
  data: '自有数据表读写',
  knowledge: '知识库访问与重刷',
  navigation: '导航跳转',
  files: '本地文件读取',
  'vault:read': '知识库检索（只读）',
  'vault:write': '仓库文件写入',
}

export const CAPABILITY_DESCS: Record<string, string> = {
  clipboard: '允许插件将内容（如生成的密码）复制到系统剪贴板',
  theme: '允许插件临时调整应用配色变量（关闭即恢复）',
  data: '允许插件读写它自己的数据表（与其他插件、宿主数据隔离）',
  knowledge: '允许插件打开宿主刷题器等知识功能（判题写入插件自己的数据表）',
  navigation: '允许插件请求跳转到指定页面',
  files: '允许插件弹系统对话框挑文件并读取其内容（每次经你手动确认，不会静默访问磁盘）',
  'vault:read': '允许插件检索与读取知识库笔记的元数据（标题 / 标签 / 属性 / 链接 / 搜索，只读，不能修改任何内容）',
  'vault:write': '允许插件写入或删除仓库内的普通 .md / .txt 文件（受插件声明目录范围与保护区规则约束，不涉及 .knowbase 内部数据）',
}

export const DATA_TARGETS: Record<string, string> = {
  habitPresets: '习惯打卡（写入习惯与预设）',
  bookmarkPresets: '网址导航（写入分类与书签）',
  automationRule: '自动化（写入规则配置）',
  knowledgePages: '知识库（创建空间与页面，可随更新维护）',
}

export const LEVEL_META: Record<PluginRiskLevel, { label: string; color: string; bg: string; icon: ReactNode }> = {
  S: { label: '内容', color: 'var(--success)', bg: 'var(--success)', icon: createElement(ShieldCheck, { size: 11 }) },
  A: { label: '数据写入', color: 'var(--warning)', bg: 'var(--warning)', icon: createElement(ShieldAlert, { size: 11 }) },
  B: { label: '增强能力', color: 'var(--danger)', bg: 'var(--danger)', icon: createElement(Shield, { size: 11 }) },
  C: { label: '模块', color: '#7f77dd', bg: '#7f77dd', icon: createElement(Boxes, { size: 11 }) },
}

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  install: '安装',
  update: '更新',
  grant: '授权变更',
  deny: '已拒绝可疑调用',
  import: '数据导入',
  run: '执行',
  uninstall: '卸载',
}
