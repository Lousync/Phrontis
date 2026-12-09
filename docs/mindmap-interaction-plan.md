# 思维导图交互升级（v3.65.0）实现方案

> 状态：原型已验收，进入实现。
> 原型：`/home/lousync/Projects/Phrontis/tmp/mindmap-interaction-proto/index.html`。
> 分支：`v3.65.0`（与单文件阅读器同批）。
> 前置：工作区仍有未提交的 F-7 note-load 诊断改动；不要回滚。

## 1. 目标与已拍板决策

### 1.1 目标

把现有思维导图从「能用」推进到「顺手」：

1. **拖拽重挂**：节点拖动时幽灵跟手、目标高亮、三区落点、折叠目标自动展开、边缘自动滚屏；保留现有三区语义（中部=子节点，上/下 28%=同级前/后）。
2. **节点链接**：右键菜单添加链接，链接目标为仓库内所有知识库条目（md / txt / pdf / 图片 / 导图）；单击有链接节点跳转，折叠改用节点右侧独立小箭头；链接存「页面 id + 相对路径 + 标题」双写，改名后优先用 id 找回。
3. **视角/相机**：首次打开 fit 一次；保存/重载/外部变更保持视角；展开/折叠保持被点节点屏幕位置；新建/拖拽 drop 只保证可见；搜索命中居中并保持缩放；用户滚轮/拖拽取消相机动画；resize 保持内容中心；视角不写进 JSON。

### 1.2 非目标

- 不做自由布局、多选拖拽、框选、节点复制粘贴（后续批次）。
- 不做节点间「任意连线/交叉引用」（只做父子树 + 页面链接）。
- 不做跨仓库链接、外部 URL 链接。
- 不把视角写进导图文件。
- 不重做导图渲染引擎（仍是 DOM 节点 + SVG 连线）。

### 1.3 已拍板取舍

| 决策 | 结论 |
|---|---|
| 拖拽痛点 | 只补跟手反馈（幽灵/插入线/目标高亮），保留三区 |
| 链接入口 | 节点右键菜单 →「添加链接」→ 页面选择器 |
| 单击行为 | 有链接：单击节点主体跳转；折叠点右侧小箭头。无链接：单击仍折叠 |
| 链接目标 | 所有知识库条目（md/txt/pdf/图片/导图） |
| 改名断链 | 存页面 id + 路径 + 标题，id 优先 |
| 首次视角 | 首次 fit；同一窗口内记住；不跨会话 |
| 展开/折叠 | 保持被点节点屏幕位置，不缩放 |
| 搜索定位 | 居中并保持缩放 |
| 新建/拖拽落点 | 只保证可见（50px 边距），不居中 |

## 2. 现状与缺口

### 2.1 已有

- 拖拽重挂：`src/components/shared/MindMapView.tsx:526-569` 的 `computeDrop` / pointer 处理；`phrontis-core/src/lib/mindmap.ts:269-293` 的 `moveNode`（child/before/after、防环、防根）。已有目标高亮和真机探针。
- 节点链接：`MindMapNode.ref`（`phrontis-core/src/lib/mindmap.ts:16-25`）；带 ref 节点虚线边框 + 箭头；点击 `MindMapView.tsx:501-507`；导出 Markdown 写成 `[text](ref)`；AI 工具可写 ref。
- 相机：`viewRef` + `applyView` + `fit` + 折叠/展开的 `pendingFocusRef` 相机动画；`MindMapView.tsx:367-375` 在 `[doc, activeView]` 变化时无条件 fit。

### 2.2 缺口

- 拖拽没有幽灵跟手/插入线/自动展开/边缘滚屏；整个节点是手柄，右键也会进入 pointer 流程。
- `ref` 没有编辑 UI；有子节点的 ref 节点单击只折叠，无法跳转；`ref` 不校验、不规范化；改名没有维护。
- AI 教学里点 `.json` ref 打开笔记页签，不是导图页签（`RightViewer.tsx:1247` → `openFile` → `openNote`）。
- 相机：保存后 AI 教学 `FilePane` 因 `kb:file-saved` bump `reloadSeq` → `MindMapView` 重载 → `[doc]` fit，视角跳回默认；折叠/展开主动移动视野，且可能改缩放。
- 底部有长串操作提示（`MindMapView.tsx:800-802`），与零说明文字口径冲突。

## 3. 数据模型与兼容

### 3.1 `MindMapNode` 扩展

`phrontis-core/src/lib/mindmap.ts`：

```ts
export interface MindMapNode {
  text: string
  /** 兼容旧数据 / AI 工具：仓库相对路径 */
  ref?: string | null
  /** 知识页 id（UUID / auto:rel / 其他索引 id）；改名后优先用它 */
  refId?: string | null
  /** 目标标题，仅用于节点提示与选择器回显 */
  refTitle?: string | null
  children?: MindMapNode[]
  collapsed?: boolean
  _id?: string
}
```

- `parseMindmap` 仍只校验 `kind/root.text`，新字段原样保留。
- `serializeMindmap` 保留 `ref` / `refId` / `refTitle`；仍剥离 `_id` / `collapsed`。
- `treeToList` 导出 Markdown 时继续用 `ref` 路径；没有 `ref` 但有 `refId` 的节点暂不生成链接（选择器永远双写，AI 生成的旧数据走 path）。
- `makeNode` 保持原签名；手动加链接用对象展开，不新造构造器。
- AI 工具 schema 不新增字段（控制每轮成本）；AI 生成的 `ref` 仍走路径回退。手动 UI 写入三字段。

### 3.2 链接目标类型

```ts
export interface MindMapLinkPick {
  id: string          // 页面 id
  path: string        // 仓库相对路径
  title: string
  kind: 'md' | 'txt' | 'pdf' | 'image' | 'mindmap' | 'file'
}
```

- `kind` 由 `fileType` / `isMindmap` 推导，仅用于选择器图标与测试。
- 不持久化 `kind`；点击时按路径扩展名重新推导。

## 4. 链接解析与宿主路由

### 4.1 渲染层解析（id 优先，path 回退）

新增 `src/lib/mindmapLink.ts`：

```ts
export interface MindMapLinkRef {
  ref?: string | null
  refId?: string | null
  refTitle?: string | null
}

export async function resolveMindMapLink(
  link: MindMapLinkRef,
): Promise<{ id?: string; path: string; title?: string } | null> {
  if (link.refId) {
    const page = await getKnowledgePageById(link.refId).catch(() => null)
    if (page?.path) return { id: page.id, path: page.path, title: page.title }
  }
  if (link.ref) {
    const hit = await knowledgeFindByRel(link.ref).catch(() => null)
    return hit ? { id: hit.id, path: hit.path, title: hit.title } : { path: link.ref, title: link.refTitle ?? undefined }
  }
  return null
}
```

- `getKnowledgePageById` / `knowledgeFindByRel` 已在 `src/lib/ipc.ts`。
- 解析失败 → `showToast({ type: 'info', message: '找不到链接指向的页面' })`。
- **不改 `onRef` 签名**：`MindMapView` 先解析成当前 `path`，再 `onRef(path)` 或派发 `kb-open-note`。宿主无需认识 id。

### 4.2 主知识库

- `MindMapView` 默认派发 `kb-open-note` `{ relPath: path, from: 'knowledge' }`；`App.tsx` 现有 handler 切到知识库并传 `pendingOpenRel`；PageEditor 按扩展名打开 md/txt/pdf/图片/导图。
- 冷挂载时 `pendingOpenRel` 已能消费；不需要新事件。

### 4.3 AI 教学右查看器

- 目标：所有知识条目都落到正确页签，包括 `.json` 导图。
- `FilePane.tsx` 的 `onOpenFileRef` 目前是 `(rel) => openFile(rel)`（`RightViewer.tsx:1247`），`openFile` 对 `.json` 默认开笔记。
- 改法：
  - `RightViewer` 增加一个由 `AiTeachingModule` 传入的 `onOpenKnowledgeFile: (rel: string) => void`（或复用模块现有的 `openViewerFile` 包装）。
  - `FilePane` 的 `onOpenFileRef` 走这个回调；`openViewerFile` 已处理 `.pptx` / html / 图片 / pdf / epub / md / txt / json 导图。
  - 如果模块侧接线复杂，退路：在 `RightViewer.openFile` 里对 `.json` 读一次文件 + `looksLikeMindMap` → `openFile(rel, { fileKind: 'mindmap' })`；pdf/epub 仍建议走 `openViewerFile` 以进 books 页签。
  - 必须保证 `.json` 导图不再落笔记页签。
- `MindMapView` 的 `onRef` 仍只传 `rel`；宿主按 `openViewerFile` 分派。

### 4.4 链接失效

- `refId` 命中但无 `path` / 页面已删除 → 尝试 `ref`；都失败 → Toast。
- 目标改名：md UUID 页由 id 取到新路径；`auto:` 非 md 页 id 仍含旧路径，路径也变 → 断链（第一版接受，帮助文档写明）。
- 删除目标：节点保留链接图标与旧字段；点击提示；不自动清空。

## 5. 交互实现

### 5.1 拖拽重挂

保留现有 `computeDrop` 三区语义与 `moveNode`，补齐视觉与滚动：

- 进入拖拽：`e.button === 0`；节点移动 >5px 才进入；排除 `+`/`×`/折叠箭头/编辑输入框。
- 幽灵：克隆节点外观（`cloneNode(true)`），`position: fixed` 或画布绝对定位，`pointer-events: none`，`opacity: .95`，`scale(1.02)`，轻阴影；跟指针移动。
- 源节点：`opacity: .35`；保留原位。
- 目标：
  - 中部：accent 外环 + 一条虚线预览连接（从幽灵到目标）；
  - 上/下 28%：3px 插入线；
  - 非法（自身/自身子孙/根节点的前后）：幽灵与目标变红，松手不改结构。
- 自动展开：目标折叠且落点为中部时，悬停 500ms 调 `toggleFold`（带锚点补偿），清 timer，重新 `computeDrop`；离开/松手清 timer。
- 边缘自动滚屏：指针进入画布边缘 40px，启动 rAF，每帧按 6 屏幕 px 调整 `viewRef` 并 `applyView`；离开/松手停止；滚动后重算落点。
- 松手：`moveNode(root, dragId, targetId, mode)`；`mutate`；`ensureNodeVisible(movedNode)`；**不 fit**；清幽灵/高亮/计时器。
- `pointercancel` / 窗口失焦：清理拖拽状态。
- 右键：`onNodePointerDown` 里 `e.button !== 0` 直接返回，不进入拖拽/单击。

### 5.2 右键菜单

新增 `src/components/shared/mindmap/MindMapContextMenu.tsx`：

- 节点 `onContextMenu` → `preventDefault` + `stopPropagation`，记录 `{ node, x, y }`。
- 菜单项（图标 + 文字，动作不是说明）：
  - 重命名（F2）
  - 添加子节点（Tab）
  - 添加链接（Ctrl+K）
  - 移除链接（仅 `ref || refId` 显示）
  - 删除（Del；根节点禁用）
- 位置夹紧视口；点外部 / Esc / 滚动关闭；菜单 `position: fixed`，z-index 高于画布和工具条。
- 动作都走 `mutate`，进入撤销栈；删除/重命名后保持相机。

### 5.3 页面选择器

新增 `src/components/shared/mindmap/MindMapLinkPicker.tsx` + `src/lib/mindmapLink.ts` 的纯函数：

```ts
export function suggestMindMapLinkTargets(
  query: string,
  pages: KnowledgePage[],
  opts?: { excludePath?: string; limit?: number },
): KnowledgePage[]
```

- 数据：`getKnowledgePages()`；过滤无 `path` 的条目；排除当前导图自身；按 `title` / `path` 子串匹配（大小写不敏感）；按 `updatedAt` 倒序；上限 50。
- UI：380×440 浮层，搜索框占位「搜索页面」；列表项 = 类型图标 + 标题 + 仓库相对路径（小号等宽）；键盘上下/Enter/Esc；鼠标可选。
- 类型图标：md/txt/pdf/图片/导图；不显示分组标题、不显示空态句子、不显示说明。
- 选择后：`onPick({ id, path, title, kind })`；父层写入 `ref` / `refId` / `refTitle`；关闭浮层。
- 目标为当前导图时不可选（过滤）。
- 不产生建标签/建页等副作用；只读索引。

### 5.4 单击 / 双击 / 折叠

- 节点右侧增加独立折叠箭头（有子节点时）：`stopPropagation`，只 `toggleFold`。
- 节点主体单击：
  - 有 `ref || refId` → 解析并跳转；
  - 无链接但有子节点 → `toggleFold`（保留现有习惯）；
  - 都没有 → 无动作。
- 双击：进入节点改名（`beginEdit`）。
- 为避免双击先触发两次单击：
  - 单击动作放进 220ms timer；`onDoubleClick` 先清 timer 再 `beginEdit`。
  - 链接节点单击有 220ms 延迟；可接受。
- 链接视觉：保留现有虚线 accent 边框；右上角 12px 链接图标；`title` 显示 `refTitle || ref`；折叠箭头在右侧独立位置，二者不重叠。
- 断链点击：Toast，不崩溃、不清链接。

### 5.5 搜索 / 定位

- 工具条增加纯图标「搜索」按钮；点开一个小输入框（`.kb-field-control` 风格）。
- 输入节点文字，Enter 命中第一个；`expandAncestors(node)` + `focusNode(node)`；Esc 关闭。
- `focusNode`：把节点中心移到画布中心，保持当前缩放，140ms 缓动；用户滚轮/pointerdown 取消动画。
- 无结果：不弹空态说明，输入框保留。
- AI 定位第一版没有入口；复用同一个 `focusNode` 原语。

### 5.6 底部提示条

- 删除 `MindMapView.tsx:800-802` 的长串操作提示。
- 关键操作通过按钮 `title` / 右键菜单表达；帮助文档承接说明。

## 6. 相机实现

### 6.1 纯函数

新增 `src/lib/mindmapCamera.ts`（不依赖 DOM，便于契约）：

```ts
export interface CameraView { x: number; y: number; s: number }
export interface ScreenRect { left: number; top: number; right: number; bottom: number }

/** 目标已在视口（含 padding）内 → null；否则返回最小平移量（屏幕 px）。 */
export function ensureVisibleDelta(
  view: CameraView,
  node: ScreenRect,
  canvas: ScreenRect,
  padding?: number,
): { dx: number; dy: number } | null

/** 把节点中心移到画布中心（保持缩放）。 */
export function centerDelta(view: CameraView, node: ScreenRect, canvas: ScreenRect): { dx: number; dy: number }

/** 展开/折叠前后同一节点的屏幕位移，补偿回相机。 */
export function driftDelta(before: ScreenRect, after: ScreenRect): { dx: number; dy: number }
```

- `ensureVisibleDelta`：节点左右/上下都出界才给最小位移；带 50px 边距；已在视口内返回 null。
- `centerDelta`：`canvas.center - node.center`；保持 `s`。
- `driftDelta`：`before.left - after.left` / `before.top - after.top`。
- 契约脚本用纯数学用例覆盖：已可见、四边出界、单边出界、中心、漂移。

### 6.2 组件接线

`MindMapView.tsx`：

- 新增模块级 `viewMemory = new Map<string, CameraView>()`；key = `relPath`。
- 首次加载：`viewMemory` 有值 → `applyView`；没有 → `fit()` 一次并写入。
- `doc` 重载 / `activeView` 切换：**不 fit**；只在 `relPath` 变化且无记忆时 fit。
- 删除 `useEffect([doc, activeView])` 里的 `fit()`（`MindMapView.tsx:367-375`）。
- `toggleFold`：
  1. 取被点节点 `getBoundingClientRect()`；
  2. 改 `collapsed` + `setFoldVersion`；
  3. `pendingAnchorRef = { id, before }`；
  4. `useLayoutEffect` 在布局更新后测同一节点 `after`；
  5. `const { dx, dy } = driftDelta(before, after)`；`viewRef.x += dx; viewRef.y += dy`；`applyView()`；**瞬时，无动画、不改缩放**。
- `addChild` / 拖拽 drop：`mutate` 后 `ensureNodeVisible(newNode)`；必要时 140ms 动画；不 center。
- `focusNode`：显式搜索/AI 定位；`centerDelta` + 140ms；保持缩放。
- `wheel` / `onCanvasPointerDown` / `onNodePointerDown`：`cancelCameraAnim()`，取消正在跑的 rAF。
- `ResizeObserver`：`viewRef.x += (newW - oldW) / 2`、`viewRef.y += (newH - oldH) / 2`；`applyView`；**不 fit**。
- 工具栏「适应画布」仍显式 `fit()`；「全部展开/折叠」保持相机（或锚点补偿根节点，二选一，默认保持）。
- 相机状态不写入 `serializeMindmap`。

### 6.3 FilePane 自保存重载

`FilePane.tsx` 现在监听 `kb:file-saved` 并 bump `reloadSeq`（`:246-255`），导致每次自动保存后 MindMapView 重载、undo/redo 与折叠态清空、相机被重置。

- 改为：同路径 `kb:file-saved` **不** bump `reloadSeq`；
- 只在 `ws:external-change`（外部 AI/编辑器改写）时 bump；
- 这样自保存不再重载，相机/撤销/折叠态都保留；
- 其他文件类型（html / 图片）如有依赖自保存刷新，跑 tsc + 手工回归。

## 7. 文件级改动

### 7.1 核心

- `phrontis-core/src/lib/mindmap.ts`：`refId` / `refTitle`；`serializeMindmap`；`treeToList` 不变；`makeNode` 可选。
- `src/lib/mindmap.ts`：re-export 不变（若类型需透传）。
- `electron/lib/builtinTools.ts`：不改 schema；如需补 description，只加一句 `ref` 是路径，不加字段。

### 7.2 交互 UI

- `src/components/shared/MindMapView.tsx`：拖拽、右键、链接、点击/折叠、相机、搜索、删除提示条。
- `src/components/shared/mindmap/MindMapContextMenu.tsx`（新建）。
- `src/components/shared/mindmap/MindMapLinkPicker.tsx`（新建）。
- `src/lib/mindmapCamera.ts`（新建，纯函数）。
- `src/lib/mindmapLink.ts`（新建，纯选择器 + id-first 解析）。

### 7.3 宿主

- `src/modules/ai-teaching/right-viewer/FilePane.tsx`：`onOpenFileRef` 接 `onOpenKnowledgeFile`；`showSource`/`onRef` 保持。
- `src/modules/ai-teaching/right-viewer/RightViewer.tsx`：`onOpenKnowledgeFile` 透传；`.json` 导图不再落笔记。
- `src/modules/ai-teaching/index.tsx`：把 `openViewerFile` 作为回调传给 `RightViewer`（或提供等价包装）。
- 主知识库：`MindMapView` 默认 `kb-open-note` 不变；`App.tsx` 不需要新事件。
- `FilePane.tsx`：自保存不 reload（见 §6.3）。

### 7.4 文档 / 版本

- `resources/help/思维导图.md`：拖拽重挂、右键链接、链接目标范围、单击/折叠、相机行为；保留「不做自由布局」。
- `CHANGELOG.md`：v3.65.0 段与阅读器合并。
- `docs/ui-updates.md`：新增条目。
- `package.json`：3.65.0（与阅读器一起收尾）。
- 收尾重跑 `.AGENT/scripts/release-notes/build-release-notes.mjs` 与 help 检索脚本。

## 8. 测试与契约

### 8.1 纯函数

- `verify-mindmap-camera.mjs`（新建）：`ensureVisibleDelta`（已可见 / 四边 / 单边 / padding）、`centerDelta`、`driftDelta`。
- `verify-mindmap-links.mjs`（新建）：`suggestMindMapLinkTargets` 的过滤 / 排序 / 排除自身 / 上限；`resolveMindMapLink` 的 id 优先 / path 回退（mock IPC）。
- 更新 `.AGENT/scripts/ai-teaching/verify-mindmap.mjs`：`parseMindmap` / `serializeMindmap` 保留 `refId` / `refTitle`；`treeToList` 仍用 `ref`；`moveNode` 不变；静态断言 `MindMapView` 不再 `[doc, activeView]` fit、`FilePane` 不再自保存 reload、`RightViewer` 有 `onOpenKnowledgeFile`。

### 8.2 真机探针

更新 `.AGENT/scripts/ai-teaching/probe-mindmap-ui.mjs`：

- 拖拽：真实鼠标按下/移动/释放；幽灵存在；目标高亮；三区落点；折叠目标 500ms 自动展开；边缘自动滚屏；防环。
- 右键菜单：打开/关闭/Esc；添加链接 → 选择器搜索 → 选中；节点出现链接图标。
- 单击：链接节点跳转（mock 页面或真实页面）；折叠箭头只折叠；双击改名不触发跳转。
- 相机：首次 fit；展开/折叠节点屏幕位置保持；保存/重载不 fit；搜索居中保持缩放；滚轮取消动画；resize 保持中心。
- 自保存：编辑一次后 `reloadSeq` 不 bump，undo/redo 与折叠态保留。

### 8.3 门禁

- `npx tsc --noEmit -p tsconfig.node.json`
- `npx tsc --noEmit -p tsconfig.web.json`
- `npm run build`
- `verify-mindmap.mjs` / `verify-mindmap-camera.mjs` / `verify-mindmap-links.mjs` 全 PASS
- `probe-mindmap-ui.mjs` 真机 PASS（有显示环境时）
- 既有 `.AGENT/scripts/ai-teaching/*` 与 `verify-release-notes`、`verify-help-retrieval` 通过

## 9. 并行编码分工（2 个代理）

> 同一文件禁止并行编辑；以下 ownership 之外不要改。F-7 诊断改动必须保留。

### 代理 M1：交互 UI + 相机 + 链接选择器

Ownership：

- `src/components/shared/MindMapView.tsx`
- `src/components/shared/mindmap/MindMapContextMenu.tsx`（新建）
- `src/components/shared/mindmap/MindMapLinkPicker.tsx`（新建）
- `src/lib/mindmapCamera.ts`（新建）
- `src/lib/mindmapLink.ts`（新建）
- `.AGENT/scripts/ai-teaching/verify-mindmap-camera.mjs`（新建）
- `.AGENT/scripts/ai-teaching/verify-mindmap-links.mjs`（新建）
- `.AGENT/scripts/ai-teaching/probe-mindmap-ui.mjs`（更新）

交付：

- 拖拽 ghost / 三区 / 自动展开 / 边缘滚屏 / 防环 / pointercancel。
- 右键菜单 + 页面选择器 + 链接字段写入/移除。
- 单击/折叠/双击 220ms 时间窗；链接图标；断链 Toast。
- 相机：首次 fit、viewMemory、折叠锚点补偿、ensure-visible、focus center、用户手势取消、resize 保持中心；删除底部提示条。
- 搜索按钮 + 输入 + Enter 定位。
- 纯函数契约与真机探针更新。
- 自检：tsc web；build；契约脚本。

### 代理 M2：数据模型 + 宿主 + 文档

Ownership：

- `phrontis-core/src/lib/mindmap.ts`
- `src/modules/ai-teaching/right-viewer/FilePane.tsx`
- `src/modules/ai-teaching/right-viewer/RightViewer.tsx`
- `src/modules/ai-teaching/index.tsx`
- `electron/lib/builtinTools.ts`（仅在需要改 description 时）
- `.AGENT/scripts/ai-teaching/verify-mindmap.mjs`（更新）
- `resources/help/思维导图.md`
- `CHANGELOG.md`、`docs/ui-updates.md`（3.65.0 段，与阅读器合并）

交付：

- `refId` / `refTitle` 类型与序列化保留；兼容旧 `ref`。
- `MindMapView` 的 `onRef(rel)` 不需要改签名；宿主按路径分派。
- AI 教学 `onOpenKnowledgeFile` / `openViewerFile` 接线；`.json` 导图不再落笔记；pdf/epub/图片/md/txt 正确。
- `FilePane` 自保存不 reload（§6.3）。
- 更新 `verify-mindmap.mjs` 的 schema/静态断言。
- 帮助文档、CHANGELOG、ui-updates。
- 自检：tsc node/web；build；契约脚本。

### 共享冻结接口

```ts
// phrontis-core/src/lib/mindmap.ts
ref?: string | null
refId?: string | null
refTitle?: string | null

// MindMapView（不改变）
onRef?: (rel: string) => void

// MindMapLinkPicker
onPick: (pick: { id: string; path: string; title: string; kind: 'md'|'txt'|'pdf'|'image'|'mindmap'|'file' }) => void

// RightViewer / FilePane
onOpenKnowledgeFile?: (rel: string) => void
```

## 10. 风险与已知限制

- `auto:` 非 md 目标的 id 含旧路径 → 改名仍断；帮助文档写明。
- 链接到 `.books/` 下的 epub 不在知识索引里，选择器不会出现；属于「知识库条目」范围外。
- AI 生成的旧导图只有 `ref` 路径；点击走 path 回退，改名后断。
- 相机记忆只在窗口内（module Map），不跨会话、不写 JSON。
- 拖拽 ghost 使用 DOM 克隆；节点很多时仍是一次性 DOM，无虚拟化；本次不解决大图性能。
- `FilePane` 去掉自保存 reload 后，其他文件类型的刷新行为需要回归。
- 右键菜单/选择器/搜索浮层要处理 z-index、点外部关闭、Esc、滚动关闭。
- 220ms 单击延迟会让链接跳转稍慢；这是避免双击误触的代价。
- 旧版本打开含 `refId/refTitle` 的导图再保存会丢新字段；向前兼容可接受。

## 11. 验收定义（Done）

- 拖动节点有幽灵跟手、三区插入线、目标高亮；折叠目标 500ms 自动展开；边缘自动滚屏；非法目标红色；松手后相机不 fit。
- 右键菜单可添加/移除链接；选择器可搜索所有知识库条目；节点显示链接图标与目标提示。
- 有链接节点单击跳转（id 优先）；折叠箭头只折叠；双击改名不误跳。
- 主知识库链接落到 PageEditor 对应类型；AI 教学 `.json` 导图落导图页签，pdf/epub 落 books 页签，图片/笔记正确。
- 首次打开 fit 一次；保存/重载/展开/折叠不跳视角；搜索居中保持缩放；用户手势取消相机动画；resize 保持中心。
- 自保存不再重载，undo/redo 与折叠态保留。
- 底部操作提示条已删除。
- tsc node/web、build、三份导图契约、真机探针全部 PASS；帮助/CHANGELOG 同步。
