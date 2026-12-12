# Flozen 插件 API（v1 草案）

Flozen 插件用于扩展音乐 Provider 和界面能力。v1 只加载本地插件目录中的代码，**不是安全沙箱**：Node 插件拥有与主程序相同的本机权限，请勿安装来源不明的插件。

## 运行时与隔离模式

- `runtime: "node"`：Node 插件，必须声明 `isolation` 为 `shared`、`worker` 或 `process`。
  - `shared`：在 plugin-host 主线程加载，内存最低，适合轻量插件。
  - `worker`：在 plugin-host 内的 `worker_threads` 中运行，独立 V8 与事件循环，可单独重载；预置网易云插件使用此模式，普通第三方 Provider 推荐。
  - `process`：独立 Node 子进程，隔离最强、内存最高；仅用于需要原生模块或依赖冲突的插件。
- `runtime: "web"`：WebView 中的 UI 插件，必须声明 `isolation: "web"`；只能扩展界面，不能作为音乐 Provider，也不能使用 Node API。

通常始终只有一个 Node plugin-host 进程，`shared` 与 `worker` 插件共享该进程；宿主空闲约 60 秒后回收。

## 插件目录与清单

预置插件源位于 `src-tauri/ncm-worker/plugins/`；应用首次启动会把预置插件复制到用户插件目录（设置页「插件」中显示，通常是 `appData/Flozen/plugins/`），之后它们与普通用户插件完全等价，可禁用、替换或删除（删除后不会自动补装）。没有内置音源，用户可以在搜索页切换或关闭网易云。

每个插件是一个独立文件夹，至少包含 `plugin.json` 和入口文件：

```
plugins/my-provider/
├── plugin.json
└── main.cjs
```

`plugin.json` 示例：

```json
{
    "id": "my-provider",
    "name": "我的音乐源",
    "version": "0.1.0",
    "apiVersion": 1,
    "runtime": "node",
    "isolation": "worker",
    "entry": "main.cjs",
    "description": "示例第三方音乐 Provider",
    "author": "你的名字",
    "capabilities": ["search", "song_url", "lyric"]
}
```

必填字段：`id`（全局唯一，建议使用小写字母与连字符）、`name`、`version`、`apiVersion`（当前为 `1`）、`runtime`、`isolation`、`entry`。`capabilities` 是给界面展示的能力标签，可选。

修改插件文件后，在设置 → 插件中点击「重载」；新增用户插件文件夹后重新打开插件页或点击重载。

## Node 插件协议

Node 插件的入口模块导出一个异步 `request` 函数：

```js
module.exports = {
    async request(action, params) {
        if (action === "ping") return { ok: true, plugin: "my-provider" }
        if (action === "search") {
            return { tracks: [], total: 0 }
        }
        throw new Error(`不支持的操作：${action}`)
    },
}
```

约定：

- `params` 可能包含宿主传入的任意 JSON 对象；不要修改全局状态之外的宿主对象。
- 返回值必须是可 JSON 序列化的值。
- 失败时 `throw new Error("说明")`；可选设置 `error.code` 为稳定错误码。
- 不要在 stdout 写日志，宿主把 stdout 用于 JSON-lines 协议；需要日志时写 stderr 或自己的文件。
- `worker` 与 `process` 模式下 `require` 的路径相对于插件入口文件解析；`shared` 模式与宿主共享模块缓存。
- 插件自己的配置和数据应写在插件目录内；v1 暂无宿主提供的配置存储 API。

## Provider 动作约定

第三方音乐 Provider 建议实现以下动作。宿主通过 `plugin_call` 调用：

- `search`：`{ keywords, limit?, offset? }` → `{ tracks: Track[], total?: number }`
- `song_url`：`{ id, quality? }` → `{ url: string | null, br?: number, fee?: number }`
- `lyric`：`{ id }` → `{ lrc: string, tlyric?: string }`

统一 `Track` 形状：

```ts
interface Track {
    id: string | number
    providerId: string
    name: string
    artists: { id?: string | number; name: string }[]
    album?: { id?: string | number; name: string; coverUrl?: string }
    duration?: number // 毫秒
}
```

预置网易云插件还保留旧版兼容动作 `request`，供桌面端 `ncm_request` 命令使用；新第三方插件不需要实现它。网易云账号的 Cookie 和资料由应用 Store 保存，插件只负责转发对应请求，不拥有账号数据或登录态。

## Web UI 插件

`runtime: "web"` 的插件入口是浏览器可执行的 ES 模块（单文件，不能直接 `import` 相对路径文件；需要打包成一个文件）。它只能扩展界面，不能作为音乐 Provider，也不能使用 Node API。

`plugin.json` 示例：

```json
{
    "id": "my-ui",
    "name": "我的界面扩展",
    "version": "0.1.0",
    "apiVersion": 1,
    "runtime": "web",
    "isolation": "web",
    "entry": "ui.js",
    "description": "在设置页加入自定义区块并调整播放器样式",
    "capabilities": ["ui.settings", "ui.css", "ui.player-events"]
}
```

入口导出 `setup(api)`（或默认导出函数），`api` 提供以下能力：

```js
export function setup(api) {
    // 设置 → 插件页中的自定义设置区块；mount 返回清理函数（可选）
    api.registerSettingsSection({
        id: "hello",
        title: "我的界面扩展",
        description: "这个区块由插件渲染。",
        mount(element) {
            const button = document.createElement("button")
            button.textContent = "点我"
            button.onclick = () => api.notify("来自插件")
            element.appendChild(button)
            return () => button.remove()
        },
    })

    // 自定义 CSS；返回清理函数
    api.applyCss(`
        .app-root { --plugin-accent: var(--accent); }
    `)

    // 播放器事件：song-change / play / pause
    const off = api.onPlayerEvent((event) => {
        console.log("[my-ui]", event.type, event.song?.name)
    })

    return () => off()
}
```

`api` 字段：

- `plugin`：当前插件的只读信息。
- `registerSettingsSection({ id, title, description?, mount })`：在设置 → 插件页注册一个设置区块；`mount(element)` 可以返回清理函数或 Promise。
- `registerCommand({ id, title, description?, run })`：注册命令，命令会出现在全局搜索面板的「插件命令」中。
- `onPlayerEvent(listener)`：监听 `song-change`、`play`、`pause`，返回取消订阅函数。
- `applyCss(css)`：向 `<head>` 注入插件样式，返回清理函数。
- `notify(message)`：显示一条应用内提示。
- `route()`：返回当前 hash 路由（例如 `/app/home`）。

v1 的稳定 UI 扩展点是设置区块、命令、播放器事件与 CSS；侧栏入口、歌曲菜单等更深的界面扩展点仍在设计中，后续会以兼容方式加入。插件代码拥有当前 WebView 的页面权限，请只安装可信来源的插件。

## 状态与重载

宿主只持久化 `disabled` 列表（位于应用配置目录的 `plugins.json`）。所有插件（包括预置网易云）都按 `disabled` 列表启停，没有不可禁用的内置插件。禁用的插件不会被调用；`worker` 和 `process` 插件在禁用或重载时会终止对应运行实例。
