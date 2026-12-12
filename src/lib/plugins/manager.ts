import { invoke, isTauri } from "@tauri-apps/api/core"
import { loadPluginAccounts } from "./accounts"
import type { PluginInfo, PluginIsolation, PluginListResult, PluginRuntime } from "./types"

const RUNTIME_LABEL: Record<PluginRuntime, string> = {
    node: "Node",
    web: "Web",
}

const ISOLATION_LABEL: Record<PluginIsolation, string> = {
    shared: "共享",
    worker: "Worker",
    process: "独立进程",
    web: "Web",
}

function emptyPluginList(): PluginListResult {
    return { plugins: [], userDirectory: "" }
}

export function pluginLabel(plugin: Pick<PluginInfo, "name" | "version">): string {
    return `${plugin.name} v${plugin.version}`
}

export function runtimeLabel(runtime: PluginRuntime): string {
    return RUNTIME_LABEL[runtime] ?? runtime
}

export function isolationLabel(isolation: PluginIsolation): string {
    return ISOLATION_LABEL[isolation] ?? isolation
}

/** 列出全部插件；浏览器预览（非 Tauri）下返回空列表。 */
export async function listPlugins(): Promise<PluginListResult> {
    if (!isTauri()) return emptyPluginList()
    const result = await invoke<PluginListResult>("plugin_list")
    // 宿主启动时可能清理旧预置插件及其账号；同步刷新前端缓存，避免弹窗继续显示旧账号。
    await loadPluginAccounts(true).catch(() => {})
    return result
}

/** 启用或禁用插件，返回最新的插件列表。 */
export async function setPluginEnabled(
    pluginId: string,
    enabled: boolean,
): Promise<PluginListResult> {
    if (!isTauri()) return emptyPluginList()
    return invoke<PluginListResult>("plugin_set_enabled", { pluginId, enabled })
}

/** 重新加载插件，返回最新的插件列表。 */
export async function reloadPlugin(pluginId: string): Promise<PluginListResult> {
    if (!isTauri()) return emptyPluginList()
    return invoke<PluginListResult>("plugin_reload", { pluginId })
}

/** 调用插件能力；v1 仅在桌面端可用。 */
export async function callPlugin<T = unknown>(
    pluginId: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<T> {
    if (!isTauri()) {
        throw new Error("插件调用仅在桌面应用中可用。")
    }
    return invoke<T>("plugin_call", { pluginId, action, params })
}

/** 从在线 ZIP 包安装或更新插件，返回安装后的插件信息。 */
export async function installPlugin(url: string): Promise<{ plugin?: PluginInfo }> {
    if (!isTauri()) throw new Error("在线安装仅在桌面应用中可用。")
    return invoke<{ plugin?: PluginInfo }>("plugin_install", { url })
}

/** 读取 web 插件的入口源码，交给 WebView 运行时执行。 */
export async function readPluginUi(pluginId: string): Promise<string> {
    if (!isTauri()) throw new Error("界面插件仅在桌面应用中可用。")
    const result = await invoke<{ source?: string }>("plugin_read_ui", { pluginId })
    return typeof result.source === "string" ? result.source : ""
}

/** 读取插件声明的账号界面源码。 */
export async function readPluginAccountUi(pluginId: string): Promise<string> {
    if (!isTauri()) throw new Error("插件账号界面仅在桌面应用中可用。")
    const result = await invoke<{ source?: string }>("plugin_read_account_ui", { pluginId })
    return typeof result.source === "string" ? result.source : ""
}
