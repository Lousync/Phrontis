/**
 * Markdown 大纲解析（单文件阅读器侧栏「大纲」）。
 *
 * 只认 ATX 标题（`#` 1–6），并且**跳过围栏代码块**——代码块里的 `# 注释`
 * 不是标题（GFM 语义如此，若放进大纲会点到一个正文中间的行）。
 * 行号是 1-based，直接喂给 `NoteSurfaceHandle.revealLine`（Monaco / CM6 同口径）。
 *
 * 纯函数、零依赖，便于契约脚本直接 import。
 */

export interface ReaderOutlineEntry {
  /** 1–6 */
  level: number
  /** 去掉行内标记后的标题文本（用于列表显示，不参与跳转） */
  text: string
  /** 1-based 行号 */
  line: number
}

/** 行内 markdown 标记 → 纯文本（只影响侧栏显示，不改正文） */
function stripInlineMarkdown(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/\\([\\`*_[\]{}()#+\-.!>])/g, '$1')
    .trim()
}

/**
 * 解析 Markdown 的 ATX 标题。
 *
 * - 允许最多 3 个前导空格（CommonMark）；
 * - `#标题`（无空格）不是标题；
 * - 收尾的 `###` 装饰性井号会被去掉；
 * - 围栏代码块（``` / ~~~）内一律不解析，围栏长度按「至少不短于开启围栏」判定。
 */
export function parseMarkdownOutline(content: string): ReaderOutlineEntry[] {
  if (!content) return []
  const lines = content.split(/\r?\n/)
  const entries: ReaderOutlineEntry[] = []
  let fenceChar = ''
  let fenceLength = 0

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const fence = /^ {0,3}(`{3,}|~{3,})/.exec(line)
    if (fence) {
      const marker = fence[1]
      if (!fenceChar) {
        fenceChar = marker[0]
        fenceLength = marker.length
      } else if (marker[0] === fenceChar && marker.length >= fenceLength) {
        fenceChar = ''
        fenceLength = 0
      }
      continue
    }
    if (fenceChar) continue

    const m = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/.exec(line)
    if (!m) continue
    const text = stripInlineMarkdown((m[2] ?? '').replace(/[ \t]+#+[ \t]*$/, ''))
    if (!text) continue
    entries.push({ level: m[1].length, text, line: i + 1 })
  }
  return entries
}

/**
 * 当前行落在哪一条大纲上（取「起点 ≤ line 的最后一条」）。
 * 用于「点击大纲后保持该条高亮」以及后续接入滚动联动时的同一套口径。
 */
export function outlineIndexAtLine(entries: ReaderOutlineEntry[], line: number | null): number {
  if (!entries.length || line == null) return -1
  let index = -1
  for (let i = 0; i < entries.length; i++) {
    if (entries[i].line <= line) index = i
    else break
  }
  return index
}
