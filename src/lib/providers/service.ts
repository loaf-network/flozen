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
 * 音源全部来自已启用的插件，用户可以在搜索页自由切换。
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

    supports(provider: MusicProvider | undefined, capability: string): boolean {
        return Boolean(provider?.capabilities.includes(capability))
    }

    async suggest(providerId: string | undefined, keywords: string): Promise<Track[]> {
        const target = providerId || (await this.providers())[0]?.id
        if (!target) return []
        const provider = await this.provider(target)
        return typeof provider.suggest === "function" ? provider.suggest(keywords) : []
    }

    async hotSearch(providerId: string | undefined): Promise<string[]> {
        const target = providerId || (await this.providers())[0]?.id
        if (!target) return []
        const provider = await this.provider(target)
        return typeof provider.hotSearch === "function" ? provider.hotSearch() : []
    }

    async songDetail(
        providerId: string | undefined,
        ids: Array<string | number>,
    ): Promise<Track[]> {
        const target = providerId || (await this.providers())[0]?.id
        if (!target) return []
        const provider = await this.provider(target)
        return typeof provider.songDetail === "function" ? provider.songDetail(ids) : []
    }

    /** 用于手动匹配歌词等场景：优先使用 Provider 搜索能力获取候选曲目。 */
    async searchLyric(
        providerId: string | undefined,
        keywords: string,
        limit = 10,
    ): Promise<Track[]> {
        const target = providerId || (await this.providers())[0]?.id
        if (!target) return []
        const provider = await this.provider(target)
        const result = await provider.search(keywords, { limit, offset: 0 })
        return result.tracks
    }

    async search(
        providerId: string | undefined,
        keywords: string,
        options: ProviderSearchOptions = {},
    ): Promise<ProviderSearchResult> {
        const target = providerId || (await this.providers())[0]?.id
        if (!target) throw new Error("暂无可用音乐 Provider，请先在设置中启用插件")
        const provider = await this.provider(target)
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
        const direct = this.registry.get(providerId)
        if (direct) return direct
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
