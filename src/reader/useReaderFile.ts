/**
 * 单文件阅读器的文件会话（渲染层）。
 *
 * 职责：
 * - 通过 `window.api.reader*` 读 / 写当前会话文件（**不接触绝对路径**）；
 * - 1s 防抖自动保存 + `expectedMtimeMs` 冲突检测；
 * - saved / saving / dirty / conflict 四态（标题栏 4px 圆点消费）；
 * - 每个窗口一份 `Map<fileKey, ReaderBuffer>`：切换文件前 flush，切回时若磁盘 mtime
 *   未变则恢复内存 buffer（保留光标之外的未保存内容）；
 * - 主进程 `reader:external-change` → 干净时静默重载，有未保存内容时进冲突态；
 * - 关闭 / 切换前 `flush()`。
 *
 * 所有写盘都走 `reader:write`，不经过 Vault 的 `requireInside`，也不广播 Vault 数据变更。
 */

import { useEffect, useRef, useState } from 'react'
import type { ReaderExt, ReaderFileMeta, ReaderWriteResult } from '../types'
import { showToast } from '../lib/toast'

export const READER_SAVE_DEBOUNCE_MS = 1000

export type ReaderSaveState = 'saved' | 'saving' | 'dirty' | 'conflict'

/** 当前窗口的 buffer（切换文件时存、切回时取） */
interface ReaderBuffer {
  fileKey: string
  content: string
  savedContent: string
  mtimeMs: number
  dirty: boolean
}

export function isMarkdownReaderExt(ext: ReaderExt | string | null | undefined): boolean {
  return ext === 'md' || ext === 'markdown'
}

export function isTextReaderExt(ext: ReaderExt | string | null | undefined): boolean {
  return ext === 'md' || ext === 'markdown' || ext === 'txt'
}

export function isPdfReaderExt(ext: ReaderExt | string | null | undefined): boolean {
  return ext === 'pdf'
}

export function isEbookReaderExt(ext: ReaderExt | string | null | undefined): boolean {
  return ext === 'epub' || ext === 'fb2' || ext === 'fbz' || ext === 'cbz'
}

function api() {
  if (!window.api) throw new Error('Electron API not available.')
  return window.api
}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e ?? '未知错误')
}

export interface ReaderFileState {
  meta: ReaderFileMeta | null
  content: string
  loading: boolean
  error: string | null
  saveState: ReaderSaveState
  conflict: boolean
  missing: boolean
  /** 正文变化（仅 md / markdown / txt 会真正落盘） */
  onChange: (value: string) => void
  /** 立即写盘（清除防抖计时器）；返回是否已无未保存内容 */
  flush: () => Promise<boolean>
  /** 冲突条「保留我的版本」：以磁盘当前 mtime 为新基线强制写 */
  keepMine: () => Promise<void>
  /** 冲突条「重新载入」：丢弃本地内容，读回磁盘 */
  reload: () => Promise<void>
  /** 侧栏文件卡：切换当前窗口的文档 */
  switchTo: (siblingId: string) => Promise<boolean>
  /** 重读同目录零散文件列表（切换后主进程已带新的 siblings，一般不需要手动调） */
  refreshSiblings: () => Promise<void>
}

export function useReaderFile(): ReaderFileState {
  const [meta, setMeta] = useState<ReaderFileMeta | null>(null)
  const [content, setContent] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [saveState, setSaveState] = useState<ReaderSaveState>('saved')
  const [conflict, setConflict] = useState(false)
  const [missing, setMissing] = useState(false)

  const aliveRef = useRef(true)
  const metaRef = useRef<ReaderFileMeta | null>(null)
  const contentRef = useRef('')
  const savedRef = useRef('')
  const mtimeRef = useRef(0)
  const dirtyRef = useRef(false)
  const conflictRef = useRef(false)
  const missingRef = useRef(false)
  const saveTimerRef = useRef<number | null>(null)
  const inflightRef = useRef<Promise<boolean> | null>(null)
  const switchingRef = useRef(false)
  const cacheRef = useRef(new Map<string, ReaderBuffer>())

  function clearSaveTimer(): void {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current)
      saveTimerRef.current = null
    }
  }

  function syncMeta(next: ReaderFileMeta): void {
    metaRef.current = next
    setMeta(next)
  }

  function applyLoaded(
    nextMeta: ReaderFileMeta,
    value: string,
    mtimeMs: number,
    savedValue: string,
    dirty: boolean,
  ): void {
    syncMeta(nextMeta)
    contentRef.current = value
    savedRef.current = savedValue
    mtimeRef.current = mtimeMs
    dirtyRef.current = dirty
    conflictRef.current = false
    missingRef.current = false
    setContent(value)
    setConflict(false)
    setMissing(false)
    setSaveState(dirty ? 'dirty' : 'saved')
  }

  function scheduleSave(): void {
    clearSaveTimer()
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null
      void saveNow()
    }, READER_SAVE_DEBOUNCE_MS)
  }

  /**
   * 写盘。同一时刻只跑一个 writer；后来的调用等待在途 writer 结束后，
   * 若期间又产生了新内容（dirtyRef 仍为 true）再补一次。
   */
  async function saveNow(): Promise<boolean> {
    clearSaveTimer()
    if (conflictRef.current) return false

    const pending = inflightRef.current
    if (pending) {
      await pending
      if (inflightRef.current === pending) inflightRef.current = null
      if (conflictRef.current) return false
      if (!dirtyRef.current) return true
      return saveNow()
    }
    if (!dirtyRef.current) return true

    const snapshot = contentRef.current
    const expected = mtimeRef.current
    const task = (async (): Promise<boolean> => {
      setSaveState('saving')
      let res: ReaderWriteResult | null = null
      try {
        res = await api().readerWrite(snapshot, expected)
      } catch (e) {
        res = { ok: false, error: errorText(e) }
      }
      if (!aliveRef.current) return false

      if (res?.ok) {
        const nextMtime = typeof res.mtimeMs === 'number' ? res.mtimeMs : mtimeRef.current
        mtimeRef.current = nextMtime
        const cur = metaRef.current
        if (cur) {
          const nextMeta: ReaderFileMeta = {
            ...cur,
            mtimeMs: nextMtime,
            size: typeof res.size === 'number' ? res.size : cur.size,
          }
          syncMeta(nextMeta)
        }
        savedRef.current = snapshot
        const stillDirty = contentRef.current !== snapshot
        dirtyRef.current = stillDirty
        if (stillDirty) {
          setSaveState('dirty')
          scheduleSave()
        } else {
          setSaveState('saved')
        }
        return !stillDirty
      }

      if (res?.conflict) {
        conflictRef.current = true
        missingRef.current = !!res.missing
        setConflict(true)
        setMissing(!!res.missing)
        setSaveState('conflict')
        return false
      }

      // 网络盘 / 权限失败等：保留内容，状态回 dirty，等下一次输入或 Ctrl+S 再试
      // （不自动排下一次：持续失败的盘每 1s 弹一次 Toast 比不重试更烦）
      dirtyRef.current = true
      setSaveState('dirty')
      showToast({ type: 'error', message: '保存失败', detail: res?.error })
      return false
    })()

    inflightRef.current = task
    try {
      return await task
    } finally {
      if (inflightRef.current === task) inflightRef.current = null
    }
  }

  /** 读盘；cache 命中且 mtime 相同 → 恢复 buffer（不被 1s 防抖里的旧内容覆盖） */
  async function restoreOrRead(nextMeta: ReaderFileMeta): Promise<void> {
    if (!isTextReaderExt(nextMeta.ext)) {
      applyLoaded(nextMeta, '', nextMeta.mtimeMs, '', false)
      return
    }

    const cached = cacheRef.current.get(nextMeta.fileKey)
    if (cached) {
      if (cached.mtimeMs === nextMeta.mtimeMs) {
        applyLoaded(nextMeta, cached.content, cached.mtimeMs, cached.savedContent, cached.dirty)
        if (cached.dirty) scheduleSave()
        return
      }
      if (cached.dirty) {
        // 切走期间磁盘被外部改过：保留本地内容，交给冲突条处理
        applyLoaded(nextMeta, cached.content, cached.mtimeMs, cached.savedContent, true)
        conflictRef.current = true
        setConflict(true)
        setMissing(false)
        setSaveState('conflict')
        return
      }
    }

    const r = await api().readerRead()
    if (!aliveRef.current) return
    if (!r?.ok || typeof r.content !== 'string') throw new Error(r?.error || '读取失败')

    const nextMtime = typeof r.mtimeMs === 'number' ? r.mtimeMs : nextMeta.mtimeMs
    const loadedMeta: ReaderFileMeta = {
      ...nextMeta,
      mtimeMs: nextMtime,
      size: typeof r.size === 'number' ? r.size : nextMeta.size,
      editable: typeof r.editable === 'boolean' ? r.editable : nextMeta.editable,
      truncated: typeof r.truncated === 'boolean' ? r.truncated : nextMeta.truncated,
    }
    applyLoaded(loadedMeta, r.content, nextMtime, r.content, false)
  }

  async function reload(): Promise<void> {
    const cur = metaRef.current
    if (!cur) return
    clearSaveTimer()
    try {
      const r = await api().readerRead()
      if (!aliveRef.current) return
      if (!r?.ok || typeof r.content !== 'string') throw new Error(r?.error || '读取失败')
      const nextMtime = typeof r.mtimeMs === 'number' ? r.mtimeMs : cur.mtimeMs
      const nextMeta: ReaderFileMeta = {
        ...cur,
        mtimeMs: nextMtime,
        size: typeof r.size === 'number' ? r.size : cur.size,
        editable: typeof r.editable === 'boolean' ? r.editable : cur.editable,
        truncated: typeof r.truncated === 'boolean' ? r.truncated : cur.truncated,
      }
      applyLoaded(nextMeta, r.content, nextMtime, r.content, false)
      setError(null)
    } catch (e) {
      if (aliveRef.current) showToast({ type: 'error', message: '重新载入失败', detail: errorText(e) })
    }
  }

  async function keepMine(): Promise<void> {
    const cur = metaRef.current
    if (!cur) return
    const snapshot = contentRef.current
    clearSaveTimer()
    setSaveState('saving')

    // 以磁盘当前 mtime 作为新基线（不读正文，避免大文件整读一遍）
    let expected = mtimeRef.current
    try {
      const fresh = await api().readerGetMeta()
      if (fresh) {
        expected = fresh.mtimeMs
        syncMeta(fresh)
      }
    } catch { /* 拿不到 meta 就沿用上次已知 mtime */ }

    let res: ReaderWriteResult | null = null
    try {
      res = await api().readerWrite(snapshot, expected)
    } catch (e) {
      res = { ok: false, error: errorText(e) }
    }
    // 用户在冲突条上已明确选择覆盖：若仍冲突 / 文件缺失，再无条件写一次
    if (res && !res.ok && (res.conflict || res.missing)) {
      try {
        res = await api().readerWrite(snapshot)
      } catch (e) {
        res = { ok: false, error: errorText(e) }
      }
    }
    if (!aliveRef.current) return

    if (res?.ok) {
      const nextMtime = typeof res.mtimeMs === 'number' ? res.mtimeMs : mtimeRef.current
      mtimeRef.current = nextMtime
      const now = metaRef.current
      if (now) {
        syncMeta({
          ...now,
          mtimeMs: nextMtime,
          size: typeof res.size === 'number' ? res.size : now.size,
        })
      }
      savedRef.current = snapshot
      const stillDirty = contentRef.current !== snapshot
      dirtyRef.current = stillDirty
      conflictRef.current = false
      missingRef.current = false
      setConflict(false)
      setMissing(false)
      setSaveState(stillDirty ? 'dirty' : 'saved')
      if (stillDirty) scheduleSave()
      return
    }

    conflictRef.current = true
    setConflict(true)
    setSaveState('conflict')
    showToast({ type: 'error', message: '保存失败', detail: res?.error })
  }

  function onChange(value: string): void {
    const cur = metaRef.current
    if (!cur || !isTextReaderExt(cur.ext) || cur.editable === false) return
    contentRef.current = value
    setContent(value)
    const nextDirty = value !== savedRef.current
    dirtyRef.current = nextDirty
    if (conflictRef.current) return
    if (!nextDirty) {
      clearSaveTimer()
      setSaveState('saved')
      return
    }
    setSaveState('dirty')
    scheduleSave()
  }

  async function switchTo(siblingId: string): Promise<boolean> {
    const cur = metaRef.current
    if (!cur || !siblingId || switchingRef.current) return false
    switchingRef.current = true
    try {
      const clean = await saveNow()
      if (!clean) {
        // 冲突时正文上方已有行内条，不再叠一条 Toast；普通写盘失败则明确告知切换被取消
        if (!conflictRef.current) {
          showToast({ type: 'warning', message: '当前文件尚未保存，已取消切换' })
        }
        return false
      }

      const before = metaRef.current
      if (before && isTextReaderExt(before.ext)) {
        cacheRef.current.set(before.fileKey, {
          fileKey: before.fileKey,
          content: contentRef.current,
          savedContent: savedRef.current,
          mtimeMs: mtimeRef.current,
          dirty: dirtyRef.current,
        })
      }

      setLoading(true)
      const next = await api().readerSwitchTo(siblingId)
      if (!next?.fileKey) throw new Error('切换失败')
      await restoreOrRead(next)
      if (aliveRef.current) setError(null)
      return true
    } catch (e) {
      if (aliveRef.current) {
        showToast({ type: 'error', message: '切换文件失败', detail: errorText(e) })
        // 主进程可能已经切了会话：只有 fileKey 真的变了才清空正文；
        // 若会话没动（目标在列表刷新后被删 / 无权限），保持当前文件与内容原状。
        const prevKey = metaRef.current?.fileKey
        try {
          const fresh = await api().readerGetMeta()
          if (aliveRef.current && fresh && fresh.fileKey !== prevKey) {
            applyLoaded(fresh, '', fresh.mtimeMs, '', false)
          }
        } catch { /* 静默 */ }
      }
      return false
    } finally {
      switchingRef.current = false
      if (aliveRef.current) setLoading(false)
    }
  }

  async function refreshSiblings(): Promise<void> {
    try {
      const list = await api().readerListSiblings()
      if (!aliveRef.current || !list) return
      const cur = metaRef.current
      if (!cur) return
      syncMeta({ ...cur, siblings: list })
    } catch { /* 目录列表失败不打断阅读 */ }
  }

  // 初次装载：先拿 meta，再按缓存策略读正文（PDF/EPUB 只拿 meta）
  useEffect(() => {
    aliveRef.current = true
    let cancelled = false

    void (async () => {
      setLoading(true)
      try {
        const m = await api().readerGetMeta()
        if (cancelled) return
        if (!m || !m.fileKey) throw new Error('读取文件信息失败')
        await restoreOrRead(m)
        if (!cancelled) setError(null)
      } catch (e) {
        if (!cancelled) {
          const detail = errorText(e)
          setError(detail)
          showToast({ type: 'error', message: '无法打开文件', detail })
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()

    return () => {
      cancelled = true
      aliveRef.current = false
      clearSaveTimer()
    }
    // 只在窗口挂载时跑一次；后续切换走 switchTo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 主进程 watcher：外部文件变化
  useEffect(() => {
    const off = window.api?.onReaderExternalChange?.((payload) => {
      const cur = metaRef.current
      if (!cur || !isTextReaderExt(cur.ext)) return
      // 自己刚写完的 mtime 回声：忽略（主进程另有 selfWriteUntil 抑制，这里是第二道闸）
      if (typeof payload?.mtimeMs === 'number' && payload.mtimeMs === mtimeRef.current) return
      if (inflightRef.current) return

      if (dirtyRef.current || conflictRef.current) {
        conflictRef.current = true
        missingRef.current = !!payload?.missing
        setConflict(true)
        setMissing(!!payload?.missing)
        setSaveState('conflict')
        return
      }
      if (payload?.missing) {
        conflictRef.current = true
        missingRef.current = true
        setConflict(true)
        setMissing(true)
        setSaveState('conflict')
        return
      }
      // 没有未保存内容：静默对齐磁盘
      void reload()
    })
    return () => { off?.() }
    // reload 读 refs，首渲染闭包即可；监听器只挂一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return {
    meta,
    content,
    loading,
    error,
    saveState,
    conflict,
    missing,
    onChange,
    flush: saveNow,
    keepMine,
    reload,
    switchTo,
    refreshSiblings,
  }
}
