/**
 * 单文件阅读器标题栏（自绘无边框窗口，不复用主 TitleBar）。
 *
 * 只放四件事：三个窗控圆点、文件名 + 类型标记 + 4px 保存圆点、「…」菜单；
 * md 额外有侧栏开关。没有更新 / 主题 / 置顶 / 仓库名 / 模块名。
 * 菜单项只写动作，不写说明。
 */

import { useEffect, useRef, useState } from 'react'
import {
  Check, Code2, FolderOpen, Maximize2, Minimize2, Minus, MoreHorizontal,
  PanelLeft, X,
} from 'lucide-react'
import type { ReaderFileMeta } from '../types'
import { usePresence } from '../lib/usePresence'
import type { ReaderSaveState } from './useReaderFile'

interface Props {
  meta: ReaderFileMeta | null
  saveState: ReaderSaveState
  /** 只有 md / txt 显示保存圆点 */
  showSaveDot: boolean
  /** md 才有侧栏（文件 / 大纲） */
  hasSidebar: boolean
  sidebarOpen: boolean
  onToggleSidebar: () => void
  canToggleSource: boolean
  sourceMode: boolean
  onToggleSource: () => void
}

function badgeOf(meta: ReaderFileMeta | null): string {
  if (!meta) return ''
  if (meta.ext === 'md' || meta.ext === 'markdown') return 'MD'
  return meta.ext.toUpperCase()
}

function dotClass(state: ReaderSaveState): string {
  if (state === 'saving') return 'bg-[var(--accent)] opacity-80 animate-pulse'
  if (state === 'conflict') return 'bg-[var(--warning)] opacity-100'
  if (state === 'dirty') return 'bg-[var(--text-secondary)] opacity-50'
  return 'bg-[var(--text-secondary)] opacity-0'
}

function TrafficLight({ color, title, onClick, children }: {
  color: string
  title: string
  onClick: () => void
  children?: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-tip={title}
      aria-label={title}
      className="no-drag flex h-5 w-5 items-center justify-center hover:brightness-90"
    >
      <span
        className="flex h-4 w-4 items-center justify-center rounded-full leading-none text-black/60"
        style={{ backgroundColor: color }}
      >
        <span className="flex items-center justify-center leading-none opacity-0 transition-opacity duration-100 group-hover/traffic:opacity-90">
          {children}
        </span>
      </span>
    </button>
  )
}

function MenuItem({ icon, label, danger, checked, disabled, onClick }: {
  icon: React.ReactNode
  label: string
  danger?: boolean
  checked?: boolean
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className={`flex h-[30px] w-full items-center gap-2 rounded-[5px] px-2.5 text-left text-[12px] transition-colors disabled:opacity-40 ${
        danger
          ? 'text-[var(--text-primary)] hover:bg-[rgba(229,83,75,0.13)] hover:text-[var(--danger)]'
          : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
      }`}
    >
      <span className="flex w-3.5 shrink-0 items-center justify-center opacity-80">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {checked && <Check size={12} className="shrink-0 text-[var(--accent)]" />}
    </button>
  )
}

export function ReaderTitleBar({
  meta,
  saveState,
  showSaveDot,
  hasSidebar,
  sidebarOpen,
  onToggleSidebar,
  canToggleSource,
  sourceMode,
  onToggleSource,
}: Props) {
  const [maximized, setMaximized] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const { mounted: menuMounted, closing: menuClosing } = usePresence(menuOpen, 120)
  const menuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    try {
      void window.api.isMaximized().then(setMaximized).catch(() => { /* 静默 */ })
    } catch { /* 静默 */ }
    try { window.api.onMaximizeChange(setMaximized) } catch { /* 静默 */ }
  }, [])

  useEffect(() => {
    if (!menuOpen) return
    const onDown = (e: PointerEvent) => {
      if (menuRef.current?.contains(e.target as Node)) return
      setMenuOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  const closeWindow = (): void => {
    setMenuOpen(false)
    try { void window.api.close() } catch { /* 静默 */ }
  }

  const showInFolder = (): void => {
    setMenuOpen(false)
    try { void Promise.resolve(window.api.readerShowInFolder()).catch(() => { /* 静默 */ }) } catch { /* 静默 */ }
  }

  return (
    <header
      data-wb="readerTitleBar"
      className="kb-titlebar drag-region relative z-[75] flex h-9 shrink-0 select-none items-center border-b border-[var(--border-color)] bg-[color-mix(in_srgb,var(--bg-tertiary)_72%,transparent)] px-2 backdrop-blur-md"
    >
      <div className="grid h-full w-full grid-cols-[1fr_auto_1fr] items-center gap-2">
        <div className="group/traffic no-drag flex items-center gap-0.5">
          <TrafficLight color="#ff5f57" title="关闭" onClick={closeWindow}>
            <X size={8} strokeWidth={1.6} />
          </TrafficLight>
          <TrafficLight color="#febc2e" title="最小化" onClick={() => { try { void window.api.minimize() } catch { /* 静默 */ } }}>
            <Minus size={8} strokeWidth={1.6} />
          </TrafficLight>
          <TrafficLight
            color="#28c840"
            title={maximized ? '还原' : '最大化'}
            onClick={() => { try { void window.api.maximize() } catch { /* 静默 */ } }}
          >
            {maximized ? <Minimize2 size={8} strokeWidth={1.6} /> : <Maximize2 size={8} strokeWidth={1.6} />}
          </TrafficLight>
        </div>

        <div className="pointer-events-none flex min-w-0 max-w-[52vw] items-center justify-center gap-2">
          <span className="min-w-0 truncate text-[12.5px] tracking-[0.005em] text-[var(--text-secondary)]" data-tip={meta?.name}>
            {meta?.name ?? ''}
          </span>
          {showSaveDot && (
            <span
              data-wb="readerSaveDot"
              data-state={saveState}
              aria-hidden="true"
              className={`h-1 w-1 shrink-0 rounded-full transition-opacity duration-200 ${dotClass(saveState)}`}
            />
          )}
          {meta && (
            <span className="shrink-0 rounded-[3px] border border-[var(--border-color)] px-[3.5px] py-[2px] font-mono text-[8.5px] leading-none tracking-[0.07em] text-[var(--text-muted)] opacity-85">
              {badgeOf(meta)}
            </span>
          )}
        </div>

        <div className="no-drag flex items-center justify-end gap-1">
          {hasSidebar && (
            <button
              type="button"
              data-wb="readerSidebarToggle"
              aria-pressed={sidebarOpen}
              onClick={onToggleSidebar}
              data-tip={sidebarOpen ? '隐藏侧栏' : '显示侧栏'}
              aria-label={sidebarOpen ? '隐藏侧栏' : '显示侧栏'}
              className={`grid h-7 w-7 place-items-center rounded-md transition-colors ${
                sidebarOpen
                  ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              <PanelLeft size={15} />
            </button>
          )}

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              data-wb="readerMenuTrigger"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
              data-tip="更多操作"
              aria-label="更多操作"
              className={`grid h-7 w-7 place-items-center rounded-md transition-colors ${
                menuOpen
                  ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              <MoreHorizontal size={16} />
            </button>

            {menuMounted && (
              <div
                data-wb="readerMenu"
                role="menu"
                className={`absolute right-0 top-[calc(100%+4px)] z-[80] w-[194px] rounded-[9px] border border-[var(--border-color)] bg-[var(--bg-secondary)] p-1 shadow-xl ${
                  menuClosing ? 'opacity-0 transition-opacity duration-100' : 'kb-pop'
                }`}
                style={{ transformOrigin: 'top right' }}
              >
                {meta && (meta.ext === 'md' || meta.ext === 'markdown') && (
                  <MenuItem
                    icon={<Code2 size={13} />}
                    label="源码模式"
                    checked={sourceMode}
                    disabled={!canToggleSource}
                    onClick={() => { setMenuOpen(false); onToggleSource() }}
                  />
                )}
                <MenuItem icon={<FolderOpen size={13} />} label="在系统中显示" onClick={showInFolder} />
                <div className="mx-1.5 my-1 h-px bg-[var(--border-color)] opacity-70" role="separator" />
                <MenuItem icon={<X size={13} />} label="关闭" danger onClick={closeWindow} />
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  )
}
