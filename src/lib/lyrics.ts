export interface LyricLine {
    time: number
    text: string
    /** 歌词翻译；仅当 NCM 返回 tlyric 且该行有对应译文时存在。 */
    translation?: string
}

const TIMESTAMP_RE = /\[(\d{1,3}):(\d{2})(?:[.:](\d{2,3}))?\]/g
// LRC 标准 offset 标签：正值使歌词提前显示，负值使歌词延后显示。
const OFFSET_RE = /^\s*\[offset:\s*([+-]?\d+(?:\.\d+)?)\s*\]\s*$/i

interface RawLyricLine {
    time: number
    text: string
}

interface ParsedLrc {
    lines: RawLyricLine[]
    offsetSeconds: number
}

function parseRawLrc(lrc: string): ParsedLrc {
    const lines: RawLyricLine[] = []
    let offsetSeconds = 0
    for (const raw of lrc.split(/\r?\n/)) {
        const offsetMatch = raw.match(OFFSET_RE)
        if (offsetMatch) {
            const offsetMs = Number(offsetMatch[1])
            if (Number.isFinite(offsetMs)) offsetSeconds = offsetMs / 1000
            continue
        }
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
    lines.sort((a, b) => a.time - b.time)
    return { lines, offsetSeconds }
}

function applyOffset<T extends RawLyricLine>(lines: T[], offsetSeconds: number): T[] {
    if (offsetSeconds === 0) return lines
    return lines
        .map((line) => ({ ...line, time: Math.max(0, line.time - offsetSeconds) }) as T)
        .sort((a, b) => a.time - b.time)
}

/** Parse standard LRC format: [mm:ss.xx]lyric text（支持 [offset:ms] 标签） */
export function parseLrc(lrc: string): LyricLine[] {
    const { lines, offsetSeconds } = parseRawLrc(lrc)
    return applyOffset(lines, offsetSeconds)
}

/**
 * Parse original and translated LRC, attaching each translation to the closest
 * original line (NCM occasionally returns translations a few hundred ms apart).
 */
export function parseLyrics(lrc: string, tlyric?: string): LyricLine[] {
    const original = parseRawLrc(lrc)
    const lines: LyricLine[] = original.lines.map((line) => ({ ...line }))
    const translations = parseRawLrc(tlyric ?? "")
    if (!lines.length || !translations.lines.length)
        return applyOffset(lines, original.offsetSeconds)

    // 先用原始时间戳匹配，再把源歌词的 offset 统一应用到合并后的结果。
    let next = 0
    for (const line of lines) {
        while (
            next + 1 < translations.lines.length &&
            Math.abs(translations.lines[next + 1].time - line.time) <=
                Math.abs(translations.lines[next].time - line.time)
        ) {
            next++
        }
        const candidate = translations.lines[next]
        if (!candidate || Math.abs(candidate.time - line.time) > 0.5) continue
        if (candidate.text !== line.text) line.translation = candidate.text
    }
    return applyOffset(lines, original.offsetSeconds)
}

/** Find the index of the current lyric line based on playback time */
export function getCurrentLine(lyrics: LyricLine[], time: number): number {
    for (let i = lyrics.length - 1; i >= 0; i--) {
        if (lyrics[i].time <= time) return i
    }
    return -1
}
