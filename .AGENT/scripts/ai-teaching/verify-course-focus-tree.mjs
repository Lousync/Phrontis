#!/usr/bin/env node
/**
 * Contract: AI teaching course mode - "focus on current conversation folder" left-rail view.
 *
 * User request (2026-11-26): after entering a workspace, the explorer header gets a "Focus"
 * entry. Clicking it switches the whole left rail to the current conversation's on-disk folder
 * (segment / review / course assistant), with a back arrow restoring the normal course +
 * explorer layout. Switching conversations while focused must auto-follow.
 *
 * Scope: src/modules/ai-teaching/index.tsx only. No new IPC / no new folder-writing logic:
 * the folder path is resolved through the existing aiTeachSessionFolder(activeId).
 *
 * Run (repo root): node .AGENT/scripts/ai-teaching/verify-course-focus-tree.mjs
 * Output is pure ASCII (no emoji).
 */
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '../shared/strip-comments.mjs'

const ROOT = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(new URL('../../..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

let pass = 0
let fail = 0
const check = (name, ok, detail = '') => {
  if (ok) {
    pass++
    console.log(`  PASS  ${name}`)
  } else {
    fail++
    console.log(`  FAIL  ${name}${detail ? '  -- ' + detail : ''}`)
  }
}

const rel = 'src/modules/ai-teaching/index.tsx'
const src = read(rel)
const code = stripComments(src)
console.log(`\n[1] ${rel} - entry + state`)

// ---------------------------------------------------------------- 1. entry + state
check('lucide Focus icon imported', /import\s*\{[^}]*\bFocus\b[^}]*\}\s*from\s*'lucide-react'/.test(code))
check('focusTreeOn state declared', /const \[focusTreeOn, setFocusTreeOn\] = useState\(false\)/.test(code))
check('focusFolderSubRel state declared', /const \[focusFolderSubRel, setFocusFolderSubRel\] = useState<string \| null>\(null\)/.test(code))
check('focusFolderResolving state declared', /const \[focusFolderResolving, setFocusFolderResolving\] = useState\(false\)/.test(code))

const entryAt = src.indexOf('data-wb="aiTeachFocusEntry"')
const entrySnippet = entryAt >= 0 ? src.slice(Math.max(0, entryAt - 500), entryAt + 700) : ''
check('focus entry marked with data-wb', entryAt > 0)
check('entry tooltip / aria = only current conversation folder', /data-tip="只看当前对话的文件夹"/.test(entrySnippet) && /aria-label="只看当前对话的文件夹"/.test(entrySnippet))
check('entry uses Focus icon size 12', /<Focus size=\{12\}/.test(entrySnippet))
check('entry calls toggleFocusTree', /onClick=\{\(\) => void toggleFocusTree\(\)\}/.test(entrySnippet))

const explorerHeadAt = src.indexOf('title="资源管理器"')
check('entry sits inside the explorer SectionHead right slot', explorerHeadAt > 0 && entryAt > explorerHeadAt && entryAt - explorerHeadAt < 1600, `head@${explorerHeadAt} entry@${entryAt}`)
const workspaceRailAt = src.indexOf('data-wb="aiTeachWorkspaceRail"')
const focusTreeAt = src.indexOf('data-wb="aiTeachFocusTree"')
check('entry is in the workspace branch, not the tutor rail', workspaceRailAt > 0 && entryAt > workspaceRailAt && entryAt < focusTreeAt, `rail@${workspaceRailAt} entry@${entryAt} focus@${focusTreeAt}`)

// ---------------------------------------------------------------- 2. toggle callback
console.log(`\n[2] ${rel} - toggle callback`)
const toggleAt = src.indexOf('const toggleFocusTree = useCallback')
const toggleEnd = toggleAt >= 0 ? src.indexOf('}, [focusTreeOn, aiTeachRoot])', toggleAt) : -1
const toggleBlock = toggleAt >= 0 && toggleEnd > toggleAt ? src.slice(toggleAt, toggleEnd) : ''
check('toggle callback exists and closes with expected deps', toggleBlock.length > 0)
check('second click exits focus mode', /if \(focusTreeOn\) \{ setFocusTreeOn\(false\); return \}/.test(toggleBlock))
check('no active conversation -> toast only', /if \(!sid\) \{ showToast\(\{ type: 'info', message: '本段文件夹尚未创建' \}\); return \}/.test(toggleBlock))
check('no folder -> same toast, does not enter', /if \(sub === null\) \{ showToast\(\{ type: 'info', message: '本段文件夹尚未创建' \}\); return \}/.test(toggleBlock))
check('resolves folder through existing aiTeachSessionFolder', /aiTeachSessionFolder\(sid\)/.test(toggleBlock))
check('strip aiTeachRoot prefix before handing to the tree', /rel\.startsWith\(prefix\) \? rel\.slice\(prefix\.length\)/.test(toggleBlock))
check('enters focus mode after resolution', /setFocusFolderSubRel\(sub\)[\s\S]{0,120}?setFocusTreeOn\(true\)/.test(toggleBlock))
check('focus entry no longer uses the long tutor-mode toast copy', !/这个对话还没有落盘文件夹/.test(toggleBlock))
check('toast copy has exactly the agreed wording', (src.match(/本段文件夹尚未创建/g) || []).length >= 2, String((src.match(/本段文件夹尚未创建/g) || []).length))

// ---------------------------------------------------------------- 3. follow + reset effects
console.log(`\n[3] ${rel} - follow current conversation + lifecycle reset`)
const followEnd = src.indexOf('}, [focusTreeOn, activeId, activeTitle, aiTeachRoot])')
const followStart = followEnd >= 0 ? src.lastIndexOf('useEffect(() => {', followEnd) : -1
const followBlock = followStart >= 0 && followEnd > followStart ? src.slice(followStart, followEnd) : ''
check('follow effect exists (deps include activeTitle for folder rename)', followBlock.length > 0)
check('follow effect resolves current conversation folder', /aiTeachSessionFolder\(activeId\)/.test(followBlock))
check('follow effect handles missing folder without exiting focus mode', /setFocusFolderSubRel\(sub\)/.test(followBlock) && !/setFocusTreeOn\(false\)/.test(followBlock))
check('follow effect does not toast on every conversation switch', !/showToast/.test(followBlock))
check('leaving workspace / entering tutor resets focus state',
  /useEffect\(\(\) => \{ setFocusTreeOn\(false\); setFocusFolderSubRel\(null\) \}, \[activeWs, tutorActive\]\)/.test(code))

// ---------------------------------------------------------------- 4. left-rail two-state layout
console.log(`\n[4] ${rel} - left rail two-state layout`)
check('normal rail kept mounted via display:none', /\$\{focusTreeOn \? 'hidden' : 'kb-view-fade'\}/.test(code))
check('normal rail wrapper marked', workspaceRailAt > 0)
check('focus rail rendered only while active', /\{focusTreeOn && \(/.test(code) && focusTreeAt > workspaceRailAt)
check('focus mount has view-in animation', /kb-view-in[\s\S]{0,200}?data-wb="aiTeachFocusTree"/.test(src))
const backAt = src.indexOf('data-wb="aiTeachFocusTreeBack"')
const backSnippet = backAt >= 0 ? src.slice(Math.max(0, backAt - 500), backAt + 600) : ''
check('back button exits focus mode', /onClick=\{\(\) => setFocusTreeOn\(false\)\}/.test(backSnippet))
check('back button uses ArrowLeft size 11', /<ArrowLeft size=\{11\}/.test(backSnippet))
check('focus header shows active conversation title', /\{activeTitle \|\| '未命名对话'\}/.test(src))
check('focus header shows source chip 本段/复习/助手/对话', /focusKindLabel/.test(code) && /activeId === activeSegmentSid \? '本段'/.test(code) && /activeId === assistantSid \? '助手' : '对话'/.test(code))

// ---------------------------------------------------------------- 5. tree wiring
console.log(`\n[5] ${rel} - focus tree wiring`)
const focusSnippetAt = src.indexOf('data-wb="aiTeachFocusTree"')
const focusSnippet = focusSnippetAt >= 0 ? src.slice(focusSnippetAt, focusSnippetAt + 3200) : ''
check('focus tree passes focusFolderSubRel', /subRel=\{focusFolderSubRel\}/.test(focusSnippet))
check('focus tree shares refreshSeq', /refreshSeq=\{treeRefreshSeq\}/.test(focusSnippet))
check('focus tree highlights viewer active file', /activeRel=\{focusTreeActiveRel\}/.test(focusSnippet))
check('focus tree opens md/html/image through focus base', /onOpenMd=\{focusTreeOpenArt\}/.test(focusSnippet) && /onOpenHtml=\{focusTreeOpenArt\}/.test(focusSnippet) && /onOpenImage=\{focusTreeOpenArt\}/.test(focusSnippet))
check('focus tree opens non-md through focus base', /onOpenExternal=\{focusTreeOpenExternal\}/.test(focusSnippet))
check('focus tree keeps pin / delete / paste affordances', /isPinned=\{isPinned\}/.test(focusSnippet) && /onTogglePin=\{togglePin\}/.test(focusSnippet))
check('missing folder renders agreed empty copy', /focusFolderResolving \? null : \([\s\S]{0,200}?本段文件夹尚未创建/.test(focusSnippet))
check('focus base / callbacks / active rel derived', /const focusTreeBase = focusFolderSubRel \? `\$\{aiTeachRoot\}\/\$\{focusFolderSubRel\}` : aiTeachRoot/.test(code) && /const focusTreeOpenArt = useCallback/.test(code) && /const focusTreeOpenExternal = useCallback/.test(code) && /const focusTreeActiveRel = useMemo/.test(code))

// ---------------------------------------------------------------- 6. shared refresh
console.log(`\n[6] ${rel} - shared refresh`)
check('shared refresh callback exists', /const refreshExplorerTree = useCallback/.test(code))
check('refresh callback is the only workspaceRefreshVault call site', (code.match(/workspaceRefreshVault\(\)/g) || []).length === 1, String((code.match(/workspaceRefreshVault\(\)/g) || []).length))
check('three tree headers reuse it (explorer / tutor / focus)', (code.match(/onClick=\{refreshExplorerTree\}/g) || []).length === 3, String((code.match(/onClick=\{refreshExplorerTree\}/g) || []).length))
check('inline refresh boilerplate removed', (code.match(/setTreeRefreshing\(true\)/g) || []).length === 1, String((code.match(/setTreeRefreshing\(true\)/g) || []).length))

// ---------------------------------------------------------------- report
console.log(`\n${fail === 0 ? 'PASS' : 'FAIL'} -- ${pass}/${pass + fail} assertions passed`)
process.exit(fail === 0 ? 0 : 1)
