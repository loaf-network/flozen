import { watch } from "vue"
import { invoke, isTauri } from "@tauri-apps/api/core"
import { emit, listen, type UnlistenFn } from "@tauri-apps/api/event"
import { loadConfig, type TaskbarLyricsPosition } from "./store"
import { player } from "./player"

export interface TaskbarLyricsPayload {
    active: boolean
    playing: boolean
    text: string
    translation: string
    themeLight: boolean
}

interface TaskbarLyricsSyncResult {
    supported: boolean
    shown: boolean
    themeLight: boolean
}

const TASKBAR_POSITIONS: TaskbarLyricsPosition[] = ["left", "center", "right"]

let platformChecked = false
let platformSupported = false
let started = false
let enabled = false
let position: TaskbarLyricsPosition = "right"
let width = 420
let taskbarSupported = false
let themeLight = false
let syncing = false
let layoutTimer: ReturnType<typeof setInterval> | null = null
let unlisteners: UnlistenFn[] = []
let stopWatch: (() => void) | null = null

function normalizePosition(value: unknown): TaskbarLyricsPosition {
    return TASKBAR_POSITIONS.includes(value as TaskbarLyricsPosition)
        ? (value as TaskbarLyricsPosition)
        : "right"
}

function normalizeWidth(value: unknown): number {
    const parsed = typeof value === "number" ? value : Number(value)
    if (!Number.isFinite(parsed)) return 420
    return Math.round(Math.min(900, Math.max(240, parsed)))
}

async function ensurePlatform(): Promise<boolean> {
    if (platformChecked) return platformSupported
    platformChecked = true
    try {
        platformSupported = (await invoke<string>("get_platform")) === "windows"
    } catch {
        platformSupported = false
    }
    return platformSupported
}

function buildPayload(): TaskbarLyricsPayload {
    const song = player.currentSong
    if (!song) {
        return {
            active: false,
            playing: false,
            text: "",
            translation: "",
            themeLight,
        }
    }
    const line = player.lyrics[player.currentLyricIndex]
    let text = line?.text?.trim() ?? ""
    let translation = line?.translation?.trim() ?? ""
    if (!text) {
        const artists = song.ar?.map((artist) => artist.name).join(" / ") ?? ""
        text = artists ? `${song.name} - ${artists}` : song.name
        translation = ""
    }
    return {
        active: true,
        playing: player.playing,
        text,
        translation,
        themeLight,
    }
}

function pushState() {
    if (!isTauri()) return
    void emit("flozen:taskbar-lyrics-state", buildPayload()).catch(() => {})
}

async function syncLayout() {
    if (!started || !isTauri() || syncing) return
    const shouldShow = enabled && taskbarSupported && Boolean(player.currentSong)
    syncing = true
    try {
        const result = await invoke<TaskbarLyricsSyncResult>("sync_taskbar_lyrics", {
            visible: shouldShow,
            position,
            width,
        })
        taskbarSupported = Boolean(result.supported)
        if (typeof result.themeLight === "boolean" && result.themeLight !== themeLight) {
            themeLight = result.themeLight
            pushState()
        }
    } catch {
        // 窗口创建失败或平台不支持时保持静默
    } finally {
        syncing = false
    }
}

async function startCoordinator() {
    if (started) return
    started = true
    try {
        unlisteners.push(
            await listen("flozen:taskbar-lyrics-ready", () => {
                pushState()
                void syncLayout()
            }),
        )
    } catch {
        // 忽略事件监听失败
    }
    stopWatch = watch(
        () =>
            [
                player.currentSong
                    ? `${player.currentSong.providerId ?? "netease"}:${player.currentSong.providerTrackId ?? player.currentSong.id}`
                    : "",
                player.currentLyricIndex,
                player.lyrics,
                player.playing,
            ] as const,
        () => {
            pushState()
            void syncLayout()
        },
        { flush: "post" },
    )
    layoutTimer = setInterval(() => {
        if (enabled) void syncLayout()
    }, 2000)
}

async function applyConfig(): Promise<boolean> {
    if (!isTauri()) return false
    let config
    try {
        config = await loadConfig()
    } catch {
        return false
    }
    enabled = Boolean(config.taskbarLyrics)
    position = normalizePosition(config.taskbarLyricsPosition)
    width = normalizeWidth(config.taskbarLyricsWidth)
    const supported = await ensurePlatform()
    taskbarSupported = supported
    if (!supported) return false
    if (!started) await startCoordinator()
    await syncLayout()
    pushState()
    return true
}

/** App 启动时调用：按配置初始化任务栏歌词窗口与状态同步。 */
export async function initTaskbarLyrics() {
    try {
        await applyConfig()
    } catch {
        // 初始化失败不影响主界面
    }
}

/** 设置变更后调用：重新读取配置并同步窗口显示。 */
export async function refreshTaskbarLyrics(): Promise<boolean> {
    try {
        return await applyConfig()
    } catch {
        return false
    }
}

export async function isTaskbarLyricsPlatformSupported(): Promise<boolean> {
    if (!isTauri()) return false
    return ensurePlatform()
}

export function disposeTaskbarLyrics() {
    if (layoutTimer) clearInterval(layoutTimer)
    layoutTimer = null
    for (const stop of unlisteners) stop()
    unlisteners = []
    stopWatch?.()
    stopWatch = null
    started = false
}
