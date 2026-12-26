import { reactive } from "vue"
import type { EqualizerPresetId } from "./store"

/** 10 段均衡器频段（Hz） */
export const EQ_BAND_FREQUENCIES = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]
export const EQ_BAND_LABELS = ["31", "62", "125", "250", "500", "1k", "2k", "4k", "8k", "16k"]
export const EQ_GAIN_MIN = -12
export const EQ_GAIN_MAX = 12
export const EQ_PREAMP_MIN = -12
export const EQ_PREAMP_MAX = 12

export interface EqualizerPreset {
    id: EqualizerPresetId
    label: string
    bands: number[]
}

export const EQ_PRESETS: EqualizerPreset[] = [
    { id: "flat", label: "平直", bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
    { id: "pop", label: "流行", bands: [-1, 2, 4, 5, 3, 0, -1, -1, 1, 2] },
    { id: "rock", label: "摇滚", bands: [5, 4, 2, -1, -2, 0, 2, 4, 5, 5] },
    { id: "jazz", label: "爵士", bands: [3, 2, 1, 2, -1, -1, 0, 1, 3, 4] },
    { id: "classical", label: "古典", bands: [4, 3, 2, 0, -1, -1, 0, 2, 3, 4] },
    { id: "bass", label: "低音增强", bands: [8, 7, 5, 2, 0, 0, 0, 0, 0, 0] },
    { id: "vocal", label: "人声", bands: [-2, -1, 0, 3, 5, 5, 4, 2, 0, -1] },
    { id: "custom", label: "自定义", bands: [] },
]

export interface EqualizerState {
    enabled: boolean
    preset: EqualizerPresetId
    bands: number[]
    preamp: number
}

export const equalizer = reactive<EqualizerState>({
    enabled: false,
    preset: "flat",
    bands: [...EQ_PRESETS[0].bands],
    preamp: 0,
})

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
    const parsed = typeof value === "number" ? value : Number(value)
    if (!Number.isFinite(parsed)) return fallback
    return Math.min(max, Math.max(min, parsed))
}

function clampGain(value: unknown): number {
    return Math.round(clampNumber(value, EQ_GAIN_MIN, EQ_GAIN_MAX, 0) * 10) / 10
}

function normalizeBands(value: unknown, preset: EqualizerPresetId): number[] {
    if (Array.isArray(value) && value.length === EQ_BAND_FREQUENCIES.length) {
        return value.map((item) => clampGain(item))
    }
    const presetBands = EQ_PRESETS.find((item) => item.id === preset)?.bands
    if (presetBands && presetBands.length === EQ_BAND_FREQUENCIES.length) return [...presetBands]
    return EQ_PRESETS[0].bands.slice()
}

function normalizePreset(value: unknown): EqualizerPresetId {
    return EQ_PRESETS.some((item) => item.id === value) ? (value as EqualizerPresetId) : "flat"
}

/* ─── Web Audio 均衡器图 ─── */

const AudioContextCtor =
    typeof AudioContext !== "undefined"
        ? AudioContext
        : (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext

let ctx: AudioContext | null = null
let preampNode: GainNode | null = null
let wetGain: GainNode | null = null
let dryGain: GainNode | null = null
let analyserNode: AnalyserNode | null = null
let filters: BiquadFilterNode[] = []
const elementSources = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>()
const graphListeners = new Set<() => void>()

function dbToGain(db: number): number {
    return Math.pow(10, db / 20)
}

function notifyGraphChange() {
    for (const listener of graphListeners) {
        try {
            listener()
        } catch {
            /* 监听器异常不影响音频输出 */
        }
    }
}

/** 首次需要音效处理时创建 AudioContext 与滤波链；不阻塞默认直连播放。 */
function ensureGraph(): boolean {
    if (ctx) return false
    if (!AudioContextCtor) return false
    try {
        const audioCtx = new AudioContextCtor()
        const input = audioCtx.createGain()
        const wet = audioCtx.createGain()
        const dry = audioCtx.createGain()
        const master = audioCtx.createGain()
        const analyser = audioCtx.createAnalyser()
        analyser.fftSize = 512
        analyser.smoothingTimeConstant = 0.72
        analyser.minDecibels = -85
        analyser.maxDecibels = -25

        const chain = EQ_BAND_FREQUENCIES.map((frequency) => {
            const filter = audioCtx.createBiquadFilter()
            filter.type = "peaking"
            filter.frequency.value = frequency
            filter.Q.value = 1.1
            filter.gain.value = 0
            return filter
        })
        input.connect(chain[0])
        for (let i = 0; i < chain.length - 1; i++) chain[i].connect(chain[i + 1])
        chain[chain.length - 1].connect(wet)
        wet.connect(master)
        dry.connect(master)
        master.connect(analyser)
        analyser.connect(audioCtx.destination)

        ctx = audioCtx
        preampNode = input
        wetGain = wet
        dryGain = dry
        analyserNode = analyser
        filters = chain
        applyEqualizerGains()
        return true
    } catch {
        ctx = null
        preampNode = null
        wetGain = null
        dryGain = null
        analyserNode = null
        filters = []
        return false
    }
}

/** 把当前均衡器参数写入滤波链；未启用时走干声旁路，避免开关瞬间静音。 */
export function applyEqualizerGains() {
    if (!ctx) return
    const now = ctx.currentTime
    if (preampNode) {
        preampNode.gain.setTargetAtTime(
            dbToGain(equalizer.enabled ? equalizer.preamp : 0),
            now,
            0.015,
        )
    }
    for (let i = 0; i < filters.length; i++) {
        const gain = equalizer.enabled ? clampGain(equalizer.bands[i] ?? 0) : 0
        filters[i].gain.setTargetAtTime(gain, now, 0.015)
    }
    if (wetGain) wetGain.gain.setTargetAtTime(equalizer.enabled ? 1 : 0, now, 0.015)
    if (dryGain) dryGain.gain.setTargetAtTime(equalizer.enabled ? 0 : 1, now, 0.015)
}

/**
 * 把一个 media 元素接入均衡器图。每个元素只能绑定一次 MediaElementSource；
 * 重复调用安全，返回当前是否已绑定。
 */
export function connectElementToEqualizer(el: HTMLMediaElement): boolean {
    if (!ctx && !ensureGraph()) return false
    if (!ctx || !preampNode || !dryGain) return false
    if (elementSources.has(el)) return true
    try {
        const source = ctx.createMediaElementSource(el)
        source.connect(preampNode)
        source.connect(dryGain)
        elementSources.set(el, source)
        notifyGraphChange()
        return true
    } catch {
        return false
    }
}

export function isElementInEqualizerGraph(el: HTMLMediaElement): boolean {
    return elementSources.has(el)
}

export function getEqualizerAnalyser(): { ctx: AudioContext; analyser: AnalyserNode } | null {
    if (!ctx || !analyserNode) return null
    return { ctx, analyser: analyserNode }
}

export function resumeEqualizerContext() {
    if (!ctx) return
    if (ctx.state === "suspended") void ctx.resume().catch(() => {})
}

/** 均衡器图结构变化（首次创建或媒体元素首次绑定）时通知播放器切换频谱来源。 */
export function onEqualizerGraphChange(listener: () => void): () => void {
    graphListeners.add(listener)
    return () => {
        graphListeners.delete(listener)
    }
}

/** 从本地配置恢复均衡器状态（不写回存储）。 */
export function hydrateEqualizer(patch: {
    enabled?: unknown
    preset?: unknown
    bands?: unknown
    preamp?: unknown
}) {
    const preset = normalizePreset(patch.preset)
    equalizer.enabled = Boolean(patch.enabled)
    equalizer.preset = preset
    equalizer.bands = normalizeBands(patch.bands, preset)
    equalizer.preamp =
        Math.round(clampNumber(patch.preamp, EQ_PREAMP_MIN, EQ_PREAMP_MAX, 0) * 10) / 10
    if (equalizer.enabled) ensureGraph()
    applyEqualizerGains()
    if (equalizer.enabled) notifyGraphChange()
}

export function setEqualizerEnabled(enabled: boolean) {
    equalizer.enabled = Boolean(enabled)
    if (equalizer.enabled) {
        ensureGraph()
        resumeEqualizerContext()
    }
    applyEqualizerGains()
    if (equalizer.enabled) notifyGraphChange()
}

export function setEqualizerPreset(preset: EqualizerPresetId) {
    const next = normalizePreset(preset)
    equalizer.preset = next
    if (next !== "custom") {
        const bands = EQ_PRESETS.find((item) => item.id === next)?.bands
        if (bands?.length === EQ_BAND_FREQUENCIES.length) equalizer.bands = [...bands]
    }
    applyEqualizerGains()
}

export function setEqualizerBand(index: number, gain: number) {
    if (index < 0 || index >= EQ_BAND_FREQUENCIES.length) return
    equalizer.bands[index] = clampGain(gain)
    equalizer.preset = "custom"
    applyEqualizerGains()
}

export function setEqualizerPreamp(preamp: number) {
    equalizer.preamp = Math.round(clampNumber(preamp, EQ_PREAMP_MIN, EQ_PREAMP_MAX, 0) * 10) / 10
    applyEqualizerGains()
}

export function resetEqualizer() {
    equalizer.preset = "flat"
    equalizer.bands = [...EQ_PRESETS[0].bands]
    equalizer.preamp = 0
    applyEqualizerGains()
}

/* ─── 音频输出设备 ─── */

export interface AudioOutputDevice {
    deviceId: string
    label: string
    isDefault: boolean
}

type SinkElement = HTMLMediaElement & {
    setSinkId?: (deviceId: string) => Promise<void>
}

type SinkContext = AudioContext & {
    setSinkId?: (deviceId: string) => Promise<void>
}

export async function listAudioOutputDevices(): Promise<AudioOutputDevice[]> {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) return []
    const all = await navigator.mediaDevices.enumerateDevices()
    const outputs = all.filter((device) => device.kind === "audiooutput")
    const result: AudioOutputDevice[] = []
    for (const device of outputs) {
        const id = device.deviceId || "default"
        if (result.some((item) => item.deviceId === id)) continue
        result.push({
            deviceId: id,
            label:
                device.label ||
                (id === "default" ? "系统默认设备" : `音频输出 ${result.length + 1}`),
            isDefault: id === "default",
        })
    }
    if (!result.some((item) => item.isDefault)) {
        result.unshift({ deviceId: "default", label: "系统默认设备", isDefault: true })
    }
    return result
}

export async function applyOutputDeviceToElement(
    el: HTMLMediaElement,
    deviceId: string,
): Promise<void> {
    const sinkEl = el as SinkElement
    if (typeof sinkEl.setSinkId !== "function") {
        throw new Error("当前环境不支持切换音频输出设备")
    }
    await sinkEl.setSinkId(deviceId || "default")
}

export async function applyOutputDeviceToContext(deviceId: string): Promise<void> {
    if (!ctx) return
    const sinkCtx = ctx as SinkContext
    if (typeof sinkCtx.setSinkId !== "function") return
    try {
        await sinkCtx.setSinkId(deviceId || "default")
    } catch {
        /* 部分 WebView 版本不支持 AudioContext.setSinkId，忽略即可 */
    }
}

export function onOutputDeviceChange(listener: () => void): () => void {
    const mediaDevices = typeof navigator !== "undefined" ? navigator.mediaDevices : undefined
    if (!mediaDevices?.addEventListener) return () => {}
    mediaDevices.addEventListener("devicechange", listener)
    return () => mediaDevices.removeEventListener("devicechange", listener)
}
