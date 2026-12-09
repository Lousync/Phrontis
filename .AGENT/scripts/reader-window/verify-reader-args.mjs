#!/usr/bin/env node
/**
 * 契约：`electron/lib/readerArgs.ts` 的 parseReaderFileArgs 规则表。
 *
 * 为什么直接跑真实实现：参数解析是「打开方式」唯一入口，规则散落成文档必飘；
 * 这里用 node:module 的 stripTypeScriptTypes（经 shared/ts-module 载入）跑源码本身。
 *
 * 覆盖：packaged/dev、--reader-file 两种形态、相对路径、大小写、去重、不存在、
 * 目录、不支持扩展名、Chromium 开关、普通位置参数只收绝对路径、多文件顺序。
 *
 * 运行：node .AGENT/scripts/reader-window/verify-reader-args.mjs
 * 退出码：全部 PASS → 0；任一 FAIL → 1。
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadTsModule, ok, report } from '../shared/ts-module.mjs'

const ROOT = resolve(fileURLToPath(new URL('../../..', import.meta.url)))
const MODULE = join(ROOT, 'electron/lib/readerArgs.ts')

const { mod } = await loadTsModule(MODULE)
const { parseReaderFileArgs, READER_EXTS, readerFileExt, readerExtName } = mod

const work = mkdtempSync(join(tmpdir(), 'kb-reader-args-'))
const sub = join(work, 'docs')
mkdirSync(sub, { recursive: true })

const fileMd = join(sub, 'note.md')
const fileMarkdown = join(sub, 'readme.markdown')
const fileTxt = join(sub, 'plain.txt')
const filePdf = join(sub, 'book.pdf')
const fileEpub = join(sub, 'novel.epub')
const fileUnsupported = join(sub, 'image.png')
const fileMissing = join(sub, 'missing.md')
const fileUpper = join(sub, 'UPPER.MD')
const dirAsFile = join(sub, 'folder.md')

writeFileSync(fileMd, '# note')
writeFileSync(fileMarkdown, '# readme')
writeFileSync(fileTxt, 'plain')
writeFileSync(filePdf, '%PDF-1.4')
writeFileSync(fileEpub, 'epub')
writeFileSync(fileUnsupported, 'png')
writeFileSync(fileUpper, '# upper')
mkdirSync(dirAsFile)

const packagedArgv = (...args) => ['C:\\Program Files\\Phrontis\\Phrontis.exe', ...args]
const devArgv = (...args) => ['/usr/bin/electron', '/repo/out/main/index.js', ...args]
const packaged = (argv) => parseReaderFileArgs(argv, { isPackaged: true })
const dev = (argv) => parseReaderFileArgs(argv, { isPackaged: false })

try {
  // 1. packaged：exe 之后的文件参数
  ok('packaged 冒号前只含 exe 时也能取到文件', JSON.stringify(packaged(packagedArgv(fileMd))) === JSON.stringify([resolve(fileMd)]), JSON.stringify(packaged(packagedArgv(fileMd))))

  // 2. dev：跳过 electron + 应用入口
  ok('dev 跳过 argv[0..1]', JSON.stringify(dev(devArgv(fileMd))) === JSON.stringify([resolve(fileMd)]))

  // 3. --reader-file <绝对路径>
  ok('--reader-file 后接绝对路径', JSON.stringify(packaged(packagedArgv('--reader-file', filePdf))) === JSON.stringify([resolve(filePdf)]))

  // 4. --reader-file=<绝对路径>
  ok('--reader-file= 绝对路径', JSON.stringify(packaged(packagedArgv(`--reader-file=${fileEpub}`))) === JSON.stringify([resolve(fileEpub)]))

  // 5. 相对路径（仅 --reader-file 允许，按 cwd 解析）
  const rel = parseReaderFileArgs(packagedArgv('--reader-file', 'docs/note.md'), { isPackaged: true, cwd: work })
  ok('--reader-file 相对路径按 cwd 解析', JSON.stringify(rel) === JSON.stringify([resolve(fileMd)]))

  const relEq = parseReaderFileArgs(packagedArgv('--reader-file=./docs/plain.txt'), { isPackaged: true, cwd: work })
  ok('--reader-file= 相对路径按 cwd 解析', JSON.stringify(relEq) === JSON.stringify([resolve(fileTxt)]))

  // 6. 普通位置参数不接受相对路径
  ok('普通位置参数相对路径被忽略', packaged(packagedArgv('docs/note.md')).length === 0)

  // 7. 扩展名大小写不敏感
  ok('扩展名大小写不敏感（.MD）', JSON.stringify(packaged(packagedArgv(fileUpper))) === JSON.stringify([resolve(fileUpper)]))

  // 8. 去重（同路径重复 / 大小写不同）
  const dup1 = packaged(packagedArgv(fileMd, fileMd))
  ok('同路径重复只保留一份', dup1.length === 1 && dup1[0] === resolve(fileMd))
  const dup2 = parseReaderFileArgs(packagedArgv(fileUpper, join(sub, 'upper.md')), { isPackaged: true })
  // 第二个路径在 Linux 上不存在（真实文件是 UPPER.MD），因此能留下的只有第一个；
  // 这里用注入的 exists/isFile 验证「大小写不同也视为同一 key」的去重口径。
  const dupCase = parseReaderFileArgs(packagedArgv(fileUpper, join(sub, 'upper.md')), {
    isPackaged: true,
    exists: () => true,
    isFile: () => true,
  })
  ok('去重键大小写不敏感', dupCase.length === 1 && dupCase[0] === resolve(fileUpper))
  ok('真实磁盘上大小写不符的路径不被收入', dup2.length === 1 && dup2[0] === resolve(fileUpper))

  // 9. 不存在的文件
  ok('不存在的文件被忽略', packaged(packagedArgv(fileMissing)).length === 0)

  // 10. 目录即使带 .md 后缀也忽略
  ok('目录被忽略', packaged(packagedArgv(dirAsFile)).length === 0)

  // 11. 不支持的扩展名
  ok('不支持的扩展名被忽略', packaged(packagedArgv(fileUnsupported)).length === 0)

  // 12. Chromium / Electron 开关
  ok('以 - 开头的开关被忽略', packaged(packagedArgv('--no-sandbox', '--ozone-platform=x11', '-psn_0_1', fileMd)).length === 1)

  // 13. --reader-file 缺值时忽略，不吞后一个开关
  ok('--reader-file 缺值时不吞开关', packaged(packagedArgv('--reader-file', '--no-sandbox', fileMd)).length === 1)

  // 14. 多文件保持顺序
  const multi = packaged(packagedArgv(filePdf, fileTxt, fileEpub))
  ok('多文件按 argv 顺序返回', JSON.stringify(multi) === JSON.stringify([resolve(filePdf), resolve(fileTxt), resolve(fileEpub)]))

  // 15. 引号包裹（个别启动器会保留引号）
  ok('引号包裹的路径可解析', packaged(packagedArgv(`"${fileMd}"`)).length === 1)

  // 16. 两种入口混用去重
  const mixed = packaged(packagedArgv(fileMd, '--reader-file', fileMd))
  ok('位置参数与 --reader-file 指向同一文件时去重', mixed.length === 1)

  // 17. 空 argv / 只有 exe
  ok('空 argv 返回空数组', packaged([]).length === 0)
  ok('只有 exe 返回空数组', packaged(packagedArgv()).length === 0)

  // 18. 白名单本身 = 方案约定的 8 种
  ok('READER_EXTS 恰好覆盖 8 种格式', JSON.stringify([...READER_EXTS]) === JSON.stringify(['.md', '.markdown', '.txt', '.pdf', '.epub', '.fb2', '.fbz', '.cbz']))
  ok('readerFileExt 返回小写带点扩展名', readerFileExt('A.MARKDOWN') === '.markdown')
  ok('readerExtName 返回不带点扩展名', readerExtName('A.CBZ') === 'cbz')
  ok('未知扩展名返回 null', readerFileExt('a.docx') === null && readerExtName('a.docx') === null)

  // 19. 注入 isFile 模拟目录（不依赖真实磁盘）
  const injectedDir = parseReaderFileArgs(packagedArgv('C:\\docs\\fake.md'), {
    isPackaged: true,
    exists: () => true,
    isFile: () => false,
  })
  ok('注入 isFile=false 时按目录/非普通文件忽略', injectedDir.length === 0)

  // 20. Windows 盘符路径（path.isAbsolute 的平台行为由 Node 负责；Linux CI 上跳过该形状）
  if (process.platform === 'win32') {
    const winPath = 'C:\\Users\\me\\Desktop\\note.md'
    const winParsed = parseReaderFileArgs(['Phrontis.exe', winPath], {
      isPackaged: true,
      exists: () => true,
      isFile: () => true,
    })
    ok('Windows 绝对路径在注入 fs 后可解析', winParsed.length === 1, JSON.stringify(winParsed))
  } else {
    ok('Windows 盘符路径形状仅由 win32 的 path.isAbsolute 负责（非 Windows 跳过）', true)
  }
} finally {
  rmSync(work, { recursive: true, force: true })
}

const passed = report('reader-args contract')
process.exit(passed ? 0 : 1)
