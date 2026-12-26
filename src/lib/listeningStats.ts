import { reactive, watch } from "vue"
import { isTauri } from "@tauri-apps/api/core"
import { load } from "@tauri-apps/plugin-store"
import { player } from "./player"
import { loadConfig } from "./store"

export interface ListeningDaySummary {
    key: string
    label: string
    seconds: number
}

/** 听歌时长按本地日期累计（秒）。数据只保存在本机。 */
export const listeningStats = reactive({
    ready: false,
    daily: {} as Record<string, number>,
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

function getStatsStore() {
    return (storePromise ??= load("flozen-listening-stats.json", { autoSave: 0 }))
}

export function listeningDayKey(date = new Date()): string {
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, "0")
    const day = String(date.getDate()).padStart(2, "0")
    return `${year}-${month}-${day}`
}

export function getTodayListeningSeconds(): number {
    return Math.floor(listeningStats.daily[listeningDayKey()] ?? 0)
}

export function getWeekListeningSeconds(): number {
    const now = new Date()
    const monday = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() - ((now.getDay() + 6) % 7),
    )
    const startKey = listeningDayKey(monday)
    let total = 0
    for (const [key, seconds] of Object.entries(listeningStats.daily)) {
        if (key >= startKey) total += seconds
    }
    return Math.floor(total)
}

export function getMonthListeningSeconds(): number {
    const now = new Date()
    const startKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`
    let total = 0
    for (const [key, seconds] of Object.entries(listeningStats.daily)) {
        if (key >= startKey) total += seconds
    }
    return Math.floor(total)
}

export function getTotalListeningSeconds(): number {
    let total = 0
    for (const seconds of Object.values(listeningStats.daily)) total += seconds
    return Math.floor(total)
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
        result.push({ key, label, seconds: Math.floor(listeningStats.daily[key] ?? 0) })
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
            const stored = await store.get<Record<string, number>>("daily")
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
        await store.set("daily", data)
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
    dirty = true
    await flushListeningStats()
}

export async function initListeningStats(): Promise<void> {
    if (started) return
    started = true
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
    stopPlayingWatch?.()
    stopPlayingWatch = null
    void flushListeningStats()
    started = false
}
