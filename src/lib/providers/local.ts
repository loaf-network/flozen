import { LOCAL_PROVIDER_ID } from "@/lib/localLibrary"
import {
    getLocalTrack,
    getLocalTrackLyrics,
    loadLocalMusic,
    localTrackAlbum,
    localTrackArtists,
    localTrackAudioUrl,
    localTrackTitle,
    localTrackToTrack,
    localTracks,
} from "@/lib/localMusic"
import type {
    MusicProvider,
    ProviderLyricResult,
    ProviderSearchOptions,
    ProviderSearchResult,
    ProviderSongUrlResult,
    Track,
} from "./types"

/** 内置本地音乐 Provider：读取磁盘音频并返回自定义协议地址与本地歌词。 */
export class LocalProvider implements MusicProvider {
    readonly id = LOCAL_PROVIDER_ID
    readonly name = "本地音乐"
    readonly version = "1.0.0"
    readonly capabilities = ["search", "song_url", "lyric", "song_detail", "suggest"]

    async search(
        keywords: string,
        options: ProviderSearchOptions = {},
    ): Promise<ProviderSearchResult> {
        await loadLocalMusic()
        const keyword = keywords.trim().toLowerCase()
        const matched = keyword
            ? localTracks.filter((track) => {
                  const haystack = [
                      localTrackTitle(track),
                      ...localTrackArtists(track),
                      localTrackAlbum(track),
                      track.fileName,
                      track.albumArtist ?? "",
                  ]
                      .join(" ")
                      .toLowerCase()
                  return haystack.includes(keyword)
              })
            : [...localTracks]
        const offset = Math.max(0, options.offset ?? 0)
        const limit = Math.max(1, options.limit ?? 50)
        return {
            tracks: matched.slice(offset, offset + limit).map(localTrackToTrack),
            total: matched.length,
        }
    }

    async songUrl(track: Track): Promise<ProviderSongUrlResult> {
        await loadLocalMusic()
        const record = getLocalTrack(String(track.id))
        if (!record) return { url: null }
        return { url: localTrackAudioUrl(record) || null }
    }

    async lyric(track: Track): Promise<ProviderLyricResult> {
        await loadLocalMusic()
        const record = getLocalTrack(String(track.id))
        if (!record) return { lrc: "" }
        return { lrc: await getLocalTrackLyrics(record) }
    }

    async songDetail(ids: Array<string | number>): Promise<Track[]> {
        await loadLocalMusic()
        const tracks: Track[] = []
        for (const id of ids) {
            const record = getLocalTrack(String(id))
            if (record) tracks.push(localTrackToTrack(record))
        }
        return tracks
    }

    async suggest(keywords: string): Promise<Track[]> {
        const result = await this.search(keywords, { limit: 6, offset: 0 })
        return result.tracks
    }
}
