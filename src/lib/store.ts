import { load } from "@tauri-apps/plugin-store"
import type { UserProfile } from "./api"
import { applyCustomCss, applyCustomJs } from "./customize"

/** 主题模式：深色 / 浅色 / 跟随系统 */
export type ThemeMode = "dark" | "light" | "auto"
/** 强调色预设（只换 --accent，不换其他语义色） */
export type AccentId = "flozen" | "blue" | "violet" | "green" | "graphite"
export type Density = "comfortable" | "compact"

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
    ncmCookie: "",
    ncmProfile: null as UserProfile | null,
    realIP: "",
    fluidBg: true,
}

type Config = typeof DEFAULTS

let store: Awaited<ReturnType<typeof load>> | null = null

async function getStore() {
    if (!store) store = await load("flozen-config.json")
    return store
}

/* ─── 配置内存缓存 ─── */

// loadConfig 会对 6 个 key 逐个 await s.get()（约 6 次 IPC），而切歌 / 打卡 / 查会员 /
// 查喜欢都会调用它，所以首次读取后把结果缓存在模块级变量，后续直接返回缓存副本。
let cache: Config | null = null
// 正在进行中的读取，用于并发去重：同一时刻的多个调用共享同一次实际读取
let loading: Promise<Config> | null = null
// 读取期间发生的写入，读取完成后覆盖上去，避免缓存被过期值污染
let pendingWrites: Partial<Config> = {}

/** 真正访问 Store 的读取逻辑（不走缓存） */
async function readConfig(): Promise<Config> {
    const s = await getStore()
    const result = { ...DEFAULTS }
    for (const key of Object.keys(DEFAULTS) as (keyof Config)[]) {
        const val = await s.get(key)
        if (val !== undefined) Object.assign(result, { [key]: val })
    }
    return result
}

export async function loadConfig(): Promise<Config> {
    // 返回浅拷贝，防止调用方改坏缓存
    if (cache) return { ...cache }
    if (!loading) {
        loading = readConfig().then(
            (cfg) => {
                Object.assign(cfg, pendingWrites)
                pendingWrites = {}
                cache = cfg
                loading = null
                return cfg
            },
            (err) => {
                pendingWrites = {}
                loading = null
                throw err
            },
        )
    }
    return { ...(await loading) }
}

export async function saveConfig<K extends keyof Config>(key: K, value: Config[K]) {
    const s = await getStore()
    await s.set(key, value)
    await s.save()
    // 同步更新缓存，保证后续 loadConfig 不会读到过期值
    if (cache) cache[key] = value
    if (loading) Object.assign(pendingWrites, { [key]: value })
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
export function applyAppearance(patch: Partial<Appearance> = {}) {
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
    }
    applyAppearance()
    writeAppearanceCache()
    return { ...appearance }
}

async function persistAppearance(patch: Partial<Appearance>) {
    applyAppearance(patch)
    writeAppearanceCache()
    // 自定义 CSS/JS 需要立即生效，不必等重启
    if (patch.customCss !== undefined) applyCustomCss(appearance.customCss)
    if (patch.customJs !== undefined) applyCustomJs(appearance.customJs)
    const keys = Object.keys(patch) as (keyof Appearance)[]
    for (const key of keys) {
        if (key === "accent") await saveConfig("accent", appearance.accent)
        else if (key === "glass") await saveConfig("glass", appearance.glass)
        else if (key === "motion") await saveConfig("motion", appearance.motion)
        else if (key === "density") await saveConfig("density", appearance.density)
        else if (key === "customCss") await saveConfig("customCss", appearance.customCss)
        else if (key === "customJs") await saveConfig("customJs", appearance.customJs)
    }
}

export const setAccent = (accent: AccentId) => persistAppearance({ accent })
export const setGlass = (glass: boolean) => persistAppearance({ glass })
export const setMotion = (motion: boolean) => persistAppearance({ motion })
export const setDensity = (density: Density) => persistAppearance({ density })
export const setCustomCss = (customCss: string) => persistAppearance({ customCss })
export const setCustomJs = (customJs: string) => persistAppearance({ customJs })
