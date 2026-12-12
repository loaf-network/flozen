import { listPlugins, type PluginInfo } from "@/lib/plugins"
import { NETEASE_PROVIDER_ID, NeteaseProvider } from "./netease"
import { PluginProvider } from "./plugin"
import type { MusicProvider } from "./types"

function isNodePlugin(plugin: PluginInfo): boolean {
    return plugin.runtime === "node" && plugin.enabled && plugin.status !== "error"
}

/**
 * 所有音乐 Provider 的注册表。
 *
 * 内置网易云始终存在；用户 Node 插件按插件列表动态加入。注册表只保存轻量
 * Provider 适配器，真正启停与运行实例由 plugin-host 管理。
 */
export class ProviderRegistry {
    private providers = new Map<string, MusicProvider>()
    private loaded = false

    async refresh(): Promise<MusicProvider[]> {
        const next = new Map<string, MusicProvider>()
        next.set(NETEASE_PROVIDER_ID, new NeteaseProvider())
        try {
            const result = await listPlugins()
            for (const plugin of result.plugins) {
                if (!isNodePlugin(plugin) || next.has(plugin.id)) continue
                next.set(plugin.id, new PluginProvider(plugin))
            }
        } catch {
            // 插件宿主异常时仍保留内置网易云，避免整个播放器不可用。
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

    defaultProvider(): MusicProvider {
        return this.providers.get(NETEASE_PROVIDER_ID) ?? new NeteaseProvider()
    }
}

export const providerRegistry = new ProviderRegistry()
