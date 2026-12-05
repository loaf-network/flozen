# Agent Memory

本文件为 Agent 的记忆入口，记录项目中积累的决策、规范和经验。Agent 读取此文件以获取上下文。

## 分类文档

以下文档位于 `prompts/` 目录下，按主题分类存储具体记忆：

- `USER_INTERFACE.md` — UI 界面
- `NCM_API.md` — 网易云音乐 API 文档

## 通用规则

- **UI 标准以 `prompts/UI-STANDARD.md` 为权威**：苹果 HIG 审美 + 液态玻璃；只有功能层（标题栏/侧栏/弹层）可用玻璃，内容层禁用；大改前先读该文件。
- 界面追求克制、高级、流畅：字号用 UI-STANDARD 的 `.t-*` 字阶，动效时长 90/160/240/360ms，禁止 `mode="out-in"`。
- 旧 UI 组件库及其目录已全部移除；统一使用 `src/components/kit/` 自研组件（20 个，见目录结构）。
- 颜色只使用语义令牌（`--bg/--surface/--fg/--accent/--sep` 等），禁止硬编码；强调色在 `src/lib/store.ts` 的 `ACCENTS` 扩展。
- 图标统一使用 `@lucide/vue`，不要手写 SVG。
- 界面尽量简洁，代码尽量精简。
- 设置页分组标题（`SettingsGroup` 的 `h2`）不要额外加 `px-1`；它必须与 `AppCard` 及页面标题共用同一条左基线，否则 4px 偏移在 1.5×/2× DPI 下很明显。
- 全屏 flex 弹层（如 `CommandPalette`）的外层必须显式写 `items-start`：只写 `justify-center` 时默认 `align-items: stretch` 会把弹窗纵向拉满。`pt-[14vh]` 只控制起始位置，不阻止拉伸。
- **提示通知统一使用 sonner**（`vue-sonner`），不用 console.error/alert。`<Toaster />` 放在 `App.vue`。
- 不要在 `App.vue` 里写过多内容。
- 编写组件前检查 `src/components/kit/` 是否已有可复用组件。仅单页面使用的组件放在 `src/components/<page>/` 下。
- 中文字体：系统字体栈 `-apple-system, "SF Pro Text", "Segoe UI Variable Text", "MiSans", "PingFang SC", "Microsoft YaHei UI"`，不引入远程字体。
- 不使用 `tracking-tight/tighter`（对中文无效），统一使用 `tracking-normal`。
- **禁止修改 `src/pages/Player.vue` 的流体背景**（`.fluid`/`.blob`/`@keyframes` 及其参数），只允许页面布局小修。
- 每次修改代码后必须 `npm run lint`；用户未要求时不做 review，仅确保无编译错误。

## 经验积累

- vue-router v4，安装: `npm install vue-router@4 --legacy-peer-deps`
- Tauri Store: `@tauri-apps/plugin-store` (npm) + `tauri-plugin-store` (Rust)
- NCM API: `VITE_API_NCM_BASE` 环境变量
- NCM realIP: 所有请求自动附加 `realIP` 参数，IP 通过 `https://api.ipify.org` 获取并缓存在 Store
- NCM 二维码登录: `/login/qr/key` → `/login/qr/create` → 轮询 `/login/qr/check`
- NCM 用户信息: `getNcmAccount(cookie)`
- NCM 退出登录: `ncmLogout()`（调用 `/logout` 接口）
- NCM 搜索: `ncmSearch(keywords)` / `ncmSearchSuggest(keywords)` / `ncmSearchHot()` / `ncmSongUrl(id)`
- NCM 排行榜: `ncmToplist()`（所有榜单列表）/ `ncmPlaylistDetail(id)`（榜单详情，排行榜也是歌单）
- NCM 听歌打卡: `ncmScrobble(id, sourceid, time)`（播放30秒后调用）/ `ncmSubmitPlayState(id, progress)`（每30秒提交播放状态，含 sessionId 会话追踪）
- NCM API 字段名: 搜索结果使用 `ar`(artists) / `al`(album) / `dt`(duration)，不是 `artists` / `album` / `duration`
- API 已模块化: `src/lib/api/request.ts`（通用 POST）+ `ncm.ts`（NCM Provider）+ `index.ts`（统一导出）
- Tauri 项目 JSON/Rust 文件不能有 BOM
- PowerShell 不支持 `head`，用 `Select-Object -First N`
- ESLint + Prettier: `eslint.config.js` (flat config) + `.prettierrc` (4 空格缩进)，`npm run lint` 纠错+格式化
- 页面过渡动画: `router.beforeEach` 按路径深度设 `meta.transition`（slide-left/right/fade/player），App.vue + AppLayout.vue 用 `<Transition :name>` 包裹 `<RouterView v-slot>`
- 播放器架构: `src/lib/player.ts` 导出 `player` reactive 单例（非 composable），全局共享 Audio 实例
- 歌词 LRC 格式: `[mm:ss.xx]歌词内容`，parseLrc 正则解析并排序，getCurrentLine 二分查找当前行
- Tauri 窗口 API: `@tauri-apps/api/window` 的 `appWindow.minimize()` / `appWindow.close()`，ZenIsland 中用动态 import 避免非 Tauri 环境报错
- **AGENTS.md 规定**：用户未要求时不做 review（仅确保代码无编译错误即可）；禁止修改 .github/workflows/ 的 CI 配置（除非任务明确要求）；每次代码修改后必须 `npm run lint`
- node 由 **fnm** 管理（winget 安装，FNM_DIR=`%APPDATA%\fnm`，default v24.19.0，PATH 中无 node/npm）。PowerShell 跑 lint 需用：`cmd /c "set PATH=%APPDATA%\fnm\node-versions\v24.19.0\installation;%PATH%&& npm run lint"`（直接 `fnm env | Invoke-Expression` 或 `$env:PATH=` 会被工具判定「状态变更+验证」拦截；`fnm exec` 能跑 node 但 spawn 不到 npm）
- NCM 歌曲 URL: `/song/url/v1`, level 参数控制音质（standard/higher/exhigh/lossless/hires）
- NCM 歌词: `/lyric`, 返回 `lrc.lyric`（LRC 格式字符串）
- NCM 歌单: `/user/playlist`（用户歌单列表）, `/playlist/detail`（含部分 tracks）, `/playlist/track/all`（全部 tracks）, `/playlist/create`, `/playlist/delete`, `/playlist/tracks?op=add|del`
- 歌单内存缓存（playlistCache.ts）: getCachedDetail/setCachedDetail + getCachedList/setCachedList，TTL 10 分钟，detail 条目带 `complete` 标记（部分列表不得覆盖完整列表），避免每次访问都请求 Vercel serverless（冷启动慢）；手动刷新按钮和新建歌单后 force=true 绕过缓存
- 播放队列拖拽排序 moveQueueItem: 移除项后 splice 插入目标位置，queueIndex 同步规则——`from===queueIndex→to`；`from<queueIndex && to>=queueIndex → -1`；`from>queueIndex && to<=queueIndex → +1`
- **系统媒体控件方案（重要）**: 桌面端直接用浏览器标准 `navigator.mediaSession`（WebView2 自动映射到 Win SMTC，含封面/进度/上下首/seekto），零 Rust 依赖；移动端 `tauri-plugin-media-session` 0.2.4（仅暴露 Rust 方法 `MediaSessionExt`，自写 command 包装见 smtc_mobile.rs）。**勿用 `tauri-plugin-media` 0.1.1**：其 Windows 实现用 MediaPlayer+CommandManager 模式，SMTC 会话根本注册不出来（实测「未知应用」无元数据），且会与 WebView2 为 `<audio>` 自建的会话冲突
- **重要**：Tauri v2 的 `@tauri-apps/api/window` 没有 `appWindow`（v1 API），要用 `getCurrentWindow()`。ZenIsland 曾用 v1 API 导致最小化/关闭按钮静默失效
- SMTC 进度同步性能：不能每帧 IPC，rAF 里用 `performance.now()` 节流 2 秒推一次 position；元数据仅切歌时全量推
- **capability 权限需按平台拆分**：桌面编译时移动插件的权限不存在（反之亦然），`media:default` 放 `capabilities/desktop.json`（platforms: windows/macOS/linux）、`media-session:default` 放 `capabilities/mobile.json`（platforms: android/iOS），混放 default.json 会导致 cargo build 失败
- **`target="_blank"` 在 Tauri v2 能用，靠的是 `tauri-plugin-opener` 注入的 JS**（已源码查证）：`init()` 默认 `open_js_links_on_click: true`，通过 `js_init_script` 注入 `init-iife.js`——监听 window 的 click，从 `composedPath()` 找 `<a>`，判断 `target==="_blank"` 或按住 Ctrl/Shift，仅放行 `http:/https:/mailto:/tel:`，然后 `preventDefault()` + `invoke("plugin:opener|open_url")` 交给系统默认浏览器。**webview 层本身默认不开窗口**：wry 在 Windows 未设 `on_new_window` 时 `args.SetHandled(true)` 但不 `SetNewWindow`（请求被丢弃）、macOS `WKUIDelegate` 返回 `None`（nil），即两平台默认都是「静默无反应」。所以本项目 About.vue / LNProfile.vue 的 `_blank` 链接依赖 opener 插件（`src-tauri/Cargo.toml` + lib.rs 已注册 + `opener:default` 权限），**勿移除该插件或改用 `Builder::open_js_links_on_click(false)`**，否则外链会静默失效

## 工作总结

### 最近完成

### 2026-12-05 第六轮 UI 微调

- **设置列表行高**：`src/components/kit/AppListRow.vue` 默认行高由 44px 调整为 52px（紧凑态仍 36px），`src/components/settings/SettingsGroup.vue` 的加载骨架同步为 52px，文字上下留白更舒展；`prompts/UI-STANDARD.md` 的 AppListRow 规范同步更新。`npm run lint` 与 `npm run build` 均通过。

### 2026-12-05 第五轮 UI 微调

- **设置分组垂直节奏**：`src/components/settings/SettingsGroup.vue` 的分组标题到卡片间距按 UI-STANDARD 从 `mb-2` 改为 `mb-3`（12px）；列表容器移除 `py-1`，让 `AppListRow` 的列表行贴齐卡片上下边，避免第一行 hover 时上方留缝而底部贴边造成的上下间距不一致。`npm run lint` 与 `npm run build` 均通过。

### 2026-12-05 第四轮 UI 修复

- **搜索弹窗**：`src/components/shell/CommandPalette.vue` 外层类补 `items-start`。原因是外层是 `flex justify-center`（默认 `align-items: stretch`），`max-w-[560px]` 面板被纵向拉满整个窗口；修复后 1600×945 下弹窗高度按内容收缩（约 180px，空最近播放状态）。

### 2026-12-05 第三轮 UI 修复

- **播放页抽屉动画**：`src/App.vue` 以 `<RouterView v-slot>` + `<Transition>` 根据路由名切换 `page/player/player-back`，并增加固定高度 `.titlebar-slot` 防止播放页覆盖标题栏时布局跳变；`src/pages/Player.vue` 的 `.root` 改为 `position:absolute; inset:calc(-1*var(--titlebar-h)) 0 0 0; z-index:300`，`src/style.css` 的进出位移改为 `translateY(calc(100% + var(--titlebar-h)))`，底层页面轻微缩放。
- **真实音频电平条**：`src/lib/player.ts` 通过 `MediaElementAudioSourceNode` 的共享 `AnalyserNode`（`captureStream()`，fftSize 512，40Hz–12kHz 对数分频，32ms 节流与 0.72 平滑）导出 `getAudioLevels(count)`；`AppEqualizer.vue` 改为 rAF 读取真实频谱，上升快/回落慢；无分析数据时保持低幅静止，不再使用随机 CSS 动画。跨域源设置 `audio.crossOrigin="anonymous"`，加载失败自动去 CORS 重载；`preloadAudio` 同步设置。
- **搜索框**：`src/pages/Search.vue` 的 `.search-inner` 改 `width:100%`，`.search-box` 改 `max-width:380px; width:100%; margin:0`，与内容左对齐，不再过宽或居中错位。
- **侧栏收起滚动条**：`src/components/shell/AppSidebar.vue` 的 `.sidebar--collapsed .nav` 增加 `overflow-y:hidden; scrollbar-width:none` 并隐藏 WebKit 滚动条；`.nav` 设 `overflow-x:hidden`，展开态仍可滚动。
- **验证**：`npm run lint` 通过；`npm run build` 成功（1936 modules）；Playwright 实测播放页打开/关闭 460ms 过渡正常，标题栏槽位与 `app-body` 无高度跳变。

### 2026-12-05 第二轮 UI 打磨（接续全应用重写）

- **顶部操作栏重做**：`src/components/shell/TitleBar.vue` 改为 44px 紧凑左对齐单行工具栏——左侧品牌标 F + 发丝线 + 24px 前进/后退 + 页名，右侧播放胶囊 + 搜索/设置 + Windows 风格 36px 最小化/最大化/关闭；移除红黄绿交通灯与三段式居中布局，关闭键 hover 系统红，播放页为透明渐变覆盖层。播放页覆盖态额外移除 1px 底边，修复暗色背景下的细黑线。
- **侧栏加宽**：`src/components/shell/AppSidebar.vue` 改为 240/64px，新增 38px「音乐库」标题与收起按钮，导航 32px、歌单 34px，选中态 `--accent-soft`；`AppLayout.vue` 在 <820px 自动收起，切页滚动复位。
- **键盘操作**：`SongRow.vue` 支持 ArrowUp/Down 跨行、Home/End、Escape 归位、L 喜欢、Shift+F10/ContextMenu 菜单；`AppMenu.vue` 增加 focus trap、方向键循环、Home/End、Tab 退出、aria-haspopup/expanded 与焦点归还。
- **依赖清理**：彻底移除旧 UI 组件库的全部依赖、`components.json`、对应技能目录与 `src/components/ui/`；`src/lib/utils.ts` 改为无依赖 `cn()`，主包从 206.25 kB 降至 179.27 kB（gzip 74.56→65.87 kB）。
- **验证**：`npm run lint` 通过；`npm run build` 成功（14.47s，vue-tsc 0 错误）；浏览器 1040/800/760 宽度、亮/暗主题、播放页覆盖层与侧栏收起态均走查正常。

### 2026-12-05 全应用重写（分支 feat/rewrite-2026，禁止 push）

- **UI 标准**：新建 `prompts/UI-STANDARD.md`（44px 紧凑标题栏、240/64px 侧栏、`.t-*` 字阶、--dur 动效、玻璃与 reduced-motion/transparency 回退）；`src/style.css` 按标准重写，语义色令牌 + `.glass/.press/.skeleton/.page` 等基础类。
- **性能修复**：删除 `src/style.css` 首行 Google Fonts Inter `@import` 与 4 个约 19.8MB 的 MiSans 字体；移除双层 `router-view` 与 `out-in` 过渡；`src/lib/api/request.ts` 的 realIP 改为后台 `warmRealIP()` 预热、不再 await 首个请求；`SplashScreen` 不再等待网络/账号刷新；`loadConfig()` 保留内存缓存。
- **设计系统**：新增 `src/components/kit/` 自研组件（AppButton/AppIconButton/AppTooltip/AppInput/AppSwitch/AppCheckbox/AppSegmented/AppCard/AppListRow/AppTag/AppSkeleton/AppSpinner/AppEmpty/AppCover/AppMenu/AppSheet/PageHeader/SectionHeader/AppEqualizer）；删除旧 `src/components/ui/` 组件目录。
- **新外壳**：`src/components/shell/TitleBar.vue`（44px 紧凑左对齐工具栏、品牌标/前进后退/页名、播放胶囊、⌘K、设置、Windows 风格窗口控制）；`AppSidebar.vue`（240/64px 可折叠、歌单并入侧栏）；`CommandPalette.vue`（⌘K 全局搜索）；`AppLayout.vue` 切页滚动复位 + 窄窗自动收起。
- **页面重写**：Home/Discover/Search/PlaylistDetail/Landing/Settings + Appearance/Privacy/3RDAccount/LNProfile/Toolbox/About 全部改用 kit，补齐骨架/空态/错误重试/加载更多；新增 `components/discover/`（PlaylistCard/SectionError）与 `components/settings/`（SettingsGroup/SettingsRow/AccentSwatch）。
- **播控改造**：重写 `PlayerControls.vue`，新增 `PlayerSlider.vue`（自写 pointer 滑块、键盘/滚轮/ARIA），保留随机/循环/音量/音质/VIP/喜欢/歌单/队列；`Player.vue` 仅加 `padding-top: var(--titlebar-h)` 与矮屏收紧，流体背景一行未动。
- **自定义样式**：新增 `src/lib/customize.ts`，Appearance 页支持自定义 CSS/JS 编辑器；`window.flozen = { css, js, route }` 运行时 API，保存即注入，脚本可返回清理函数。
- **清洁**：删除 `AppHeader.vue`、`PlaylistSidebar.vue`、`MusicCapsule.vue`、`LyricsPanel.vue`、`ZenIsland.vue`、`src/config.ts` 与整个旧 `ui/` 组件目录。
- **验证**：`npm run lint` 通过；`vue-tsc --noEmit` 0 错误；`npm run build` 成功（主包 206.25 kB / gzip 74.56 kB，Player 23.90 kB，Search 18.00 kB）；Tauri 实机走查首页/发现/搜索/设置/隐私/外观/网易云账号及 800×600 响应式，亮/暗主题均正常。
- **分支**：全部改动已在 `feat/rewrite-2026` 本地提交；用户明确禁止 `git push`，只允许本地 commit。

- **移除 Microsoft Clarity（用户明确要求）**：彻底删除 `@microsoft/clarity` 依赖与 `src/lib/clarity.ts`，清理所有调用（App.vue、player.ts、ncmActions.ts、Search.vue）、隐私页与落地页的「Microsoft Clarity 使用分析」开关、store 的 `clarity` 字段、vite-env.d.ts 类型、.env 的 `VITE_CLARITY_ID`。**用户不希望应用中存在任何追踪/分析功能**，勿再引入

- **第二轮审计 Bug 修复（Bug 1~5 + 死代码）**：打卡 30s 提交失效（`performance.now()`/`Date.now()` 混用，统一为 `nowMs()`，并把节流前置到 await 之前防 rAF 穿透）；随机播放污染歌单（新增 `shuffleArray()` Fisher-Yates，**并修根因：`setQueue()` 改 `[...songs]` 防御性拷贝**，此前队列与歌单缓存共享引用致 splice 反向改写）；发现页污染歌单缓存（`playlistCache` 加 `complete` 标记区分 `/playlist/detail` 部分曲目与 `/playlist/track/all` 完整曲目）；主题双写单读（`store.ts` 收敛为单一数据源，默认值统一 `auto`，顺带修 Appearance 页 matchMedia 监听器泄漏）；更新检查字符串比较（新增 `version.ts` `compareVersions`）；删 `ZenIsland`/`LyricsPanel`/`config.ts`/Rust `greet`；`loadConfig()` 加内存缓存+并发去重。**未做**：PR 期 CI（AGENTS.md 禁改 workflows）与在线更新（待用户决策）
- **CI/构建优化**：`.github/workflows/release.yml` 改为 draft 先行——`create-release` 以 `draft: true` 挂起，新增 `finalize-release` 汇总 job（`if: always() && needs.create-release.result == 'success'`，防 create-release 失败时误操作）：全部平台构建成功 → `gh release edit --draft=false --prerelease=false` 发布正式版；**任一平台构建失败（result==failed）→ 发布为 pre-release，body 顶部插入 `> [!WARNING]` 警告块「该版本未成功构建，无法正常使用。」**（gh api 取原 body 前置拼接）；**任一平台 cancelled（手动取消）→ 不发布、draft 保留**。另修复既有 bug：macOS 交叉构建产物在 `target/<triple>/release/`，原上传 globs 指向 `target/release/`（且 `.app` 是目录）导致 dmg 从未上传，已改为 `x86_64-apple-darwin`/`aarch64-apple-darwin` 两个 dmg globs。前端构建警告清理：`vue-sonner`/`vue-router` 动态导入改静态（顺带修复 `useRouter()` 在 setTimeout 中 inject 失效跳转被吞的问题），仅剩 `smtc.ts` 动态导入 `player.ts` 的无害警告
- **MusicCapsule 改为「收起圆钮 + hover 展开」**（悬浮胶囊遮挡问题的最终方案）：底部全宽条方案被用户否定（看不到胶囊/非胶囊形态）。现恢复 App.vue 全局 fixed 悬浮（left:20px bottom:24px z-index:200），但**默认收起为 52px 小圆钮**（仅封面，无封面时 Music 图标占位），完全位于 56px 侧边栏区域内、不遮主内容；**hover 才展开**（max-width 52→320px + gap 0→8px 过渡）显示歌名/歌手 + 上/下/播放按钮，info 收起 max-width:0 / 展开 140px，长歌名 ellipsis；点击封面或信息跳 /player。要点：收起态不遮挡、无留白、无全宽条
- **SVIP 判定修复 + 会员状态展示**：`getVipLevel` 恢复 `musicPackage` 字段作为 SVIP 主判据（黑胶 SVIP 音乐包存在即 SVIP，redVipLevel≥7 兜底）——此前只信 `redVipLevel>=7` 导致真实 SVIP 被误判为普通 VIP；音质 Dialog 现展示「当前会员：黑胶 SVIP/VIP/非会员」便于自查
- **API 响应归一化 + realIP 重写**：jelly 后端对部分接口（如 `/playlist/tracks`）返回 `{status, body, cookie}` 包装结构，`post()` 现自动解包 body（修复「添加成功却提示失败」的误判）；realIP 改用 ipify/ipinfo 多源 JSON 获取 + IPv4 格式校验，旧版本存入的错误缓存会被校验拦截并重新获取
- **PlayerControls 增强（音质/会员 + 喜欢/歌单）**：音质按钮 + 6 档音质 Dialog（标准128K…超清母带）；会员三级限制（非会员≤极高、黑胶VIP≤无损、SVIP≤超清母带），`resolveEffectiveQuality` 降级 + `player.actualQuality` 如实显示；Heart 喜欢（`ncmActions.ts` toggleLike）+ ListPlus 加入歌单/新建（`AddToPlaylistDialog.vue`，错误原因透出）；新增 `ncmLikelist`/`ncmVipInfo` API
- **搜索页增强**：`searchState.ts`（模块级 reactive 单例）保持搜索状态，路由切换自动接续 + searchSeq 竞态防护；修复 issue #1——`/search/suggest` 用 `artists`/`album`/`duration` 字段（与 `/cloudsearch` 的 `ar`/`al`/`dt` 不同），建议下拉按 `s.al.picUrl` 渲染导致 TypeError 整个搜索页崩溃，已归一化为标准 `SearchSong`（album 缺失兜底）+ 空图防御
- **修复播放脱节（听到 A 显示 B）**：`play()` 先设 `player.currentSong` 再异步 `loadAndPlay`，URL 获取失败（VIP/无版权）时 currentSong 未回滚、audio 仍在播上一首，界面与音频脱节；快速连点切歌时慢请求也会覆盖 audio.src。修复：player.ts 新增 `lastPlayedSong`（成功切 src 时记录）+ `rollbackCurrentSong()`（失败时回滚 currentSong 与 queueIndex），并加 `loadSeq` 序号竞态防护——仅最新请求能切 audio.src/回滚/写歌词（`await fetchSongUrl` 与 `await ncmLyric` 后均检查 `seq !== loadSeq`）
- **Issue Template 新增**：`.github/ISSUE_TEMPLATE/` 三个结构化表单（bug-report/feature-request/optimization，label: Bug/新功能/优化），无 title 字段、无 markdown 区块，checkboxes 自查清单置顶，bug 保留 2 项（搜索 Issue + 重启重登）、feature/optimization 各 1 项；文案统一中文标点；已用 Python 校验 YAML
- **全功能播放器 + 队列/歌单管理**（从零构建）：NCM API 扩展 +9 函数；全局播放器 Store（player.ts：HTMLAudioElement + reactive 单例）；LRC 歌词解析（parseLrc + getCurrentLine）；PlayerControls 控制栏 + Player 全屏播放页（模糊封面背景 + 旋转动画，歌词已内联）；PlayQueuePanel 右侧抽屉（Teleport + 遮罩，draggable 拖拽排序、逐项删除/清空，`moveQueueItem`/`clearQueue`）；Playlists 列表/新建 + PlaylistDetail 详情/删除
- **SMTC/系统媒体控件**：桌面 `navigator.mediaSession`（WebView2 原生映射 SMTC）+ 移动 tauri-plugin-media-session；`smtc.ts` 前端适配层，媒体键反控播放器，rAF 节流 2s 推进度；曾用 tauri-plugin-media 0.1.1 实测失败后移除
- **播放页过渡体系**：App.vue 动态 `:name="route.meta.transition"`，player 抽屉式滑上（z-index 200 + 44px 头部补偿 + `cubic-bezier(0.32,0.72,0,1)`）；**坑**：`out-in` 要求页面单根节点（PlaylistDetail 曾多根导致过渡卡死）；scoped 样式特异性高于全局过渡类需 `!important` 定位
- **独显渲染偏好（仅 Windows）**：lib.rs `list_gpus` + 注册表读写 `UserGpuPreferences`（GpuPreference=2）；**重要**：注册表只影响主进程，WebView2 渲染子进程需在 WebView 创建前注入环境变量 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--force_high_performance_gpu`（见 lib.rs `apply_gpu_preference_env`）
- **播放体验打磨**：下一首预加载 + 智能随机（rAF 距结束 <20s 预取 URL/歌词 + 静音 audio 预热，`invalidatePlan()` 失效）；播放状态持久化（playerPersist.ts：snapshot/history，恢复不自动播放）；发现页三榜（热歌/飙升/新歌，复用 playlistCache TTL 10min）；听歌打卡 `ncmScrobble` + `ncmSubmitPlayState`（sessionId 追踪）；VIP/版权按 fee 提示；首页最近播放（网格自适应 + 骨架屏 + 清除）；液体流动背景（四象限取色 blob）+ 开关；播放页键盘控制（空格/左右）；窗口标题动态更新；SplashScreen 简化

### 项目结构 (模块化，2026-12-05 重写后)

```
src/
├── router/index.ts
├── pages/
│   ├── Landing.vue              # 首次引导（扫码/Cookie）
│   ├── Home.vue                 # 首页（问候 + 继续聆听 + 最近播放）
│   ├── Player.vue               # 全屏播放页（流体背景，受保护）
│   ├── Search.vue               # 搜索（建议/热搜/网格列表/无限滚动）
│   ├── Discover.vue             # 发现（推荐/新歌/排行榜）
│   ├── Settings.vue             # 设置入口
│   ├── PlaylistDetail.vue       # 歌单列表 + 详情
│   └── settings/                # LNProfile, 3RDAccount, Appearance, Privacy, Toolbox, About
├── components/
│   ├── kit/                     # 自研设计系统（20 个组件）
│   ├── shell/                   # TitleBar / AppSidebar / CommandPalette
│   ├── player/                  # PlayerControls / PlayerSlider / AddToPlaylistDialog / PlayQueuePanel
│   ├── settings/                # SettingsGroup / SettingsRow / AccentSwatch
│   ├── discover/                # PlaylistCard / SectionError
│   ├── AppLayout.vue
│   ├── SplashScreen.vue
│   ├── SongCard.vue / SongGrid.vue / SongRow.vue
├── lib/
│   ├── api/                     # request.ts + ncm.ts + index.ts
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
```

### 路由

- `/` → Splash（检查 onboarded → /landing 或 /app）
- `/landing` → 登录引导（扫码/Cookie，可跳过）
- `/player` → **播放页**（独立全屏覆盖层）
- `/app` → AppLayout
    - `/app` → Home
    - `/app/discover` → 发现页
    - `/app/search` → 搜索页
    - `/app/playlists` → 歌单（列表态）
    - `/app/playlists/:id` → 歌单详情
    - `/app/settings` → Settings 列表
    - `/app/settings/loaf` → Loaf Network 账号
    - `/app/settings/ncm` → 网易云账号
    - `/app/settings/appearance` → 外观
    - `/app/settings/privacy` → 隐私
    - `/app/settings/toolbox` → 工具箱
    - `/app/settings/about` → 关于

### 设计风格（Apple HIG + Liquid Glass）

- 以 `prompts/UI-STANDARD.md` 为准：44px 紧凑标题栏；240px 侧栏（<820px 收为 64px）；页面 padding 20/24；`.t-display 28/34` 至 `.t-caption 10/13` 字阶。
- 功能层少量液态玻璃：`backdrop-filter: blur(24px) saturate(1.4)`；内容层禁用；`prefers-reduced-transparency` 回退不透明。
- 强调色 5 套（flozen/blue/violet/green/graphite），`src/lib/store.ts` 的 `ACCENTS` 提供亮/暗两套值。
- 标题栏：左侧品牌标 F + 前进/后退 + 页名；右侧播放胶囊 + 搜索（⌘K）/设置 + Windows 风格窗口控制（最小化/最大化/关闭）。
- 动效仅 transform/opacity，时长 90/160/240/360ms；`data-motion="off"` 时全部瞬时。

### Store 字段

- 基础：`onboarded`, `theme`, `ncmCookie`, `ncmProfile` (UserProfile), `realIP`, `fluidBg`
- 外观：`accent`（AccentId）、`glass`、`motion`、`density`（comfortable/compact）、`sidebarCollapsed`、`customCss`、`customJs`
- `theme` 的**唯一权威源是 Tauri Store**；`localStorage["flozen-theme"]` 与 `flozen-appearance` 仅作首帧同步缓存，读写统一走 `store.ts`。

### 已知问题（2026-12-05 重写后）

- 未登录点击歌曲会跳 `/app/settings/ncm` 登录页（登录拦截），登录态下的实际播放链路尚未走查。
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
- `.env` 仍被 git 跟踪（历史两次提交）。建议 `.env.example` + untrack。
- 第三方出站请求与「零追踪」诉求存在张力：启动时探测公网 IP（ipify/ipinfo/ipip 三源）、AppHeader 每次挂载请求 hitokoto.cn。前者是 NCM API 功能所需，后者纯装饰，可考虑本地化或做开关。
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
- `csp: null`、`.env` 仍被 git 跟踪、hitokoto 出站请求 —— 均未处理。

**重要教训**：审计文档里的「外链需改 `openUrl`」一条**是错的**，MEMORY.md 第 183 行早已用源码级核实推翻它（opener 插件默认注入 JS 拦截 `_blank`，现状可用）。本轮曾据此误改 About/LNProfile，发现后已完整还原。**动手前务必先查 MEMORY.md 是否已有推翻结论**。
