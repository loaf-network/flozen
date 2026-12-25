import type { SearchSong } from "@/lib/api"
import { NETEASE_PROVIDER_ID } from "./netease"
import type { CanonicalTrack, Track, TrackSource } from "./types"

/** 同时兼容 Track 与 SearchSong 的最小曲目引用结构。 */
export interface TrackKeyLike {
    id: string | number
    providerId?: string
    providerTrackId?: string | number
}

export type TrackWithSources = TrackKeyLike & {
    sources?: readonly TrackSource[]
}

export function normalizeProviderId(providerId?: string | null): string {
    const value = providerId?.trim()
    return value || NETEASE_PROVIDER_ID
}

/** 单平台来源的稳定键：`providerId:trackId`。 */
export function trackSourceKey(source: Pick<TrackSource, "providerId" | "trackId">): string {
    return `${normalizeProviderId(source.providerId)}:${String(source.trackId)}`
}

/** 任意曲目的稳定键（Track 或 SearchSong 通用），供播放器、队列、历史与歌词缓存使用。 */
export function trackKey(track: TrackKeyLike): string {
    return trackSourceKey({
        providerId: normalizeProviderId(track.providerId),
        trackId: track.providerTrackId ?? track.id,
    })
}

/** 把 Track 或 SearchSong 转换为统一的来源引用。 */
export function toTrackSource(track: TrackKeyLike): TrackSource {
    return {
        providerId: normalizeProviderId(track.providerId),
        trackId: track.providerTrackId ?? track.id,
    }
}

/** 去重来源列表（同一 `providerId:trackId` 只保留一项，并保留更完整的优先级/置信度）。 */
export function dedupeTrackSources(sources: readonly TrackSource[]): TrackSource[] {
    const byKey = new Map<string, TrackSource>()
    for (const source of sources) {
        const key = trackSourceKey(source)
        const prev = byKey.get(key)
        if (!prev) {
            byKey.set(key, { ...source })
            continue
        }
        const priority =
            source.priority !== undefined &&
            (prev.priority === undefined || source.priority > prev.priority)
                ? source.priority
                : prev.priority
        const confidence =
            source.confidence !== undefined &&
            (prev.confidence === undefined || source.confidence > prev.confidence)
                ? source.confidence
                : prev.confidence
        byKey.set(key, { ...prev, priority, confidence })
    }
    return [...byKey.values()]
}

/** 汇总当前曲目与预留的多平台来源。 */
export function collectTrackSources(track: TrackWithSources): TrackSource[] {
    return dedupeTrackSources([toTrackSource(track), ...(track.sources ?? [])])
}

/** 在来源列表中查找指定 Provider（可选指定曲目 ID）的来源引用。 */
export function findTrackSource(
    sources: readonly TrackSource[] | undefined,
    providerId: string,
    trackId?: string | number,
): TrackSource | undefined {
    const targetProvider = normalizeProviderId(providerId)
    const targetTrackId = trackId === undefined ? undefined : String(trackId)
    for (const source of sources ?? []) {
        if (normalizeProviderId(source.providerId) !== targetProvider) continue
        if (targetTrackId !== undefined && String(source.trackId) !== targetTrackId) continue
        return source
    }
    return undefined
}

/**
 * 查找曲目在指定 Provider 下的曲目 ID。
 * 后续多平台同曲匹配完成后，跨平台写入歌单 / 收藏等 Provider 专属操作可先经此映射。
 */
export function trackIdForProvider(
    track: TrackWithSources,
    providerId: string,
): string | number | undefined {
    const target = normalizeProviderId(providerId)
    const own = toTrackSource(track)
    if (own.providerId === target) return own.trackId
    return findTrackSource(track.sources, target)?.trackId
}

/** 按已启用 Provider 与偏好挑选来源（预留：多平台同曲播放与失败兜底调度）。 */
export function selectTrackSource(
    track: TrackWithSources,
    availableProviderIds: readonly string[],
    preferredProviderId?: string,
): TrackSource | undefined {
    const available = new Set(availableProviderIds.map(normalizeProviderId))
    const sources = collectTrackSources(track).filter((source) =>
        available.has(normalizeProviderId(source.providerId)),
    )
    if (sources.length === 0) return undefined
    const preferred = preferredProviderId ? normalizeProviderId(preferredProviderId) : ""
    if (preferred) {
        const hit = sources.find((source) => normalizeProviderId(source.providerId) === preferred)
        if (hit) return hit
    }
    return [...sources].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0))[0]
}

/** 匹配文本规范化：统一全半角/大小写，移除括号补充与常见标点。 */
export function normalizeMatchText(value: string): string {
    return value
        .normalize("NFKC")
        .toLowerCase()
        .replace(/[（(【[].*?[）)】\]]/g, " ")
        .replace(/[\s\-_·•.,，。!！?？'"“”‘’《》〈〉「」『』/\\|]+/g, " ")
        .trim()
}

/** 由标题与歌手生成跨平台同曲聚合键（预留：匹配候选分组与本地关联缓存）。 */
export function canonicalTrackKey(input: { title: string; artists: readonly string[] }): string {
    const title = normalizeMatchText(input.title)
    const artists = input.artists.map(normalizeMatchText).filter(Boolean).sort().join("/")
    return artists ? `${title}::${artists}` : title
}

/** 生成跨平台逻辑歌曲骨架（预留：后续匹配服务把多个平台结果聚合为 CanonicalTrack）。 */
export function toCanonicalTrack(track: Track | SearchSong): CanonicalTrack {
    const isSearchSong = "ar" in track
    const title = track.name
    const artists = isSearchSong
        ? track.ar.map((artist) => artist.name)
        : track.artists.map((artist) => artist.name)
    return {
        key: track.canonicalId?.trim() || canonicalTrackKey({ title, artists }),
        title,
        artists,
        album: isSearchSong ? track.al.name : track.album?.name,
        durationMs: isSearchSong ? track.dt : track.duration,
        coverUrl: isSearchSong ? track.al.picUrl : track.album?.coverUrl,
        sources: collectTrackSources(track),
    }
}
