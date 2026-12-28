import { load } from "@tauri-apps/plugin-store"
import { reactive, readonly } from "vue"
import type { UserProfile } from "./api"
import { applyCustomCss, applyCustomJs } from "./customize"
import {
    clearPluginAccount,
    getPluginAccount,
    loadPluginAccounts,
    pluginAccounts,
    pluginAccountsReady,
    savePluginAccount,
} from "./plugins/accounts"

/** 主题模式：深色 / 浅色 / 跟随系统 */
export type ThemeMode = "dark" | "light" | "auto"
/** 强调色预设（只换 --accent，不换其他语义色） */
export type AccentId = "flozen" | "blue" | "violet" | "green" | "graphite"
export type Density = "comfortable" | "compact"
export type TaskbarLyricsPosition = "left" | "center" | "right"
export type TaskbarLyricsTextStyle = "shadow" | "outline" | "none"
export type TaskbarLyricsAlign = "left" | "center" | "right"
export type TaskbarLyricsTextColor = "auto" | "white" | "black"
export type EqualizerPresetId =
    "flat" | "pop" | "rock" | "jazz" | "classical" | "bass" | "vocal" | "custom"

export const ACCENTS: Record<AccentId, { label: string; light: string; dark: string }> = {
    flozen: { label: "暖红", light: "oklch(0.575 0.19 22)", dark: "oklch(0.665 0.175 22)" },
    blue: { label: "海蓝", light: "oklch(0.56 0.19 255)", dark: "oklch(0.665 0.17 255)" },
    violet: { label: "暮紫", light: "oklch(0.55 0.2 300)", dark: "oklch(0.67 0.18 300)" },
    green: { label: "松绿", light: "oklch(0.54 0.14 155)", dark: "oklch(0.67 0.13 155)" },
    graphite: { label: "石墨", light: "oklch(0.42 0.006 60)", dark: "oklch(0.74 0.006 60)" },
}

const DEFAULTS = {
    onboarded: false,
    theme: "auto" as ThemeMode,
    accent: "flozen" as AccentId,
    glass: true,
    motion: true,
    density: "comfortable" as Density,
    sidebarCollapsed: false,
    customCss: "",
    customJs: "",
    customJsTrusted: false,
    ncmCookie: "",
    ncmProfile: null as UserProfile | null,
    defaultProviderId: "",
    realIP: "",
    fluidBg: true,
    dockFluidBg: true,
    closeToTray: true,
    searchHistory: [] as string[],
    lyricOffsets: {} as Record<string, number>,
    lyricFontScale: 1,
    lyricShowTranslation: true,
    lyricWeight: 600,
    lyricClearBlur: false,
    taskbarLyrics: false,
    taskbarLyricsPosition: "right" as TaskbarLyricsPosition,
    taskbarLyricsWidth: 420,
    taskbarLyricsOffsetX: 0,
    taskbarLyricsOffsetY: 0,
    taskbarLyricsHeight: 0,
    taskbarLyricsFontSize: 13,
    taskbarLyricsFontWeight: 500,
    taskbarLyricsOpacity: 1,
    taskbarLyricsTextStyle: "shadow" as TaskbarLyricsTextStyle,
    taskbarLyricsAlign: "center" as TaskbarLyricsAlign,
    taskbarLyricsShowTranslation: true,
    taskbarLyricsTextColor: "auto" as TaskbarLyricsTextColor,
    listeningStatsEnabled: true,
    listeningStatsSidebar: true,
    equalizerEnabled: false,
    equalizerPreset: "flat" as EqualizerPresetId,
    equalizerBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] as number[],
    equalizerPreamp: 0,
    audioOutputDeviceId: "default",
    crossfadeSeconds: 0,
}

type Config = typeof DEFAULTS

/* ─── 配置与账号会话 ─── */

/**
 * 兼容层：核心应用的部分网易云兼容功能读取 ncmSession，但账号的真实来源
 * 是插件账号存储（插件账号弹窗写入）。这里只做只读投影，不提供登录入口。
 */
export const ncmSession = readonly(
    reactive({
        get ready() {
            return pluginAccountsReady.value
        },
        get cookie() {
            return pluginAccounts.value.netease?.credentials?.cookie ?? ""
        },
        get profile() {
            return (pluginAccounts.value.netease?.profile as UserProfile | undefined) ?? null
        },
    }),
)

let store: ReturnType<typeof load> | undefined
let config: Promise<Config> | undefined
let writes: Promise<void> = Promise.resolve()

function getStore() {
    return (store ??= load("flozen-config.json", { autoSave: false }).catch((error) => {
        store = undefined
        throw error
    }))
}

async function readConfig(): Promise<Config> {
    const s = await getStore()
    await loadPluginAccounts()
    // 一次 IPC 读取快照，后续各页面共享同一次初始化与内存缓存。
    const entries = new Map(await s.entries<Config[keyof Config]>())
    const result = { ...DEFAULTS }
    for (const key of Object.keys(DEFAULTS) as (keyof Config)[]) {
        const val = entries.get(key)
        if (val !== undefined) Object.assign(result, { [key]: val })
    }
    // 旧版本把账号写在 flozen-config.json；首次启动时迁移到插件账号存储。
    const legacyCookie = typeof result.ncmCookie === "string" ? result.ncmCookie.trim() : ""
    const legacyProfile = legacyCookie ? result.ncmProfile : null
    if (legacyCookie && legacyProfile && !getPluginAccount("netease")) {
        await savePluginAccount("netease", {
            displayName: legacyProfile.nickname,
            profile: { ...legacyProfile },
            credentials: { cookie: legacyCookie },
        })
    }
    // 迁移后（或已有插件账号时）删除旧字段，避免插件宿主清理账号后旧凭证又被写回。
    if (entries.has("ncmCookie") || entries.has("ncmProfile")) {
        await s.delete("ncmCookie")
        await s.delete("ncmProfile")
        await s.save()
        result.ncmCookie = DEFAULTS.ncmCookie
        result.ncmProfile = DEFAULTS.ncmProfile
    }
    return result
}

function getConfig() {
    return (config ??= readConfig().catch((error) => {
        config = undefined
        throw error
    }))
}

export async function loadConfig(): Promise<Config> {
    const current = await getConfig()
    const account = getPluginAccount("netease")
    return {
        ...current,
        ncmCookie: account?.credentials?.cookie ?? "",
        ncmProfile: (account?.profile as UserProfile | undefined) ?? null,
    }
}

function enqueueWrite<T>(write: () => Promise<T>): Promise<T> {
    const next = writes.then(write)
    writes = next.then(
        () => undefined,
        () => undefined,
    )
    return next
}

export function saveConfig<K extends Exclude<keyof Config, "ncmCookie" | "ncmProfile">>(
    key: K,
    value: Config[K],
) {
    return enqueueWrite(async () => {
        const current = await getConfig()
        if (Object.is(current[key], value)) return
        const s = await getStore()
        await s.set(key, value)
        await s.save()
        current[key] = value
        for (const listener of configListeners) listener(key, value)
    })
}

type ConfigListener = (key: keyof Config, value: Config[keyof Config]) => void
const configListeners = new Set<ConfigListener>()

/** 订阅配置项变更（saveConfig 生效后触发），返回取消订阅函数。 */
export function onConfigChange<K extends keyof Config>(
    key: K,
    callback: (value: Config[K]) => void,
): () => void {
    const listener: ConfigListener = (changedKey, value) => {
        if (changedKey === key) callback(value as Config[K])
    }
    configListeners.add(listener)
    return () => {
        configListeners.delete(listener)
    }
}

// 资料与凭据成对发布；后台校验不得覆盖已切换或退出的会话。
export async function saveNcmSession(
    cookie: string,
    profile: UserProfile | null,
    expectedCookie?: string,
): Promise<boolean> {
    const currentCookie = ncmSession.cookie
    if (expectedCookie !== undefined && currentCookie !== expectedCookie) return false
    const nextCookie = profile ? cookie.trim() : ""
    if (!nextCookie || !profile) {
        await clearPluginAccount("netease")
        return true
    }
    await savePluginAccount("netease", {
        displayName: profile.nickname,
        profile: { ...profile },
        credentials: { cookie: nextCookie },
    })
    return true
}

/* ─── 主题（单一数据源） ─── */

// Tauri Store 是主题的唯一权威数据源；localStorage 只作为「首帧同步缓存」，
// 因为读 Store 是异步的，首帧需要一个同步值来避免启动时闪烁。
const THEME_CACHE_KEY = "flozen-theme"

// 当前生效的主题，供系统主题监听器判断是否处于 auto
let currentTheme: ThemeMode = DEFAULTS.theme

function isThemeMode(val: unknown): val is ThemeMode {
    return val === "dark" || val === "light" || val === "auto"
}

/** 把主题套用到 <html> 上；auto 时跟随系统 prefers-color-scheme */
export function applyTheme(mode: ThemeMode) {
    currentTheme = mode
    const isDark =
        mode === "auto"
            ? window.matchMedia("(prefers-color-scheme: dark)").matches
            : mode === "dark"
    document.documentElement.classList.toggle("dark", isDark)
    applyAppearance()
}

/** 同步读取主题缓存，用于首帧立即上色；读不到时回落到默认值 auto */
export function getThemeSync(): ThemeMode {
    const cached = localStorage.getItem(THEME_CACHE_KEY)
    return isThemeMode(cached) ? cached : DEFAULTS.theme
}

/** 读取权威主题值（Tauri Store），同时回写 localStorage 缓存 */
export async function loadTheme(): Promise<ThemeMode> {
    const config = await loadConfig()
    const mode = isThemeMode(config.theme) ? config.theme : DEFAULTS.theme
    localStorage.setItem(THEME_CACHE_KEY, mode)
    return mode
}

/** 切换主题：立即生效 + 写 localStorage 缓存 + 写 Store（权威） */
export async function setTheme(mode: ThemeMode) {
    applyTheme(mode)
    localStorage.setItem(THEME_CACHE_KEY, mode)
    await saveConfig("theme", mode)
}

// 系统主题监听只需注册一次，避免重复叠加监听器
let systemThemeWatched = false

/** 注册系统主题变化监听，仅在当前为 auto 时重新套用主题 */
export function watchSystemTheme() {
    if (systemThemeWatched) return
    systemThemeWatched = true
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
        if (currentTheme === "auto") applyTheme("auto")
    })
}

/* ─── 外观（强调色 / 玻璃 / 动效 / 密度） ─── */

export interface Appearance {
    accent: AccentId
    glass: boolean
    motion: boolean
    density: Density
    /** 用户自定义 CSS，注入到 <head> */
    customCss: string
    /** 用户自定义 JS，全局执行一次 */
    customJs: string
    /** 用户已确认信任自定义 JS 后才执行 */
    customJsTrusted: boolean
}

const APPEARANCE_CACHE_KEY = "flozen-appearance"

function readAppearanceCache(): Appearance {
    const fallback: Appearance = {
        accent: DEFAULTS.accent,
        glass: DEFAULTS.glass,
        motion: DEFAULTS.motion,
        density: DEFAULTS.density,
        customCss: DEFAULTS.customCss,
        customJs: DEFAULTS.customJs,
        customJsTrusted: DEFAULTS.customJsTrusted,
    }
    try {
        const raw = localStorage.getItem(APPEARANCE_CACHE_KEY)
        if (!raw) return fallback
        const parsed = JSON.parse(raw) as Partial<Appearance>
        return {
            accent: parsed.accent && parsed.accent in ACCENTS ? parsed.accent : fallback.accent,
            glass: typeof parsed.glass === "boolean" ? parsed.glass : fallback.glass,
            motion: typeof parsed.motion === "boolean" ? parsed.motion : fallback.motion,
            density: parsed.density === "compact" ? "compact" : "comfortable",
            customCss: typeof parsed.customCss === "string" ? parsed.customCss : fallback.customCss,
            customJs: typeof parsed.customJs === "string" ? parsed.customJs : fallback.customJs,
            customJsTrusted: parsed.customJsTrusted === true,
        }
    } catch {
        return fallback
    }
}

// 模块加载时先同步套用缓存值，避免首帧强调色/玻璃闪烁
let appearance: Appearance = readAppearanceCache()

function writeAppearanceCache() {
    try {
        localStorage.setItem(APPEARANCE_CACHE_KEY, JSON.stringify(appearance))
    } catch {
        /* 隐私模式等场景忽略 */
    }
}

/** 把外观套用到 <html>，同时写入 data-* 供用户 CSS 选择器使用 */
function applyAppearance(patch: Partial<Appearance> = {}) {
    appearance = { ...appearance, ...patch }
    const root = document.documentElement
    const isDark = root.classList.contains("dark")
    const preset = ACCENTS[appearance.accent] ?? ACCENTS.flozen
    root.style.setProperty("--accent", isDark ? preset.dark : preset.light)
    root.dataset.accent = appearance.accent
    root.dataset.theme = isDark ? "dark" : "light"
    root.dataset.glass = appearance.glass ? "on" : "off"
    root.dataset.motion = appearance.motion ? "on" : "off"
    root.dataset.density = appearance.density
}

export function getAppearance(): Appearance {
    return { ...appearance }
}

/** 读取权威外观值（Tauri Store），套用并回写首帧缓存 */
export async function loadAppearance(): Promise<Appearance> {
    const config = await loadConfig()
    appearance = {
        accent: config.accent in ACCENTS ? config.accent : DEFAULTS.accent,
        glass: config.glass,
        motion: config.motion,
        density: config.density,
        customCss: config.customCss,
        customJs: config.customJs,
        customJsTrusted: config.customJsTrusted === true,
    }
    applyAppearance()
    writeAppearanceCache()
    return { ...appearance }
}

async function persistAppearance(patch: Partial<Appearance>) {
    const nextPatch = { ...patch }
    if (
        nextPatch.customJs !== undefined &&
        !nextPatch.customJs.trim() &&
        nextPatch.customJsTrusted === undefined
    ) {
        nextPatch.customJsTrusted = false
    }
    applyAppearance(nextPatch)
    writeAppearanceCache()
    // 自定义 CSS/JS 需要立即生效，不必等重启
    if (nextPatch.customCss !== undefined) applyCustomCss(appearance.customCss)
    if (nextPatch.customJs !== undefined || nextPatch.customJsTrusted !== undefined) {
        applyCustomJs(appearance.customJs, appearance.customJsTrusted)
    }
    const keys = Object.keys(nextPatch) as (keyof Appearance)[]
    for (const key of keys) {
        if (key === "accent") await saveConfig("accent", appearance.accent)
        else if (key === "glass") await saveConfig("glass", appearance.glass)
        else if (key === "motion") await saveConfig("motion", appearance.motion)
        else if (key === "density") await saveConfig("density", appearance.density)
        else if (key === "customCss") await saveConfig("customCss", appearance.customCss)
        else if (key === "customJs") await saveConfig("customJs", appearance.customJs)
        else if (key === "customJsTrusted")
            await saveConfig("customJsTrusted", appearance.customJsTrusted)
    }
}

export const setAccent = (accent: AccentId) => persistAppearance({ accent })
export const setGlass = (glass: boolean) => persistAppearance({ glass })
export const setMotion = (motion: boolean) => persistAppearance({ motion })
export const setDensity = (density: Density) => persistAppearance({ density })
export const setCustomCss = (customCss: string) => persistAppearance({ customCss })
export const saveCustomJs = (customJs: string, trusted: boolean) =>
    persistAppearance({ customJs, customJsTrusted: customJs.trim() ? trusted : false })
