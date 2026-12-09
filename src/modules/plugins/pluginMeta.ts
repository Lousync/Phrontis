/**
 * 旧插件模块的元数据转发入口。
 *
 * 唯一维护处是 `src/modules/settings/plugins/pluginMeta.ts`；
 * 这里只做 re-export，保证旧「插件」兜底模块与新插件中心共用一份文案。
 */
export {
  CONTRIBUTION_LABELS,
  CONTRIBUTION_HINTS,
  CAPABILITY_LABELS,
  CAPABILITY_DESCS,
  DATA_TARGETS,
  LEVEL_META,
  AUDIT_ACTION_LABELS,
} from '../settings/plugins/pluginMeta'
