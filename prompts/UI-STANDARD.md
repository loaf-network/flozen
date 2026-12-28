# Flozen UI 标准 v3（唯一权威）

本文件是本次重写的**唯一视觉与交互标准**。所有页面、组件、子代理必须严格遵守。
标准基于 Apple Human Interface Guidelines（下称 HIG）的桌面端规则，并结合本应用
（Tauri v2 桌面音乐播放器，默认窗口 800×600）做了落地翻译。

引用格式统一为 `文件.md › 小节`，出处见 `.agents/skills/apple-design/references/hig/`。

---

## 0. 三条不可违背的底线

1. **内容层不放玻璃**。玻璃（backdrop-filter）只允许出现在功能层：窗口栏、侧栏、
   浮层、播放胶囊、工具栏。卡片、列表、页面背景一律用实色或半透明实色。
   — `materials.md › Liquid Glass`
2. **动效必须有目的、可中断、可关闭**。高频操作（hover、滚动、输入）不加位移或缩放动画；
   任何动画不得让人等待（> 400ms 必须有意义）。— `motion.md › Best practices`
3. **首屏永不被网络阻塞**。骨架屏、缓存、占位必须立刻出现；
   任何 `await` 都不允许挡住路由渲染。— `loading.md › Best practices`

---

## 1. 设计原则

| 原则 | 落地要求 | 出处 |
| --- | --- | --- |
| 简约 | 一屏只表达一个主任务；删除纯装饰元素；同一层级只保留一种强调方式 | `design-principles.md › Simplicity` |
| 匠艺 | 对齐到 4px 网格；发丝线 1px；圆角、间距、字重必须取自本文件的令牌 | `design-principles.md › Craft` |
| 掌控感 | 破坏性操作可撤销或需二次确认；播放/搜索/滚动永不卡死 | `design-principles.md › Agency` |
| 层次 | 用**明度差 + 发丝线 + 间距**分层，不靠重阴影和彩色边框 | `layout.md › Visual hierarchy` |
| 克制 | 强调色只用于：主操作、当前选中、播放状态。其余一律中性色 | `color.md › Best practices` |

---

## 2. 设计令牌（必须使用，禁止自造）

所有令牌定义在 `src/style.css` 的 `:root` / `.dark`，并映射为 Tailwind 主题色。
**组件里禁止出现十六进制色值、oklch 字面量、任意值类（`bg-[#fff]`、`w-[213px]`）。**

### 2.1 颜色

| 语义 | Tailwind 类 | 用途 |
| --- | --- | --- |
| `--bg` | `bg-background` | 页面底色（内容层） |
| `--surface` | `bg-card` | 卡片、列表组、弹层内容 |
| `--surface-2` | `bg-muted` | 输入框、内嵌区块、未选中段 |
| `--surface-hover` | `bg-accent` | hover 底色（低对比中性） |
| `--fg` | `text-foreground` | 主文本 |
| `--fg-2` | `text-muted-foreground` | 次要文本、说明 |
| `--fg-3` | `text-subtle` | 三级文本、占位符、时间戳 |
| `--sep` | `border-border` | 发丝分割线 |
| `--accent` | `bg-primary` / `text-primary` | 品牌强调（暖红） |
| `--accent-soft` | `bg-primary/10` | 选中底、强调底色 |

对比度：≤17pt 文本 ≥ 4.5:1，≥18pt 或粗体 ≥ 3:1。`--fg-3` 仅用于 ≥11px 的非关键信息。
— `accessibility.md › Vision`

### 2.2 圆角

`rounded-xs` 5 · `rounded-sm` 7 · `rounded-md` 9 · `rounded-lg` 12 · `rounded-xl` 16 ·
`rounded-2xl` 20 · `rounded-full`。
卡片用 `lg`，按钮/输入用 `md`，列表项用 `sm`，浮层用 `xl`，胶囊用 `full`。
**不要混用**：同一屏内圆角档位不超过 3 种。

### 2.3 间距

4px 基准：`1=4 2=8 3=12 4=16 5=20 6=24 8=32 10=40 12=48`。
- 页面左右内边距：24（<720px 时 16）
- 区块之间：32；区块标题与内容：12
- 卡片内边距：16；紧凑列表行：水平 12 / 垂直 8
- 图标与文字：8

### 2.4 字阶（对应 HIG macOS text styles）

| 类 | 字号/行高 | 字重 | 用途 | HIG |
| --- | --- | --- | --- | --- |
| `.t-display` | 28/34 | 700 | 页面主标题（首页问候） | Large Title 26/32 |
| `.t-title1` | 22/28 | 600 | 详情页标题 | Title 1 |
| `.t-title2` | 17/22 | 600 | 区块标题 | Title 2 |
| `.t-title3` | 15/20 | 600 | 卡片标题、列表组标题 | Title 3 |
| `.t-headline` | 13/16 | 600 | 行标题、按钮 | Headline |
| `.t-body` | 13/17 | 400 | 正文、副标题 | Body |
| `.t-callout` | 12/16 | 400 | 辅助说明 | Callout |
| `.t-subhead` | 11/14 | 500 | 元信息、标签 | Subheadline |
| `.t-caption` | 10/13 | 500 | 角标、时间（≥10px 下限） | Caption |

规则：
- 中文正文最小 12px；10px 仅用于角标与时间。
- 标题使用 `tracking-[-0.02em]`（已在 `.t-*` 类内置），正文不加字距。
- 数字（时长、播放量）加 `tabular-nums`。
- 全局字体：`-apple-system, "SF Pro Text", "MiSans", "PingFang SC", "Microsoft YaHei"`。
  **禁止引入 Inter 或任何远程字体。** — `typography.md › Using system fonts`

### 2.5 动效

| 令牌 | 值 | 用途 |
| --- | --- | --- |
| `--dur-1` | 90ms | 按压、颜色反馈 |
| `--dur-2` | 160ms | hover、淡入淡出 |
| `--dur-3` | 240ms | 展开/收起、页面淡入 |
| `--dur-4` | 360ms | 抽屉、面板 |
| `--ease-out` | `cubic-bezier(0.22,1,0.36,1)` | 进入、展开（默认） |
| `--ease-in-out` | `cubic-bezier(0.65,0,0.35,1)` | 位移、布局变化 |
| `--ease-spring` | `cubic-bezier(0.34,1.3,0.64,1)` | 弹层、胶囊（仅少量） |

- 只动 `transform` / `opacity` / `background-color` / `filter`，不动 `width/height/top/left`
  （需要尺寸动画时用 `grid-template-rows` 或 `clip-path`）。
- 列表进入：最多前 8 项做 12ms 阶梯淡入上移 4px；之后不做。
- 页面切换：仅 `opacity + 6px 位移`，220ms；**禁止 `mode="out-in"`**（会白屏一倍时长）。
- 必须尊重 `prefers-reduced-motion: reduce`：位移归零、时长 1ms。
- 玻璃区域附近不要放持续动画的元素（backdrop-filter 重绘昂贵）。

---

## 3. 布局

### 3.1 窗口结构（`decorations: false`，自绘）

```
┌─────────────────────────────────────────────────────────────┐
│ [F] │ ‹ ›  页面标题                    [封面 歌名 ▮▮] ⌘K ⚙ │ — □ × │ 44px
├──────────┬──────────────────────────────────────────────────┤
│ Sidebar  │  PageHeader（可滚动）                             │
│ 240/64   │  Sections …                                      │
│          │                                                  │
│ [胶囊]   │                                                  │
└──────────┴──────────────────────────────────────────────────┘
```

- 窗口栏高 **44px**，`data-tauri-drag-region`，双击空白处最大化。
- 布局：左侧品牌标 + 历史前进/后退 + 当前页标题，全部紧凑左对齐；
  **禁止**再用 1fr / auto / 1fr 的居中标题布局，也不要在窗口栏中部放漂浮标题。
- 窗口控制：右侧 trailing edge 的最小化 / 最大化 / 关闭，36×44 无边框图标按钮；
  hover 仅显示中性底，关闭键 hover 使用系统红。默认无红黄绿交通灯。
  — `windows.md › Best practices`
- 导航箭头：`‹ ›` 各 24×24，禁用态 `opacity .3`，不可点击。
- 页面标题：`.t-headline` 字号 12px / 600，`text-foreground`，截断。
- 播放中且不在播放页时，右侧操作区前显示**播放胶囊**（18px 封面 + 歌名 + 歌手 + 3 条电平），
  最大宽 260px，超出省略；窄窗口隐藏。
- 右侧：**搜索胶囊**（图标 +「搜索歌曲或命令」+ `Ctrl K`/`⌘K`，宽 216 高 30、圆角 999；≤640px 收成 30×30 仅图标）、设置 24×24（`rounded-sm`，hover 底色 `bg-accent`）。
- 搜索弹窗为「搜索 + 快速导航」命令面板（`CommandPalette`）：无关键词时展示快速导航 / 最近播放 / 外观快捷设置 / 播放控制；有关键词时命令分组排在歌曲结果之前；执行外观命令保持面板打开并同步外观设置页。
- 窗口栏在播放页为透明覆盖层（logo 与按钮改用浅色），其余页面为
  `bg-background/88 + backdrop-blur-18 + 底部发丝线`。
- **任何可点击元素都不得放在拖动区域内而不加 `data-tauri-drag-region="false"`**。

### 3.2 侧栏

- 展开 240px，收起 48px；`⌘B` 切换；< 820px 自动收起（仅图标 + tooltip）。
- 顶部固定 38px 的「音乐库」小标题与收起按钮；品牌标在窗口栏，侧栏不重复品牌。
- 层级最多两级：分组标题（`.t-subhead`，`text-subtle`）→ 条目。
- 条目高 32px（歌单 34px），`rounded-sm`，图标 16px；选中：`bg-primary/10` + `text-primary` + 图标实心感。
- 侧栏底部固定：用户区（头像/昵称/登录）与设置入口。
- 歌单列表并入侧栏（可折叠，最多 2 级），不再单独占一列。
- 内容区可滚动到侧栏下方（滚动边缘效果），侧栏本身用半透明材质。
  — `sidebars.md › Best practices`

### 3.3 内容区

- 单一滚动容器，滚动条 8px、默认透明、hover 显示。
- 顶部 `scroll-edge`：滚动后出现 24px 高的渐隐遮罩，不使用实色条。
- `PageHeader`：eyebrow（可选，`.t-subhead` + `text-primary`）→ 标题（`.t-display`
  或 `.t-title1`）→ 描述（`.t-body text-muted-foreground`）→ 右侧 actions。
- 卡片网格：`grid gap-4`；断点 `sm:2 / md:3 / lg:4 / xl:5` 列。
- 空状态、加载态、错误态**三态必须齐全**，且高度稳定（不跳动）。

---

## 4. 材质与层次

| 层 | 做法 |
| --- | --- |
| 页面底 | `--bg` 实色 |
| 卡片 | `--surface` + `1px --sep` + `shadow-1`；hover 仅提亮底色，不位移 |
| 浮层（菜单/弹窗） | `--surface/92` + `backdrop-blur-24` + `shadow-2` + `rounded-xl` |
| 窗口栏/侧栏 | `--bg/72` + `backdrop-blur-24 saturate-140` + 发丝线 |
| 播放胶囊 | regular 玻璃：`--surface/70` + `blur(20px) saturate(1.4)` + `shadow-2` |

- 玻璃填充不透明度 60–80%，饱和度 1.2–1.5，模糊 20–24px。
- 亮色内容之上用 clear 玻璃时，需加约 35% 暗化层。
- 系统开启“降低透明度”时（`prefers-reduced-transparency`）回退为不透明实色。
  — `liquid-glass.md › Cross-platform translation`

---

## 5. 组件规范（统一来自 `src/components/kit/`）

**页面禁止直接写 `<button>`、`<input>`、自绘开关。** 必须使用 kit：

| 组件 | 规格 |
| --- | --- |
| `AppButton` | 高 32（`sm` 28 / `lg` 36）；`primary` 实心 accent、`secondary` 表面色+发丝线、`ghost` 透明、`danger` 红；按压 `scale(0.97)` 90ms；loading 时显示 spinner 且禁用 |
| `AppIconButton` | 28×28（`sm` 24 / `lg` 32）；必须有 `aria-label` 与 `AppTooltip` |
| `AppInput` | 高 32，`bg-muted`，聚焦时 `ring-2 ring-primary/35` + 底色转 `surface`；支持前置图标与清除 |
| `AppSwitch` | 28×16 轨道，14 圆点，开=accent，160ms |
| `AppCheckbox` | 16×16，`rounded-xs`，选中 accent + 勾 |
| `AppSegmented` | 高 28，内凹底 `bg-muted`，选中项 `bg-surface` + `shadow-1`，滑动指示器 240ms |
| `AppCard` | `bg-card` + 发丝线 + `rounded-lg` + `p-4`；可选 `interactive` |
| `AppListRow` | 高 52（紧凑 36），左侧图标/封面，主副标题，右侧尾注/箭头；hover 整行提亮 |
| `AppSheet` | 右侧抽屉 380px 或居中弹窗 420px，遮罩 `bg-black/25 + blur-2`，进入 240ms |
| `AppTooltip` | 延迟 400ms，`bg-foreground text-background`，11px，`rounded-sm` |
| `AppSkeleton` | 呼吸 1.4s，`bg-muted`，**形状必须与真实内容一致** |
| `AppEmpty` | 图标 32 + 标题 13 + 说明 12 + 可选主操作 |
| `AppSpinner` | 16/20px 圆弧，1s 线性旋转 |
| `AppTag` | 高 18，11px，`bg-muted`，`rounded-full`；不使用彩色边框 |

### 5.1 播放控件

- 主播放键 36px 圆形 accent 实心；上一首/下一首 28px ghost。
- 进度条：4px 轨道，hover 变 6px，已播放部分 accent，拖拽点 10px。
- 时间：`.t-caption tabular-nums text-subtle`。
- 音量：图标按钮 + 80px 滑杆（hover 展开）。

---

## 6. 页面模板

每个页面根元素：`<div data-page="home" class="page">`，内部：

```vue
<PageHeader eyebrow="资料库" title="最近播放" description="…">
  <template #actions> … </template>
</PageHeader>

<section data-section="recent" class="section">
  <SectionHeader title="今天" action="全部" @action="…" />
  <div class="grid …">…</div>
</section>
```

- `.page`：`px-6 pt-5 pb-10 max-w-[1400px] mx-auto`（<720px 时 `px-4`）。
- `.section`：`mt-8 first:mt-0`。
- 页面必须处理：加载（骨架）、空、错误、未登录四种状态。
- 所有可点击卡片用 `<button>`/`<RouterLink>` 或 `role="button" tabindex="0"` + 回车支持。

---

## 7. 可访问性

- 焦点可见：全局 `:focus-visible` 为 2px accent 外环 + 2px 偏移；禁止 `outline: none` 而不给替代。
- 命中区：桌面默认 28×28，最小 20×20；移动/触控 44×44。
- 图标按钮必须有 `aria-label`；装饰图标 `aria-hidden="true"`。
- 弹层必须有标题、Esc 关闭、焦点陷阱、关闭后焦点归还。
- 颜色不是唯一信息载体（选中项同时有底色与文字色变化）。
- 键盘：`Space` 播放/暂停（输入框内除外）、`⌘K` 搜索、`⌘B` 侧栏、`Esc` 关闭浮层、
  `←/→` 在播放页 ±5s。

---

## 8. 自定义契约（供用户脚本/样式覆盖）

- `<html>` 上暴露 `data-theme="light|dark"`、`data-accent`、`data-density`。
- 每个页面根：`data-page="<route name>"`；区块 `data-section`；组件 `data-part`。
- CSS 变量即 API：用户覆盖 `--accent`、`--bg`、`--surface`、`--radius-*`、`--dur-*` 即可换肤。
- 设置页提供“自定义 CSS / 自定义 JS”文本框，保存后注入 `<style id="user-css">` 与
  `<script id="user-js">`；JS 可访问 `window.flozen`（`player`、`router`、`toast`、`on`）。
- 用户样式优先级低于 kit 基础样式，但高于页面 scoped 样式（通过 `:where()` 降权实现）。

---

## 9. 禁止事项（Anti-patterns）

- ❌ 纯色顶栏压在内容上；❌ 双层侧栏；❌ 三段式均分、中部漂浮标题的窗口栏；❌ 底部全宽播放条。
- ❌ 卡片里再套卡片；❌ 彩色边框/发光；❌ 超过 2 种强调色；❌ 大标题 + 全大写英文混排。
- ❌ `transition: all`；❌ `mode="out-in"` 页面过渡；❌ 无限循环的背景动画（播放页与播放坞的流体背景除外）。
- ❌ 在模板里写内联 `style` 设颜色/尺寸（仅允许动态进度百分比等计算值）。
- ❌ 引入新依赖、新字体、远程图片字体；❌ 修改 `.github/workflows/`；❌ `git push`。
- ❌ 未经用户明确要求修改 `src/components/player/FluidBackground.vue` 的流体背景层（`.fluid-*` / blob）与其动画参数。

---

## 10. 交付检查清单

- [ ] 无硬编码颜色/尺寸，全部走令牌与 Tailwind 刻度
- [ ] 三态齐全（骨架/空/错误），无布局跳动
- [ ] 键盘可达、焦点可见、图标有 aria-label
- [ ] 800×600 与 1280×800 下均无横向滚动、无遮挡
- [ ] `prefers-reduced-motion` 与 `prefers-reduced-transparency` 有回退
- [ ] `npm run lint` 通过、`vue-tsc` 无错误
- [ ] 页面根有 `data-page`，区块有 `data-section`
