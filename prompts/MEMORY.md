# Agent Memory

本文件为 Agent 的记忆入口，记录项目中积累的决策、规范和经验。Agent 读取此文件以获取上下文。

## 分类文档

以下文档位于 `prompts/` 目录下，按主题分类存储具体记忆：

- `USER_INTERFACE.md` — UI 界面
- `NCM_API.md` — 网易云音乐 API 文档
- `PLUGIN_API.md` — 插件清单、隔离模式、在线安装与账号界面契约

## 通用规则

- **UI 标准以 `prompts/UI-STANDARD.md` 为权威**：苹果 HIG 审美 + 液态玻璃；只有功能层（标题栏/侧栏/弹层）可用玻璃，内容层禁用；大改前先读该文件。
- 界面参考 Apple 与 Linear：内容层用清晰的排版、留白和封面形成层次，保持颜色、字体、间距、圆角、图标、动效一致。同步验证键盘、焦点、读屏状态、窄窗口与减少动态效果。字号用 UI-STANDARD 的 `.t-*` 字阶，动效时长 90/160/240/360ms，禁止 `mode="out-in"`。
- 旧 UI 组件库及其目录已全部移除；统一使用 `src/components/kit/` 自研组件（20 个，见目录结构）。
- 颜色只使用语义令牌（`--bg/--surface/--fg/--accent/--sep` 等），禁止硬编码；强调色在 `src/lib/store.ts` 的 `ACCENTS` 扩展。
- 图标统一使用 `@lucide/vue`，不要手写 SVG。
- 界面尽量简洁，代码尽量精简。
- 设置页分组标题（`SettingsGroup` 的 `h2`）不要额外加 `px-1`；它必须与 `AppCard` 及页面标题共用同一条左基线，否则 4px 偏移在 1.5×/2× DPI 下很明显。
- 全屏 flex 弹层（如 `CommandPalette`）的外层必须显式写 `items-start`：只写 `justify-center` 时默认 `align-items: stretch` 会把弹窗纵向拉满。`pt-[14vh]` 只控制起始位置，不阻止拉伸。
- **提示通知统一使用 sonner**（`vue-sonner`），不用 console.error/alert。`<Toaster />` 放在 `App.vue`，固定右下角、1600ms、带关闭按钮（详见文末 2026-12-28 记录）。
- 不要在 `App.vue` 里写过多内容。
- 编写组件前检查 `src/components/kit/` 是否已有可复用组件。仅单页面使用的组件放在 `src/components/<page>/` 下。
- 中文字体：系统字体栈 `-apple-system, "SF Pro Text", "Segoe UI Variable Text", "MiSans", "PingFang SC", "Microsoft YaHei UI"`，不引入远程字体。
- 不使用 `tracking-tight/tighter`（对中文无效），统一使用 `tracking-normal`。
- **保护播放器原有体验**：不要改 `src/components/player/FluidBackground.vue` 的流体背景（`.fluid`/`.blob`/`@keyframes` 及其参数，播放页与播放坞共用）；未经用户明确要求，不改 Apple Music 式聚焦歌词的布局、样式和动效（见 `prompts/USER_INTERFACE.md`）。
- 每次修改代码后必须 `npm run lint`；用户未要求时不做 review，仅确保无编译错误。

## 经验积累

- vue-router v4，安装: `npm install vue-router@4 --legacy-peer-deps`
- Tauri Store: `@tauri-apps/plugin-store` (npm) + `tauri-plugin-store` (Rust)
- NCM API：桌面首选 Tauri `ncm_request` → 用户安装的外部 `netease` 插件（核心不内置，可从插件页在线安装或手动放入用户插件目录）→ 单 plugin-host Node 进程（JSON-lines 标准输入输出）；浏览器或符合条件的公开读取降级才使用 `VITE_API_NCM_BASE`。
- NCM realIP：仅远程请求附加；自动获取使用国内 IP 接口（myip.ipip.net / uapis.cn），结果缓存于 Store，不阻塞请求。本地进程不使用该参数。
- NCM 二维码登录: `/login/qr/key` → `/login/qr/create` → 轮询 `/login/qr/check`
- NCM 用户信息: `getNcmAccount(cookie)`
- NCM 退出登录: `ncmLogout()`（调用 `/logout` 接口）
- NCM 搜索: `ncmSearch(keywords)` / `ncmSearchSuggest(keywords)` / `ncmSearchHot()` / `ncmSongUrl(id)`
- NCM 排行榜: `ncmToplist()`（所有榜单列表）/ `ncmPlaylistDetail(id)`（榜单详情，排行榜也是歌单）
- NCM 听歌打卡: `ncmScrobble(id, sourceid, time)`（播放30秒后调用）/ `ncmSubmitPlayState(id, progress)`（每30秒提交播放状态，含 sessionId 会话追踪）
- NCM API 字段名: 搜索结果使用 `ar`(artists) / `al`(album) / `dt`(duration)，不是 `artists` / `album` / `duration`
- API 已模块化: `src/lib/api/request.ts`（通用 POST）+ `ncm.ts`（NCM Provider）+ `index.ts`（统一导出）
- **插件系统（v1）**: `src-tauri/src/plugin_runtime.rs` 监督唯一 `plugin-host.cjs`；插件目录为 `appData/Flozen/plugins/`，核心不内置业务插件，设置页支持从 ZIP URL 在线安装/更新；`shared`/`worker`/`process` 为 Node 隔离模式，`web` 只做 UI，均非安全沙箱；插件可声明 `account.ui`，账号弹窗由插件 ES module 渲染并通过宿主 API 读写 `flozen-plugin-accounts.json`
- 网易云插件已迁出核心，开发位置固定为 `F:\flozen-plugins\flozen-plugin-netease`（`F:\flozen-plugins` 是本机全部 Flozen 插件的开发目录）；插件自带 `@mf-creations/neteasecloudmusicapi@4.42.1` 依赖，核心不再包含该 API 包
- 插件管理入口 `src/lib/plugins/`、`src/lib/plugins/accounts.ts` 与 `src/pages/settings/Plugins.vue`；账号兼容投影在 `src/lib/store.ts`
- Tauri 项目 JSON/Rust 文件不能有 BOM
- PowerShell 不支持 `head`，用 `Select-Object -First N`
- ESLint + Prettier: `eslint.config.js` (flat config) + `.prettierrc` (4 空格缩进)，`npm run lint` 纠错+格式化
- 页面过渡动画: `router.beforeEach` 按路径深度设 `meta.transition`（slide-left/right/fade/player），App.vue + shell/AppLayout.vue 用 `<Transition :name>` 包裹 `<RouterView v-slot>`
- 播放器架构: `src/lib/player.ts` 导出 `player` reactive 单例（非 composable），全局共享 Audio 实例
- 歌词 LRC 格式: `[mm:ss.xx]歌词内容`，`parseLrc` 支持单行多时间戳并排序；`parseLyrics(lrc, tlyric?)` 按相近时间（±0.5s）合并翻译；`getCurrentLine` 查找当前行
- Tauri 窗口 API: `@tauri-apps/api/window` 的 `appWindow.minimize()` / `appWindow.close()`，ZenIsland 中用动态 import 避免非 Tauri 环境报错
- **AGENTS.md 规定**：用户未要求时不做 review（仅确保代码无编译错误即可）；禁止修改 .github/workflows/ 的 CI 配置（除非任务明确要求）；每次代码修改后必须 `npm run lint`
- node 由 **fnm** 管理（winget 安装，FNM_DIR=`%APPDATA%\fnm`，default v24.19.0，PATH 中无 node/npm）。PowerShell 跑 lint 需用：`cmd /c "set PATH=%APPDATA%\fnm\node-versions\v24.19.0\installation;%PATH%&& npm run lint"`（直接 `fnm env | Invoke-Expression` 或 `$env:PATH=` 会被工具判定「状态变更+验证」拦截；`fnm exec` 能跑 node 但 spawn 不到 npm）
- NCM 歌曲 URL: `/song/url/v1`, level 参数控制音质（standard/higher/exhigh/lossless/hires）
- NCM 歌词: `/lyric`, 返回 `lrc.lyric`（LRC 原文）与可选 `tlyric.lyric`（翻译歌词）
- NCM 歌单: `/user/playlist`（用户歌单列表）, `/playlist/detail`（含部分 tracks）, `/playlist/track/all`（全部 tracks）, `/playlist/create`, `/playlist/delete`, `/playlist/tracks?op=add|del`
- 歌单内存缓存（playlistCache.ts）: getCachedDetail/setCachedDetail + getCachedList/setCachedList，TTL 10 分钟，detail 条目带 `complete` 标记（部分列表不得覆盖完整列表），避免每次访问都请求 Vercel serverless（冷启动慢）；手动刷新按钮和新建歌单后 force=true 绕过缓存
- 播放队列拖拽排序 moveQueueItem: 移除项后 splice 插入目标位置，queueIndex 同步规则——`from===queueIndex→to`；`from<queueIndex && to>=queueIndex → -1`；`from>queueIndex && to<=queueIndex → +1`
- **系统媒体控件方案（重要）**: 桌面端直接用浏览器标准 `navigator.mediaSession`（WebView2 自动映射到 Win SMTC，含封面/进度/上下首/seekto），零 Rust 依赖；移动端 `tauri-plugin-media-session` 0.2.4（仅暴露 Rust 方法 `MediaSessionExt`，自写 command 包装见 smtc_mobile.rs）。**勿用 `tauri-plugin-media` 0.1.1**：其 Windows 实现用 MediaPlayer+CommandManager 模式，SMTC 会话根本注册不出来（实测「未知应用」无元数据），且会与 WebView2 为 `<audio>` 自建的会话冲突
- **重要**：Tauri v2 的 `@tauri-apps/api/window` 没有 `appWindow`（v1 API），要用 `getCurrentWindow()`。ZenIsland 曾用 v1 API 导致最小化/关闭按钮静默失效
- SMTC 进度同步性能：不能每帧 IPC，rAF 里用 `performance.now()` 节流 2 秒推一次 position；元数据仅切歌时全量推
- **capability 权限需按平台拆分**：桌面编译时移动插件的权限不存在（反之亦然），`media:default` 放 `capabilities/desktop.json`（platforms: windows/macOS/linux）、`media-session:default` 放 `capabilities/mobile.json`（platforms: android/iOS），混放 default.json 会导致 cargo build 失败
- **`target="_blank"` 在 Tauri v2 能用，靠的是 `tauri-plugin-opener` 注入的 JS**（已源码查证）：`init()` 默认 `open_js_links_on_click: true`，通过 `js_init_script` 注入 `init-iife.js`——监听 window 的 click，从 `composedPath()` 找 `<a>`，判断 `target==="_blank"` 或按住 Ctrl/Shift，仅放行 `http:/https:/mailto:/tel:`，然后 `preventDefault()` + `invoke("plugin:opener|open_url")` 交给系统默认浏览器。**webview 层本身默认不开窗口**：wry 在 Windows 未设 `on_new_window` 时 `args.SetHandled(true)` 但不 `SetNewWindow`（请求被丢弃）、macOS `WKUIDelegate` 返回 `None`（nil），即两平台默认都是「静默无反应」。所以本项目 About.vue / LNProfile.vue 的 `_blank` 链接依赖 opener 插件（`src-tauri/Cargo.toml` + lib.rs 已注册 + `opener:default` 权限），**勿移除该插件或改用 `Builder::open_js_links_on_click(false)`**，否则外链会静默失效

## 工作总结

### 2026-12-19 悬浮玻璃播放坞

- **样式基线**：用户否决了「静台 Quiet Stage」重设计，代码已 `git reset --hard eeff6ab`；该实现保留在分支 `backup/quiet-stage-2026-12-19` 与 stash `quiet-stage-impl-2026-12-19`，未经要求不要恢复。
- **折叠侧栏窄化**：用户嫌原 64px 收起态太宽，`--sidebar-w-collapsed` 改为 48px；收起态 `.nav` 左右内边距 8px、`.foot` 左右 8px，其余图标/头像/按钮已居中。`prompts/UI-STANDARD.md` 同步更新。
- **悬浮播放坞**（`NowPlayingBar.vue`）：用户否决了贴底满宽条后改为悬浮胶囊：绝对定位在 `.app-main-shell` 底部居中，`width: min(calc(100% - 32px), 720px)`、高 72px、圆角 20px、`bottom: 14px`、`z-index: 20`；深色 `oklch(0.21 0.006 60 / .44)`、浅色 `oklch(0.985 0.002 60 / .5)`，`backdrop-filter: blur(28px) saturate(2)`，`::before` 内高光 + 1px 描边 + 强调色微光，双层投影；标题前加 3 条 `AppEqualizer` 迷你电平（空闲静态条高 .5/.85/.65）；保留原控制/进度/音量/队列/展开与全部 aria。容器查询断点 780/700/600/460。`AppLayout.vue` 给 `<main>` 在有歌时加 `.app-main--with-player`（`padding-bottom: 64px`）避让悬浮坞。
- **Vite watcher 修复**：`vite.config.ts` 的 `server.watch.ignored` 增加 `**/.*.tmpdir/**` 与 `**/.*.tmp`，修复 Windows 上编辑器临时文件写入瞬间 `EBUSY` 令 watcher 崩溃、`tauri dev` 随之退出的问题。
- **封面环境底色**：播放坞最底层加 `.now-ambient`（`<img>` 取当前歌曲封面 `?param=400y400`，`filter: blur(22px) saturate(1.35)`、`opacity: .26`、深色 `.34`、`scale(1.2)` 防模糊露边），上叠 `.now-ambient::after` 右侧 `--surface` 渐变保证文字可读；`.now-playing::before` 提到 z-index 1、`.now-playing-inner` 提到 2；`prefers-reduced-transparency` 与 `html[data-glass=off]` 下隐藏。
- **历史**：顶部胶囊/整窗浮条/底部大控制台/贴底 72px 无阴影播放坞均已被用户否决或替换；`App.vue` 已无 NowPlayingBar 挂载与 `padding-bottom: 96px`。`npm run lint`、`npm run build` 通过。

### 2026-12-19 歌单详情横幅精简

- **歌单详情横幅**：删掉旧版大圆盘、相框、kicker、右侧统计栏，改为 `.playlist-hero__glass glass` 单层玻璃卡（160px 封面 + 标题/单行元数据/操作）；底层 `.playlist-hero__backdrop` 用封面模糊（blur 64px saturate 1.4 opacity .55）。元数据合并为 创建者 · 播放量 · 曲目数 · 总时长；≤560px 换行（封面 128px、padding 18px），≤400px 封面 104px。`.playlist-hero__info` flex 列 + `align-self: stretch`，`.playlist-hero__meta` `margin-bottom: auto`：标题顶边与操作按钮底边分别与 160px 封面上下边对齐。`npm run lint`、`npm run build` 通过。

### 2026-12-13 插件宿主、账号与界面修复

- **插件宿主**：`ncm-worker` / `ncm-worker-runtime` 统一更名为 `plugin-host` / `plugin-host-runtime`；脚本与 CI 路径同步，宿主启动时清理旧预置插件和遗留 `netease` 账号。
- **账号与菜单**：修复插件账号弹窗容器晚挂载导致的空白；`AppMenu` 改 Teleport + fixed 定位，解决设置页下拉挤压布局；删除旧 `.env`、`.claude`、`CLAUDE.md` 与配置旧账号字段。
- **弹窗与歌词**：`AppSheet` 改为 transform/opacity 位移缩放过渡；外文歌词去除固定行高，恢复自然行距并放大字号，非聚焦模糊保持 Apple Music 风格 `5px`。

### 2026-12-12 插件迁移与账号归属

- **网易云插件迁出**：核心删除 `src-tauri/plugin-host/plugins/netease` 及 worker 依赖，插件迁至 `F:\flozen-plugins\flozen-plugin-netease`（版本 1.2.0，worker 隔离，自带 `@mf-creations/neteasecloudmusicapi@4.42.1`，支持打包为 ZIP）。
- **在线安装**：`plugin-host.cjs` 新增 `install` 动作，从 HTTP/HTTPS ZIP URL 下载并解压到用户插件目录；限制 64MB 包、256MB 解压、10000 条目，按清单 id 备份替换。
- **插件账号**：账号登录从 Flozen 设置页移除；插件通过 `account.ui` 提供 ES module 弹窗，宿主以 `saveAccount`/`clearAccount` 写入 `flozen-plugin-accounts.json`，账号数据不再归核心设置。
- **Provider**：核心只从已启用的 Node 插件构造 `PluginProvider`，没有内置音源；搜索页仍保存 `defaultProviderId` 并在无音源时引导安装插件。
- **校验**：`npm run lint`、`npm run build`、Windows `cargo check` 与 `check-plugin-host.cjs` fixture 测试（1 pass / 0 fail）均通过；真实插件 ZIP 的安装与账号 UI 集成测试通过；外部插件仓库已提交 `13ae593`。README 已仅保留本体信息。

### 2026-12-12 主分支整合与体验优化

- **本地网易云（历史，已被插件迁移取代）**：当时 Node 24.19.0 / `@mf-creations/neteasecloudmusicapi` 4.42.1 通过单个 plugin-host 加载内置 `netease` 插件；现已迁出到 `F:\flozen-plugins`，核心不再打包该依赖，关于页已移除 NCM API 版本展示。单独 `cargo check` 前仍需 `npm run prepare:plugin-host`。Windows 需 Node 两个 `--preserve-symlinks` 参数兼容 Tauri 长路径。
- **插件隔离（历史）**：`netease` 插件当年由 `shared` 改为 `worker` 隔离；当前插件迁移后仍使用 worker 模式，但插件源和依赖都在外部仓库。
- **账号和首页**：共享配置快照和可观察会话；扫码逐次轮询，账号切换后丢弃旧结果。已登录用 `/recommend/resource`，访客用 `/personalized`。首页保留封面 Banner、听歌历史与推荐；侧栏提示脱离裁切且支持键盘焦点。
- **搜索**：四榜默认横向并列为一排，窄窗仅榜单区域横向滚动；空搜索时并行加载，各取前 15 项，公开预览缓存 10 分钟。歌曲榜保留封面和歌手，热搜不显示封面，前三名用金、银蓝、铜区分。
- **播放开销**：用 `timeupdate` 采样代替逐帧全局刷新，结构快照与小型进度对象分存；两处频谱共享采样，窗口隐藏或开启减少动态效果时停绘。11 秒合成测试：进度状态 660→44 次、全局 rAF 661→0、周期写 91,020→65 字节（JSON 载荷，非整机 CPU 或内存）。已恢复原版聚焦歌词；用 Chromium 测试数据确认字号、模糊、悬停、长句居中与手动滚动后恢复跟随。
- **歌词体验**：`PlayerSlider` 修复整块锚点平移造成的横向溢出（现无横向滚动条）；歌词行固定最小高度，句间切换只过渡字号/模糊/颜色/透明度，不再触发布局跳动；外语歌词显示 NCM `tlyric` 译文。
- **发布**：只有新推送的 `v*` 标签触发四个原生构建，PR 和分支推送不耗用打包资源。版本与变更日志检查通过后先创建预发行，六份安装包都校验并上传后正式版本才转正；失败保留预发行，按 v1.2.0 的样式加警告并保留变更日志。`npm run release` 更新版本、变更日志并提交和打标签后自动推送（触发发布工作流）；手动重试使用 `workflow_dispatch` 并填写标签名。

### 较早改动

- **设计系统**：建立 `prompts/UI-STANDARD.md` 与 `src/components/kit/`，统一标题栏、侧栏和设置组件，移除旧 UI 库、内置字体与追踪模块。
- **播放器**：保留媒体会话、LRC、队列、音质与会员限制、持久化与打卡。歌单缓存的 `complete` 标记避免部分 tracks 覆盖完整详情；媒体 URL 切换用 `loadSeq` 防止竞态。
- **待决策**：在线更新（`tauri-plugin-updater`）尚未实现；实际 CPU/GPU、内存降幅需用原生 WebView 监测，不以合成计数代替。

本地校验：`npm run lint`、`npm run build`、Windows `cargo check`、四项管道测试均通过。Chromium 用测试数据验证首页推荐和账号退出；搜索榜单在 1280px、1056px、800px 全部并列显示，430px 可用键盘在榜单内横向滚动。未使用真实账号。

### 项目结构 (模块化，2026-12-05 重写后)

```
src/
├── router/index.ts
├── pages/
│   ├── Splash.vue               # 启动页（检查引导状态）
│   ├── Landing.vue              # 首次引导欢迎页（无账号登录）
│   ├── Home.vue                 # 首页（Banner + 听歌历史 + 发现内容）
│   ├── Player.vue               # 全屏播放页（流体背景见 components/player/FluidBackground.vue，受保护）
│   ├── Search.vue               # 搜索（建议/热搜/网格列表/无限滚动）
│   ├── Settings.vue             # 设置入口
│   ├── PlaylistDetail.vue       # 歌单列表 + 详情
│   └── settings/                # LNProfile, Appearance, Privacy, Toolbox, About, Plugins
├── components/
│   ├── kit/                     # 自研设计系统（20 个组件）
│   ├── shell/                   # AppLayout / TitleBar / AppSidebar / CommandPalette
│   ├── player/                  # PlayerControls / PlayerSlider / AddToPlaylistDialog / PlayQueuePanel
│   ├── settings/                # SettingsGroup / SettingsRow / AccentSwatch
│   ├── home/                    # HomeBanner / HistoryStrip / DiscoverFeed / PlaylistCard / types
│   ├── search/                  # SearchRankings / SongCard / SongGrid
│   ├── song/                    # SongRow
├── lib/
│   ├── api/                     # request.ts + ncm.ts + index.ts
│   ├── plugins/                 # PluginManager（列表/启停/重载/调用）
│   ├── player.ts                # 全局播放器 Store
│   ├── playerPersist.ts
│   ├── store.ts                 # Tauri Store + 主题/外观 + loadConfig 缓存
│   ├── customize.ts             # 自定义 CSS/JS 注入 + window.flozen API
│   ├── lyrics.ts
│   ├── playlistCache.ts
│   ├── searchState.ts
│   ├── smtc.ts
│   ├── ncmActions.ts
│   ├── gpu.ts
│   ├── version.ts
│   └── utils.ts
src-tauri/
├── src/plugin_runtime.rs        # 单 plugin-host 监督器
└── plugin-host/                 # plugin-host.cjs + worker/process entry（不含业务插件源）
```

### 路由

- `/` → Splash（检查 onboarded → /landing 或 /app）
- `/landing` → 首次引导欢迎页（无账号登录，可开始使用）
- `/player` → **播放页**（独立全屏覆盖层）
- `/app` → AppLayout
    - `/app` → Home（含发现内容）
    - `/app/discover` → 重定向 `/app`
    - `/app/search` → 搜索页
    - `/app/playlists` → 歌单（列表态）
    - `/app/playlists/:id` → 歌单详情
    - `/app/settings` → Settings 列表
    - `/app/settings/loaf` → Loaf Network 账号
    - `/app/settings/appearance` → 外观
    - `/app/settings/privacy` → 隐私
    - `/app/settings/toolbox` → 工具箱
    - `/app/settings/plugins` → 插件管理
    - `/app/settings/about` → 关于

### 设计风格（Apple HIG + Liquid Glass）

- 以 `prompts/UI-STANDARD.md` 为准：44px 紧凑标题栏；240px 侧栏（收起 48px，<820px 自动收起）；页面 padding 20/24；`.t-display 28/34` 至 `.t-caption 10/13` 字阶。
- 功能层少量液态玻璃：`backdrop-filter: blur(24px) saturate(1.4)`；内容层禁用；`prefers-reduced-transparency` 回退不透明。
- 强调色 5 套（flozen/blue/violet/green/graphite），`src/lib/store.ts` 的 `ACCENTS` 提供亮/暗两套值。
- 标题栏：左侧品牌标 F + 前进/后退 + 页名；右侧**搜索胶囊**（`TitleBar.vue` 的 `.search-pill`：搜索图标 +「搜索歌曲或命令」+ `Ctrl K`/`⌘K`，宽 216 高 30 圆角 999，`<640px` 收成 30px 仅图标）/设置 + Windows 风格窗口控制（最小化/最大化/关闭）；播放页 overlay 下只保留返回按钮。底部：非播放页在主内容列内**悬浮** 72px 播放坞（居中 `min(100% - 32px, 720px)`、圆角 20、`bottom: 14px`；封面取色仅做淡染色：浅色 10% 色相 + 88% 白，深色 24% 色相 + 深色底；左 44px 封面/电平/歌名/歌手，中 喜欢-上一首-36px 主播放-下一首-播放模式 + 进度，右 音量 hover 弹出/播放队列/完整播放页）。
- **命令面板（`CommandPalette.vue`，Ctrl K / 点击搜索胶囊）**：不只是歌曲搜索，含「快速导航」「外观」「播放」「插件命令」「搜索结果」；带关键词时命令分组排在歌曲前。快速导航：首页/搜索/歌单/设置/外观设置/插件/关于/正在播放（仅当前有歌），当前路由标「当前」。外观快捷设置：主题亮/暗/跟随系统、材质玻璃开/关、动效开/关、信息密度、5 套强调色（带色板）。播放：播放/暂停、上一首、下一首、打开播放队列。执行外观命令后**保持面板打开**并派发 `flozen:appearance-sync`（`Appearance.vue` 监听同步）；「打开播放队列」派发 `flozen:open-queue`（`NowPlayingBar.vue` / `PlayerControls.vue` 监听置 `queueOpen = true`）。
- 动效仅 transform/opacity，时长 90/160/240/360ms；`data-motion="off"` 时全部瞬时。

### Store 字段

- 基础：`onboarded`, `theme`, `ncmCookie`, `ncmProfile` (UserProfile，兼容投影), `defaultProviderId`, `realIP`, `fluidBg`, `dockFluidBg`
- 账号：插件账号独立保存在 `flozen-plugin-accounts.json` 的 `accounts` 键；`ncmSession` 只读投影 `netease` 账号，旧 `flozen-config.json` 的账号首次读取时迁移。
- 外观：`accent`（AccentId）、`glass`、`motion`、`density`（comfortable/compact）、`sidebarCollapsed`、`customCss`、`customJs`
- `theme` 的**唯一权威源是 Tauri Store**；`localStorage["flozen-theme"]` 与 `flozen-appearance` 仅作首帧同步缓存，读写统一走 `store.ts`。

### 已知问题（2026-12-05 重写后）

- 未安装网易云插件时，播放/歌单等 NCM 兼容功能会提示不可用；账号需在设置 → 插件中通过插件账号弹窗登录。
- Player 页在有歌词/流体背景/真实封面时的 800×600 布局尚未验证（需登录播放）。
- SongRow 已支持上下键跨行、Home/End、L 喜欢、Shift+F10/右键菜单；焦点环与更多快捷键仍可继续打磨。
- 浏览器直开 Vite（非 Tauri）时 `@tauri-apps/plugin-store` 不可用，配置读取报错；仅用于 UI 预览。
- `customJs` 通过 `new Function` 执行，属用户主动开启的高级功能，需保留风险提示。




### 2026-08-19 全项目审计结论（第二轮，已核实）— **Bug 1~5 与死代码已于同日修复，见文末「审计修复」小节**

校验：`vue-tsc --noEmit` 通过、`eslint .` 0 error（用 `export PATH="$APPDATA/fnm/node-versions/v24.19.0/installation:$PATH"` 即可跑，勿再记为「node 不在 PATH」）。仅 `package-lock.json`，无混装包管理器（上一轮结论有误）。

**确认的 Bug（按严重度）**

1. `player.ts:372` 时间基准混用——`updateTime` 用 `performance.now()` 比较，而 `submitPlayState` 内 `lastSubmitTime = Date.now()`（两套纪元）。结果：每 30s 提交播放状态从未生效，实际每首歌只在开头提交一次 progress≈0。
2. `PlaylistDetail.vue:77` `shuffleAll` 用 `songs.value.sort(() => Math.random()-0.5)`——① 原地 mutate 并污染 playlistCache 里的同一数组引用（歌单顺序被永久打乱）② 该写法不是均匀洗牌。应 `[...songs.value]` + Fisher-Yates。
3. `Discover.vue:52` 把 `slice(0,20)` 的截断列表写进 `setCachedDetail`，而 `PlaylistDetail` 读同一 cache → 10 分钟内打开热歌榜/飙升榜只有 20 首，「播放全部」也只入队 20 首。
4. 主题双写单读：`theme` 同时写 localStorage 与 Tauri Store，但只读 localStorage（Store 里的 `theme` 是死数据）；且 `App.vue` 无值时默认 `dark`，`Appearance.vue`/`Landing.vue` 默认 `auto` → 首启动实际深色但设置页显示「跟随系统」。
5. `About.vue:35` 更新判断用字符串 `tag !== version`，本地版本比线上新（dev 构建）也会误报「发现新版本」，应做 semver 比较。

**架构/工程问题**

- **在线更新未实现**：AGENTS.md 列为核心功能，实际只有 About 页调 GitHub API + 跳转下载页。无 `tauri-plugin-updater`、无 `plugins.updater`、无 capability；但 CI 四处构建都设了 `TAURI_SIGNING_PRIVATE_KEY`——无 updater 配置时这两个 secret 不产生任何作用（也未上传 .sig / 生成 latest.json），属摆设。
- **无 PR 期 CI**：只有 tag 触发的 release.yml。而 release 现在会把构建失败的版本发成 pre-release，更需要合并前拦 lint/typecheck。
- **死代码**：`ZenIsland.vue`(184行) 与 `LyricsPanel.vue`(93行) 全项目零引用（MEMORY 旧结构图仍写它们在用，已过时）；`src/config.ts`、Rust `greet` 命令、`ncmSongDetail`/`ncmToplist`/`addToQueue` 均未被调用。注意 `@tauri-apps/plugin-opener` 的 **npm 包**确实零 import，但**不可卸载**——外链依赖其 Rust 端注入的 JS（见「经验积累」相应条目）。
- ~~外部链接未用 opener~~ **（此条已推翻，勿采信）**：曾判断 About/LNProfile 的 `<a target="_blank">` 无法唤起系统浏览器、需改 `openUrl()`。**实际能正常工作**：opener 插件默认注入 JS 拦截 `_blank` 点击并转交系统浏览器（源码已核实，Cargo.lock 锁定 2.5.4 已越过 2.5.1 的同源 bug）。当前写法无需改动；唯一已知限制是 macOS 上 `Cmd+点击` 因 metaKey 提前 return 而不走该逻辑。
- `csp: null`（tauri.conf.json）完全关闭 CSP，而应用会载入任意 NCM CDN 图片/音频。
- 第三方出站请求与「零追踪」诉求存在张力：启动时通过国内接口探测公网 IP（myip.ipip.net / uapis.cn）、AppHeader 每次挂载请求 hitokoto.cn。前者是 NCM API 功能所需，后者纯装饰，可考虑本地化或做开关。
- `loadConfig()` 每次调用都对 6 个 key 逐个 `await s.get()`（约 6 次 IPC），却在每次切歌/打卡/查会员/查喜欢时被调用。建议加内存缓存 + 失效通知。

**其他小问题**：`audio` 的 error 事件只置 `loading=false`，播放中断静默无提示；shuffle 下 `prev()` 是随机跳而非真实历史回退（无 back-stack）；`qualityFallbackCache` 仅在 setQuality 时清空，会员状态中途变更后仍读旧档位。

### 2026-08-19 CI 修复（finalize-release）

- 现象：`finalize-release` 执行 `gh release edit` 报 `failed to run git: fatal: not a git repository`。
- 原因：该 job 没有 `actions/checkout`，`gh` CLI 无法从 git remote 推断目标仓库。
- 修复：在 job 级 `env` 声明 `GH_TOKEN` + `GH_REPO: ${{ github.repository }}`，移除 step 级 `GITHUB_TOKEN`，`gh api` 改用 `$GH_REPO`（用户明确要求，属 workflow 例外授权）。
- 经验：无 checkout 的 job 里调用 `gh` 必须给 `GH_REPO`（或 `--repo`），`gh` 只认 `GH_TOKEN`/`GITHUB_TOKEN` 之一即可。

### 2026-08-19 审计修复（第二轮审计的 Bug 1~5 + 死代码）

已全部修完并校验：`vue-tsc --noEmit` / `eslint .` / `cargo check` 三者均通过。

1. **听歌打卡 30s 提交失效**（`player.ts`）：新增统一时间基准 `nowMs()`（= `performance.now()`）与 `SUBMIT_INTERVAL` 常量，消除 `Date.now()` / `performance.now()` 混用。另修一处同源隐患：节流判断移到 `await loadConfig()` **之前**并立即占位，否则 rAF 60fps 会在首次请求返回前重复穿透。切歌时 `lastSubmitTime = nowMs()`（而非 0），使首次提交发生在播放 30s 后，不再提交 progress≈0。
2. **随机播放打乱歌单**：新增 `utils.ts` 的 `shuffleArray()`（Fisher-Yates，返回新数组）。已实测均匀性：三元素各排列约 16.7%，而旧 `sort(()=>Math.random()-0.5)` 为 6%~37%。
   - **根因更深**（审计未发现）：`setQueue()` 原来直接 `player.queue = songs` 持有调用方数组引用，导致 `removeFromQueue`/`moveQueueItem` 的原地 splice 会反向改写歌单缓存。已改为 `[...songs]` 防御性拷贝，从根上堵住这类污染。
3. **发现页污染歌单缓存**：`playlistCache` 的 detail 条目新增 `complete` 标记。`getCachedDetail(id, requireComplete)`、`setCachedDetail(..., complete)`；部分列表不得覆盖已有完整列表。发现页写入**未截断**的 tracks 且标记 `complete=false`（截断只发生在展示层，`TOP_N=20`），详情页用 `getCachedDetail(id, true)` 只认完整列表。
   - 注意根因：发现页用 `/playlist/detail`（只返回部分 tracks），详情页需 `/playlist/track/all`（完整），两者**天然不可共用同一份曲目缓存**，仅去掉 slice 并不够。
4. **主题双写单读 + 默认值分歧**：`store.ts` 新增主题模块（`ThemeMode` / `applyTheme` / `getThemeSync` / `loadTheme` / `setTheme` / `watchSystemTheme`）。Store 为权威源，localStorage 仅首帧同步缓存；三处默认值统一为 `auto`（取自 `DEFAULTS.theme`），App/Appearance/Landing 的重复实现全部删除。顺带修掉 Appearance 页每次挂载都新注册一个 matchMedia 监听器的泄漏（`watchSystemTheme` 幂等）。
5. **更新检查用字符串比较**：新增 `src/lib/version.ts` 的 `compareVersions(a,b)`，逐段数值比较，容忍 `v` 前缀 / `+build` / 缺段补 0 / 非法段按 0；正式版 > 预发布版。`About.vue` 改为 `compareVersions(tag, version) > 0`，本地 dev 版本比线上新时不再误报。已过 16 条用例。
6. **死代码清理**：删除 `ZenIsland.vue`、`LyricsPanel.vue`、`src/config.ts`（其导出的 `API_NCM_BASE` 无人引用，`request.ts` 自行读 env），移除 Rust 脚手架 `greet` 命令及其注册。
7. **`loadConfig()` 加内存缓存**：签名不变；模块级缓存 + 并发去重（`loading` promise）+ `pendingWrites`（防首次读取期间的 `saveConfig` 被旧值覆盖），`saveConfig` 同步更新缓存。切歌/打卡/查会员不再各打 6 次 IPC。

**本轮未做（需用户决策，勿擅自开工）**：
- **PR 期 CI**：AGENTS.md 禁止改 `.github/workflows/`（除非任务明确要求），已向用户确认中。
- **在线更新（tauri-plugin-updater）**：属功能级决策，等用户定方向。
- `csp: null`、hitokoto 出站请求 —— 均未处理。

**重要教训**：审计文档里的「外链需改 `openUrl`」一条**是错的**，MEMORY.md 第 183 行早已用源码级核实推翻它（opener 插件默认注入 JS 拦截 `_blank`，现状可用）。本轮曾据此误改 About/LNProfile，发现后已完整还原。**动手前务必先查 MEMORY.md 是否已有推翻结论**。

### 2026-12-20 搜索胶囊 + 命令面板「快速导航」改造

- 右上角搜索按钮（`AppIconButton`）换成搜索胶囊 `.search-pill`（`TitleBar.vue`）；窄窗（≤640px）仅显示图标。
- `CommandPalette.vue` 重写为「搜索 + 快速导航 + 外观快捷设置 + 播放控制 + 插件命令」面板；外观设置执行后不关闭面板并派发 `flozen:appearance-sync`，由 `Appearance.vue` 监听同步；播放队列命令派发 `flozen:open-queue`，由 `NowPlayingBar.vue` / `PlayerControls.vue` 监听打开队列。`CommandPalette` 仍保留 `returnFocus` prop、`defineModel`、`data-cmd`/`data-cmd-index`、`listbox`/`option`/`combobox`/`aria-activedescendant` 语义与 `sr-only` 播报。
- 键盘：↑↓/Home/End/Enter/Esc、`@mousemove` 更新光标（不用 mouseenter，避免鼠标静止时抢键盘光标）、`@mousedown.prevent`。
- 校验：`npm run lint`、`npx vue-tsc --noEmit` 通过；真机（Tauri dev + 网易云登录）验证搜索、导航、主题/强调色/材质即时切换与外观页同步、打开播放队列（17 首）、窄窗布局。
- 相关文件：`src/components/shell/TitleBar.vue`、`CommandPalette.vue`、`NowPlayingBar.vue`、`src/components/player/PlayerControls.vue`、`src/pages/settings/Appearance.vue`。

### 2026-12-20 四项界面修正

- **标题栏字标**：`TitleBar.vue` 的「F」方块换成 FLOZEN 字标。源图 `public/flozen.png` 按 alpha 包围盒 `456,354–1224,587` 裁成 `public/flozen-wordmark.png`（777×242），用 CSS mask + `currentColor` 着色：`.brand-logo` 高 19px、`aspect-ratio: 777 / 242`，overlay 下为白色。
- **侧边栏开合动画**：`AppSidebar.vue` 宽度 240↔48px 用 `width var(--dur-3) var(--ease-out)` 过渡；文本（`.nav-label` / `.account-text`）以 `max-width`+`opacity` 渐隐；歌单分组（`.group--playlists` / `.group-inner`）与底部展开按钮（`.foot-toggle` / `.foot-toggle-inner`）用 `grid-template-rows: 1fr↔0fr` 折叠；收起态 `side-head` 高度渐隐。移除折叠态切换 `AppTooltip`/`div` 的组件重建（全部常驻 `<AppTooltip :disabled="!props.collapsed">`；`AppTooltip` 新增 `disabled` prop 并在禁用时立即 hide）；折叠时不可见区域 `inert`。`<style scoped>` 中 `:deep(svg)` 仍在。
- **播放坞封面底色**：`NowPlayingBar.vue` 去掉 `.now-playing::before` 的强调色 radial 光晕与 `.now-ambient::after` 的 surface 渐变遮罩；`.now-ambient-img` 提高为 `opacity: 0.46`（深色 `0.52`）、`filter: blur(24px) saturate(1.5)`、`scale(1.24)`，让封面颜色直接成为播放坞底色。
- **播放模式单按钮**：`NowPlayingBar.vue` / `PlayerControls.vue` 移除独立随机按钮，随机/列表循环/单曲循环/顺序合并为一个按钮调用 `cyclePlayMode()`；`player.ts` 新增 `PlayMode`、`PLAY_MODE_LABEL`、`getPlayMode()`，按钮图标与 aria-label 随模式切换（顺序 → 列表循环 → 单曲循环 → 随机）。

### 2026-12-20 播放页自适应窗口

- `src/pages/Player.vue`：`.cover` 宽度从 `min(100%, 420px, max(100px, calc(100vh - var(--titlebar-h) - 200px)))` 改为 `min(100%, 420px, max(96px, calc(100vh - var(--titlebar-h) - 320px)))`，按可视高度为标题、信息与控制区预留空间，缩放连续不出现竖向滚动条；`.left` 删除重复的 `justify-content: center`（保留 `justify-content: safe center`）；移除 `@media (max-height: 720px)` 中对 `.cover` 的覆盖（字号规则保留）。
- 真机验证 1125×734、900×600、999×734、满屏 2880×1716 均无滚动条/截断。
- **播放控制栏左右对称**：`PlayerControls.vue` 的传输控制行在上一首左侧加入「喜欢」按钮（从下方工具行右组搬上来），与右侧播放模式按钮左右对称。

### 2026-12-20 播放坞喜欢按钮与静态背景风格

- `NowPlayingBar.vue` 新增喜欢按钮 `.now-like`（`isSongLiked` / `toggleLike` + `toast`，按当前歌曲 id 初始化与切歌刷新），放在 `.now-controls` 最前，与播放页控制栏一致。
- 材质最终方案：用户否定了第一版「取色深色玻璃 + 高光 + 颗粒」（深色封面时发灰发闷），改用「关闭液体流动背景时播放页的静态背景样式」——播放坞底色改为不随主题翻转的 `--media-bg`（#000），封面 `.now-ambient-img` 改为 `div` 背景图，`inset: -24px`、`background-size: 100% 100%`、`filter: blur(28px) brightness(0.5) saturate(1.25)`、`scale(1.12)`，再叠 `.now-ambient::after` 18% 黑罩；控件统一用 `--media-fg` / `--media-fg-2` / `--media-hover` 白色系，主播放按钮白底黑图标，`::after` 仅保留 1px 内描边（`inset 0 0 0 1px oklch(1 0 0 / 0.08)` + 顶部高光）。删除 `sampleCoverTone`、`.now-playing--dark`、`--dock-tint`、颗粒与 backdrop-filter。
- 校验：`npm run lint`、`npx vue-tsc --noEmit` 通过；真机验证浅色页面下深色封面的播放坞观感与喜欢按钮。

### 2026-12-25 播放坞颜色淡化

- 用户反馈播放坞颜色太深、放在浅色背景上不好看。`NowPlayingBar.vue`：`.now-ambient-img` 滤镜 `brightness(0.5) saturate(1.25)` → `brightness(0.78) saturate(1.1)`；`.now-ambient::after` 18% 黑罩 → 14% 白纱；新增 `--dock-ambient-filter` / `--dock-ambient-veil` 变量；`--dock-shadow` 从纯黑重影改为 `oklch(0.25 0.03 60 / 0.26)` 等浅阴影。
- 用户澄清要按主题深浅区分，不是全局淡化：浅色主题保持上述淡化值；`.dark .now-playing` 覆盖 `--dock-ambient-filter: blur(28px) brightness(0.5) saturate(1.25)`、`--dock-ambient-veil: oklch(0 0 0 / 0.18)`，并恢复深色 `--dock-shadow` 纯黑重影。
- 校验：`npm run lint`、`npx vue-tsc --noEmit` 通过；真机浅色/暗色主题截图验证。

### 2026-12-25 播放坞纯色染色与播放页顶栏精简

- 用户最终否定模糊封面环境底（浅色仍发灰、丑），要求「浅色用很淡的颜色稍微染一下背景，深色可深一点，注意对比度和音量条」。`NowPlayingBar.vue` 删除 `.now-ambient` DOM/CSS；新增 `sampleDockTint()`（封面 12×12 canvas 取色，按饱和度平方加权平均色相，饱和度 `clamp(avgSat*1.9, .05, .68)`、亮度 55%，写入 `--dock-tint`）。`.now-playing` 底色 `linear-gradient(180deg, var(--dock-sheen), transparent 46%)` + `color-mix(in oklab, var(--dock-tint) 10%, oklch(1 0 0 / .88))` + `backdrop-filter: blur(24px) saturate(1.25)`；浅色文字用 `--fg`/`--fg-2`/`--sep-strong`，深色用 `--media-fg` 等。`.dark .now-playing` 底色 `24% --dock-tint + oklch(0.13 0.004 60 / .9)`，`--dock-sheen: oklch(1 0 0 / .1)`。`--dock-rail` 供进度条；音量 `PlayerSlider` 加 `now-volume-slider` 并共享 `--media-fg/--media-rail` 覆盖，修复空白音量条。`prefers-reduced-transparency` 与 `html[data-glass="off"]` 下回退 `--surface` 并关闭 backdrop。
- 播放页顶栏：`TitleBar.vue` 在 `overlay`（player）时隐藏 `.brand-mark`、`.hairline`、前进按钮、`.crumb`，仅保留返回按钮。
- 校验：`npm run lint`、`npx vue-tsc --noEmit` 通过；实机验证浅/暗主题播放坞、音量条、播放页顶栏。


### 2026-12-26 第一阶段优化、系统托盘、歌词校准与任务栏歌词

- **Provider 能力与降级**：`ProviderRegistry.items` 响应式；CommandPalette 改为走 `musicService` 与 `defaultProviderId`，增加「在搜索页搜索」与默认视图插件命令；Search/Home/PlaylistDetail/AddToPlaylistDialog 在未启用网易云插件时优雅提示，不再直接报错；抽出 `providers/convert.ts` 的 `trackNumericId` / `trackToSearchSong`。
- **缓存失效**：`playlistCache` 新增 `invalidateDetail` / `invalidateList` / `clearPlaylistCache` 并监听账号切换清空；`ncmActions` 新增 `getLikedIds`、`createPlaylist`、`deletePlaylist`、`removeSongFromPlaylist`，变更后失效缓存；`player.ts` 在账号切换时清理 `qualityFallbackCache` 与预加载。
- **播放器**：`prev()` 增加切歌历史栈（随机模式也真实回退）；单曲循环改为直接从头重播不再重新请求 URL/歌词；audio error 自动重取一次音源并 toast 报错；预加载提前到剩余 30s 或播放 15s；历史去重与队列/预加载判断改用 provider 组合键。
- **歌单与搜索**：歌单列表可新建歌单；自己的歌单支持删除、从歌单移除曲目；搜索页记录最近搜索（最多 12 条，可单条移除/清空）。
- **系统托盘/自启**：`desktop.rs` 创建托盘菜单（显示、播放暂停、上/下一首、退出），关闭窗口时按 `closeToTray` 隐藏到托盘；`Toolbox.vue` 增加关闭到托盘与开机自启开关（开机自启用 Windows 注册表 Run 项，macOS LaunchAgents / Linux .desktop 自实现，未引入新依赖）。
- **歌词 offset/缓存**：`lyrics.ts` 解析 `[offset:ms]`（正值提前）；`PlayerControls.vue` 新增歌词偏移面板，按歌曲记忆 `lyricOffsets`（±15s，正数延后），`player.ts` 通过 `player.lyricOffset` 计算行索引且点击歌词行补偿偏移；`lyricsCache.ts` 内存 LRU 120 首，`preloadNext`/`loadAndPlay` 复用缓存，歌词请求失败不阻断播放。
- **Windows 11 任务栏歌词**：新增独立页面 `lyrics.html` + `src/taskbar-lyrics/`（透明悬浮窗 `taskbar-lyrics`），`taskbar_lyrics.rs` 通过 Win32 查找 `Shell_TrayWnd` / `TrayNotifyWnd` 定位到托盘左侧（可选左/中/右、宽 320/420/520），鼠标穿透、不抢焦点、置顶不激活，读取 `SystemUsesLightTheme` 适配颜色；`src/lib/taskbarLyrics.ts` 监听播放器与歌词变化推送状态；设置页 `/app/settings/taskbar-lyrics` 与 Settings/CommandPalette 入口。**当前仅 Windows 支持**，其他平台显示不支持。
- **校验**：`npm run lint`、`npx vue-tsc --noEmit`、`npm run build`（含 `dist/lyrics.html`）、`cargo check --target-dir src-tauri/target/check-cargo`（需设置 `RC` 指向 Windows SDK rc.exe）通过；tauri dev 成功重建，运行中可见隐藏的 `taskbar-lyrics` 窗口与托盘图标。
- **已知注意**：tauri dev 运行时旧 `target/debug` 下 `ncm-node.exe`（现已更名 `plugin-runtime.exe`）被占用，`cargo check` 请使用独立 `--target-dir`；Windows 任务栏歌词只支持主任务栏水平方向，自动隐藏任务栏时自动隐藏浮层；其他平台暂未实现。

### 2026-12-26 五项界面与功能问题修复

- **分段控件（图1）**：`AppSegmented.vue` 由 `flex` 改为 `inline-grid` + `repeat(n, minmax(0,1fr))` 等宽列，修复 auto 宽度下按钮因内容不等宽导致的高亮块错位/溢出；新增 `disabled` prop（设置页关闭时禁用位置/宽度切换）。UIA 实测「亮色/暗色/跟随系统」各 120px 等宽。
- **加入歌单间距**：`AppListRow.vue` 增加 `shrink-0`，修复弹窗内行被 flex 压缩到 36px 的问题；`AddToPlaylistDialog.vue` 列表 `gap-3`、`max-h-72`。
- **任务栏歌词点击消失/覆盖图标**：**弃用跨进程 owner hack**（`SetWindowLongPtrW(GWLP_HWNDPARENT, Shell_TrayWnd)` 会让窗口被 Windows 脱离 z-order 且之后 `SetWindowLongPtr` 返回错误 87）。改为 `taskbar_lyrics::setup_hook` 在 `lib.rs setup` 主线程注册 `SetWinEventHook(EVENT_SYSTEM_FOREGROUND / EVENT_OBJECT_REORDER)`，回调即时将歌词 `SetWindowPos(HWND_TOPMOST, SWP_NOACTIVATE|SWP_NOMOVE|SWP_NOSIZE)` 抬回任务栏上方（`is_window_above` 判断，`WINEVENT_SKIPOWNPROCESS` 防循环），1s 轮询兜底。
- **任务栏歌词布局**：解析 `Start`/`ReBarWindow32`/`MSTaskSwWClass`/`TrayNotifyWnd` 占位矩形（`Start` 被 XAML 隐藏时也保留），只在空白区显示并自动收窄避开图标与托盘；全屏前台（排除 Shell/CoreWindow/XAML 浮层/桌面）或任务栏自动隐藏时隐藏；去除浅色歌词白阴影，更新设置页说明并支持点击穿透验证。
- **Windows SMTC「未知应用」（图3/4）**：`lib.rs` 在创建任何窗口前调用 `SetCurrentProcessExplicitAppUserModelID("com.loaf.network.flozen")`，并写 `HKCU\Software\Classes\AppUserModelId\com.loaf.network.flozen\DisplayName = "Flozen"`（`RegCreateKeyW`）；`Cargo.toml` 增加 `Win32_Graphics_Gdi`、`Win32_UI_Shell`、`Win32_UI_Accessibility` feature。未安装的 dev 实例也可解析显示名。
- **命令面板（图4）**：默认视图不再展示 15 条外观快捷项，只显示快速导航、最近播放（5 首）、播放控制、插件命令（最多 3 条）；输入关键词仍可按「主题/外观/暗色/玻璃」搜索并即时执行外观命令。项目改为 36px 单行紧凑样式（16px 无底图标 / 28px 封面 / 标题+内联副标题 / 缩小「当前」标记），保留 `data-cmd`、`data-cmd-index`、listbox/keyboard/aria 语义。
- **校验**：`npm run lint`、`npx vue-tsc --noEmit`、`npm run build`、`cargo check`（隔离 target + `RC`）通过；UIA 实测 Appearance 分段等宽、CommandPalette 默认 18 项且无外观组、搜索「主题」可返回主题/强调色命令、任务栏歌词点击穿透与点击任务栏后 z-order 保持/瞬时恢复、不遮挡开始按钮。
- **已知注意**：SMTC 媒体弹窗显示名依赖 Windows 对进程 AUMID + registry DisplayName 的解析；当前环境无有效播放故未触发 SMTC 会话做 OSD 截图验证；跨进程 owner 方案勿恢复。

### 2026-12-26 加入歌单双列卡片与多平台同曲映射铺垫

- **加入歌单双列横排**：`AddToPlaylistDialog.vue` 弹层加宽至 480，歌单改为 `grid grid-cols-2 gap-2.5` 卡片（40px 封面、标题/曲目数/可选来源标签、ListPlus 图标），`max-h-80` 滚动；保留加载/错误/空态与底部新建表单。UIA 实测每排 2 张卡片（380×113 物理像素）。
- **多平台歌单适配铺垫**：`PlaylistSimple` 增加 `providerId?`；对话框加载 Provider 名称映射，非网易云歌单显示 `AppTag` 来源标签；添加歌曲时改用 `trackIdForProvider(song, NETEASE_PROVIDER_ID)` 取网易云曲目 ID（当前网易云歌曲结果不变，未来跨平台同曲可直接取 `sources` 中匹配到的网易云 ID，未匹配则 toast 提示）。
- **同曲多源身份工具**：新增 `src/lib/providers/identity.ts`（经 `providers/index.ts` 导出）：`normalizeProviderId`、`trackSourceKey`、`trackKey`、`toTrackSource`、`dedupeTrackSources`、`collectTrackSources`、`findTrackSource`、`trackIdForProvider`、`selectTrackSource`、`normalizeMatchText`、`canonicalTrackKey`、`toCanonicalTrack`。
- **类型与透传预留**：`providers/types.ts` 新增 `TrackSource`（providerId/trackId/priority/confidence）与 `CanonicalTrack`，`Track` 与 `SearchSong` 增加可选 `canonicalId`、`sources`；`plugin.ts` 解析插件结果中的可选 `canonicalId`/`sources`；`convert.ts` 透传到 SearchSong；`player.ts` 的 `songKey` 与 `taskbarLyrics.ts` 监听键统一改用 `trackKey`。
- **后续接入方式**：后续匹配器为同曲回填 `sources`/`canonicalId` 后，播放源选择/回退可用 `selectTrackSource`，跨平台写歌单可用 `trackIdForProvider`，多平台歌单可用 `providerId` 显示来源徽标。
- **校验**：`npm run lint`、`npx vue-tsc --noEmit`、`npm run build` 通过；UIA 实测歌单卡片双列排布。
- **已知注意**：`canonicalId`/`sources` 目前为预留字段，尚无同曲匹配器填充；播放仍使用曲目自身 Provider，多源回退与匹配 UI 待后续实现。


### 2026-12-26 P0/P2/P3 功能完善、音频增强、单实例托盘与任务栏歌词自定义

- **封面与曲目键统一**：新增 `src/lib/covers.ts`（`coverUrl` 仅对 netease/local 追加 `?param=`、`trackCover`），替换全部硬编码；播放器/列表/搜索/歌单统一用 `trackKey` 比较曲目，`playerPersist` 记录 `songTrackKey`。
- **Provider 可选能力与本地逻辑歌单**：`providers/types.ts` 增加 `suggest/hotSearch/songDetail`、歌词 `yrc/ytlyric`；`plugin.ts` 按 capabilities 调用插件动作（netease 兼容走 `request`）；`prompts/PLUGIN_API.md` 同步。新增 `localLibrary.ts`（`flozen-library.json`，负数 ID 本地歌单/本地喜欢）与 `libraryActions.ts` 统一收藏；侧栏/歌单页/加歌单弹窗合并本地与网易云歌单。
- **歌词增强**：`lyrics.ts` 解析 YRC 逐字（`LyricLine.words`）；`lyricsCache.ts` 磁盘缓存 200 条；`lyricPrefs.ts` 字号/译文/粗细；`Player.vue` 逐字高亮（80ms 时钟，仅 YRC 生效）；`PlayerControls.vue` 歌词面板新增显示偏好与手动搜索/匹配/恢复默认歌词。
- **单实例与托盘动态状态**：`desktop.rs` 用 Windows 互斥量 `Local\FlozenSingleInstance` + `SetPropW/EnumWindows` 激活已有主窗口；托盘菜单显示当前歌名（禁用项）并动态切换播放/暂停文案；`App.vue` 监听 `player.currentSong/playing` 调用 `set_tray_state`。
- **任务栏歌词自定义**：`taskbarLyricsOffsetX/FontSize/Opacity/TextStyle` 配置与设置页控件；`taskbar_lyrics.rs` `compute_layout` 支持 `offset_x` clamp；`TaskbarLyrics.vue` 应用字号/透明度/描边阴影（light 下阴影保持关闭）；字号变化重新测量滚动宽度。
- **均衡器/输出设备/交叉淡入淡出**：新增 `src/lib/audioFx.ts`（10 段 peaking EQ + preamp + 干湿旁路，惰性创建 Web Audio 图；频谱优先复用图内 AnalyserNode，CORS 失败时重建 audio 元素旁路 EQ）；`store.ts` 保存 `equalizer*`/`audioOutputDeviceId`/`crossfadeSeconds`；`player.ts` 接入 `setSinkId` 输出设备与 `playerCrossfade.ts` 等功率淡入淡出（副 `fadeAudio`，单曲循环/末尾不触发）；设置页 `/app/settings/audio`（`Audio.vue` + `EqBandSlider.vue`）。
- **P3-13 拆分大文件**：`CommandPalette.vue` → `commandPaletteData.ts` + `CommandPaletteItem.vue`；`Search.vue` → `pages/search/useSearchPage.ts`；`PlaylistDetail.vue` → `pages/playlist/usePlaylistDetail.ts`；`player.ts` → `playerTypes.ts`/`playerSpectrum.ts`/`playerLyrics.ts`/`playerCrossfade.ts`（导出 API 保持兼容）。
- **P3-14 稳健与安全**：`tauri.conf.json` 配置 CSP（放行 IPC、图片/音频、blob 插件模块、custom CSS/JS 所需指令）；自定义 JS 增加 `customJsTrusted`（默认 false）与 Appearance 二次确认弹窗；`request.ts` 支持超时/外部取消/公开只读重试与超时回退；`utils.ts` 新增 `errorText` 统一错误文案。
- **清理与校验**：移除未使用的旧 NCM API（`ncmSearch/Suggest/SongUrl/Lyric/SongDetail/Toplist/QR/Logout`）、`parseLrc`、`clearLyricsCache`、`getCrossfadeSeconds`、`toggleRepeat/toggleShuffle`、`pluginLabel` 等；`playerPersist` 复用 `PlaybackQuality/RepeatMode`。`npm run lint`、`npx vue-tsc --noEmit`、`npm run build`、`cargo check`（隔离 target + `RC`）全部通过。
- **已知注意**：均衡器在遇到无 CORS 音源时会自动旁路并提示；输出设备依赖 WebView2 `setSinkId`；CSP 需真机 `tauri dev` 验证插件 Blob 模块与自定义 JS；`providers/identity.ts` 的 `sources/canonicalId` 仍为后续多平台同曲匹配预留。

### 2026-12-26 本地音乐、歌词清晰开关与聚焦歌词样式

- **本地音乐后端**：新增 `src-tauri/src/local_media.rs`，注册 `flozen-local` 自定义协议（支持 Range/CORS，仅放行已登记路径与封面缓存目录）；提供原生文件/文件夹选择器（Windows COM `IFileOpenDialog`）、目录递归扫描、按字节区间读取、内嵌封面写入 `appData/local-covers`；`Cargo.toml` 增加 `Win32_System_Com`、`Win32_UI_Shell_Common`，`tauri.conf.json` CSP 放行 `flozen-local:` 与 `http://flozen-local.localhost`。
- **标签解析与曲库**：新增 `src/lib/localTags.ts` 解析 MP3（ID3v1/v2 文本、APIC、USLT、Xing/VBRI/码率时长）、FLAC（STREAMINFO/Vorbis/PICTURE）、MP4/M4A（mvhd/ilst/covr/freeform 歌词）、OGG/Opus、WAV、AAC 估算与 UTF-8/UTF-16/GBK 文本；`localMusic.ts` 持久化 `flozen-local-music.json`，支持同目录 `.lrc` 与封面、拖放/批量导入、并发解析、重新扫描、元数据/封面/歌词覆盖编辑与移除，浏览器预览用内存对象 URL 兜底。
- **Provider 与页面**：`providers/local.ts` 作为内置 Provider 注册进 `ProviderRegistry`（不进在线 `providers()` 列表，保持无插件空态）；新增 `/app/local` 本地音乐页（侧栏、标题栏、命令面板入口）、`LocalMusic.vue` 与 `LocalTrackEditSheet.vue`；列表/网格、筛选、播放全部/随机、本地歌单与本地收藏、移除确认；`covers.ts` 不再给本地协议/blob 地址追加 `?param=`；本地元数据编辑通过 `localMusicSync.ts` 同步本地歌单、历史与当前播放器/歌词。
- **歌词清晰按钮**：`lyricPrefs`/`store` 新增 `clearBlur`（`lyricClearBlur`）；`Player.vue` 歌词区右上角增加取消模糊按钮（`Eye/EyeOff`），`PlayerControls.vue` 歌词设置增加开关；`lyrics--clear` 使全列清晰、当前行保持加粗高亮。
- **聚焦歌词不放大**：`Player.vue` 移除 `.l--active` 的字号/行高/字距/padding 放大与 `font-size` 过渡；当前行只加粗、去模糊、提亮，过渡改为 `filter 0.42s`/`color 0.26s`，并同步更新 `prompts/USER_INTERFACE.md`。
- **校验**：`npm run lint`、`npx vue-tsc --noEmit`、`npm run build`、`cargo check`（Windows SDK x64 `rc.exe` + 隔离 target）、`localTags` Node 合成用例（MP3/FLAC/M4A/WAV/文本编码）通过；浏览器预览实测本地文件导入、封面/歌词/时长解析、编辑与播放歌词显示（见下条已知注意）。
- **已知注意**：本地音乐仅 Tauri 下持久化并在重启后可播放；浏览器预览导入仅当前会话有效。不会修改磁盘音频标签，元数据编辑作为本地库覆盖保存；若音频被移动/删除，播放时会提示本地文件不可用并需重新导入。

### 2026-12-26 歌词模糊按钮移至播放控制栏

- `PlayerControls.vue` 工具行右侧新增歌词模糊切换按钮（Eye/EyeOff），与歌词偏移、加入歌单、播放队列同组；`Player.vue` 删除歌词区右上角原按钮及相关样式。
- 校验：`npm run lint`、`npx vue-tsc --noEmit` 通过。

### 2026-12-26 播放列表拖拽排序重写

- `PlayQueuePanel.vue` 弃用 HTML5 drag/draggable（Tauri WebView2 会被原生拖放拦截），改为 pointer 事件 + `setPointerCapture` 的 `.grip` 拖动手柄：按行中点实时 `moveQueueItem`、拖到列表边缘自动滚动、`.queue-item--dragging` 高亮；手柄支持 ↑/↓ 键盘排序并保持焦点。
- 校验：`npm run lint`、`npx vue-tsc --noEmit` 通过；浏览器实测拖动与键盘排序。

### 2026-12-26 任务栏歌词深度自定义（X/Y 偏移）

- `taskbar_lyrics.rs`：`sync_taskbar_lyrics` 新增 `offset_y`/`height` 参数；`compute_layout` 以旧空白区段为默认锚点，`offsetX/offsetY` 按 DPI 换算后不再夹回图标区，只夹在显示器边界内；`height=0` 沿用任务栏高度。`store.ts`/`taskbarLyrics.ts` 新增 `taskbarLyricsOffsetY`、`taskbarLyricsHeight`、`taskbarLyricsFontWeight`、`taskbarLyricsAlign`、`taskbarLyricsShowTranslation`、`taskbarLyricsTextColor`，并放宽宽度/字号/偏移范围。
- `pages/settings/TaskbarLyrics.vue` 重写：X/Y 轴偏移、宽度、高度、字号数字输入（应用/回车），字体粗细、文字对齐、文字颜色、显示译文、恢复默认样式；窗口 `TaskbarLyrics.vue` 支持字重/对齐/颜色/译文开关。校验：`npm run lint`、`npx vue-tsc --noEmit`、`cargo check` 通过；实机改 Y 偏移 -20 后窗口 y 从 1716 到 1681（-20×1.75 DPI）。

### 2026-12-26 听歌时长统计

- 新增 `src/lib/listeningStats.ts`：按本地日期（YYYY-MM-DD）在 `flozen-listening-stats.json` 的 `daily` 逐秒累计，`player.playing` 时才计时（1s 定时 + performance.now 差值，≤2s），每 10 秒及暂停时落盘；导出今日/本周/本月/累计、最近 7 天、格式化、清空与设置刷新。
- `store.ts` 新增 `listeningStatsEnabled`/`listeningStatsSidebar`；`App.vue` 启动 init、卸载 dispose；`AppSidebar.vue` 左下角「今日听歌 …」链接；`Settings.vue` 新增听歌统计入口（显示今日）；新增 `pages/settings/ListeningStats.vue`（4 个汇总卡、最近 7 天条形、两个开关、清空确认）及路由/TitleBar 标题。
- 校验：`npm run lint`、`npx vue-tsc --noEmit` 通过；浏览器预览置 playing 2.6s 后侧边栏 0 秒 → 2 秒。

### 2026-12-26 设置子页面过渡动画

- `AppLayout.vue` 的嵌套 `RouterView` 改为 `v-slot` + `<Transition :name>`（`key=route.path`）：常规路由用原 `page` 过渡；同为 `/app/settings` 时按路径深度给 `settings-forward`（下一层从右滑入）/`settings-back`（返回反向）/`settings-fade`（同级淡入），离场页 `inert`。
- `style.css` 新增 `.settings-*` 过渡（仅 transform/opacity，使用 `--dur-2/3`），`.app-main` 加 `position: relative` 支撑 `position:absolute` 离场层。校验：`npm run lint`、`npx vue-tsc --noEmit` 通过；Playwright MutationObserver 捕获 forward/back 过渡类。

### 2026-12-27 听歌统计入口改为账号旁小按钮

- 按用户反馈去掉侧边栏整行「今日听歌」导航与设置主页「听歌统计」`AppListRow`；`AppSidebar.vue` 账号行右侧改放紧凑胶囊按钮（Headphones 图标 +「今日 X」），点击进入 `/app/settings/listening-stats`（仅展开时显示）。`showListeningTime` 不再依赖 `listeningStats.ready`。

### 2026-12-27 设置入口改为今日听歌右侧小按钮

- 用户澄清「这个设置」指侧边栏「设置」导航：展开态移除原通栏设置链接，在账号行最右（今日听歌胶囊之后）加齿轮 `AppIconButton`（`active` 跟随 `/app/settings` 路径，点击 `router.push('/app/settings')`）；收起态保留原图标链接（`v-if="props.collapsed"`）。

### 2026-12-27 听歌统计激活态与歌曲播放次数

- 听歌统计页：`AppSidebar.vue` 今日听歌胶囊在 `/app/settings/listening-stats` 时 `is-active`（`aria-current=page`）；该路由下侧栏与 `TitleBar.vue` 的设置齿轮 active 熄灭（`settingsNavActive`/`settingsActive`）。
- `listeningStats.ts` 新增 `dailyPlays`（按日总次数）与 `trackPlays`（trackKey → name/artists/cover/count/lastPlayedAt）：`onPlayerEvent` 的 `song-change` → 首次 `play` 计一次（暂停恢复不重复），`getTrackPlayStats(20)` 按次数降序。`ListeningStats.vue` 顶部卡加「播放曲目 X 次」、新增「歌曲播放次数」列表（封面/歌名/歌手/次数）、最近 7 天加次数；清空同时清空。`flozen-listening-stats.json` 增 `plays`、`trackPlays` 键。
- 校验：`npm run lint`、`npx vue-tsc --noEmit` 通过；Playwright 模拟 song-change → play 计次正常。

### 2026-12-27 听歌统计简化为完整播放次数

- **此条为误解，下条已更正：听歌时长未删，已恢复。**
- 按用户要求去掉听歌时长统计与「歌曲播放次数」按歌曲排行，只统计「完整播放一首歌」的次数。`listeningStats.ts` 重写：仅 `dailyCompleted`（按日整数）+ `getToday/Week/Month/TotalCompletedCount`、`getRecentListeningDays`；删除 `daily`（秒）、`dailyPlays`、`trackPlays` 及 `formatListeningDuration`。
- `player.ts` 在 `onAudioEnded`（普通自然结束）和 `finishCrossfade`（交叉淡入完成）发 `track-complete` 事件（`PlayerEventType` 新增，`PLUGIN_API.md` 同步）；`listeningStats` 只监听该事件计 1 次（切歌/暂停不算）。`ListeningStats.vue` 四卡改为「今日/本周/本月/累计完整播放 X 次」，最近 7 天按次数画条；删歌曲列表与所有时长文字。`AppSidebar.vue` 胶囊显示「今日 X 次」。
- 校验：`npm run lint`、`npx vue-tsc --noEmit` 通过；Playwright 模拟 `track-complete` 计次 +1，`play` 不计。

### 2026-12-27 听歌统计最终态：时长与完整听歌次数并存

- 用户澄清：听歌时长与完整听歌次数互相独立，只删「按歌曲统计」。已恢复 `listeningStats.daily` 秒数、`formatListeningDuration`、1s `tick` 时长累计和 `stopPlayingWatch`；保留 `dailyCompleted` 完整听歌次数（`track-complete`：`onAudioEnded`/`finishCrossfade`）。无 `trackPlays` 排行。
- `ListeningStats.vue` 顶部四卡＝听歌时长（主）+「完整听歌 X 次」（副），最近 7 天=时长条+完整听歌次数；`AppSidebar.vue` 胶囊「今日 X 分钟 · 完整听歌 X 次」。最终状态覆盖 42ac7af 的删时长。
- 校验：`npm run lint`、`npx vue-tsc --noEmit` 通过；Playwright 置 playing 1.5s 秒数 +1、`track-complete` 次数 +1。

### 2026-12-27 左下角听歌统计改纯图标按钮

- 文字胶囊太长把 `account-text` 挤没，用户要求「账号信息补回来」：`AppSidebar.vue` 的听歌统计改为 `AppIconButton`（size=sm，Headphones 15，`label`/tooltip 仍是「今日听歌 X，完整听歌 X 次，打开听歌统计」，`:active="onListeningStats"`，`:aria-current`），删除 `AppButton` 引用与 `.listening-pill` 样式。账号昵称/副标题恢复显示。

### 2026-12-27 发布 v2.2.0

- `npx release-it 2.2.0 --ci` 完成发布：`package.json`/`package-lock.json`/`Cargo.toml`/`Cargo.lock` 与 `CHANGELOG.md` 更新为 2.2.0，提交 `0edcb97 release: v2.2.0` 并推送 annotated tag `v2.2.0`；Desktop build and release workflow 已触发（run 51980971646）。

### 2026-12-28 内置 Node 二进制更名 plugin-host-node

- 内置 Node 侧车由 `ncm-node` 更名为 `plugin-host-node`：同步更新 `scripts/plugin-host/prepare.cjs`（输出 `plugin-host-node-<target>[.exe]`，缓存/临时目录改为 `.plugin-host-cache`/`.plugin-host-prepare-`）、`src-tauri/tauri.conf.json` 的 `externalBin`、`src-tauri/src/plugin_runtime.rs` 的运行时查找名、`scripts/ci/desktop-bundles.sh` 的包内校验路径、`scripts/ci/check-plugin-host.cjs` 临时目录前缀与 `src-tauri/.gitignore` 忽略规则。
- 已删除旧 `src-tauri/binaries/ncm-node-*` 与 `.ncm-cache`，运行 `npm run prepare:plugin-host` 重新生成 `plugin-host-node-x86_64-pc-windows-msvc.exe`；`npm run lint` 通过。

### 2026-12-28 内置 Node 二进制再更名 flozen-node

- 用户认为 `plugin-host-node` 不好，内置 Node 侧车再更名为 `flozen-node`：`scripts/plugin-host/prepare.cjs`（输出 `flozen-node-<target>[.exe]`，缓存/临时目录 `.flozen-node-cache`/`.flozen-node-prepare-`）、`src-tauri/tauri.conf.json` 的 `externalBin`、`src-tauri/src/plugin_runtime.rs` 的运行时查找名、`scripts/ci/desktop-bundles.sh` 的包内校验路径、`src-tauri/.gitignore` 忽略规则同步更新。
- 已删除 `plugin-host-node` 旧产物并重新运行 `npm run prepare:plugin-host` 生成 `flozen-node-x86_64-pc-windows-msvc.exe`；`npm run lint` 通过。

### 2026-12-28 内置 Node 二进制按用户指定更名 plugin-runtime

- 用户指定用 `plugin-runtime`：内置 Node 侧车再更名为 `plugin-runtime`。`scripts/plugin-host/prepare.cjs`（输出 `plugin-runtime-<target>[.exe]`，缓存/临时目录 `.plugin-runtime-cache`/`.plugin-runtime-prepare-`）、`src-tauri/tauri.conf.json` 的 `externalBin`、`src-tauri/src/plugin_runtime.rs` 的运行时查找名、`scripts/ci/desktop-bundles.sh` 的包内校验路径、`src-tauri/.gitignore` 忽略规则同步更新。
- 已删除 `flozen-node` 旧产物并重新运行 `npm run prepare:plugin-host` 生成 `plugin-runtime-x86_64-pc-windows-msvc.exe`；`npm run lint` 通过。

### 2026-12-28 播放页流体背景共享到播放坞

- 用户要求把播放页的液态背景同步到播放坞，并加单独开关。新建 `src/components/player/FluidBackground.vue`：从 `src/pages/Player.vue` 原样迁出 `blobColors` 初始配色、8×8 四象限 `extractColors`（alphas `[0.65,0.55,0.6,0.5]`，亮度归一化 `k=165/max(r,g,b,1)`）和全部 `.fluid`/`.blob`/`@keyframes` CSS；`variant?: "page" | "dock"`（默认 page）。dock 覆盖 `.fluid--dock { inset:-60% -5%; filter:blur(28px) saturate(1.5); opacity:var(--dock-fluid-opacity,.42); pointer-events:none }` 与 `.fluid--dock .blob { mix-blend-mode:normal }`。`Player.vue` 以 `<FluidBackground v-if="fluidVisible" />` 替换原 DOM/CSS，播放页观感不变。
- `NowPlayingBar.vue` 在 footer 内 `.now-playing-inner` 前加 `.dock-fluid-clip` → `<FluidBackground variant="dock" />`；`useVisualMotion` + `dockFluidBg` 计算 `dockFluidVisible`，`loadConfig().then(cfg => dockFluidBg = cfg.dockFluidBg).catch(() => true)`，并用新增的 `onConfigChange("dockFluidBg", ...)` 即时响应。新增 CSS 变量 `--dock-fluid-opacity: .42`（`.dark` 为 .55）；`.dock-fluid-clip` absolute inset 0 z-index 0 overflow hidden border-radius inherit pointer-events none。
- `store.ts`：`DEFAULTS` 增 `dockFluidBg: true`；新增 `onConfigChange(key, callback)` 订阅（`saveConfig` 写入成功后遍历 `configListeners` 触发，返回取消函数）。`Appearance.vue`「播放」组新增「播放坞液体背景」开关（`onToggleDockFluid`，失败 toast「播放坞背景设置保存失败。」），loading rows 改为 2。
- `prompts/UI-STANDARD.md` 的无限循环背景动画例外扩为播放页+播放坞流体背景，并把禁止修改对象改为 `src/components/player/FluidBackground.vue`。校验：`npm run lint`、`npm run build` 通过；浏览器预览注入封面后 `.dock-fluid-clip`/4 个 blob 正常取色。

### 2026-12-28 发布 v2.2.1

- 本轮改动提交 `36d5eff feat: 播放页液态背景同步到播放坞并新增独立开关`；`npx release-it 2.2.1 --ci` 完成发布：`CHANGELOG.md`/`package.json`/`package-lock.json`/`Cargo.toml`/`Cargo.lock` 更新为 2.2.1，提交 `a145d3b release: v2.2.1` 并推送 annotated tag `v2.2.1`；Desktop build and release workflow（run 52219078895）全部 success，v2.2.1 正式发布并上传 6 个安装包。

### 2026-12-28 提示通知改右下角并可手动关闭

- 用户反馈通知（toast）在下方影响操作、关闭时间极长。`src/App.vue` 全局 `<Toaster>` 从 `bottom-center` 改 `bottom-right`，`:duration` 2400→1600，加 `close-button` + `close-button-position="top-right"`（`toastOptions.closeButtonAriaLabel: "关闭通知"`）。
- 用户随后明确要求「始终贴在窗口最右下角、不要往上挪」：已移除 `toastOffset` / `toastMobileOffset` 的计算及 `<Toaster>` 的 `:offset` / `:mobile-offset`，提示条固定贴窗口最右下角（默认 24px），不再随 `player.currentSong` 上移。
- 全局 CSS：`[data-sonner-toaster] { pointer-events: none }`，只给 `[data-close-button]` / `[data-button]` 恢复 `pointer-events: auto` → 提示条不挡正文点击，悬停也不再触发 vue-sonner 的 expanded 暂停（原关闭极长原因：`Toast.vue` 的 `watchEffect` 在 `expanded/interacting/isDocumentHidden` 时 `pauseTimer`，`Toaster.vue` 的 mouseenter 会设 expanded）；关闭按钮 24×24，用语义 token + hover/focus-visible。
- 校验：`npm run lint`、`npm run build` 通过；Playwright 实测提示条距右/底 24px，有歌时同样贴底（不再上移），`elementFromPoint` 穿透到底页，点击「关闭通知」后 0 条，自动消失约 1.85s，悬停 2.1s 内照常消失。
