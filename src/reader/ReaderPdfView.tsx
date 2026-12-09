/**
 * PDF 阅读器（单文件阅读器窗口）。
 *
 * 外部单文件源与仓库源都走同一个 `PdfReaderView`（方案 §5.8 / §6）：
 * - `chromeVariant="reader-window"` 打开浮动胶囊 + 2px 进度线 + 左侧缩略图栏；
 * - `source` 由 readerSource 适配层分发到 reader:* / workspace:* 通道。
 *
 * PdfReaderView 内含 pdfjs —— 必须 lazy，绝不能进首屏静态闭包（铁律 20）。
 */

import { lazy, Suspense } from 'react'
import type { ReaderSource } from './readerSource'

const PdfReaderView = lazy(() =>
  import('../components/shared/pdf/PdfReaderView').then((m) => ({ default: m.PdfReaderView })),
)

export function ReaderPdfView({ source }: { source: ReaderSource }) {
  return (
    <div data-wb="readerPdf" data-source={source.kind} className="h-full w-full">
      <Suspense fallback={<div className="h-full w-full" />}>
        <PdfReaderView
          source={source}
          name={source.name}
          chromeVariant="reader-window"
          showThumbnails
          showExcerpts={source.kind === 'vault'}
        />
      </Suspense>
    </div>
  )
}
