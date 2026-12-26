import { reactive, watch } from "vue"
import { isTauri } from "@tauri-apps/api/core"
import { load } from "@tauri-apps/plugin-store"
import { player } from "./player"
import { onPlayerEvent, type PlayerEvent } from "./plugins/events"
import { trackKey } from "./providers/identity"
import { loadConfig } from "./store"

export interface ListeningDaySummary {
    key: string
    label: string
    seconds: number
    plays: number
}

export interface TrackPlayStat {
    key: string
    name: string
    artists: string
    cover: string
    providerId?: string
    count: number
    lastPlayedAt: number
}

/** 听歌时长（秒）与播放曲目次数按本地日期累计。数据只保存在本机。 */
export const listeningStats = reactive({
    ready: false,
    daily: {} as Record<string, number>,
    dailyPlays: {} as Record<string, number>,
    trackPlays: {} as Record<string, TrackPlayStat>,
})

/** 设置页与侧栏共用的小开关，避免各处重复读配置。 */
export const listeningStatsSettings = reactive({
    enabled: true,
    sidebar: true,
})

let started = false
let timer: ReturnType<typeof setInterval> | null = null
let stopPlayingWatch: (() => void) | null = null
let lastTick = 0
let lastSaved = 0
let dirty = false
let flushing = false
let storePromise: ReturnType<typeof load> | undefined
let stopPlayerEvents: (() => void) | null = null
let pendingTrack: PlayerEvent["song"] = null

function getStatsStore() {
    return (storePromise ??= load("flozen-listening-stats.json", { autoSave: 0 }))
}

export function listeningDayKey(date = new Date()): string {
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, "0")
    const day = String(date.getDate()).padStart(2, "0")
    return `${year}-${month}-${day}`
}

function sumListeningValues(source: Record<string, number>, startKey?: string): number {
    let total = 0
    for (const [key, value] of Object.entries(source)) {
        if (!startKey || key >= startKey) total += value
    }
    return Math.floor(total)
}

function weekStartKey(): string {
    const now = new Date()
    const monday = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() - ((now.getDay() + 6) % 7),
    )
    return listeningDayKey(monday)
}

function monthStartKey(): string {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`
}

export function getTodayListeningSeconds(): number {
    return Math.floor(listeningStats.daily[listeningDayKey()] ?? 0)
}

export function getWeekListeningSeconds(): number {
    return sumListeningValues(listeningStats.daily, weekStartKey())
}

export function getMonthListeningSeconds(): number {
    return sumListeningValues(listeningStats.daily, monthStartKey())
}

export function getTotalListeningSeconds(): number {
    return sumListeningValues(listeningStats.daily)
}

export function getTodayPlayCount(): number {
    return Math.floor(listeningStats.dailyPlays[listeningDayKey()] ?? 0)
}

export function getWeekPlayCount(): number {
    return sumListeningValues(listeningStats.dailyPlays, weekStartKey())
}

export function getMonthPlayCount(): number {
    return sumListeningValues(listeningStats.dailyPlays, monthStartKey())
}

export function getTotalPlayCount(): number {
    return sumListeningValues(listeningStats.dailyPlays)
}

export function getTrackPlayStats(limit = 20): TrackPlayStat[] {
    return Object.values(listeningStats.trackPlays)
        .filter((item) => item.count > 0)
        .sort((a, b) => b.count - a.count || b.lastPlayedAt - a.lastPlayedAt)
        .slice(0, limit)
}

export function getRecentListeningDays(count = 7): ListeningDaySummary[] {
    const now = new Date()
    const result: ListeningDaySummary[] = []
    for (let offset = count - 1; offset >= 0; offset--) {
        const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset)
        const key = listeningDayKey(date)
        const label =
            offset === 0
                ? "今天"
                : offset === 1
                  ? "昨天"
                  : `${date.getMonth() + 1}/${date.getDate()}`
        result.push({
            key,
            label,
            seconds: Math.floor(listeningStats.daily[key] ?? 0),
            plays: Math.floor(listeningStats.dailyPlays[key] ?? 0),
        })
    }
    return result
}

export function formatListeningDuration(seconds: number): string {
    const total = Math.max(0, Math.floor(seconds))
    if (total < 60) return `${total} 秒`
    const minutes = Math.floor(total / 60)
    if (minutes < 60) return `${minutes} 分钟`
    const hours = Math.floor(minutes / 60)
    const rest = minutes % 60
    return rest ? `${hours} 小时 ${rest} 分钟` : `${hours} 小时`
}

function addListeningSeconds(seconds: number) {
    if (!(seconds > 0)) return
    const key = listeningDayKey()
    listeningStats.daily[key] = Math.round(((listeningStats.daily[key] ?? 0) + seconds) * 10) / 10
    dirty = true
}

function addTrackPlay(song: PlayerEvent["song"]) {
    if (!song) return
    const key = listeningDayKey()
    listeningStats.dailyPlays[key] = Math.floor(listeningStats.dailyPlays[key] ?? 0) + 1
    const track = trackKey(song)
    const previous = listeningStats.trackPlays[track]
    listeningStats.trackPlays[track] = {
        key: track,
        name: song.name,
        artists: (song.ar ?? []).map((artist) => artist.name).join(" / "),
        cover: song.al?.picUrl ?? "",
        providerId: song.providerId,
        count: (previous?.count ?? 0) + 1,
        lastPlayedAt: Date.now(),
    }
    dirty = true
}

function handlePlayerEvent(event: PlayerEvent) {
    if (event.type === "song-change") {
        pendingTrack = event.song
        return
    }
    if (event.type === "play" && pendingTrack) {
        const song = pendingTrack
        pendingTrack = null
        if (listeningStatsSettings.enabled) addTrackPlay(song)
    }
}

function tick() {
    const now = performance.now()
    const elapsed = Math.min(Math.max(now - lastTick, 0), 2000) / 1000
    lastTick = now
    if (listeningStatsSettings.enabled && player.playing) addListeningSeconds(elapsed)
    if (dirty && Date.now() - lastSaved >= 10000) void flushListeningStats()
}

async function loadStoredStats() {
    if (isTauri()) {
        try {
            const store = await getStatsStore()
            const [stored, storedPlays, storedTracks] = await Promise.all([
                store.get<Record<string, number>>("daily"),
                store.get<Record<string, number>>("plays"),
                store.get<Record<string, TrackPlayStat>>("trackPlays"),
            ])
            if (stored && typeof stored === "object") {
                for (const [key, value] of Object.entries(stored)) {
                    if (
                        /^\d{4}-\d{2}-\d{2}$/.test(key) &&
                        typeof value === "number" &&
                        Number.isFinite(value) &&
                        value > 0
                    ) {
                        listeningStats.daily[key] = Math.round(value * 10) / 10
                    }
                }
            }
            if (storedPlays && typeof storedPlays === "object") {
                for (const [key, value] of Object.entries(storedPlays)) {
                    if (
                        /^\d{4}-\d{2}-\d{2}$/.test(key) &&
                        typeof value === "number" &&
                        Number.isFinite(value) &&
                        value > 0
                    ) {
                        listeningStats.dailyPlays[key] = Math.floor(value)
                    }
                }
            }
            if (storedTracks && typeof storedTracks === "object") {
                for (const [key, value] of Object.entries(storedTracks)) {
                    if (
                        value &&
                        typeof value === "object" &&
                        typeof value.name === "string" &&
                        typeof value.count === "number" &&
                        Number.isFinite(value.count) &&
                        value.count > 0
                    ) {
                        listeningStats.trackPlays[key] = {
                            key,
                            name: value.name,
                            artists: typeof value.artists === "string" ? value.artists : "",
                            cover: typeof value.cover === "string" ? value.cover : "",
                            providerId:
                                typeof value.providerId === "string" ? value.providerId : undefined,
                            count: Math.floor(value.count),
                            lastPlayedAt:
                                typeof value.lastPlayedAt === "number" &&
                                Number.isFinite(value.lastPlayedAt)
                                    ? value.lastPlayedAt
                                    : 0,
                        }
                    }
                }
            }
        } catch {
            // 统计文件不可用不影响播放
        }
    }
    listeningStats.ready = true
}

export async function flushListeningStats(): Promise<void> {
    if (!dirty || flushing || !isTauri()) return
    flushing = true
    dirty = false
    try {
        const store = await getStatsStore()
        const data = Object.fromEntries(
            Object.entries(listeningStats.daily).map(([key, seconds]) => [
                key,
                Math.round(seconds * 10) / 10,
            ]),
        )
        const plays = Object.fromEntries(
            Object.entries(listeningStats.dailyPlays).map(([key, count]) => [
                key,
                Math.floor(count),
            ]),
        )
        const trackPlays = Object.fromEntries(
            Object.entries(listeningStats.trackPlays).map(([key, item]) => [key, item]),
        )
        await store.set("daily", data)
        await store.set("plays", plays)
        await store.set("trackPlays", trackPlays)
        await store.save()
        lastSaved = Date.now()
    } catch {
        dirty = true
    } finally {
        flushing = false
    }
}

export async function refreshListeningStatsSettings(): Promise<void> {
    try {
        const config = await loadConfig()
        listeningStatsSettings.enabled = config.listeningStatsEnabled !== false
        listeningStatsSettings.sidebar = config.listeningStatsSidebar !== false
    } catch {
        // 读取配置失败时保持当前设置
    }
}

export async function clearListeningStats(): Promise<void> {
    listeningStats.daily = {}
    listeningStats.dailyPlays = {}
    listeningStats.trackPlays = {}
    dirty = true
    await flushListeningStats()
}

export async function initListeningStats(): Promise<void> {
    if (started) return
    started = true
    stopPlayerEvents = onPlayerEvent(handlePlayerEvent)
    await refreshListeningStatsSettings()
    await loadStoredStats()
    stopPlayingWatch = watch(
        () => player.playing,
        (playing) => {
            if (!playing) void flushListeningStats()
        },
    )
    lastTick = performance.now()
    timer = setInterval(tick, 1000)
}

export function disposeListeningStats() {
    if (timer) clearInterval(timer)
    timer = null
    stopPlayerEvents?.()
    stopPlayerEvents = null
    pendingTrack = null
    stopPlayingWatch?.()
    stopPlayingWatch = null
    void flushListeningStats()
    started = false
}
