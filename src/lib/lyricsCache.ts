import { isTauri } from "@tauri-apps/api/core"
import { load } from "@tauri-apps/plugin-store"
import type { LyricLine } from "./lyrics"

const MAX_ENTRIES = 200
const CACHE_FILE = "flozen-lyrics-cache.json"
const STORAGE_KEY = "flozen-lyrics-cache"
const PERSIST_DELAY = 1200

interface CachedLyricEntry {
    lines: LyricLine[]
    updatedAt: number
}

const cache = new Map<string, CachedLyricEntry>()
let store: ReturnType<typeof load> | undefined
let loaded = false
let loading: Promise<void> | null = null
let saveTimer: ReturnType<typeof setTimeout> | null = null

function getStore() {
    return (store ??= load(CACHE_FILE, { autoSave: false }).catch((error) => {
        store = undefined
        throw error
    }))
}

function hydrate(entries: Record<string, CachedLyricEntry>) {
    for (const [key, entry] of Object.entries(entries)) {
        if (!key || !entry || !Array.isArray(entry.lines) || entry.lines.length === 0) continue
        cache.set(key, {
            lines: entry.lines,
            updatedAt: typeof entry.updatedAt === "number" ? entry.updatedAt : Date.now(),
        })
    }
    pruneCache()
}

function pruneCache() {
    if (cache.size <= MAX_ENTRIES) return
    const sorted = [...cache.entries()].sort((a, b) => a[1].updatedAt - b[1].updatedAt)
    const removeCount = cache.size - MAX_ENTRIES
    for (let i = 0; i < removeCount; i++) cache.delete(sorted[i][0])
}

async function persistNow() {
    saveTimer = null
    const payload: Record<string, CachedLyricEntry> = {}
    for (const [key, entry] of cache) payload[key] = entry
    if (!isTauri()) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
        } catch {
            /* 存储空间不足时忽略 */
        }
        return
    }
    try {
        const s = await getStore()
        await s.set("entries", payload)
        await s.save()
    } catch {
        /* 磁盘缓存失败不影响播放 */
    }
}

function schedulePersist() {
    if (saveTimer !== null) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => void persistNow(), PERSIST_DELAY)
}

/** 加载磁盘歌词缓存（启动或首次播放前调用一次即可）。 */
export function initLyricsCache(): Promise<void> {
    if (loaded) return Promise.resolve()
    if (loading) return loading
    loading = (async () => {
        try {
            if (isTauri()) {
                const s = await getStore()
                const raw = (await s.get("entries")) as Record<string, CachedLyricEntry> | undefined
                if (raw && typeof raw === "object") hydrate(raw)
            } else {
                const raw = localStorage.getItem(STORAGE_KEY)
                if (raw) hydrate(JSON.parse(raw) as Record<string, CachedLyricEntry>)
            }
        } catch {
            /* 读取失败时退化为内存缓存 */
        } finally {
            loaded = true
            loading = null
        }
    })()
    return loading
}

/** 读取已缓存歌词（最近最少使用的条目会被优先淘汰）。 */
export function getCachedLyrics(key: string): LyricLine[] | null {
    const entry = cache.get(key)
    if (!entry) return null
    cache.delete(key)
    entry.updatedAt = Date.now()
    cache.set(key, entry)
    return entry.lines
}

export function setCachedLyrics(key: string, lyrics: LyricLine[]) {
    if (!key || lyrics.length === 0) return
    cache.delete(key)
    cache.set(key, { lines: lyrics, updatedAt: Date.now() })
    pruneCache()
    schedulePersist()
}

export function deleteCachedLyrics(key: string) {
    if (!key || !cache.delete(key)) return
    schedulePersist()
}

export function clearLyricsCache() {
    cache.clear()
    schedulePersist()
}

// 确保缓存目录在模块初始化时开始载入
void initLyricsCache()
