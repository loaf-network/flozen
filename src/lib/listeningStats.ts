import { reactive } from "vue"
import { isTauri } from "@tauri-apps/api/core"
import { load } from "@tauri-apps/plugin-store"
import { onPlayerEvent } from "./plugins/events"
import { loadConfig } from "./store"

export interface ListeningDaySummary {
    key: string
    label: string
    count: number
}

/** 完整播放歌曲的次数按本地日期累计。数据只保存在本机。 */
export const listeningStats = reactive({
    ready: false,
    dailyCompleted: {} as Record<string, number>,
})

/** 设置页与侧栏共用的小开关，避免各处重复读配置。 */
export const listeningStatsSettings = reactive({
    enabled: true,
    sidebar: true,
})

let started = false
let stopPlayerEvents: (() => void) | null = null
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

function sumCounts(source: Record<string, number>, startKey?: string): number {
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

export function getTodayCompletedCount(): number {
    return Math.floor(listeningStats.dailyCompleted[listeningDayKey()] ?? 0)
}

export function getWeekCompletedCount(): number {
    return sumCounts(listeningStats.dailyCompleted, weekStartKey())
}

export function getMonthCompletedCount(): number {
    return sumCounts(listeningStats.dailyCompleted, monthStartKey())
}

export function getTotalCompletedCount(): number {
    return sumCounts(listeningStats.dailyCompleted)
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
        result.push({ key, label, count: Math.floor(listeningStats.dailyCompleted[key] ?? 0) })
    }
    return result
}

function addCompletedPlay() {
    const key = listeningDayKey()
    listeningStats.dailyCompleted[key] = Math.floor(listeningStats.dailyCompleted[key] ?? 0) + 1
    dirty = true
    void flushListeningStats()
}

async function loadStoredStats() {
    if (isTauri()) {
        try {
            const store = await getStatsStore()
            const stored = await store.get<Record<string, number>>("dailyCompleted")
            if (stored && typeof stored === "object") {
                for (const [key, value] of Object.entries(stored)) {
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
            Object.entries(listeningStats.dailyCompleted).map(([key, count]) => [
                key,
                Math.floor(count),
            ]),
        )
        await store.set("dailyCompleted", data)
        await store.save()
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
}

export function disposeListeningStats() {
    stopPlayerEvents?.()
    stopPlayerEvents = null
    void flushListeningStats()
    started = false
}
