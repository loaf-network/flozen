import type { SearchSong } from "./api"
import { parseLyrics, type LyricLine } from "./lyrics"
import { deleteCachedLyrics, setCachedLyrics } from "./lyricsCache"
import { NETEASE_PROVIDER_ID, musicService, type Track } from "./providers"
import { loadConfig, saveConfig } from "./store"

export interface PlayerLyricsHost {
    getCurrentSong: () => SearchSong | null
    setOffset: (offset: number) => void
    setLyrics: (lyrics: LyricLine[]) => void
    syncLyricIndex: (force?: boolean) => void
    songTrack: (song: SearchSong) => Track
    songKey: (song: SearchSong) => string
}

const LYRIC_OFFSET_LIMIT = 15

export function createPlayerLyrics(host: PlayerLyricsHost) {
    let lyricOffsets: Record<string, number> | null = null
    let lyricOffsetsLoading: Promise<Record<string, number>> | null = null
    // 手动匹配歌词时记录来源，用于判断当前歌曲是否使用自定义歌词。
    let lyricSourceKey = ""

    function parseProviderLyrics(
        res: {
            lrc?: string
            tlyric?: string
            yrc?: string
            ytlyric?: string
        } | null,
    ): LyricLine[] {
        if (!res) return []
        return parseLyrics(res.lrc ?? "", res.tlyric, res.yrc, res.ytlyric)
    }

    async function ensureLyricOffsets(): Promise<Record<string, number>> {
        if (lyricOffsets) return lyricOffsets
        if (lyricOffsetsLoading) return lyricOffsetsLoading
        const loading = (async () => {
            try {
                const config = await loadConfig()
                const raw = config.lyricOffsets
                const next: Record<string, number> = {}
                if (raw && typeof raw === "object" && !Array.isArray(raw)) {
                    for (const [key, value] of Object.entries(raw)) {
                        if (typeof value === "number" && Number.isFinite(value)) next[key] = value
                    }
                }
                lyricOffsets = next
            } catch {
                lyricOffsets = {}
            }
            return lyricOffsets ?? {}
        })().finally(() => {
            lyricOffsetsLoading = null
        })
        lyricOffsetsLoading = loading
        return loading
    }

    async function loadLyricOffsetFor(song: SearchSong) {
        const key = host.songKey(song)
        const offsets = await ensureLyricOffsets()
        const current = host.getCurrentSong()
        if (current && host.songKey(current) === key) {
            const value = offsets[key]
            host.setOffset(typeof value === "number" ? value : 0)
            host.syncLyricIndex(true)
        }
    }

    /** 调整当前歌曲的歌词时间偏移：正数延后、负数提前，范围 ±15 秒。 */
    async function setLyricOffset(offset: number) {
        const song = host.getCurrentSong()
        if (!song || !Number.isFinite(offset)) return
        const rounded =
            Math.round(Math.min(LYRIC_OFFSET_LIMIT, Math.max(-LYRIC_OFFSET_LIMIT, offset)) * 10) /
            10
        host.setOffset(rounded)
        host.syncLyricIndex(true)
        const key = host.songKey(song)
        await ensureLyricOffsets()
        const next = { ...(lyricOffsets ?? {}) }
        if (Math.abs(rounded) < 0.05) delete next[key]
        else next[key] = rounded
        lyricOffsets = next
        try {
            await saveConfig("lyricOffsets", next)
        } catch {
            // 保存失败时仍保留本次会话内的校准值
        }
    }

    /** 为当前歌曲重新搜歌词候选（复用当前默认 Provider 的搜索能力）。 */
    async function searchLyricCandidates(keywords: string, limit = 8): Promise<Track[]> {
        const keyword = keywords.trim()
        if (!keyword) return []
        const providers = await musicService.providers()
        if (!providers.length) return []
        let preferred = ""
        try {
            preferred = (await loadConfig()).defaultProviderId
        } catch {
            preferred = ""
        }
        const providerId = providers.some((provider) => provider.id === preferred)
            ? preferred
            : (providers.find((provider) => provider.id === NETEASE_PROVIDER_ID)?.id ??
              providers[0].id)
        return musicService.searchLyric(providerId, keyword, limit)
    }

    /** 使用候选曲目的歌词替换当前歌曲歌词，并写入本地缓存。 */
    async function useLyricsCandidate(candidate: Track): Promise<boolean> {
        const song = host.getCurrentSong()
        if (!song) return false
        const key = host.songKey(song)
        const res = await musicService.lyric(candidate)
        const lyrics = parseProviderLyrics(res)
        if (!lyrics.length) return false
        lyricSourceKey = key
        setCachedLyrics(key, lyrics)
        const current = host.getCurrentSong()
        if (current && host.songKey(current) === key) {
            host.setLyrics(lyrics)
            host.syncLyricIndex(true)
        }
        return true
    }

    /** 放弃手动匹配，重新从歌曲自身 Provider 拉取歌词。 */
    async function restoreDefaultLyrics(): Promise<void> {
        const song = host.getCurrentSong()
        if (!song) return
        const key = host.songKey(song)
        lyricSourceKey = ""
        deleteCachedLyrics(key)
        const res = await musicService.lyric(host.songTrack(song)).catch(() => null)
        const current = host.getCurrentSong()
        if (current && host.songKey(current) === key) {
            const lyrics = parseProviderLyrics(res)
            if (lyrics.length) setCachedLyrics(key, lyrics)
            host.setLyrics(lyrics)
            host.syncLyricIndex(true)
        }
    }

    function hasCustomLyrics(): boolean {
        const current = host.getCurrentSong()
        return Boolean(current && lyricSourceKey === host.songKey(current))
    }

    return {
        parseProviderLyrics,
        loadLyricOffsetFor,
        setLyricOffset,
        searchLyricCandidates,
        useLyricsCandidate,
        restoreDefaultLyrics,
        hasCustomLyrics,
    }
}
