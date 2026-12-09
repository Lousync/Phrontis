/**
 * 插件页内部导航。
 *
 * 设置壳（SettingsModule）只通过 `settings:open` 的 detail 接收页面跳转；
 * 插件页在这里统一发事件，避免每个页面自己拼 CustomEvent。
 * 同时发一条 `settings:plugin-navigate`：设置壳未接线时，插件页内部也能作为兜底信号使用。
 */
export function navigateToPluginPage(page: string): void {
  const detail = { page }
  window.dispatchEvent(new CustomEvent('settings:open', { detail }))
  window.dispatchEvent(new CustomEvent('settings:plugin-navigate', { detail }))
}

export function openPluginSettings(pluginId: string): void {
  navigateToPluginPage(`plugin:${pluginId}`)
}
