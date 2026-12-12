import { NETEASE_PROVIDER_ID } from "./netease"
import { providerRegistry } from "./registry"
import type {
    MusicProvider,
    ProviderLyricResult,
    ProviderSearchOptions,
    ProviderSearchResult,
    ProviderSongUrlOptions,
    ProviderSongUrlResult,
    Track,
} from "./types"

/**
 * 前端统一音乐服务。页面应通过它访问 Provider，而不是直接依赖 ncm.ts；
 * 这样第三方插件 Provider 与内置网易云可以在同一套选中/播放流程中切换。
 */
export class MusicService {
    readonly registry = providerRegistry

    async providers(): Promise<MusicProvider[]> {
        await this.registry.ensureLoaded()
        return this.registry.list()
    }

    async refresh(): Promise<MusicProvider[]> {
        return this.registry.refresh()
    }

    async search(
        providerId: string = NETEASE_PROVIDER_ID,
        keywords: string,
        options: ProviderSearchOptions = {},
    ): Promise<ProviderSearchResult> {
        const provider = await this.provider(providerId)
        return provider.search(keywords, options)
    }

    async songUrl(
        track: Track,
        options: ProviderSongUrlOptions = {},
    ): Promise<ProviderSongUrlResult> {
        return (await this.provider(track.providerId)).songUrl(track, options)
    }

    async lyric(track: Track): Promise<ProviderLyricResult> {
        return (await this.provider(track.providerId)).lyric(track)
    }

    async provider(providerId: string): Promise<MusicProvider> {
        await this.registry.ensureLoaded()
        const provider = this.registry.get(providerId)
        if (provider) return provider
        // 用户插件可能刚被放入目录；再刷新一次，避免调用方先手动刷新。
        await this.registry.refresh()
        const refreshed = this.registry.get(providerId)
        if (refreshed) return refreshed
        throw new Error(`未找到音乐 Provider：${providerId}`)
    }
}

export const musicService = new MusicService()
