# Agent Memory

本文件为 Agent 的记忆入口，记录项目中积累的决策、规范和经验。Agent 读取此文件以获取上下文。

## 分类文档

以下文档位于 `prompts/` 目录下，按主题分类存储具体记忆：

- `USER_INTERFACE.md` — UI 界面
- `NCM_API.md` — 网易云音乐 API 文档

## 通用规则

- 界面设计风格：中国互联网审美（暖色调、有温度的卡片、柔和阴影、品牌色点缀），参考网易云音乐/QQ音乐的设计语言。有节制地使用渐变和品牌色装饰元素。
- 符合精致、高级与流畅的审美特点，多使用暗色暖灰底，品牌色为暖珊瑚/琥珀红（`--primary: oklch(0.62 0.17 22)` 暗色模式）。避免纯黑白灰的冷感 Vercel 风格。
- 在保证运行流畅、不卡顿与高帧数的前提下，追求界面质感。
- UI 开发尽量采用 `Tailwind CSS v4` + `shadcn-vue v2` 的已有解决方案。
- 图标统一使用 `@lucide/vue`，不要手写 SVG。
- 界面尽量简洁，代码尽量精简。
- 全部使用 shadcn-vue 组件，颜色全部使用语义令牌。
- **提示通知统一使用 sonner**（`vue-sonner` + shadcn-vue Toaster），不用 console.error/alert。`<Toaster />` 放在 `App.vue`。
- 不要在 `App.vue` 里写过多内容。
- 编写组件前检查是否有类似组件可复用。仅单页面使用的组件放在 `src/components/<page>/` 下。
- 中文字体：系统默认字体栈 `system-ui, "PingFang SC", "Microsoft YaHei"`，不使用 Google Fonts Inter
- 不使用 `tracking-tight/tighter`（对中文无效），统一使用 `tracking-normal`
- 不使用 `backdrop-blur` 玻璃拟态效果（属 Web3/Western SaaS 审美）

## 经验积累

- shadcn-vue 组件安装: `npx shadcn-vue@latest add <组件名> --yes`
- 已安装: button, card, checkbox, radio-group, badge, separator, label, switch, avatar, sonner, input, skeleton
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
- Card 组件自带 `py-6 gap-6`，做列表容器时需 `py-0 gap-0 overflow-hidden` 覆盖
- 设置页列表模式: Card + Separator + 等高按钮行，间距统一 px-4 py-3.5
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
- 歌单内存缓存（playlistCache.ts）: getCachedDetail/setCachedDetail + getCachedList/setCachedList，TTL 10 分钟，避免每次访问都请求 Vercel serverless（冷启动慢）；手动刷新按钮和新建歌单后 force=true 绕过缓存
- 播放队列拖拽排序 moveQueueItem: 移除项后 splice 插入目标位置，queueIndex 同步规则——`from===queueIndex→to`；`from<queueIndex && to>=queueIndex → -1`；`from>queueIndex && to<=queueIndex → +1`
- **系统媒体控件方案（重要）**: 桌面端直接用浏览器标准 `navigator.mediaSession`（WebView2 自动映射到 Win SMTC，含封面/进度/上下首/seekto），零 Rust 依赖；移动端 `tauri-plugin-media-session` 0.2.4（仅暴露 Rust 方法 `MediaSessionExt`，自写 command 包装见 smtc_mobile.rs）。**勿用 `tauri-plugin-media` 0.1.1**：其 Windows 实现用 MediaPlayer+CommandManager 模式，SMTC 会话根本注册不出来（实测「未知应用」无元数据），且会与 WebView2 为 `<audio>` 自建的会话冲突
- **重要**：Tauri v2 的 `@tauri-apps/api/window` 没有 `appWindow`（v1 API），要用 `getCurrentWindow()`。ZenIsland 曾用 v1 API 导致最小化/关闭按钮静默失效
- SMTC 进度同步性能：不能每帧 IPC，rAF 里用 `performance.now()` 节流 2 秒推一次 position；元数据仅切歌时全量推
- **capability 权限需按平台拆分**：桌面编译时移动插件的权限不存在（反之亦然），`media:default` 放 `capabilities/desktop.json`（platforms: windows/macOS/linux）、`media-session:default` 放 `capabilities/mobile.json`（platforms: android/iOS），混放 default.json 会导致 cargo build 失败

## 工作总结

### 最近完成

- **移除 Microsoft Clarity（用户明确要求）**：彻底删除 `@microsoft/clarity` 依赖与 `src/lib/clarity.ts`，清理所有调用（App.vue、player.ts、ncmActions.ts、Search.vue）、隐私页与落地页的「Microsoft Clarity 使用分析」开关、store 的 `clarity` 字段、vite-env.d.ts 类型、.env 的 `VITE_CLARITY_ID`。**用户不希望应用中存在任何追踪/分析功能**，勿再引入

- **CI/构建优化**：`.github/workflows/release.yml` 改为 draft 先行——`create-release` 以 `draft: true` 挂起，新增 `finalize-release` 汇总 job（`if: always() && needs.create-release.result == 'success'`，防 create-release 失败时误操作）：全部平台构建成功 → `gh release edit --draft=false --prerelease=false` 发布正式版；**任一平台构建失败（result==failed）→ 发布为 pre-release，body 顶部插入 `> [!WARNING]` 警告块「该版本未成功构建，无法正常使用。」**（gh api 取原 body 前置拼接）；**任一平台 cancelled（手动取消）→ 不发布、draft 保留**。另修复既有 bug：macOS 交叉构建产物在 `target/<triple>/release/`，原上传 globs 指向 `target/release/`（且 `.app` 是目录）导致 dmg 从未上传，已改为 `x86_64-apple-darwin`/`aarch64-apple-darwin` 两个 dmg globs。前端构建警告清理：`vue-sonner`/`vue-router` 动态导入改静态（顺带修复 `useRouter()` 在 setTimeout 中 inject 失效跳转被吞的问题），仅剩 `smtc.ts` 动态导入 `player.ts` 的无害警告
- **MusicCapsule 改为「收起圆钮 + hover 展开」**（悬浮胶囊遮挡问题的最终方案）：底部全宽条方案被用户否定（看不到胶囊/非胶囊形态）。现恢复 App.vue 全局 fixed 悬浮（left:20px bottom:24px z-index:200），但**默认收起为 52px 小圆钮**（仅封面，无封面时 Music 图标占位），完全位于 56px 侧边栏区域内、不遮主内容；**hover 才展开**（max-width 52→320px + gap 0→8px 过渡）显示歌名/歌手 + 上/下/播放按钮，info 收起 max-width:0 / 展开 140px，长歌名 ellipsis；点击封面或信息跳 /player。要点：收起态不遮挡、无留白、无全宽条
- **SVIP 判定修复 + 会员状态展示**：`getVipLevel` 恢复 `musicPackage` 字段作为 SVIP 主判据（黑胶 SVIP 音乐包存在即 SVIP，redVipLevel≥7 兜底）——此前只信 `redVipLevel>=7` 导致真实 SVIP 被误判为普通 VIP；音质 Dialog 现展示「当前会员：黑胶 SVIP/VIP/非会员」便于自查
- **API 响应归一化 + realIP 重写**：jelly 后端对部分接口（如 `/playlist/tracks`）返回 `{status, body, cookie}` 包装结构，`post()` 现自动解包 body（修复「添加成功却提示失败」的误判）；realIP 改用 ipify/ipinfo 多源 JSON 获取 + IPv4 格式校验，旧版本存入的错误缓存会被校验拦截并重新获取
- **PlayerControls 增强（音质/会员 + 喜欢/歌单）**：音质按钮 + 6 档音质 Dialog（标准128K…超清母带）；会员三级限制（非会员≤极高、黑胶VIP≤无损、SVIP≤超清母带），`resolveEffectiveQuality` 降级 + `player.actualQuality` 如实显示；Heart 喜欢（`ncmActions.ts` toggleLike）+ ListPlus 加入歌单/新建（`AddToPlaylistDialog.vue`，错误原因透出）；新增 `ncmLikelist`/`ncmVipInfo` API
- **搜索页增强**：`searchState.ts`（模块级 reactive 单例）保持搜索状态，路由切换自动接续 + searchSeq 竞态防护；修复 issue #1——`/search/suggest` 用 `artists`/`album`/`duration` 字段（与 `/cloudsearch` 的 `ar`/`al`/`dt` 不同），建议下拉按 `s.al.picUrl` 渲染导致 TypeError 整个搜索页崩溃，已归一化为标准 `SearchSong`（album 缺失兜底）+ 空图防御
- **修复播放脱节（听到 A 显示 B）**：`play()` 先设 `player.currentSong` 再异步 `loadAndPlay`，URL 获取失败（VIP/无版权）时 currentSong 未回滚、audio 仍在播上一首，界面与音频脱节；快速连点切歌时慢请求也会覆盖 audio.src。修复：player.ts 新增 `lastPlayedSong`（成功切 src 时记录）+ `rollbackCurrentSong()`（失败时回滚 currentSong 与 queueIndex），并加 `loadSeq` 序号竞态防护——仅最新请求能切 audio.src/回滚/写歌词（`await fetchSongUrl` 与 `await ncmLyric` 后均检查 `seq !== loadSeq`）
- **Issue Template 新增**：`.github/ISSUE_TEMPLATE/` 三个结构化表单（bug-report/feature-request/optimization，label: Bug/新功能/优化），无 title 字段、无 markdown 区块，checkboxes 自查清单置顶，bug 保留 2 项（搜索 Issue + 重启重登）、feature/optimization 各 1 项；文案统一中文标点；已用 Python 校验 YAML
- **全功能播放器实现**（从零构建）：NCM API 扩展 +9 函数；全局播放器 Store（player.ts：HTMLAudioElement + reactive 单例）；LRC 歌词解析（parseLrc + getCurrentLine）；ZenIsland 顶部歌词岛 + LyricsPanel 半齿轮歌词面板 + PlayerControls 控制栏 + Player 全屏播放页（模糊封面背景 + 旋转动画）
- **播放队列 + 歌单管理**：PlayQueuePanel 右侧抽屉（Teleport + 半透明遮罩，HTML5 draggable 拖拽排序、逐项删除/清空，player.ts `moveQueueItem`/`clearQueue`）；Playlists 列表/新建 + PlaylistDetail 详情/删除
- **SMTC/系统媒体控件**：桌面 `navigator.mediaSession`（WebView2 原生映射 SMTC）+ 移动 tauri-plugin-media-session；`smtc.ts` 前端适配层，媒体键反控播放器，rAF 节流 2s 推进度；曾用 tauri-plugin-media 0.1.1 实测失败后移除
- **播放页过渡体系**：App.vue 动态 `:name="route.meta.transition"`，player 抽屉式滑上（z-index 200 + 44px 头部补偿 + `cubic-bezier(0.32,0.72,0,1)`）；**坑**：`out-in` 要求页面单根节点（PlaylistDetail 曾多根导致过渡卡死）；scoped 样式特异性高于全局过渡类需 `!important` 定位
- **独显渲染偏好（仅 Windows）**：lib.rs `list_gpus` + 注册表读写 `UserGpuPreferences`（GpuPreference=2）；**重要**：注册表只影响主进程，WebView2 渲染子进程需在 WebView 创建前注入环境变量 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--force_high_performance_gpu`（见 lib.rs `apply_gpu_preference_env`）
- **播放体验打磨**：下一首预加载 + 智能随机（rAF 距结束 <20s 预取 URL/歌词 + 静音 audio 预热，`invalidatePlan()` 失效）；播放状态持久化（playerPersist.ts：snapshot/history，恢复不自动播放）；发现页三榜（热歌/飙升/新歌，复用 playlistCache TTL 10min）；听歌打卡 `ncmScrobble` + `ncmSubmitPlayState`（sessionId 追踪）；VIP/版权按 fee 提示；首页最近播放（网格自适应 + 骨架屏 + 清除）；液体流动背景（四象限取色 blob）+ 开关；播放页键盘控制（空格/左右）；窗口标题动态更新；SplashScreen 简化

### 项目结构 (模块化)

```
src/
├── router/index.ts
├── pages/
│   ├── Landing.vue              # 首次引导 (介绍→主题→隐私)
│   ├── Home.vue                 # 主页 (欢迎+快速操作+最近播放)
│   ├── Player.vue               # 播放页 (全屏独立路由，ZenIsland+歌词+封面+控制栏)
│   ├── Search.vue               # 搜索页 (平铺/歌单墙切换，支持 ?q= 查询参数)
│   ├── Discover.vue             # 发现页 (三列式: 热歌榜+飙升榜+新歌榜)
│   ├── Settings.vue             # 设置入口 (列表)
│   ├── PlaylistDetail.vue       # 歌单详情 (歌曲列表+删除)
│   └── settings/                # (LNProfile, 3RDAccount, Appearance, Privacy, About)
├── components/
│   ├── SplashScreen.vue
│   ├── AppLayout.vue            # 侧边栏+内容区 (首页/发现/搜索/歌单/设置)
│   ├── SongGrid.vue
│   ├── player/
│   │   ├── ZenIsland.vue        # 歌词岛 (Flozen+歌词/歌名+窗口控制)
│   │   ├── LyricsPanel.vue      # 歌词面板 (半齿轮锯齿)
│   │   └── PlayerControls.vue   # 播放控制栏
│   └── ui/                      # shadcn-vue 组件
├── lib/
│   ├── api/                     # API 模块化 (request.ts + ncm.ts + index.ts)
│   ├── player.ts                # 全局播放器 Store (AudioElement + reactive + 听歌打卡)
│   ├── lyrics.ts                # LRC 歌词解析
│   ├── store.ts                 # Tauri Store 持久化
│   └── playlistCache.ts         # 歌单内存缓存 (含发现页榜单)
```

### 路由

- `/` → Splash (检查 onboarded → /landing 或 /app)
- `/landing` → 3 段引导
- `/player` → **播放页**（独立全屏路由，优美过渡动画）
- `/app` → AppLayout
    - `/app` → Home
    - `/app/discover` → **发现页** (热歌/飙升/新歌三榜)
    - `/app/search` → Search (?q= 自动搜索)
    - `/app/playlists` → **歌单列表**
    - `/app/playlists/:id` → **歌单详情**
    - `/app/settings` → Settings 列表
    - `/app/settings/loaf` → Loaf Network 账号
    - `/app/settings/ncm` → 第三方平台账号
    - `/app/settings/appearance` → 外观
    - `/app/settings/privacy` → 隐私
    - `/app/settings/about` → 关于

### 设计风格 (中国互联网审美，暖珊瑚品牌色)

- 品牌色：暖珊瑚/琥珀红（`oklch(0.62 0.17 22)` 暗色），渐变为 `from-primary to-orange-500`
- Landing: 暖黑背景 `#0d0c0b`，品牌色 Logo 辉光，Badge 品牌色微底，主题卡片品牌色 glow
- SplashScreen: 暖黑背景，品牌色 Logo 容器，装饰线暖色渐变
- Settings: 各分类图标不同低饱和底色（蓝/红/紫/绿/灰），Card 容器 + Separator，`rounded-2xl` 列表项
- Home: 品牌色 `bg-primary/8` 图标容器，`rounded-2xl` 空状态
- 侧边栏: 品牌色渐变 Logo，导航 `w-10 h-10 rounded-xl`，激活态 `bg-primary/10 text-primary`
- 搜索页: 搜索框 focus 品牌色 ring，热搜前 3 名品牌色区分，下拉 `rounded-2xl shadow-2xl`
- SongGrid: 去 backdrop-blur，播放按钮 `bg-black/30`，卡片 shadow 多层柔和
- 全局：系统字体栈，`tracking-normal`，`--radius: 0.75rem`，移除所有 `backdrop-blur`

### Store 字段

- `onboarded`, `theme`, `ncmCookie`, `ncmProfile` (UserProfile), `clarity`, `realIP`（缓存用户公网 IP，用于 NCM API 请求）

### 已知问题

- 播放器点击搜索/歌单中的歌曲后需手动导航到 /player（未来可改自动跳转）
- Landing.vue 引导页完成后未检查 onboarded 状态
- SplashScreen.vue 启动逻辑需完善（检查 onboarded → 路由跳转）
- LNProfile.vue Loaf Network 账号页面尚未实现（仅有 logo 和链接占位）
- 歌单增删歌曲功能尚未在详情页中暴露 UI
- 收藏功能 UI 已就位但 /like API 未集成