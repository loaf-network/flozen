import { reactive, watch } from "vue"
import { isTauri } from "@tauri-apps/api/core"
import { load } from "@tauri-apps/plugin-store"
import { player } from "./player"
import { onPlayerEvent } from "./plugins/events"
import { loadConfig } from "./store"

export interface ListeningDaySummary {
    key: string
    label: string
    seconds: number
    completed: number
}

/** 听歌时长（秒）与完整听歌次数按本地日期累计。数据只保存在本机。 */
export const listeningStats = reactive({
    ready: false,
    daily: {} as Record<string, number>,
    dailyCompleted: {} as Record<string, number>,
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

function getStatsStore() {
    return (storePromise ??= load("flozen-listening-stats.json", { autoSave: 0 }))
}

export function listeningDayKey(date = new Date()): string {
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, "0")
    const day = String(date.getDate()).padStart(2, "0")
    return `${year}-${month}-${day}`
}

function sumByDay(source: Record<string, number>, startKey?: string): number {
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
    return sumByDay(listeningStats.daily, weekStartKey())
}

export function getMonthListeningSeconds(): number {
    return sumByDay(listeningStats.daily, monthStartKey())
}

export function getTotalListeningSeconds(): number {
    return sumByDay(listeningStats.daily)
}

export function getTodayCompletedCount(): number {
    return Math.floor(listeningStats.dailyCompleted[listeningDayKey()] ?? 0)
}

export function getWeekCompletedCount(): number {
    return sumByDay(listeningStats.dailyCompleted, weekStartKey())
}

export function getMonthCompletedCount(): number {
    return sumByDay(listeningStats.dailyCompleted, monthStartKey())
}

export function getTotalCompletedCount(): number {
    return sumByDay(listeningStats.dailyCompleted)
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
            completed: Math.floor(listeningStats.dailyCompleted[key] ?? 0),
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

function addCompletedPlay() {
    const key = listeningDayKey()
    listeningStats.dailyCompleted[key] = Math.floor(listeningStats.dailyCompleted[key] ?? 0) + 1
    dirty = true
    void flushListeningStats()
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
            const [stored, storedCompleted] = await Promise.all([
                store.get<Record<string, number>>("daily"),
                store.get<Record<string, number>>("dailyCompleted"),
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
            if (storedCompleted && typeof storedCompleted === "object") {
                for (const [key, value] of Object.entries(storedCompleted)) {
                    if (
                        /^\d{4}-\d{2}-\d{2}$/.test(key) &&
                        typeof value === "number" &&
                        Number.isFinite(value) &&
                        value > 0
                    ) {
                        listeningStats.dailyCompleted[key] = Math.floor(value)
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
        const completed = Object.fromEntries(
            Object.entries(listeningStats.dailyCompleted).map(([key, count]) => [
                key,
                Math.floor(count),
            ]),
        )
        await store.set("daily", data)
        await store.set("dailyCompleted", completed)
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
    listeningStats.dailyCompleted = {}
    dirty = true
    await flushListeningStats()
}

export async function initListeningStats(): Promise<void> {
    if (started) return
    started = true
    stopPlayerEvents = onPlayerEvent((event) => {
        if (event.type === "track-complete" && listeningStatsSettings.enabled) addCompletedPlay()
    })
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
    stopPlayingWatch?.()
    stopPlayingWatch = null
    void flushListeningStats()
    started = false
}
