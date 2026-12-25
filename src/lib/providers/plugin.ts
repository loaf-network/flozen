import { callPlugin, type PluginInfo } from "@/lib/plugins"
import type {
    MusicProvider,
    ProviderArtist,
    ProviderLyricResult,
    ProviderSearchOptions,
    ProviderSearchResult,
    ProviderSongUrlOptions,
    ProviderSongUrlResult,
    Track,
    TrackSource,
} from "./types"

function asRecord(value: unknown): Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {}
}

function asId(value: unknown): string | number | undefined {
    return typeof value === "string" || typeof value === "number" ? value : undefined
}

function normalizeArtists(value: unknown): ProviderArtist[] {
    if (!Array.isArray(value)) return []
    const artists: ProviderArtist[] = []
    for (const item of value) {
        const record = asRecord(item)
        if (typeof record.name !== "string") continue
        artists.push({ id: asId(record.id), name: record.name })
    }
    return artists
}

function normalizeSources(value: unknown): TrackSource[] | undefined {
    if (!Array.isArray(value)) return undefined
    const sources: TrackSource[] = []
    for (const item of value) {
        const record = asRecord(item)
        const providerId = typeof record.providerId === "string" ? record.providerId.trim() : ""
        const trackId = asId(record.trackId ?? record.id)
        if (!providerId || trackId === undefined) continue
        sources.push({
            providerId,
            trackId,
            priority: typeof record.priority === "number" ? record.priority : undefined,
            confidence: typeof record.confidence === "number" ? record.confidence : undefined,
        })
    }
    return sources.length ? sources : undefined
}

function normalizeTrack(value: unknown, providerId: string): Track | null {
    const record = asRecord(value)
    const id = asId(record.id)
    const name = typeof record.name === "string" ? record.name : ""
    if (id === undefined || !name) return null
    const albumRecord = asRecord(record.album ?? record.al)
    const albumName = typeof albumRecord.name === "string" ? albumRecord.name : ""
    const coverUrl = albumRecord.coverUrl ?? albumRecord.picUrl
    return {
        id,
        providerId,
        name,
        artists: normalizeArtists(record.artists ?? record.ar),
        album: albumName
            ? {
                  id: asId(albumRecord.id),
                  name: albumName,
                  coverUrl: typeof coverUrl === "string" ? coverUrl : undefined,
              }
            : undefined,
        duration:
            typeof record.duration === "number"
                ? record.duration
                : typeof record.dt === "number"
                  ? record.dt
                  : undefined,
        canonicalId: typeof record.canonicalId === "string" ? record.canonicalId : undefined,
        sources: normalizeSources(record.sources),
        raw: value,
    }
}

/** 用户 Node 插件 Provider 的适配器；动作参数和返回值见 prompts/PLUGIN_API.md。 */
export class PluginProvider implements MusicProvider {
    readonly id: string
    readonly name: string
    readonly version: string
    readonly capabilities: ReadonlyArray<string>

    constructor(info: PluginInfo) {
        this.id = info.id
        this.name = info.name
        this.version = info.version
        this.capabilities = info.capabilities
    }

    async search(
        keywords: string,
        options: ProviderSearchOptions = {},
    ): Promise<ProviderSearchResult> {
        const result = await callPlugin<unknown>(this.id, "search", {
            keywords,
            limit: options.limit,
            offset: options.offset,
        })
        const record = asRecord(result)
        const source = Array.isArray(result)
            ? result
            : Array.isArray(record.tracks)
              ? record.tracks
              : Array.isArray(record.songs)
                ? record.songs
                : []
        const tracks = source
            .map((item) => normalizeTrack(item, this.id))
            .filter((track): track is Track => track !== null)
        return {
            tracks,
            total: typeof record.total === "number" ? record.total : tracks.length,
        }
    }

    async songUrl(
        track: Track,
        options: ProviderSongUrlOptions = {},
    ): Promise<ProviderSongUrlResult> {
        const result = await callPlugin<unknown>(this.id, "song_url", {
            id: String(track.id),
            quality: options.quality,
            cookie: options.cookie ?? undefined,
        })
        const record = asRecord(result)
        const data = Array.isArray(record.data) ? asRecord(record.data[0]) : record
        return {
            url: typeof data.url === "string" ? data.url : null,
            br: typeof data.br === "number" ? data.br : undefined,
            fee: typeof data.fee === "number" ? data.fee : undefined,
        }
    }

    async lyric(track: Track): Promise<ProviderLyricResult> {
        const result = await callPlugin<unknown>(this.id, "lyric", { id: String(track.id) })
        const record = asRecord(result)
        const lrcRecord = asRecord(record.lrc)
        const lrc =
            typeof record.lrc === "string"
                ? record.lrc
                : typeof lrcRecord.lyric === "string"
                  ? lrcRecord.lyric
                  : typeof record.lyric === "string"
                    ? record.lyric
                    : ""
        const tlyricRecord = asRecord(record.tlyric)
        const tlyric =
            typeof record.tlyric === "string"
                ? record.tlyric
                : typeof tlyricRecord.lyric === "string"
                  ? tlyricRecord.lyric
                  : undefined
        return { lrc, tlyric }
    }
}
