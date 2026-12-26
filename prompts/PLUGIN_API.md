# Flozen 插件 API（v1 草案）

Flozen 插件用于扩展音乐 Provider 和界面能力。v1 从用户插件目录加载代码，**不是安全沙箱**：Node 插件拥有与主程序相同的本机权限，只应安装可信来源的插件。

## 运行时与隔离模式

- `runtime: "node"`：Node 插件，必须声明 `isolation` 为 `shared`、`worker` 或 `process`。
  - `shared`：在 plugin-host 主线程加载，内存最低，适合轻量插件。
  - `worker`：在 plugin-host 内的 `worker_threads` 中运行，独立 V8 与事件循环，可单独重载；第三方 Provider 推荐此模式。
  - `process`：独立 Node 子进程，隔离最强、内存最高；仅用于需要原生模块或依赖冲突的插件。
- `runtime: "web"`：WebView 中的 UI 插件，必须声明 `isolation: "web"`；只能扩展界面，不能作为音乐 Provider，也不能使用 Node API。

通常始终只有一个 Node plugin-host 进程，`shared` 与 `worker` 插件共享该进程；宿主空闲约 60 秒后回收。

## 安装与插件目录

Flozen 不内置任何音乐 Provider 或业务插件。插件目录通常是 `appData/Flozen/plugins/`，设置页「插件」会显示该目录。

可以通过设置页的「在线安装」输入 ZIP 压缩包 URL 安装插件。安装由 plugin-host 完成：

- URL 必须使用 HTTP 或 HTTPS，最长 2048 字符，下载超时 30 秒。
- ZIP 最大 64 MB，解压后最大 256 MB，最多 10000 个条目；只支持存储和 Deflate 压缩。
- 压缩包根目录可以直接包含 `plugin.json`，也可以只包含一个带 `plugin.json` 的子目录。
- 安装会按清单 `id` 替换已有版本；替换失败时保留旧版本。
- 下载和安装需要联网，首次加载依赖较大的插件时可能需要等待。

也可以手动解压到插件目录。修改插件文件后，在设置 → 插件中点击「重载」；新增插件文件夹后重新打开插件页或点击重载。插件目录不存在时会自动创建。

每个插件是一个独立文件夹，至少包含 `plugin.json` 和入口文件：

```
plugins/my-provider/
├── plugin.json
├── main.cjs
└── account.js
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
    "capabilities": ["search", "song_url", "lyric"],
    "account": {
        "title": "我的音乐账号",
        "description": "登录后账号信息由插件保存。",
        "ui": "account.js"
    }
}
```

必填字段：`id`（全局唯一，建议使用小写字母与连字符）、`name`、`version`、`apiVersion`（当前为 `1`）、`runtime`、`isolation`、`entry`。`capabilities` 是给界面展示的能力标签，可选。`account` 可选，详见「插件账号界面」。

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
- 插件自己的配置可以写在插件目录内；账号和凭证应使用「插件账号界面」提供的 API，由宿主持久化，避免与业务数据混在一起。

## Provider 动作约定

第三方音乐 Provider 建议实现以下动作。宿主通过 `plugin_call` 调用：

- `search`：`{ keywords, limit?, offset? }` → `{ tracks: Track[], total?: number }`
- `song_url`：`{ id, quality? }` → `{ url: string | null, br?: number, fee?: number }`
- `lyric`：`{ id }` → `{ lrc: string, tlyric?: string, yrc?: string, ytlyric?: string }`

以下为可选能力，按需实现并在 `plugin.json` 的 `capabilities` 中声明同名能力标签：

- `suggest`（能力标签 `suggest`）：`{ keywords }` → `Track[]` 或 `{ tracks: Track[] }`
- `hot_search`（能力标签 `hot_search`）：`{}` → `string[]` 或 `{ keywords: string[] }`
- `song_detail`（能力标签 `song_detail`）：`{ ids }` → `Track[]` 或 `{ songs: Track[] }`

宿主内置的网易云适配器（插件 id 为 `netease`）即使未实现上述动作，也会自动通过其 `request` 动作路由到对应接口，第三方插件可自由选择直接动作或自行适配。歌词 `yrc` / `ytlric` 为逐字歌词，可选；提供后播放页会逐字高亮当前行。

统一 `Track` 形状（可选字段 `canonicalId` / `sources` 用于多平台同曲匹配）：

```ts
interface Track {
    id: string | number
    providerId: string
    name: string
    artists: { id?: string | number; name: string }[]
    album?: { id?: string | number; name: string; coverUrl?: string }
    duration?: number // 毫秒
    canonicalId?: string
    sources?: { providerId: string; trackId: string | number; priority?: number; confidence?: number }[]
}
```

Provider 可以被用户在搜索页选择为默认音源，也可以在插件页禁用或卸载。Provider 只能来自已启用的 Node 插件；没有启用任何 Provider 时，搜索页会提示先启用音源。

## 插件账号界面

音乐平台账号归插件管理，不放在 Flozen 的全局设置里。插件需要在 `plugin.json` 的 `account` 中声明账号界面：

```json
{
    "account": {
        "title": "网易云音乐账号",
        "description": "登录后账号资料和凭证由插件保存。",
        "ui": "account.js"
    }
}
```

`account.ui` 是相对插件目录的单个 ES 模块，不能 `import` 相对路径文件；需要打包成一个文件。设置 → 插件页会在插件启用时显示「账号」按钮，点击后在弹窗中加载该模块。

模块必须导出 `setup(api)`（也支持默认导出函数或 `default.setup`）。`setup` 可以返回清理函数，弹窗关闭时调用：

```js
export function setup(api) {
    const button = document.createElement("button")
    button.textContent = api.account ? "退出账号" : "登录"
    button.onclick = async () => {
        if (api.account) {
            await api.clearAccount()
            api.notify("已退出账号")
            return
        }
        const result = await api.call("login", {})
        await api.saveAccount({
            displayName: result.nickname,
            profile: { nickname: result.nickname },
            credentials: { cookie: result.cookie },
        })
        api.notify("登录成功")
    }
    api.container.appendChild(button)
    return () => button.remove()
}
```

`api` 字段：

- `plugin`：当前插件的只读信息。
- `container`：弹窗内的挂载点，插件应在其中渲染自己的账号界面。
- `account`：当前已保存的账号对象或 `null`，包含 `displayName`、`profile?`、`credentials`、`updatedAt`。
- `call(action, params?)`：调用当前插件的 Node `request` 动作，返回插件返回值；可用于扫码登录、查询资料等。
- `saveAccount({ displayName?, profile?, credentials? })`：保存当前插件账号；`credentials` 是字符串到字符串的映射。
- `clearAccount()`：清除当前插件账号。
- `notify(message)`：显示应用内提示。

账号数据保存在应用配置目录的 `flozen-plugin-accounts.json`，按插件 `id` 隔离。`profile` 序列化后最大 128 KB，每个 credential 最大 64 KB。插件 UI 拥有当前 WebView 的页面权限，只应加载可信插件。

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

    // 播放器事件：song-change / play / pause / track-complete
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
- `onPlayerEvent(listener)`：监听 `song-change`、`play`、`pause`、`track-complete`，返回取消订阅函数。
- `applyCss(css)`：向 `<head>` 注入插件样式，返回清理函数。
- `notify(message)`：显示一条应用内提示。
- `route()`：返回当前 hash 路由（例如 `/app/home`）。

v1 的稳定 UI 扩展点是设置区块、命令、播放器事件与 CSS；侧栏入口、歌曲菜单等更深的界面扩展点仍在设计中，后续会以兼容方式加入。插件代码拥有当前 WebView 的页面权限，请只安装可信来源的插件。

## 状态与重载

宿主只持久化 `disabled` 列表（位于应用配置目录的 `plugins.json`）。所有插件都按 `disabled` 列表启停，没有不可禁用的内置插件。禁用的插件不会被调用，也不会显示账号入口；`worker` 和 `process` 插件在禁用或重载时会终止对应运行实例。
