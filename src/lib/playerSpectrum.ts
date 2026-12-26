export type LevelListener = (levels: readonly number[] | null) => void

interface Spectrum {
    ctx: AudioContext
    stream?: MediaStream
    ownedCtx: boolean
    analyser: AnalyserNode
    data: Uint8Array
    bands: Map<number, { start: number; end: number; gain: number }[]>
    levels: Map<number, number[]>
}

export interface AudioSpectrumHost {
    getAudio: () => HTMLAudioElement
    getCurrentAudioSrc: () => string
    isCorsRetried: () => boolean
    getFxAnalyser: () => { ctx: AudioContext; analyser: AnalyserNode } | null
}

type CapturableAudio = HTMLAudioElement & {
    captureStream?: () => MediaStream
    mozCaptureStream?: () => MediaStream
    webkitCaptureStream?: () => MediaStream
}

const LEVELS_INTERVAL = 50

const AudioContextCtor =
    typeof AudioContext !== "undefined"
        ? AudioContext
        : (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext

export function createAudioSpectrum(host: AudioSpectrumHost) {
    const levelListeners = new Set<{ count: number; notify: LevelListener }>()
    let spectrum: Spectrum | null = null
    let spectrumTimer: ReturnType<typeof setTimeout> | null = null
    let captureAttempts = 0
    let captureFailed = false

    function getCaptureStream() {
        const el = host.getAudio() as CapturableAudio
        return el.captureStream ?? el.mozCaptureStream ?? el.webkitCaptureStream
    }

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

    function resetCaptureState() {
        captureFailed = false
        captureAttempts = 0
    }

    function canSample() {
        const audio = host.getAudio()
        const fx = host.getFxAnalyser()
        const captureStream = getCaptureStream()
        const currentAudioSrc = host.getCurrentAudioSrc()
        return (
            levelListeners.size > 0 &&
            !document.hidden &&
            !audio.paused &&
            !audio.ended &&
            !host.isCorsRetried() &&
            audio.readyState >= 2 &&
            audio.currentSrc === currentAudioSrc &&
            Boolean(currentAudioSrc && (fx || (captureStream && AudioContextCtor)))
        )
    }

    function createSpectrum() {
        const audio = host.getAudio()
        const fx = host.getFxAnalyser()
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
        const captureStream = getCaptureStream()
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
            ctx.createMediaStreamSource(stream)
                .connect(analyser)
                .connect(sink)
                .connect(ctx.destination)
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
        const usingFx = Boolean(host.getFxAnalyser())
        if (spectrumTimer === null && (usingFx || (!captureFailed && captureAttempts < 4)))
            sampleSpectrum()
    }

    function subscribe(bars: number, notify: LevelListener) {
        const listener = { count: Math.max(1, Math.min(32, Math.floor(bars) || 1)), notify }
        levelListeners.add(listener)
        captureAttempts = 0
        refreshSpectrum()
        return () => {
            levelListeners.delete(listener)
            if (!levelListeners.size) stopSpectrum()
        }
    }

    function supportsCapture() {
        return Boolean(getCaptureStream() && AudioContextCtor)
    }

    return { subscribe, stopSpectrum, refreshSpectrum, resetCaptureState, supportsCapture }
}
