export interface LyricLine {
    time: number
    text: string
    /** 歌词翻译；仅当 NCM 返回 tlyric 且该行有对应译文时存在。 */
    translation?: string
}

const TIMESTAMP_RE = /\[(\d{1,3}):(\d{2})(?:[.:](\d{2,3}))?\]/g

/** Parse standard LRC format: [mm:ss.xx]lyric text */
export function parseLrc(lrc: string): LyricLine[] {
    const lines: LyricLine[] = []
    for (const raw of lrc.split(/\r?\n/)) {
        const stamps = [...raw.matchAll(TIMESTAMP_RE)]
        if (!stamps.length) continue
        const text = raw.replace(TIMESTAMP_RE, "").trim()
        if (!text) continue
        for (const match of stamps) {
            const min = parseInt(match[1])
            const sec = parseInt(match[2])
            const fraction = match[3] ?? ""
            const ms = fraction ? parseInt(fraction.padEnd(3, "0")) : 0
            lines.push({ time: min * 60 + sec + ms / 1000, text })
        }
    }
    return lines.sort((a, b) => a.time - b.time)
}

/**
 * Parse original and translated LRC, attaching each translation to the closest
 * original line (NCM occasionally returns translations a few hundred ms apart).
 */
export function parseLyrics(lrc: string, tlyric?: string): LyricLine[] {
    const lines = parseLrc(lrc)
    const translations = parseLrc(tlyric ?? "")
    if (!lines.length || !translations.length) return lines

    let next = 0
    for (const line of lines) {
        while (
            next + 1 < translations.length &&
            Math.abs(translations[next + 1].time - line.time) <=
                Math.abs(translations[next].time - line.time)
        ) {
            next++
        }
        const candidate = translations[next]
        if (!candidate || Math.abs(candidate.time - line.time) > 0.5) continue
        if (candidate.text !== line.text) line.translation = candidate.text
    }
    return lines
}

/** Find the index of the current lyric line based on playback time */
export function getCurrentLine(lyrics: LyricLine[], time: number): number {
    for (let i = lyrics.length - 1; i >= 0; i--) {
        if (lyrics[i].time <= time) return i
    }
    return -1
}
