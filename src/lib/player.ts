import { reactive, ref, watch } from "vue"
import { toast } from "vue-sonner"
import router from "@/router"
import { ncmScrobble, ncmSubmitPlayState, type SearchSong } from "./api"
import { musicService, NETEASE_PROVIDER_ID, trackKey, type Track } from "./providers"
import { coverUrl } from "./covers"
import { parseLyrics, getCurrentLine, type LyricLine } from "./lyrics"
import { deleteCachedLyrics, getCachedLyrics, setCachedLyrics } from "./lyricsCache"
import { loadConfig, ncmSession, saveConfig } from "./store"
import { getVipLevel, type VipLevel } from "./ncmActions"
import { initMedia, updateMedia, clearMedia } from "./smtc"
import { emitPlayerEvent } from "./plugins/events"
import {
    applyOutputDeviceToContext,
    applyOutputDeviceToElement,
    connectElementToEqualizer,
    equalizer,
    getEqualizerAnalyser,
    hydrateEqualizer,
    isElementInEqualizerGraph,
    onEqualizerGraphChange,
    resumeEqualizerContext,
} from "./audioFx"
import {
    loadPlayerSnapshot,
    savePlayerSnapshot,
    savePlaybackPosition,
    loadHistory,
    saveHistory,
    type PlayerSnapshot,
    type HistoryEntry,
} from "./playerPersist"

function createAudioElement() {
    const el = new Audio()
    el.volume = 0.7
    return el
}

let audio = createAudioElement()

initMedia()

function syncMediaMetadata(song: SearchSong) {
    updateMedia({
        title: song.name,
        artist: song.ar?.map((a) => a.name).join(" / "),
        album: song.al?.name,
        artworkUrl: coverUrl(song.al?.picUrl, 300, song.providerId),
        duration: song.dt / 1000,
        position: player.currentTime,
        isPlaying: !audio.paused,
        shuffle: player.shuffle,
        repeatMode: player.repeatMode,
    })
}

async function setWindowTitle(song: SearchSong | null) {
    try {
        const { getCurrentWindow } = await import("@tauri-apps/api/window")
        const title = song
            ? `${song.name} - ${song.ar?.map((a) => a.name).join(" / ")} · Flozen`
            : "Flozen"
        await getCurrentWindow().setTitle(title)
    } catch {
        /* 非 Tauri 环境 */
    }
}

export interface PlayerState {
    audio: HTMLAudioElement
    currentSong: SearchSong | null
    queue: SearchSong[]
    queueIndex: number
    playing: boolean
    currentTime: number
    duration: number
    volume: number
    quality: "standard" | "higher" | "exhigh" | "lossless" | "hires" | "jymaster"
    actualQuality: PlayerState["quality"]
    repeatMode: "none" | "all" | "one"
    shuffle: boolean
    lyrics: LyricLine[]
    currentLyricIndex: number
    /** 当前歌曲的歌词时间偏移（秒），正数表示歌词延后显示 */
    lyricOffset: number
    loading: boolean
}

export const player = reactive<PlayerState>({
    audio,
    currentSong: null,
    queue: [],
    queueIndex: -1,
    playing: false,
    currentTime: 0,
    duration: 0,
    volume: 0.7,
    quality: "exhigh",
    actualQuality: "exhigh",
    repeatMode: "none",
    shuffle: false,
    lyrics: [],
    currentLyricIndex: -1,
    lyricOffset: 0,
    loading: false,
})

// 频谱只旁路采样 captureStream；绝不把 <audio> 接到可关闭的 Web Audio 输出图里。
// 不支持捕获、跨域受限或没有可见订阅者时，原始音频照常播放。
const capture = audio as HTMLAudioElement & {
    captureStream?: () => MediaStream
    mozCaptureStream?: () => MediaStream
    webkitCaptureStream?: () => MediaStream
}
const captureStream =
    capture.captureStream ?? capture.mozCaptureStream ?? capture.webkitCaptureStream
const AudioContextCtor =
    typeof AudioContext !== "undefined"
        ? AudioContext
        : (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
const LEVELS_INTERVAL = 50

type LevelListener = (levels: readonly number[] | null) => void
interface Spectrum {
    ctx: AudioContext
    stream?: MediaStream
    ownedCtx: boolean
    analyser: AnalyserNode
    data: Uint8Array
    bands: Map<number, { start: number; end: number; gain: number }[]>
    levels: Map<number, number[]>
}
const levelListeners = new Set<{ count: number; notify: LevelListener }>()
let spectrum: Spectrum | null = null
let spectrumTimer: ReturnType<typeof setTimeout> | null = null
let captureAttempts = 0
let captureFailed = false
let currentAudioSrc = ""
let corsRetried = false

function stopSpectrum() {
    if (spectrumTimer !== null) clearTimeout(spectrumTimer)
    spectrumTimer = null
    const old = spectrum
    spectrum = null
    if (!old) return
    old.stream?.getTracks().forEach((track) => track.stop())
    if (old.ownedCtx) void old.ctx.close().catch(() => {})
    for (const { notify } of levelListeners) notify(null)
}

function activeFxAnalyser() {
    return isElementInEqualizerGraph(audio) ? getEqualizerAnalyser() : null
}

function canSample() {
    const fx = activeFxAnalyser()
    return (
        levelListeners.size > 0 &&
        !document.hidden &&
        !audio.paused &&
        !audio.ended &&
        !corsRetried &&
        audio.readyState >= 2 &&
        audio.currentSrc === currentAudioSrc &&
        Boolean(currentAudioSrc && (fx || (captureStream && AudioContextCtor)))
    )
}

function createSpectrum() {
    const fx = activeFxAnalyser()
    if (fx) {
        const graph = {
            ctx: fx.ctx,
            ownedCtx: false,
            analyser: fx.analyser,
            data: new Uint8Array(fx.analyser.frequencyBinCount),
            bands: new Map(),
            levels: new Map(),
        } satisfies Spectrum
        spectrum = graph
        if (fx.ctx.state === "suspended") {
            void fx.ctx.resume().then(
                () => spectrum === graph && refreshSpectrum(),
                () => spectrum === graph && stopSpectrum(),
            )
        }
        return
    }
    if (!captureStream || !AudioContextCtor) return
    let ctx: AudioContext | undefined
    let stream: MediaStream | undefined
    try {
        stream = captureStream.call(audio)
        if (!stream.getAudioTracks().length) {
            stream.getTracks().forEach((track) => track.stop())
            // 某些媒体在 readyState 更新之后才暴露捕获的音轨；有限重试，不空转。
            if (++captureAttempts < 4) spectrumTimer = setTimeout(sampleSpectrum, 500)
            return
        }
        ctx = new AudioContextCtor()
        const analyser = ctx.createAnalyser()
        analyser.fftSize = 512
        analyser.smoothingTimeConstant = 0.72
        analyser.minDecibels = -85
        analyser.maxDecibels = -25
        const sink = ctx.createGain()
        sink.gain.value = 0
        ctx.createMediaStreamSource(stream).connect(analyser).connect(sink).connect(ctx.destination)
        const graph = {
            ctx,
            stream,
            ownedCtx: true,
            analyser,
            data: new Uint8Array(analyser.frequencyBinCount),
            bands: new Map(),
            levels: new Map(),
        } satisfies Spectrum
        spectrum = graph
        if (ctx.state === "suspended") {
            // Autoplay 可能要等手势才恢复；等待一次，不为挂起的 AudioContext 轮询。
            void ctx.resume().then(
                () => spectrum === graph && refreshSpectrum(),
                () => spectrum === graph && stopSpectrum(),
            )
        }
    } catch {
        stream?.getTracks().forEach((track) => track.stop())
        void ctx?.close().catch(() => {})
        captureFailed = true
    }
}

function getBands(graph: Spectrum, count: number) {
    let bands = graph.bands.get(count)
    if (!bands) {
        const bins = graph.data.length
        const nyquist = graph.ctx.sampleRate / 2
        const ratio = Math.min(12000, nyquist) / 40
        bands = Array.from({ length: count }, (_, i) => {
            const low = ((40 * Math.pow(ratio, i / count)) / nyquist) * bins
            const high = ((40 * Math.pow(ratio, (i + 1) / count)) / nyquist) * bins
            const start = Math.min(bins - 1, Math.floor(low))
            return {
                start,
                end: Math.max(start + 1, Math.min(bins, Math.ceil(high))),
                gain: 1 + (count > 1 ? i / (count - 1) : 0) * 0.9,
            }
        })
        graph.bands.set(count, bands)
        graph.levels.set(count, new Array<number>(count))
    }
    return bands
}

function sampleSpectrum() {
    spectrumTimer = null
    if (!canSample()) return stopSpectrum()
    if (!spectrum) createSpectrum()
    const graph = spectrum
    if (!graph || graph.ctx.state !== "running") return
    graph.analyser.getByteFrequencyData(graph.data)
    // 每次取谱只读一次 FFT；相同条数的标题栏与列表行共用归一化结果。
    for (const { count } of levelListeners) {
        if (graph.bands.has(count)) continue
        getBands(graph, count)
    }
    for (const [count, bands] of graph.bands) {
        const levels = graph.levels.get(count)!
        for (let i = 0; i < count; i++) {
            const { start, end, gain } = bands[i]
            let sum = 0
            for (let bin = start; bin < end; bin++) sum += graph.data[bin]
            levels[i] = Math.min(1, Math.pow((sum / (end - start) / 255) * gain, 1.15))
        }
    }
    for (const { count, notify } of levelListeners) notify(graph.levels.get(count)!)
    spectrumTimer = setTimeout(sampleSpectrum, LEVELS_INTERVAL)
}

function refreshSpectrum() {
    if (!canSample()) return stopSpectrum()
    const usingFx = Boolean(activeFxAnalyser())
    if (spectrumTimer === null && (usingFx || (!captureFailed && captureAttempts < 4)))
        sampleSpectrum()
}

export function subscribeAudioLevels(bars: number, notify: LevelListener) {
    const listener = { count: Math.max(1, Math.min(32, Math.floor(bars) || 1)), notify }
    levelListeners.add(listener)
    captureAttempts = 0
    refreshSpectrum()
    return () => {
        levelListeners.delete(listener)
        if (!levelListeners.size) stopSpectrum()
    }
}

// ── 均衡器 / 输出设备 ──

let outputDeviceId = "default"
let eqCorsWarnedFor = ""

function syncEqualizerConnection() {
    if (!equalizer.enabled) return
    resumeEqualizerContext()
    if (audio.crossOrigin === "anonymous" && !corsRetried) {
        eqCorsWarnedFor = ""
        connectElementToEqualizer(audio)
        return
    }
    const key = currentAudioSrc || audio.src
    if (key && eqCorsWarnedFor !== key) {
        eqCorsWarnedFor = key
        toast.info("当前音源不支持音效处理，均衡器将在下一首生效。")
    }
}

async function applyOutputDevice(el: HTMLAudioElement = audio): Promise<boolean> {
    try {
        await applyOutputDeviceToElement(el, outputDeviceId)
        await applyOutputDeviceToContext(outputDeviceId)
        return true
    } catch {
        return false
    }
}

/** 切换音频输出设备；不支持的设备会抛出错误供设置页提示。 */
export async function setAudioOutputDevice(deviceId: string): Promise<void> {
    const target = deviceId || "default"
    const previous = outputDeviceId
    outputDeviceId = target
    try {
        await applyOutputDeviceToElement(audio, target)
    } catch (error) {
        outputDeviceId = previous
        throw error
    }
    await applyOutputDeviceToContext(target)
}

onEqualizerGraphChange(() => {
    stopSpectrum()
    captureFailed = false
    captureAttempts = 0
    syncEqualizerConnection()
    refreshSpectrum()
})

// ── 音质等级 ──

export interface QualityOption {
    value: PlayerState["quality"]
    label: string
    desc: string
    vip?: VipLevel
}

// 音质由码率/封装区分，vip 字段标记该档位所需的最低会员等级（文案与网易云官方一致）
export const QUALITY_OPTIONS: QualityOption[] = [
    { value: "standard", label: "标准", desc: "128K" },
    { value: "higher", label: "较高", desc: "192K" },
    { value: "exhigh", label: "极高", desc: "320K" },
    { value: "lossless", label: "无损", desc: "FLAC", vip: "vip" },
    { value: "hires", label: "高清臻音", desc: "Hi-Res", vip: "svip" },
    { value: "jymaster", label: "超清母带", desc: "母带", vip: "svip" },
]

export function qualityIndex(q: PlayerState["quality"]): number {
    return QUALITY_OPTIONS.findIndex((o) => o.value === q)
}

// 各会员等级可用的最高音质
const VIP_QUALITY_LIMIT: Record<VipLevel, PlayerState["quality"]> = {
    none: "exhigh",
    vip: "lossless",
    svip: "jymaster",
}

function parseProviderLyrics(
    res: {
        lrc?: string
        tlyric?: string
        yrc?: string
        ytlyric?: string
    } | null,
): LyricLine[] {
    if (!res) return []
    return parseLyrics(res.lrc ?? "", res.tlyric, res.yrc, res.ytlyric)
}

function songTrack(song: SearchSong): Track {
    return {
        id: song.providerTrackId ?? song.id,
        providerId: song.providerId ?? NETEASE_PROVIDER_ID,
        name: song.name,
        artists: song.ar.map((artist) => ({ id: artist.id, name: artist.name })),
        album: { id: song.al.id, name: song.al.name, coverUrl: song.al.picUrl },
        duration: song.dt,
        raw: song,
    }
}

// 已探测过可用音质的歌曲缓存（曲目键 → 可用最高档位），避免反复降级请求
const qualityFallbackCache = new Map<string, PlayerState["quality"]>()

// 用户设置的音质不能突破会员限制：非会员最高 极高，黑胶 VIP 最高 无损，黑胶 SVIP 最高 超清母带
export async function resolveEffectiveQuality(): Promise<PlayerState["quality"]> {
    const pref = player.quality
    const level = await getVipLevel()
    const limit = VIP_QUALITY_LIMIT[level]
    return qualityIndex(pref) <= qualityIndex(limit) ? pref : limit
}

// 请求歌曲播放地址：按会员限制选择音质，服务器拒绝（无 url）时逐级降级并缓存
async function fetchSongUrl(song: SearchSong): Promise<{
    url: string | null
    data?: { url?: string | null; br?: number; fee?: number }[]
    quality: PlayerState["quality"]
}> {
    const providerId = song.providerId ?? NETEASE_PROVIDER_ID
    const track = songTrack(song)
    if (providerId !== NETEASE_PROVIDER_ID) {
        const res = await musicService.songUrl(track, { quality: player.quality })
        const data = [{ url: res.url, br: res.br, fee: res.fee }]
        return { url: res.url, data, quality: player.quality }
    }

    const config = await loadConfig()
    const cacheKey = songKey(song)
    let q = qualityFallbackCache.get(cacheKey) ?? (await resolveEffectiveQuality())
    for (;;) {
        const res = await musicService.songUrl(track, { quality: q, cookie: config.ncmCookie })
        const d = { url: res.url, br: res.br, fee: res.fee }
        const data = [d]
        if (d.url) {
            qualityFallbackCache.set(cacheKey, q)
            return { url: d.url, data, quality: q }
        }
        // VIP/付费/无版权歌曲（fee 非 0）不继续降级
        if (d.fee) {
            qualityFallbackCache.set(cacheKey, q)
            return { url: null, data, quality: q }
        }
        const idx = qualityIndex(q)
        if (idx <= 0) {
            qualityFallbackCache.set(cacheKey, q)
            return { url: null, data, quality: q }
        }
        q = QUALITY_OPTIONS[idx - 1].value
    }
}

// ── 持久化：播放历史 + 队列快照 ──
export const playHistory = reactive<HistoryEntry[]>([])
export const historyLoaded = ref(false)

let resumeTime = 0
let pendingSeek: number | null = null
let saveTimer: ReturnType<typeof setTimeout> | null = null
let seekSaveTimer: ReturnType<typeof setTimeout> | null = null
let lastTimeSave = 0

// 最新实际切换的音源，避免把 A 正在播的时间计入仍在请求的 B。
let lastPlayedSong: SearchSong | null = null
let loadSeq = 0
// 音频播放失败后自动重取音源的标记，避免同一首歌无限重试
let audioRetryKey = ""

// ── 听歌打卡 & 提交播放状态 ──
// 提交播放状态的间隔（毫秒）
const SUBMIT_INTERVAL = 30000
let scrobbleTimer: ReturnType<typeof setTimeout> | null = null
// 上次提交播放状态的时刻，基准统一为 nowMs()（见下），不可混用 Date.now()
let lastSubmitTime = 0
let currentSessionId = ""

// 播放器内部所有「间隔判断」的统一时间基准：自页面加载起算的单调时钟。
// 注意：曾因此处与 updateTime 混用 Date.now()（Unix 纪元）与 performance.now()
// 两套纪元，导致 30 秒节流判断恒为 false，播放状态每首歌只在开头提交一次。
function nowMs() {
    return performance.now()
}

function generateSessionId(): string {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
    let result = ""
    for (let i = 0; i < 12; i++) {
        result += chars.charAt(Math.floor(Math.random() * chars.length))
    }
    return result
}

async function scrobbleSong(song: SearchSong, time: number) {
    if ((song.providerId ?? NETEASE_PROVIDER_ID) !== NETEASE_PROVIDER_ID) return
    try {
        const config = await loadConfig()
        if (!config.ncmCookie) return
        await ncmScrobble(song.id, song.al?.id ?? 0, time, config.ncmCookie)
    } catch {
        // 打卡失败不影响播放
    }
}

async function submitPlayState(song: SearchSong, progress: number) {
    if ((song.providerId ?? NETEASE_PROVIDER_ID) !== NETEASE_PROVIDER_ID) return
    // 必须在 await 之前占位并快照本次会话，避免事件重入或切歌时串用会话。
    const now = nowMs()
    if (now - lastSubmitTime < SUBMIT_INTERVAL) return
    lastSubmitTime = now
    const sessionId = currentSessionId
    try {
        const config = await loadConfig()
        if (!config.ncmCookie || !sessionId) return
        await ncmSubmitPlayState(song.id, progress, "list_loop", sessionId, config.ncmCookie)
    } catch {
        // 提交失败不影响播放
    }
}

// ── 下一首预加载 + 智能随机 ──
const playedShuffleIds = new Set<string>()
// 上一首历史：记录切歌前的曲目键，prev() 优先真实回退（兼容随机播放）
const backStack: string[] = []
const BACK_STACK_LIMIT = 100

function songKey(song: SearchSong): string {
    return trackKey(song)
}

function pushBackStack(song: SearchSong | null) {
    if (!song) return
    const key = songKey(song)
    if (backStack[backStack.length - 1] === key) return
    backStack.push(key)
    if (backStack.length > BACK_STACK_LIMIT) backStack.shift()
}

function popPreviousIndex(): number {
    const currentKey = player.currentSong ? songKey(player.currentSong) : ""
    while (backStack.length > 0) {
        const key = backStack.pop()
        if (key === undefined) break
        if (key === currentKey) continue
        const idx = player.queue.findIndex((song) => songKey(song) === key)
        if (idx !== -1) return idx
    }
    return -1
}

// ── 歌词偏移持久化（按歌曲键保存在本地配置） ──
const LYRIC_OFFSET_LIMIT = 15
let lyricOffsets: Record<string, number> | null = null
let lyricOffsetsLoading: Promise<Record<string, number>> | null = null

async function ensureLyricOffsets(): Promise<Record<string, number>> {
    if (lyricOffsets) return lyricOffsets
    if (lyricOffsetsLoading) return lyricOffsetsLoading
    const loading = (async () => {
        try {
            const config = await loadConfig()
            const raw = config.lyricOffsets
            const next: Record<string, number> = {}
            if (raw && typeof raw === "object" && !Array.isArray(raw)) {
                for (const [key, value] of Object.entries(raw)) {
                    if (typeof value === "number" && Number.isFinite(value)) next[key] = value
                }
            }
            lyricOffsets = next
        } catch {
            lyricOffsets = {}
        }
        return lyricOffsets ?? {}
    })().finally(() => {
        lyricOffsetsLoading = null
    })
    lyricOffsetsLoading = loading
    return loading
}

async function loadLyricOffsetFor(song: SearchSong) {
    const key = songKey(song)
    const offsets = await ensureLyricOffsets()
    if (player.currentSong && songKey(player.currentSong) === key) {
        const value = offsets[key]
        player.lyricOffset = typeof value === "number" ? value : 0
        syncLyricIndex(true)
    }
}

/** 调整当前歌曲的歌词时间偏移：正数延后、负数提前，范围 ±15 秒。 */
export async function setLyricOffset(offset: number) {
    const song = player.currentSong
    if (!song || !Number.isFinite(offset)) return
    const rounded =
        Math.round(Math.min(LYRIC_OFFSET_LIMIT, Math.max(-LYRIC_OFFSET_LIMIT, offset)) * 10) / 10
    player.lyricOffset = rounded
    syncLyricIndex(true)
    const key = songKey(song)
    await ensureLyricOffsets()
    const next = { ...(lyricOffsets ?? {}) }
    if (Math.abs(rounded) < 0.05) delete next[key]
    else next[key] = rounded
    lyricOffsets = next
    try {
        await saveConfig("lyricOffsets", next)
    } catch {
        // 保存失败时仍保留本次会话内的校准值
    }
}

// ── 歌词手动匹配（重选歌词来源） ──

let lyricSourceKey = ""

/** 为当前歌曲重新搜歌词候选（复用当前默认 Provider 的搜索能力）。 */
export async function searchLyricCandidates(keywords: string, limit = 8): Promise<Track[]> {
    const keyword = keywords.trim()
    if (!keyword) return []
    const providers = await musicService.providers()
    if (!providers.length) return []
    let preferred = ""
    try {
        preferred = (await loadConfig()).defaultProviderId
    } catch {
        preferred = ""
    }
    const providerId = providers.some((provider) => provider.id === preferred)
        ? preferred
        : (providers.find((provider) => provider.id === NETEASE_PROVIDER_ID)?.id ?? providers[0].id)
    return musicService.searchLyric(providerId, keyword, limit)
}

/** 使用候选曲目的歌词替换当前歌曲歌词，并写入本地缓存。 */
export async function useLyricsCandidate(candidate: Track): Promise<boolean> {
    const song = player.currentSong
    if (!song) return false
    const key = songKey(song)
    const res = await musicService.lyric(candidate)
    const lyrics = parseProviderLyrics(res)
    if (!lyrics.length) return false
    lyricSourceKey = key
    setCachedLyrics(key, lyrics)
    if (player.currentSong && songKey(player.currentSong) === key) {
        player.lyrics = lyrics
        syncLyricIndex(true)
    }
    return true
}

/** 放弃手动匹配，重新从歌曲自身 Provider 拉取歌词。 */
export async function restoreDefaultLyrics(): Promise<void> {
    const song = player.currentSong
    if (!song) return
    const key = songKey(song)
    lyricSourceKey = ""
    deleteCachedLyrics(key)
    const res = await musicService.lyric(songTrack(song)).catch(() => null)
    if (player.currentSong && songKey(player.currentSong) === key) {
        const lyrics = parseProviderLyrics(res)
        if (lyrics.length) setCachedLyrics(key, lyrics)
        player.lyrics = lyrics
        syncLyricIndex(true)
    }
}

export function hasCustomLyrics(): boolean {
    return Boolean(player.currentSong && lyricSourceKey === songKey(player.currentSong))
}

let plannedNextIndex = -1
let plannedNextKey = ""
let preloadPrepared = false
let preloaded: {
    songKey: string
    url: string
    lyrics: LyricLine[]
    prefQuality: PlayerState["quality"] // 预加载发起时用户设置的音质
    quality: PlayerState["quality"] // 实际生效（可能被降级）的音质
} | null = null
let preloadingKey = ""
let preloadFailedKey = ""
const preloadAudio = new Audio()
preloadAudio.preload = "auto"
preloadAudio.muted = true
// 与主播放器一致的 CORS 模式：命中同一份缓存，也避免预加载与正式播放模式不一致
preloadAudio.crossOrigin = "anonymous"

// 退出登录或切换账号后，清理音质降级缓存与下一首预加载结果，避免沿用旧账号权限。
watch(
    () => [ncmSession.cookie, ncmSession.profile?.userId] as const,
    () => {
        qualityFallbackCache.clear()
        preloaded = null
        invalidatePlan()
    },
    { flush: "sync" },
)

function invalidatePlan() {
    plannedNextIndex = -1
    plannedNextKey = ""
    preloadPrepared = false
}

// 智能随机：优先从未播放过的歌中随机，全部播过则重置一轮
function pickNextIndex(): number {
    const n = player.queue.length
    if (n === 0) return -1
    if (player.shuffle) {
        if (n === 1) return 0
        let candidates = player.queue
            .map((_, i) => i)
            .filter(
                (i) => i !== player.queueIndex && !playedShuffleIds.has(songKey(player.queue[i])),
            )
        if (candidates.length === 0) {
            playedShuffleIds.clear()
            if (player.currentSong) playedShuffleIds.add(songKey(player.currentSong))
            candidates = player.queue.map((_, i) => i).filter((i) => i !== player.queueIndex)
        }
        return candidates[Math.floor(Math.random() * candidates.length)]
    }
    const nextIdx = (player.queueIndex + 1) % n
    if (nextIdx === 0 && player.repeatMode === "none") return -1
    return nextIdx
}

async function preloadNext() {
    if (preloadPrepared) return
    preloadPrepared = true
    if (player.queue.length === 0 || player.repeatMode === "one") return
    // 每个播放计划只做一次尾段预选，包含没有下一首的情况。
    plannedNextIndex = pickNextIndex()
    const song = player.queue[plannedNextIndex]
    plannedNextKey = song ? songKey(song) : ""
    if (!song) return
    const nextKey = songKey(song)
    if (preloaded?.songKey === nextKey || preloadingKey === nextKey || preloadFailedKey === nextKey)
        return
    const prefQuality = player.quality
    preloadingKey = nextKey
    const cacheKey = nextKey
    const cachedLyrics = getCachedLyrics(cacheKey)
    try {
        const [urlRes, lyricRes] = await Promise.all([
            fetchSongUrl(song),
            cachedLyrics
                ? Promise.resolve(null)
                : musicService.lyric(songTrack(song)).catch(() => null),
        ])
        if (preloadingKey !== nextKey || player.quality !== prefQuality) return
        const lyrics = cachedLyrics ?? (lyricRes ? parseProviderLyrics(lyricRes) : [])
        if (!cachedLyrics && lyricRes && (lyricRes.lrc || lyricRes.yrc || lyricRes.tlyric)) {
            setCachedLyrics(cacheKey, lyrics)
        }
        const url = urlRes.url
        if (url) {
            preloaded = {
                songKey: nextKey,
                url,
                lyrics,
                prefQuality,
                quality: urlRes.quality,
            }
            // 预热音频缓冲，切歌时命中浏览器缓存
            preloadAudio.src = url
        } else {
            preloadFailedKey = nextKey
        }
    } catch {
        if (preloadingKey === nextKey) preloadFailedKey = nextKey
    } finally {
        if (preloadingKey === nextKey) preloadingKey = ""
    }
}

function hasSelectedSource() {
    return (
        lastPlayedSong !== null &&
        player.currentSong !== null &&
        songKey(lastPlayedSong) === songKey(player.currentSong) &&
        Boolean(currentAudioSrc) &&
        audio.currentSrc === currentAudioSrc &&
        audio.readyState >= 1
    )
}

function selectedTime() {
    if (hasSelectedSource()) return pendingSeek ?? audio.currentTime
    return !currentAudioSrc ||
        !lastPlayedSong ||
        !player.currentSong ||
        songKey(lastPlayedSong) === songKey(player.currentSong)
        ? player.currentTime
        : 0
}

function snapshot(): PlayerSnapshot {
    return {
        queue: [...player.queue],
        queueIndex: player.queueIndex,
        currentTime: player.currentSong ? selectedTime() : 0,
        volume: player.volume,
        quality: player.quality,
        repeatMode: player.repeatMode,
        shuffle: player.shuffle,
    }
}

function flushSnapshot() {
    if (saveTimer !== null) clearTimeout(saveTimer)
    saveTimer = null
    lastTimeSave = nowMs()
    void savePlayerSnapshot(snapshot())
}

function schedulePersist() {
    if (saveTimer !== null) clearTimeout(saveTimer)
    saveTimer = setTimeout(flushSnapshot, 800)
}

function persistPosition(flush = false) {
    if (seekSaveTimer !== null) clearTimeout(seekSaveTimer)
    seekSaveTimer = null
    if (saveTimer !== null) {
        // 结构快照待写时，从同一份状态记录位置，不把进度写到上一首歌的快照下。
        if (flush) flushSnapshot()
        return
    }
    const song = player.currentSong
    if (!song) return
    lastTimeSave = nowMs()
    void savePlaybackPosition(song, selectedTime(), flush)
}

function scheduleSeekPersist() {
    if (seekSaveTimer !== null) clearTimeout(seekSaveTimer)
    seekSaveTimer = setTimeout(() => persistPosition(true), 800)
}

function recordHistory(song: SearchSong) {
    const key = songKey(song)
    const idx = playHistory.findIndex((e) => songKey(e.song) === key)
    if (idx !== -1) playHistory.splice(idx, 1)
    playHistory.unshift({ song, playedAt: Date.now() })
    if (playHistory.length > 100) playHistory.length = 100
    saveHistory([...playHistory])
}

export function clearHistory() {
    playHistory.length = 0
    saveHistory([])
}

async function restorePlayerState() {
    const [snap, hist] = await Promise.all([loadPlayerSnapshot(), loadHistory()])
    playHistory.push(...hist)
    historyLoaded.value = true
    if (snap?.queue.length && !player.currentSong && loadSeq === 0) {
        player.queue = snap.queue
        player.queueIndex = Math.min(Math.max(snap.queueIndex, 0), snap.queue.length - 1)
        player.currentSong = player.queue[player.queueIndex] ?? null
        player.volume = snap.volume
        audio.volume = snap.volume
        player.quality = snap.quality
        player.actualQuality = snap.quality
        player.repeatMode = snap.repeatMode
        player.shuffle = snap.shuffle
        player.duration = (player.currentSong?.dt ?? 0) / 1000
        player.currentTime = clampTime(snap.currentTime)
        resumeTime = player.currentTime
        setWindowTitle(player.currentSong)
    } else if (loadSeq !== 0 || player.queue.length) {
        schedulePersist()
    }
    // 只观察数组结构：保留外部直接 splice 的用法，不遍历每首歌的专辑和歌手。
    watch(
        () => player.queue,
        () => {
            invalidatePlan()
            schedulePersist()
        },
        { deep: 1 },
    )
    watch(
        () => [player.queueIndex, player.volume, player.quality, player.repeatMode, player.shuffle],
        schedulePersist,
    )
}
restorePlayerState()

const PROGRESS_INTERVAL = 200
const MEDIA_SYNC_INTERVAL = 2000
const POSITION_SAVE_INTERVAL = 10000
let lastProgressUpdate = -Infinity
let lastMediaSync = 0

function clampTime(seconds: number, duration = player.duration) {
    const t = Number.isFinite(seconds) ? Math.max(0, seconds) : 0
    return Number.isFinite(duration) && duration > 0 ? Math.min(t, duration) : t
}

function syncLyricIndex(force = false) {
    const { lyrics, currentLyricIndex: index, currentTime, lyricOffset } = player
    const time = currentTime + lyricOffset
    if (
        force ||
        time < (lyrics[index]?.time ?? -Infinity) ||
        time >= (lyrics[index + 1]?.time ?? Infinity)
    ) {
        player.currentLyricIndex = getCurrentLine(lyrics, time)
    }
}

function publishProgress(force = false) {
    if (!hasSelectedSource()) return
    const now = nowMs()
    if (!force && (document.hidden || now - lastProgressUpdate < PROGRESS_INTERVAL)) return
    lastProgressUpdate = now
    if (Number.isFinite(audio.duration) && audio.duration > 0) player.duration = audio.duration
    player.currentTime = clampTime(selectedTime())
    syncLyricIndex()
}

function syncMediaPosition(position: number, state?: { isPlaying?: boolean; duration?: number }) {
    lastMediaSync = nowMs()
    void updateMedia({ position, ...state })
}

// ── 交叉淡入淡出 ──

interface CrossfadeState {
    idx: number
    song: SearchSong
    url: string
    quality: PlayerState["quality"]
    lyrics: LyricLine[]
    startedAt: number
    durationMs: number
    progress: number
    timer: ReturnType<typeof setInterval> | null
    fromPreloaded: boolean
}

let crossfadeSeconds = 0
let crossfadePreparing = false
let crossfade: CrossfadeState | null = null
const fadeAudio = new Audio()
fadeAudio.preload = "auto"

export function applyCrossfadeSeconds(seconds: number) {
    const parsed = Number(seconds)
    crossfadeSeconds = Number.isFinite(parsed) ? Math.min(15, Math.max(0, parsed)) : 0
    if (crossfadeSeconds <= 0) cancelCrossfade()
}

export function getCrossfadeSeconds(): number {
    return crossfadeSeconds
}

function setCrossfadeProgress(p: number) {
    const active = crossfade
    if (!active) return
    const clamped = Math.min(1, Math.max(0, p))
    active.progress = clamped
    const base = player.volume
    audio.volume = base * Math.cos((clamped * Math.PI) / 2)
    fadeAudio.volume = base * Math.sin((clamped * Math.PI) / 2)
}

function syncAudioVolume() {
    if (crossfade) {
        setCrossfadeProgress(crossfade.progress)
        return
    }
    audio.volume = player.volume
}

function stopFadeAudio() {
    fadeAudio.pause()
    fadeAudio.removeAttribute("src")
    fadeAudio.load()
}

function cancelCrossfade() {
    crossfadePreparing = false
    const active = crossfade
    if (!active) {
        if (audio.volume !== player.volume) audio.volume = player.volume
        return
    }
    if (active.timer !== null) clearInterval(active.timer)
    crossfade = null
    stopFadeAudio()
    audio.volume = player.volume
}

function maybeStartCrossfade() {
    if (crossfade || crossfadePreparing || crossfadeSeconds <= 0) return
    if (player.repeatMode === "one") return
    if (audio.paused || audio.ended || audio.seeking || !hasSelectedSource() || !lastPlayedSong)
        return
    if (player.queue.length === 0 || player.duration <= 0) return
    const remaining = player.duration - audio.currentTime
    if (remaining > crossfadeSeconds || remaining <= 0.2) return
    const plannedSong = plannedNextIndex >= 0 ? player.queue[plannedNextIndex] : undefined
    const idx =
        plannedNextIndex !== -1 && plannedSong && songKey(plannedSong) === plannedNextKey
            ? plannedNextIndex
            : pickNextIndex()
    if (idx === -1) return
    const nextSong = player.queue[idx]
    if (!nextSong || songKey(nextSong) === songKey(lastPlayedSong)) return
    crossfadePreparing = true
    void beginCrossfade(idx, nextSong)
}

async function beginCrossfade(idx: number, song: SearchSong) {
    const key = songKey(song)
    let resolved: {
        url: string
        quality: PlayerState["quality"]
        lyrics: LyricLine[]
        fromPreloaded: boolean
    }
    try {
        if (preloaded?.songKey === key && preloaded.prefQuality === player.quality) {
            resolved = {
                url: preloaded.url,
                quality: preloaded.quality,
                lyrics: preloaded.lyrics,
                fromPreloaded: true,
            }
        } else {
            const res = await fetchSongUrl(song)
            resolved = {
                url: res.url ?? "",
                quality: res.quality,
                lyrics: getCachedLyrics(key) ?? [],
                fromPreloaded: false,
            }
        }
    } catch {
        crossfadePreparing = false
        return
    }
    if (!crossfadePreparing) return
    crossfadePreparing = false
    if (!resolved.url || audio.paused || audio.ended || !hasSelectedSource() || !lastPlayedSong)
        return
    const { url, quality, lyrics, fromPreloaded } = resolved
    const remainingMs = Math.max(0, player.duration - audio.currentTime) * 1000
    const fadeMs = Math.min(crossfadeSeconds * 1000, remainingMs)
    if (fadeMs < 500) return
    if (audio.crossOrigin === "anonymous") fadeAudio.crossOrigin = "anonymous"
    else fadeAudio.removeAttribute("crossorigin")
    if (isElementInEqualizerGraph(audio) && getEqualizerAnalyser()) {
        connectElementToEqualizer(fadeAudio)
    }
    fadeAudio.src = url
    fadeAudio.currentTime = 0
    fadeAudio.volume = 0
    const next: CrossfadeState = {
        idx,
        song,
        url,
        quality,
        lyrics,
        startedAt: nowMs(),
        durationMs: fadeMs,
        progress: 0,
        timer: null,
        fromPreloaded,
    }
    crossfade = next
    setCrossfadeProgress(0)
    next.timer = setInterval(tickCrossfade, 50)
    void fadeAudio.play().catch(() => {
        if (crossfade === next) cancelCrossfade()
    })
    tickCrossfade()
}

function tickCrossfade() {
    const active = crossfade
    if (!active) return
    if (audio.ended) {
        finishCrossfade(active)
        return
    }
    const p = (nowMs() - active.startedAt) / active.durationMs
    if (p >= 1) {
        finishCrossfade(active)
        return
    }
    setCrossfadeProgress(p)
}

function finishCrossfade(active: CrossfadeState) {
    if (crossfade !== active) return
    if (active.timer !== null) clearInterval(active.timer)
    crossfade = null
    const fadeTime = Number.isFinite(fadeAudio.currentTime)
        ? fadeAudio.currentTime
        : active.durationMs / 1000
    const duration = active.song.dt > 0 ? active.song.dt / 1000 : fadeTime
    const seekTo = clampTime(fadeTime, duration)
    stopFadeAudio()
    audio.volume = player.volume
    const prevSong = player.currentSong
    if (prevSong && songKey(prevSong) !== songKey(active.song)) pushBackStack(prevSong)
    player.queueIndex = active.idx
    player.currentSong = active.song
    preloaded = null
    preloadFailedKey = ""
    playedShuffleIds.add(songKey(active.song))
    invalidatePlan()
    audioRetryKey = ""
    const seq = ++loadSeq
    player.loading = false
    activateTrack(active.song, active.url, active.quality, seekTo, active.lyrics)
    if (active.lyrics.length === 0) {
        const key = songKey(active.song)
        const cached = getCachedLyrics(key)
        if (cached) {
            player.lyrics = cached
            syncLyricIndex(true)
        } else {
            void fetchLyricsFor(active.song, seq)
        }
    }
}

async function fetchLyricsFor(song: SearchSong, seq: number) {
    const key = songKey(song)
    const lyricRes = await musicService.lyric(songTrack(song)).catch(() => null)
    if (seq !== loadSeq) return
    if (!player.currentSong || songKey(player.currentSong) !== key) return
    if (!lyricRes) {
        player.lyrics = []
        syncLyricIndex(true)
        return
    }
    const lyrics = parseProviderLyrics(lyricRes)
    if (lyricRes.lrc || lyricRes.yrc || lyricRes.tlyric) setCachedLyrics(key, lyrics)
    player.lyrics = lyrics
    syncLyricIndex(true)
}

// 播放时钟由媒体元素提供，和 WebView 的刷新率、可视化动画无关。
function onAudioTimeUpdate() {
    publishProgress()
    if (audio.paused || audio.ended || audio.seeking || !hasSelectedSource() || !lastPlayedSong)
        return
    const now = nowMs()
    const position = audio.currentTime
    if (now - lastMediaSync >= MEDIA_SYNC_INTERVAL) syncMediaPosition(position)
    if (now - lastTimeSave >= POSITION_SAVE_INTERVAL) persistPosition()
    if (now - lastSubmitTime >= SUBMIT_INTERVAL) {
        void submitPlayState(lastPlayedSong, Math.floor(position))
    }
    if (
        !preloadPrepared &&
        player.duration > 0 &&
        (player.duration - position <= 30 || position >= 15)
    )
        void preloadNext()
    maybeStartCrossfade()
}

function onAudioLoadedMetadata() {
    if (!hasSelectedSource()) return
    if (pendingSeek !== null) {
        const requested = pendingSeek
        pendingSeek = null
        audio.currentTime = clampTime(requested, audio.duration)
    }
    publishProgress(true)
    syncMediaPosition(audio.currentTime, { duration: player.duration })
}

function onAudioDurationChange() {
    publishProgress(true)
}

function onAudioSeeked() {
    if (!hasSelectedSource()) return
    publishProgress(true)
    syncMediaPosition(audio.currentTime)
    scheduleSeekPersist()
}

function onAudioPlay() {
    player.playing = !audio.paused
    publishProgress(true)
    if (!audio.paused) {
        emitPlayerEvent({ type: "play", song: lastPlayedSong })
        void updateMedia({ isPlaying: true })
        if (equalizer.enabled) resumeEqualizerContext()
    }
}

function onAudioPlaying() {
    refreshSpectrum()
}

function onAudioWaiting() {
    stopSpectrum()
}

function onAudioPause() {
    if (!audio.paused) return // 上一音源的 pause 事件可能已经排队
    if (audio.ended && crossfade) return // 正常播完交由 ended 完成交叉淡入淡出
    player.playing = false
    emitPlayerEvent({ type: "pause", song: lastPlayedSong })
    stopSpectrum()
    publishProgress(true)
    if (!audio.ended && crossfade) cancelCrossfade()
    if (!lastPlayedSong || !currentAudioSrc) return
    syncMediaPosition(audio.currentTime, { isPlaying: false })
    if (hasSelectedSource()) persistPosition(true)
}

function onAudioEnded() {
    if (!audio.ended) return
    if (crossfade) {
        finishCrossfade(crossfade)
        return
    }
    player.playing = false
    stopSpectrum()
    publishProgress(true)
    next()
}

function onAudioError() {
    if (crossfade) cancelCrossfade()
    // CORS 模式的媒体加载失败（常见于不返回 ACAO 的第三方源）：自动去掉 crossOrigin
    // 重载同一地址，宁可没有频谱也不能没声音；每个源只降级一次。
    const failedSrc = audio.src
    if (
        !corsRetried &&
        failedSrc &&
        failedSrc === currentAudioSrc &&
        audio.crossOrigin === "anonymous"
    ) {
        corsRetried = true
        stopSpectrum()
        pendingSeek = selectedTime()
        if (isElementInEqualizerGraph(audio)) {
            // 已绑定 Web Audio 的元素去掉 crossOrigin 后会静音，重建未绑定元素并临时旁路均衡器。
            replaceAudioAfterCorsFallback(failedSrc)
        } else {
            audio.removeAttribute("crossorigin")
            audio.src = failedSrc
            currentAudioSrc = audio.src
            audio.load()
        }
        void audio.play().catch(() => {})
        return
    }
    stopSpectrum()
    const song = lastPlayedSong
    if (
        song &&
        currentAudioSrc &&
        failedSrc === currentAudioSrc &&
        player.currentSong &&
        songKey(player.currentSong) === songKey(song)
    ) {
        // 播放地址过期或瞬时网络错误：同一首歌只自动重取一次音源，避免死循环。
        if (audioRetryKey !== songKey(song)) {
            audioRetryKey = songKey(song)
            void loadAndPlay(song, selectedTime(), true)
            return
        }
        player.playing = false
        toast.error("歌曲播放失败，请稍后重试。")
    }
    player.loading = false
}

function replaceAudioAfterCorsFallback(failedSrc: string) {
    const old = audio
    detachAudioListeners(old)
    old.pause()
    old.removeAttribute("src")
    old.load()
    const next = createAudioElement()
    next.volume = player.volume
    next.removeAttribute("crossorigin")
    attachAudioListeners(next)
    audio = next
    player.audio = next
    void applyOutputDevice(next)
    next.src = failedSrc
    currentAudioSrc = next.src
    next.load()
}

function attachAudioListeners(el: HTMLAudioElement) {
    el.addEventListener("timeupdate", onAudioTimeUpdate)
    el.addEventListener("loadedmetadata", onAudioLoadedMetadata)
    el.addEventListener("durationchange", onAudioDurationChange)
    el.addEventListener("seeked", onAudioSeeked)
    el.addEventListener("play", onAudioPlay)
    el.addEventListener("playing", onAudioPlaying)
    el.addEventListener("waiting", onAudioWaiting)
    el.addEventListener("pause", onAudioPause)
    el.addEventListener("ended", onAudioEnded)
    el.addEventListener("error", onAudioError)
}

function detachAudioListeners(el: HTMLAudioElement) {
    el.removeEventListener("timeupdate", onAudioTimeUpdate)
    el.removeEventListener("loadedmetadata", onAudioLoadedMetadata)
    el.removeEventListener("durationchange", onAudioDurationChange)
    el.removeEventListener("seeked", onAudioSeeked)
    el.removeEventListener("play", onAudioPlay)
    el.removeEventListener("playing", onAudioPlaying)
    el.removeEventListener("waiting", onAudioWaiting)
    el.removeEventListener("pause", onAudioPause)
    el.removeEventListener("ended", onAudioEnded)
    el.removeEventListener("error", onAudioError)
}

attachAudioListeners(audio)

document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
        stopSpectrum()
        if (
            saveTimer !== null ||
            seekSaveTimer !== null ||
            (!audio.paused && hasSelectedSource())
        ) {
            persistPosition(true)
        }
    } else {
        publishProgress(true)
        refreshSpectrum()
    }
})
window.addEventListener("pagehide", () => {
    if (saveTimer !== null || seekSaveTimer !== null || (!audio.paused && hasSelectedSource())) {
        persistPosition(true)
    }
})

function rollbackCurrentSong() {
    const prev = lastPlayedSong
    if (prev) {
        player.currentSong = prev
        const idx = player.queue.findIndex((s) => songKey(s) === songKey(prev))
        if (idx !== -1) player.queueIndex = idx
    } else {
        player.currentSong = null
    }
}

function activateTrack(
    song: SearchSong,
    url: string,
    quality: PlayerState["quality"],
    seekTo: number,
    lyrics: LyricLine[] = [],
) {
    stopSpectrum()
    cancelCrossfade()
    captureFailed = false
    captureAttempts = 0
    corsRetried = false
    eqCorsWarnedFor = ""
    syncAudioVolume()
    const needsCors = Boolean(
        (captureStream && AudioContextCtor) ||
        isElementInEqualizerGraph(audio) ||
        equalizer.enabled,
    )
    if (needsCors) audio.crossOrigin = "anonymous"
    else audio.removeAttribute("crossorigin")
    audio.src = url
    currentAudioSrc = audio.src
    if (equalizer.enabled) {
        resumeEqualizerContext()
        connectElementToEqualizer(audio)
    }
    void applyOutputDevice()

    lastPlayedSong = song
    emitPlayerEvent({ type: "song-change", song })
    player.actualQuality = quality
    player.duration = song.dt / 1000
    player.currentTime = clampTime(seekTo)
    resumeTime = 0
    pendingSeek = player.currentTime > 0 ? player.currentTime : null
    player.lyrics = lyrics
    player.lyricOffset = 0
    syncLyricIndex(true)
    void loadLyricOffsetFor(song)
    lastProgressUpdate = -Infinity
    lastTimeSave = lastMediaSync = lastSubmitTime = nowMs()
    currentSessionId = generateSessionId()
    if (seekSaveTimer !== null) clearTimeout(seekSaveTimer)
    seekSaveTimer = null
    // 同一首歌重播或更换音质也要用新的起点替换之前的进度键。
    schedulePersist()
    syncMediaMetadata(song)
    void audio.play().catch(() => {})
    void setWindowTitle(song)
    recordHistory(song)
    startScrobbleTimer(song)
}

async function loadAndPlay(song: SearchSong, seekTo = 0, isRetry = false) {
    if (!isRetry) audioRetryKey = ""
    cancelCrossfade()
    const seq = ++loadSeq
    player.loading = true
    playedShuffleIds.add(songKey(song))
    invalidatePlan()
    preloadFailedKey = ""

    try {
        const cached =
            preloaded?.songKey === songKey(song) && preloaded.prefQuality === player.quality
                ? preloaded
                : null
        if (cached) {
            preloaded = null
            activateTrack(song, cached.url, cached.quality, seekTo, cached.lyrics)
            if (cached.lyrics.length > 0) return
            const cacheKey = songKey(song)
            const cachedLyrics = getCachedLyrics(cacheKey)
            if (cachedLyrics) {
                player.lyrics = cachedLyrics
                syncLyricIndex(true)
                return
            }
            const lyricRes = await musicService.lyric(songTrack(song)).catch(() => null)
            if (seq !== loadSeq || !lyricRes) return
            const lyrics = parseProviderLyrics(lyricRes)
            if (lyricRes.lrc || lyricRes.yrc || lyricRes.tlyric) setCachedLyrics(cacheKey, lyrics)
            player.lyrics = lyrics
            syncLyricIndex(true)
            return
        }
        const { url, data: urlData, quality } = await fetchSongUrl(song)
        if (seq !== loadSeq) return
        if (!url) {
            if (urlData?.[0]?.fee === 1) {
                toast.error("该歌曲为VIP专享，请开通VIP后播放。")
            } else if (urlData?.[0]?.fee === 4) {
                toast.error("该歌曲需要购买专辑后播放。")
            } else {
                toast.error("该歌曲暂无版权，请尝试其他音源。")
            }
            rollbackCurrentSong()
            return
        }
        const cacheKey = songKey(song)
        const cachedLyrics = getCachedLyrics(cacheKey)
        activateTrack(song, url, quality, seekTo, cachedLyrics ?? [])
        if (cachedLyrics) return
        // 歌词请求失败不影响正在播放的音频，只保留无歌词状态。
        const lyricRes = await musicService.lyric(songTrack(song)).catch(() => null)
        if (seq !== loadSeq) return
        if (!lyricRes) {
            player.lyrics = []
            syncLyricIndex(true)
            return
        }
        const lyrics = parseProviderLyrics(lyricRes)
        if (lyricRes.lrc || lyricRes.yrc || lyricRes.tlyric) setCachedLyrics(cacheKey, lyrics)
        player.lyrics = lyrics
        syncLyricIndex(true)
    } catch {
        if (seq === loadSeq) {
            rollbackCurrentSong()
            toast.error("播放失败，请稍后重试。")
        }
    } finally {
        if (seq === loadSeq) player.loading = false
    }
}

function startScrobbleTimer(song: SearchSong) {
    if (scrobbleTimer !== null) clearTimeout(scrobbleTimer)
    scrobbleTimer = setTimeout(() => {
        scrobbleTimer = null
        if (
            lastPlayedSong &&
            songKey(lastPlayedSong) === songKey(song) &&
            !audio.paused &&
            !audio.ended
        ) {
            void scrobbleSong(song, Math.floor(song.dt / 1000))
        }
    }, SUBMIT_INTERVAL)
}

let loginRedirectTimer: ReturnType<typeof setTimeout> | null = null

async function checkLoginBeforePlay(song?: SearchSong): Promise<boolean> {
    if ((song?.providerId ?? NETEASE_PROVIDER_ID) !== NETEASE_PROVIDER_ID) return true
    try {
        const config = await loadConfig()
        if (!config.ncmCookie) {
            toast.error("请先登录网易云账号。")
            // 延迟跳转登录页，让用户看到提示
            if (loginRedirectTimer) clearTimeout(loginRedirectTimer)
            loginRedirectTimer = setTimeout(() => {
                router.push("/app/settings/plugins?account=netease")
            }, 1500)
            return false
        }
        return true
    } catch {
        return false
    }
}

export async function play(song?: SearchSong) {
    // 未登录时禁止网易云播放；第三方 Provider 由插件自行处理授权。
    if (!(await checkLoginBeforePlay(song ?? player.currentSong ?? undefined))) return

    if (song) {
        const prevSong = player.currentSong
        if (prevSong && songKey(prevSong) !== songKey(song)) pushBackStack(prevSong)
        player.currentSong = song
        const inQueue = player.queue.findIndex((s) => songKey(s) === songKey(song))
        if (inQueue === -1) {
            player.queue.push(song)
            player.queueIndex = player.queue.length - 1
        } else {
            player.queueIndex = inQueue
        }
        loadAndPlay(song)
    } else if (player.currentSong) {
        if (!audio.src || audio.error) {
            audioRetryKey = ""
            // 地址尚未返回时忽略重复播放；成功换源后才清掉恢复位置。
            if (!player.loading) {
                void loadAndPlay(
                    player.currentSong,
                    audio.error ? player.currentTime || resumeTime : resumeTime,
                )
            }
        } else {
            audioRetryKey = ""
            audio.play().catch(() => {})
        }
    }
}

export async function playQueue(songs: SearchSong[], startIndex = 0) {
    if (await checkLoginBeforePlay()) setQueue(songs, startIndex)
}

export function pause() {
    cancelCrossfade()
    audio.pause()
}

export function toggle() {
    if (player.playing) pause()
    else play()
}

function restartCurrentTrack() {
    const song = player.currentSong
    if (!song) return
    if (!hasSelectedSource() || !currentAudioSrc) {
        loadAndPlay(song, 0)
        return
    }
    pendingSeek = null
    if (seekSaveTimer !== null) clearTimeout(seekSaveTimer)
    seekSaveTimer = null
    audio.currentTime = 0
    player.currentTime = 0
    syncLyricIndex(true)
    syncMediaPosition(0, { duration: player.duration })
    // 单曲循环直接从头重播同一音源，避免重复请求歌曲地址和歌词。
    schedulePersist()
    void audio.play().catch(() => {})
}

export function next() {
    if (player.queue.length === 0) return
    cancelCrossfade()
    if (player.repeatMode === "one" && player.currentSong) {
        restartCurrentTrack()
        return
    }
    const plannedSong = plannedNextIndex >= 0 ? player.queue[plannedNextIndex] : undefined
    const idx =
        plannedNextIndex !== -1 && plannedSong && songKey(plannedSong) === plannedNextKey
            ? plannedNextIndex
            : pickNextIndex()
    if (idx === -1) {
        pause()
        return
    }
    player.queueIndex = idx
    const song = player.queue[idx]
    if (song) {
        const prevSong = player.currentSong
        if (prevSong && songKey(prevSong) !== songKey(song)) pushBackStack(prevSong)
        player.currentSong = song
        loadAndPlay(song)
    }
}

export function prev() {
    if (player.queue.length === 0) return
    cancelCrossfade()
    let idx = popPreviousIndex()
    if (idx === -1) {
        idx = player.shuffle
            ? Math.floor(Math.random() * player.queue.length)
            : (player.queueIndex - 1 + player.queue.length) % player.queue.length
    }
    player.queueIndex = idx
    const song = player.queue[idx]
    if (song) {
        player.currentSong = song
        loadAndPlay(song)
    }
}

export function seek(time: number) {
    if (!player.currentSong || !Number.isFinite(time)) return
    if (crossfade) cancelCrossfade()
    const position = clampTime(time)
    if (!currentAudioSrc) {
        resumeTime = position
    } else if (hasSelectedSource()) {
        pendingSeek = null
        audio.currentTime = clampTime(position, audio.duration)
    } else if (
        lastPlayedSong &&
        player.currentSong &&
        songKey(lastPlayedSong) === songKey(player.currentSong)
    ) {
        pendingSeek = position
    } else {
        return // 新音源仍在请求时，不把目标位置写到上一首歌。
    }
    player.currentTime = position
    syncLyricIndex()
    scheduleSeekPersist()
}

export function seekRelative(seconds: number) {
    seek(selectedTime() + seconds)
}

export function setVolume(vol: number) {
    player.volume = Math.max(0, Math.min(1, vol))
    syncAudioVolume()
}

export function setQuality(q: PlayerState["quality"]) {
    player.quality = q
    player.actualQuality = q
    preloaded = null
    qualityFallbackCache.clear() // 音质变更后重新探测可用档位
    if (player.currentSong) loadAndPlay(player.currentSong)
}

export function toggleRepeat() {
    const modes: PlayerState["repeatMode"][] = ["none", "all", "one"]
    const idx = modes.indexOf(player.repeatMode)
    player.repeatMode = modes[(idx + 1) % modes.length]
    invalidatePlan()
}

export function toggleShuffle() {
    player.shuffle = !player.shuffle
    invalidatePlan()
}

export function cyclePlayMode() {
    if (player.shuffle) {
        // shuffle → sequential
        player.shuffle = false
        player.repeatMode = "none"
    } else if (player.repeatMode === "none") {
        // sequential → list repeat
        player.repeatMode = "all"
    } else if (player.repeatMode === "all") {
        // list repeat → single repeat
        player.repeatMode = "one"
    } else {
        // single repeat → shuffle
        player.shuffle = true
        player.repeatMode = "none"
    }
    invalidatePlan()
}

export type PlayMode = "sequence" | "all" | "one" | "shuffle"

export const PLAY_MODE_LABEL: Record<PlayMode, string> = {
    sequence: "顺序播放",
    all: "列表循环",
    one: "单曲循环",
    shuffle: "随机播放",
}

/** 当前播放模式（顺序 → 列表循环 → 单曲循环 → 随机 循环切换） */
export function getPlayMode(): PlayMode {
    if (player.shuffle) return "shuffle"
    if (player.repeatMode === "one") return "one"
    if (player.repeatMode === "all") return "all"
    return "sequence"
}

export function addToQueue(song: SearchSong) {
    player.queue.push(song)
}

export function playFromQueue(index: number) {
    if (index < 0 || index >= player.queue.length) return
    const prevSong = player.currentSong
    const nextSong = player.queue[index]
    if (prevSong && songKey(prevSong) !== songKey(nextSong)) pushBackStack(prevSong)
    player.queueIndex = index
    player.currentSong = nextSong
    loadAndPlay(player.currentSong)
}

export function removeFromQueue(index: number) {
    if (index < 0 || index >= player.queue.length) return
    player.queue.splice(index, 1)
    if (player.queueIndex > index) player.queueIndex--
    else if (player.queueIndex === index) {
        if (player.queue.length === 0) {
            clearQueue()
            return
        }
        if (player.queueIndex >= player.queue.length) player.queueIndex = 0
        player.currentSong = player.queue[player.queueIndex]
        loadAndPlay(player.currentSong)
    }
}

export function moveQueueItem(from: number, to: number) {
    if (from < 0 || from >= player.queue.length) return
    if (to < 0 || to >= player.queue.length) return
    if (from === to) return
    const [item] = player.queue.splice(from, 1)
    player.queue.splice(to, 0, item)
    if (player.queueIndex === from) {
        player.queueIndex = to
    } else if (from < player.queueIndex && to >= player.queueIndex) {
        player.queueIndex--
    } else if (from > player.queueIndex && to <= player.queueIndex) {
        player.queueIndex++
    }
    invalidatePlan()
}

export function clearQueue() {
    cancelCrossfade()
    ++loadSeq
    player.queue = []
    player.queueIndex = -1
    player.currentSong = null
    player.currentTime = 0
    player.duration = 0
    player.lyrics = []
    player.currentLyricIndex = -1
    player.playing = player.loading = false
    lastPlayedSong = null
    resumeTime = 0
    pendingSeek = null
    if (scrobbleTimer !== null) clearTimeout(scrobbleTimer)
    scrobbleTimer = null
    backStack.length = 0
    audioRetryKey = ""
    if (seekSaveTimer !== null) clearTimeout(seekSaveTimer)
    seekSaveTimer = null
    audio.pause()
    stopSpectrum()
    audio.removeAttribute("crossorigin")
    currentAudioSrc = ""
    audio.removeAttribute("src")
    audio.load()
    void clearMedia()
    void setWindowTitle(null)
    playedShuffleIds.clear()
    invalidatePlan()
    preloaded = null
    preloadingKey = ""
    preloadAudio.removeAttribute("src")
    preloadAudio.load()
    schedulePersist()
}

export function setQueue(songs: SearchSong[], startIndex = 0) {
    // 必须拷贝：直接持有调用方数组会让 removeFromQueue / moveQueueItem 等原地操作
    // 反向改写调用方的数据（例如歌单缓存里的 songs），造成歌单顺序/内容被莫名破坏
    player.queue = [...songs]
    player.queueIndex = startIndex
    backStack.length = 0
    playedShuffleIds.clear()
    invalidatePlan()
    if (songs.length > 0) {
        player.currentSong = songs[startIndex]
        loadAndPlay(songs[startIndex])
    }
}

export function formatTime(seconds: number) {
    const m = Math.floor(seconds / 60)
    const s = Math.floor(seconds % 60)
    return `${m}:${String(s).padStart(2, "0")}`
}

async function loadAudioSettings() {
    try {
        const cfg = await loadConfig()
        outputDeviceId =
            typeof cfg.audioOutputDeviceId === "string" && cfg.audioOutputDeviceId
                ? cfg.audioOutputDeviceId
                : "default"
        applyCrossfadeSeconds(cfg.crossfadeSeconds)
        hydrateEqualizer({
            enabled: cfg.equalizerEnabled,
            preset: cfg.equalizerPreset,
            bands: cfg.equalizerBands,
            preamp: cfg.equalizerPreamp,
        })
        void applyOutputDevice()
    } catch {
        /* 无 Store 的浏览器预览环境保持默认音频设置 */
    }
}

void loadAudioSettings()
