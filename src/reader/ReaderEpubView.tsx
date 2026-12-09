/**
 * EPUB / FB2 / FBZ / CBZ 阅读器（单文件阅读器窗口）。
 *
 * 外部单文件源与仓库源都走同一个 `EpubReaderView`（方案 §5.9 / §6）：
 * - `chromeVariant="reader-window"` 打开 40px 细栏、230px 章节大纲与底部进度条；
 * - `source` 由 readerSource 适配层分发到 reader:* / workspace:* 通道。
 *
 * EpubReaderView 内含 foliate 引擎与 zip 解包 —— 必须 lazy（铁律 20）。
 */

import { lazy, Suspense } from 'react'
import type { ReaderSource } from './readerSource'

const EpubReaderView = lazy(() =>
  import('../components/shared/epub/EpubReaderView').then((m) => ({ default: m.EpubReaderView })),
)

export function ReaderEpubView({ source }: { source: ReaderSource }) {
  return (
    <div data-wb="readerEpub" data-source={source.kind} className="h-full w-full">
      <Suspense fallback={<div className="h-full w-full" />}>
        <EpubReaderView
          source={source}
          name={source.name}
          chromeVariant="reader-window"
          showOutline
          showExcerpts={source.kind === 'vault'}
        />
      </Suspense>
    </div>
  )
}
