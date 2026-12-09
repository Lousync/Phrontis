/**
 * TXT 阅读器正文：Monaco 纯文本可编辑（无侧栏、无格式工具条、无大纲）。
 * 保存 / 冲突由外层 `useReaderFile` 统一处理，这里只负责把内容接到编辑面。
 */

import { MonacoPane, type PaneDoc } from '../components/shared/MonacoPane'
import type { ReaderFileMeta } from '../types'

interface Props {
  meta: ReaderFileMeta
  content: string
  onChange: (value: string) => void
  layoutKey: number
}

export function ReaderTextView({ meta, content, onChange, layoutKey }: Props) {
  const doc: PaneDoc = {
    relPath: meta.fileKey,
    modelPath: `reader://${meta.fileKey}`,
    content,
    language: 'plaintext',
    binary: false,
    editable: meta.editable,
    truncated: meta.truncated,
    size: meta.size,
  }

  return (
    <div data-wb="readerText" className="h-full w-full">
      <MonacoPane
        doc={doc}
        onChange={(_relPath, value) => onChange(value)}
        dimEnabled={false}
        fontSize={13}
        editorOptions={{ readOnly: !meta.editable }}
        layoutKey={layoutKey}
      />
    </div>
  )
}
