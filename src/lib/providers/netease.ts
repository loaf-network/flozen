import { ncmLyric, ncmSearch, ncmSongUrl, type SearchSong } from "@/lib/api"
import type {
    MusicProvider,
    ProviderLyricResult,
    ProviderSearchOptions,
    ProviderSearchResult,
    ProviderSongUrlOptions,
    ProviderSongUrlResult,
    Track,
} from "./types"

export const NETEASE_PROVIDER_ID = "netease"

export function neteaseTrack(song: SearchSong): Track {
    return {
        id: song.id,
        providerId: NETEASE_PROVIDER_ID,
        name: song.name,
        artists: song.ar.map((artist) => ({ id: artist.id, name: artist.name })),
        album: { id: song.al.id, name: song.al.name, coverUrl: song.al.picUrl },
        duration: song.dt,
        raw: song,
    }
}

function numericId(track: Track): number {
    const id = Number(track.id)
    if (!Number.isFinite(id)) throw new Error(`网易云歌曲 ID 无效：${String(track.id)}`)
    return id
}

/** 内置网易云 Provider：复用现有 ncm.ts API，保持桌面管道行为不变。 */
export class NeteaseProvider implements MusicProvider {
    readonly id = NETEASE_PROVIDER_ID
    readonly name = "网易云音乐"
    readonly version = "4.42.1"
    readonly builtin = true
    readonly capabilities = ["search", "song_url", "lyric"]

    async search(
        keywords: string,
        options: ProviderSearchOptions = {},
    ): Promise<ProviderSearchResult> {
        const result = await ncmSearch(keywords, options.limit ?? 60, options.offset ?? 0)
        return {
            tracks: result.result.songs.map(neteaseTrack),
            total: result.result.songCount,
        }
    }

    async songUrl(
        track: Track,
        options: ProviderSongUrlOptions = {},
    ): Promise<ProviderSongUrlResult> {
        const result = await ncmSongUrl(
            numericId(track),
            options.quality ?? "exhigh",
            options.cookie,
        )
        const data = result.data?.[0]
        return {
            url: data?.url ?? null,
            br: data?.br,
            fee: data?.fee,
        }
    }

    async lyric(track: Track): Promise<ProviderLyricResult> {
        const result = await ncmLyric(numericId(track))
        return {
            lrc: result.lrc?.lyric ?? "",
            tlyric: result.tlyric?.lyric,
        }
    }
}
