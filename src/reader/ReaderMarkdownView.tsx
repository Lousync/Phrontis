/**
 * Markdown 阅读器正文：Typora 式即时渲染（NoteSurface live）默认，菜单可切源码。
 *
 * 外部文件不是 Vault 成员：`external` 开关让 NoteSurface / MonacoPane 跳过
 * `[[` 补全、AI 内联建议与图片粘贴落附件；模型 URI 用 `reader://<fileKey>` 命名空间，
 * 避免与主窗口 / 知识库的同名文件共享 Monaco model。
 */

import type { RefObject } from 'react'
import { NoteSurface, type NoteSurfaceHandle, type PaneDoc } from '../components/shared/NoteSurface'
import type { NoteEngineId } from '../lib/noteEngine'
import type { ReaderFileMeta } from '../types'

interface Props {
  meta: ReaderFileMeta
  content: string
  mode: NoteEngineId
  onChange: (value: string) => void
  surfaceRef: RefObject<NoteSurfaceHandle | null>
  layoutKey: number
}

export function ReaderMarkdownView({ meta, content, mode, onChange, surfaceRef, layoutKey }: Props) {
  const doc: PaneDoc = {
    relPath: meta.fileKey,
    modelPath: `reader://${meta.fileKey}`,
    content,
    language: 'markdown',
    binary: false,
    editable: meta.editable,
    truncated: meta.truncated,
    size: meta.size,
  }

  return (
    <div data-wb="readerMarkdown" className="h-full w-full">
      <NoteSurface
        ref={surfaceRef}
        doc={doc}
        mode={mode}
        onChange={(_relPath, value) => onChange(value)}
        editorOptions={{ readOnly: !meta.editable }}
        external
        layoutKey={layoutKey}
      />
    </div>
  )
}
