import { reactive } from "vue"
import { loadConfig, saveConfig } from "./store"

export type LyricWeight = 500 | 600 | 700

export interface LyricPrefs {
    /** 字号缩放，0.8~1.4 */
    fontScale: number
    showTranslation: boolean
    weight: LyricWeight
    /** 取消非当前行模糊，方便录制歌词或清晰阅读全列 */
    clearBlur: boolean
}

export const LYRIC_FONT_PRESETS = [
    { value: "0.85", label: "小" },
    { value: "1", label: "标准" },
    { value: "1.15", label: "大" },
    { value: "1.3", label: "特大" },
]

export const LYRIC_WEIGHT_PRESETS = [
    { value: "500", label: "常规" },
    { value: "600", label: "标准" },
    { value: "700", label: "加粗" },
]

export const lyricPrefs = reactive<LyricPrefs>({
    fontScale: 1,
    showTranslation: true,
    weight: 600,
    clearBlur: false,
})

let loaded = false
let loading: Promise<void> | null = null

function clampScale(value: unknown): number {
    const n = typeof value === "number" ? value : Number(value)
    if (!Number.isFinite(n)) return 1
    return Math.min(1.4, Math.max(0.8, Math.round(n * 100) / 100))
}

function normalizeWeight(value: unknown): LyricWeight {
    const n = typeof value === "number" ? value : Number(value)
    if (n === 500 || n === 600 || n === 700) return n
    return 600
}

export function loadLyricPrefs(): Promise<void> {
    if (loaded) return Promise.resolve()
    if (loading) return loading
    loading = loadConfig()
        .then((config) => {
            lyricPrefs.fontScale = clampScale(config.lyricFontScale)
            lyricPrefs.showTranslation = config.lyricShowTranslation !== false
            lyricPrefs.weight = normalizeWeight(config.lyricWeight)
            lyricPrefs.clearBlur = config.lyricClearBlur === true
            loaded = true
        })
        .catch(() => {
            /* 配置不可用时使用默认值 */
        })
        .finally(() => {
            loading = null
        })
    return loading
}

export async function setLyricPrefs(patch: Partial<LyricPrefs>): Promise<void> {
    if (patch.fontScale !== undefined) {
        const value = clampScale(patch.fontScale)
        lyricPrefs.fontScale = value
        await saveConfig("lyricFontScale", value)
    }
    if (patch.showTranslation !== undefined) {
        lyricPrefs.showTranslation = patch.showTranslation
        await saveConfig("lyricShowTranslation", patch.showTranslation)
    }
    if (patch.weight !== undefined) {
        const value = normalizeWeight(patch.weight)
        lyricPrefs.weight = value
        await saveConfig("lyricWeight", value)
    }
    if (patch.clearBlur !== undefined) {
        lyricPrefs.clearBlur = Boolean(patch.clearBlur)
        await saveConfig("lyricClearBlur", lyricPrefs.clearBlur)
    }
}
