import { listPlugins, type PluginInfo } from "@/lib/plugins"
import { PluginProvider } from "./plugin"
import type { MusicProvider } from "./types"

function isNodePlugin(plugin: PluginInfo): boolean {
    return plugin.runtime === "node" && plugin.enabled && plugin.status !== "error"
}

/**
 * 所有音乐 Provider 的注册表。
 *
 * Provider 只能来自已启用的 Node 插件；应用不再内置任何音源，预置网易云
 * 插件首次启动会复制到用户插件目录，和第三方插件一样可被禁用与切换。注册表
 * 只保存轻量 Provider 适配器，真正启停与运行实例由 plugin-host 管理。
 */
export class ProviderRegistry {
    private providers = new Map<string, MusicProvider>()
    private loaded = false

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
        return this.list()
    }

    async ensureLoaded(): Promise<void> {
        if (!this.loaded) await this.refresh()
    }

    get(providerId: string): MusicProvider | undefined {
        return this.providers.get(providerId)
    }

    list(): MusicProvider[] {
        return [...this.providers.values()]
    }

    defaultProvider(): MusicProvider | undefined {
        return this.list()[0]
    }
}

export const providerRegistry = new ProviderRegistry()
