import { existsSync, statSync } from 'fs'
import { extname, isAbsolute, resolve } from 'path'

/**
 * 单文件阅读器：命令行 / 文件关联参数解析。
 *
 * 边界（方案 `docs/single-file-reader-plan.md` §4.2）：
 * - 只认 8 种文本与电子书扩展名；不认识的直接忽略，不报错、不做兜底打开。
 * - 系统「打开方式」总是传绝对路径；相对路径只在 `--reader-file`（开发 / 自动化）里允许。
 * - 路径必须存在且是普通文件；目录 / 符号链接由 ReaderSession 再拒一次（这里先筛掉目录）。
 * - 去重键 = resolve 后 toLowerCase：Windows 大小写不敏感；Unix 上同文件不同大小写会被合并，
 *   与「同一文件重复打开只聚焦已有窗口」的产品语义一致。
 *
 * 本文件是**纯函数**（fs / path 只做只读查询，可注入），契约脚本
 * `.AGENT/scripts/reader-window/verify-reader-args.mjs` 直接跑真实实现。
 */

export const READER_EXTS = ['.md', '.markdown', '.txt', '.pdf', '.epub', '.fb2', '.fbz', '.cbz'] as const

export type ReaderFileExt = (typeof READER_EXTS)[number]

/** 扩展名（小写、带点）→ 白名单命中值；不支持返回 null。 */
export function readerFileExt(p: string): ReaderFileExt | null {
  const ext = extname(p).toLowerCase()
  return (READER_EXTS as readonly string[]).includes(ext) ? (ext as ReaderFileExt) : null
}

/** 不带点的扩展名（与 `src/types` 的 `ReaderExt` 对齐）；不支持返回 null。 */
export function readerExtName(p: string): string | null {
  const ext = readerFileExt(p)
  return ext ? ext.slice(1) : null
}

export interface ParseReaderArgsOptions {
  isPackaged: boolean
  /** 测试注入：文件是否存在（默认 fs.existsSync） */
  exists?: (p: string) => boolean
  /** 测试注入：是否为普通文件（默认 fs.statSync().isFile()） */
  isFile?: (p: string) => boolean
  /** 相对路径基准（second-instance 用 workingDirectory；缺省 process.cwd()） */
  cwd?: string
}

const READER_FILE_FLAG = '--reader-file'

function unquote(raw: string): string {
  const s = raw.trim()
  if (s.length >= 2) {
    const first = s[0]
    const last = s[s.length - 1]
    if ((first === '"' || first === "'") && first === last) return s.slice(1, -1)
  }
  return s
}

/**
 * 返回去重后的绝对路径；不存在 / 目录 / 不支持扩展名 / 参数开关一律忽略。
 *
 * - packaged：`argv.slice(1)`；dev：`argv.slice(2)`（argv[0] = electron，argv[1] = 应用入口）。
 * - `--reader-file <path>` / `--reader-file=<path>`：开发与自动化测试入口，允许相对路径。
 * - 普通位置参数：只接受绝对路径（资源管理器/系统关联总是绝对）。
 */
export function parseReaderFileArgs(argv: string[], opts: ParseReaderArgsOptions): string[] {
  const exists = opts.exists ?? existsSync
  const isFile = opts.isFile ?? ((p: string) => {
    try { return statSync(p).isFile() } catch { return false }
  })
  const cwd = opts.cwd ?? process.cwd()
  const rest = argv.slice(opts.isPackaged ? 1 : 2)
  const seen = new Set<string>()
  const out: string[] = []

  const accept = (raw: string, allowRelative: boolean): void => {
    const cleaned = unquote(raw)
    if (!cleaned || cleaned.startsWith('-')) return
    let abs: string
    if (isAbsolute(cleaned)) abs = cleaned
    else if (allowRelative) abs = resolve(cwd, cleaned)
    else return
    if (!readerFileExt(abs)) return
    if (!exists(abs) || !isFile(abs)) return
    const key = resolve(abs).toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    out.push(resolve(abs))
  }

  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i]
    if (arg === READER_FILE_FLAG) {
      const next = rest[i + 1]
      if (next !== undefined && !next.startsWith('-')) {
        accept(next, true)
        i++
      }
      continue
    }
    if (arg.startsWith(`${READER_FILE_FLAG}=`)) {
      accept(arg.slice(READER_FILE_FLAG.length + 1), true)
      continue
    }
    // 以 - 开头的开关（Chromium / Electron 注入参数）一律忽略
    accept(arg, false)
  }

  return out
}
