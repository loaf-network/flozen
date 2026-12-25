import type { LyricLine } from "./lyrics"

const MAX_ENTRIES = 120
const cache = new Map<string, LyricLine[]>()

/** 读取已缓存歌词（最近最少使用的条目会被优先淘汰）。 */
export function getCachedLyrics(key: string): LyricLine[] | null {
    const lyrics = cache.get(key)
    if (!lyrics) return null
    cache.delete(key)
    cache.set(key, lyrics)
    return lyrics
}

export function setCachedLyrics(key: string, lyrics: LyricLine[]) {
    if (!key || lyrics.length === 0) return
    cache.delete(key)
    cache.set(key, lyrics)
    while (cache.size > MAX_ENTRIES) {
        const oldest = cache.keys().next().value
        if (oldest === undefined) break
        cache.delete(oldest)
    }
}

export function clearLyricsCache() {
    cache.clear()
}
