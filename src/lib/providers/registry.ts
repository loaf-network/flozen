import { shallowRef } from "vue"
import { LOCAL_PROVIDER_ID } from "@/lib/localLibrary"
import { listPlugins, type PluginInfo } from "@/lib/plugins"
import { LocalProvider } from "./local"
import { PluginProvider } from "./plugin"
import type { MusicProvider } from "./types"

function isNodePlugin(plugin: PluginInfo): boolean {
    return plugin.runtime === "node" && plugin.enabled && plugin.status !== "error"
}

/**
 * 所有音乐 Provider 的注册表。
 *
 * Provider 只能来自已启用的 Node 插件；应用不再内置任何音源。网易云插件
 * 从外部插件目录加载，和第三方插件一样可被禁用与切换。注册表
 * 只保存轻量 Provider 适配器，真正启停与运行实例由 plugin-host 管理。
 */
export class ProviderRegistry {
    /** 内置 Provider（本地音乐）不参与在线音源列表，但可通过 get(providerId) 调用。 */
    private builtins = new Map<string, MusicProvider>([[LOCAL_PROVIDER_ID, new LocalProvider()]])
    private providers = new Map<string, MusicProvider>()
    private loaded = false
    /** 供界面响应式读取当前已启用的 Provider 列表。 */
    readonly items = shallowRef<readonly MusicProvider[]>([])

    async refresh(): Promise<MusicProvider[]> {
        const next = new Map<string, MusicProvider>()
        try {
            const result = await listPlugins()
            for (const plugin of result.plugins) {
                if (!isNodePlugin(plugin) || next.has(plugin.id)) continue
                next.set(plugin.id, new PluginProvider(plugin))
            }
        } catch {
            // 插件宿主不可用时保持空列表，让界面明确提示用户启用插件。
        }
        this.providers = next
        this.loaded = true
        const list = this.list()
        this.items.value = list
        return list
    }

    async ensureLoaded(): Promise<void> {
        if (!this.loaded) await this.refresh()
    }

    get(providerId: string): MusicProvider | undefined {
        return this.builtins.get(providerId) ?? this.providers.get(providerId)
    }

    list(): MusicProvider[] {
        return [...this.providers.values()]
    }

    defaultProvider(): MusicProvider | undefined {
        return this.list()[0]
    }
}

export const providerRegistry = new ProviderRegistry()
