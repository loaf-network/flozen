export interface CrossfadeStartOptions {
    url: string
    durationMs: number
    crossOrigin: string | null
    connectEqualizer?: (audio: HTMLAudioElement) => void
    onComplete: (elapsedSeconds: number) => void
    onFailed: () => void
}

interface ActiveCrossfade {
    durationMs: number
    startedAt: number
    progress: number
    timer: ReturnType<typeof setInterval>
    onComplete: (elapsedSeconds: number) => void
}

export interface CrossfadeEngineHost {
    getAudio: () => HTMLAudioElement
    getVolume: () => number
}

/**
 * 管理淡入淡出用的副音频元素与音量曲线。主播放器的切歌状态仍由 player.ts 负责，
 * 这里仅处理重叠过渡期间的两路音量与完成/取消通知。
 */
export function createCrossfadeEngine(host: CrossfadeEngineHost) {
    const fadeAudio = new Audio()
    fadeAudio.preload = "auto"
    let active: ActiveCrossfade | null = null

    function applyProgress(current: ActiveCrossfade, p: number) {
        const clamped = Math.min(1, Math.max(0, p))
        current.progress = clamped
        const base = host.getVolume()
        const main = host.getAudio()
        main.volume = base * Math.cos((clamped * Math.PI) / 2)
        fadeAudio.volume = base * Math.sin((clamped * Math.PI) / 2)
    }

    function stopFadeAudio() {
        fadeAudio.pause()
        fadeAudio.removeAttribute("src")
        fadeAudio.load()
    }

    function complete(current: ActiveCrossfade) {
        if (active !== current) return
        clearInterval(current.timer)
        const elapsed = Number.isFinite(fadeAudio.currentTime)
            ? fadeAudio.currentTime
            : current.durationMs / 1000
        active = null
        stopFadeAudio()
        host.getAudio().volume = host.getVolume()
        current.onComplete(elapsed)
    }

    function tick() {
        const current = active
        if (!current) return
        const main = host.getAudio()
        if (main.ended) {
            complete(current)
            return
        }
        const p = (performance.now() - current.startedAt) / current.durationMs
        if (p >= 1) {
            complete(current)
            return
        }
        applyProgress(current, p)
    }

    function start(options: CrossfadeStartOptions): boolean {
        if (active) return false
        const main = host.getAudio()
        if (options.crossOrigin === "anonymous") fadeAudio.crossOrigin = "anonymous"
        else fadeAudio.removeAttribute("crossorigin")
        options.connectEqualizer?.(fadeAudio)
        fadeAudio.src = options.url
        fadeAudio.currentTime = 0
        fadeAudio.volume = 0
        const state = {
            durationMs: options.durationMs,
            startedAt: performance.now(),
            progress: 0,
            timer: 0 as unknown as ReturnType<typeof setInterval>,
            onComplete: options.onComplete,
        } satisfies ActiveCrossfade
        active = state
        applyProgress(state, 0)
        state.timer = setInterval(tick, 50)
        void fadeAudio.play().catch(() => {
            if (active !== state) return
            clearInterval(state.timer)
            active = null
            stopFadeAudio()
            main.volume = host.getVolume()
            options.onFailed()
        })
        tick()
        return true
    }

    function cancel() {
        const current = active
        if (current) clearInterval(current.timer)
        active = null
        stopFadeAudio()
        host.getAudio().volume = host.getVolume()
    }

    function setVolume() {
        if (active) applyProgress(active, active.progress)
        else if (host.getAudio().volume !== host.getVolume())
            host.getAudio().volume = host.getVolume()
    }

    function finishNow() {
        if (active) complete(active)
    }

    return {
        start,
        cancel,
        setVolume,
        finishNow,
        isActive: () => Boolean(active),
    }
}
