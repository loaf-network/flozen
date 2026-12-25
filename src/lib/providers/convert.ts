import type { SearchSong } from "@/lib/api"
import type { Track } from "./types"

/**
 * 把任意 Provider 的轨道 ID 映射成稳定的数字，兼容只接受数字 ID 的播放器/队列。
 */
export function trackNumericId(track: Pick<Track, "id" | "providerId">): number {
    const numeric = typeof track.id === "number" ? track.id : Number(track.id)
    if (Number.isFinite(numeric)) return numeric
    let hash = 2166136261
    const source = `${track.providerId}:${String(track.id)}`
    for (let i = 0; i < source.length; i += 1) {
        hash = Math.imul(hash ^ source.charCodeAt(i), 16777619)
    }
    return hash >>> 0 || 1
}

/** 将插件 Provider 返回的统一 Track 转换为 UI 使用的 SearchSong。 */
export function trackToSearchSong(track: Track): SearchSong {
    return {
        id: trackNumericId(track),
        providerId: track.providerId,
        providerTrackId: track.id,
        name: track.name,
        ar: track.artists.map((artist) => ({
            id: typeof artist.id === "number" ? artist.id : 0,
            name: artist.name,
        })),
        al: {
            id: typeof track.album?.id === "number" ? track.album.id : 0,
            name: track.album?.name ?? "",
            picUrl: track.album?.coverUrl ?? "",
        },
        dt: track.duration ?? 0,
        canonicalId: track.canonicalId,
        sources: track.sources ? track.sources.map((source) => ({ ...source })) : undefined,
    }
}
