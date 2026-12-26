import { watch } from "vue"
import { invoke, isTauri } from "@tauri-apps/api/core"
import { emit, listen, type UnlistenFn } from "@tauri-apps/api/event"
import {
    loadConfig,
    type TaskbarLyricsAlign,
    type TaskbarLyricsPosition,
    type TaskbarLyricsTextColor,
    type TaskbarLyricsTextStyle,
} from "./store"
import { trackKey } from "./providers/identity"
import { player } from "./player"

export interface TaskbarLyricsPayload {
    active: boolean
    playing: boolean
    text: string
    translation: string
    themeLight: boolean
    fontSize: number
    fontWeight: number
    opacity: number
    textStyle: TaskbarLyricsTextStyle
    align: TaskbarLyricsAlign
    showTranslation: boolean
    textColor: TaskbarLyricsTextColor
}

interface TaskbarLyricsSyncResult {
    supported: boolean
    shown: boolean
    themeLight: boolean
}

const TASKBAR_POSITIONS: TaskbarLyricsPosition[] = ["left", "center", "right"]
const TASKBAR_TEXT_STYLES: TaskbarLyricsTextStyle[] = ["shadow", "outline", "none"]

let platformChecked = false
let platformSupported = false
let started = false
let enabled = false
let position: TaskbarLyricsPosition = "right"
let width = 420
let offsetX = 0
let offsetY = 0
let height = 0
let fontSize = 13
let fontWeight = 500
let opacity = 1
let textStyle: TaskbarLyricsTextStyle = "shadow"
let align: TaskbarLyricsAlign = "center"
let showTranslation = true
let textColor: TaskbarLyricsTextColor = "auto"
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
    return Math.round(Math.min(1200, Math.max(120, parsed)))
}

function normalizeOffsetX(value: unknown): number {
    const parsed = typeof value === "number" ? value : Number(value)
    if (!Number.isFinite(parsed)) return 0
    return Math.round(Math.min(2000, Math.max(-2000, parsed)))
}

function normalizeOffsetY(value: unknown): number {
    const parsed = typeof value === "number" ? value : Number(value)
    if (!Number.isFinite(parsed)) return 0
    return Math.round(Math.min(1000, Math.max(-1000, parsed)))
}

function normalizeHeight(value: unknown): number {
    const parsed = typeof value === "number" ? value : Number(value)
    if (!Number.isFinite(parsed)) return 0
    return Math.round(Math.min(120, Math.max(0, parsed)))
}

function normalizeFontSize(value: unknown): number {
    const parsed = typeof value === "number" ? value : Number(value)
    if (!Number.isFinite(parsed)) return 13
    return Math.round(Math.min(48, Math.max(10, parsed)))
}

function normalizeFontWeight(value: unknown): number {
    const parsed = typeof value === "number" ? value : Number(value)
    if (!Number.isFinite(parsed)) return 500
    return Math.round(Math.min(800, Math.max(300, parsed)) / 100) * 100
}

function normalizeOpacity(value: unknown): number {
    const parsed = typeof value === "number" ? value : Number(value)
    if (!Number.isFinite(parsed)) return 1
    return Math.round(Math.min(1, Math.max(0.3, parsed)) * 100) / 100
}

function normalizeTextStyle(value: unknown): TaskbarLyricsTextStyle {
    return TASKBAR_TEXT_STYLES.includes(value as TaskbarLyricsTextStyle)
        ? (value as TaskbarLyricsTextStyle)
        : "shadow"
}

function normalizeAlign(value: unknown): TaskbarLyricsAlign {
    return value === "left" || value === "right" ? value : "center"
}

function normalizeTextColor(value: unknown): TaskbarLyricsTextColor {
    return value === "white" || value === "black" ? value : "auto"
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
            fontSize,
            fontWeight,
            opacity,
            textStyle,
            align,
            showTranslation,
            textColor,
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
        fontSize,
        fontWeight,
        opacity,
        textStyle,
        align,
        showTranslation,
        textColor,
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
            offsetX,
            offsetY,
            height,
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
                player.currentSong ? trackKey(player.currentSong) : "",
                player.currentSong?.name ?? "",
                player.currentSong?.ar?.map((artist) => artist.name).join(" / ") ?? "",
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
    }, 1000)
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
    offsetX = normalizeOffsetX(config.taskbarLyricsOffsetX)
    offsetY = normalizeOffsetY(config.taskbarLyricsOffsetY)
    height = normalizeHeight(config.taskbarLyricsHeight)
    fontSize = normalizeFontSize(config.taskbarLyricsFontSize)
    fontWeight = normalizeFontWeight(config.taskbarLyricsFontWeight)
    opacity = normalizeOpacity(config.taskbarLyricsOpacity)
    textStyle = normalizeTextStyle(config.taskbarLyricsTextStyle)
    align = normalizeAlign(config.taskbarLyricsAlign)
    showTranslation = config.taskbarLyricsShowTranslation !== false
    textColor = normalizeTextColor(config.taskbarLyricsTextColor)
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
