export interface LyricWord {
    /** 该字/词开始时间（秒，与 LyricLine.time 同一时间轴） */
    time: number
    /** 持续时间（秒） */
    duration: number
    text: string
}

export interface LyricLine {
    time: number
    text: string
    /** 歌词翻译；仅当返回译文且该行有对应译文时存在。 */
    translation?: string
    /** 逐字时间轴（YRC 等逐字歌词格式，可选）。 */
    words?: LyricWord[]
}

const TIMESTAMP_RE = /\[(\d{1,3}):(\d{2})(?:[.:](\d{2,3}))?\]/g
// LRC 标准 offset 标签：正值使歌词提前显示，负值使歌词延后显示。
const OFFSET_RE = /^\s*\[offset:\s*([+-]?\d+(?:\.\d+)?)\s*\]\s*$/i
// YRC 逐字行：[行开始毫秒,行时长毫秒](字开始,字时长,标志)字...
const YRC_LINE_RE = /^\[(\d+),(\d+)\](.*)$/
const YRC_WORD_RE = /\((\d+),(\d+),\d+\)([^(]*)/g

interface RawLyricLine {
    time: number
    text: string
}

interface RawLyricWord {
    start: number
    duration: number
    text: string
}

interface RawYrcLine extends RawLyricLine {
    words: RawLyricWord[]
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

function parseRawYrc(yrc: string): RawYrcLine[] {
    const lines: RawYrcLine[] = []
    for (const raw of yrc.split(/\r?\n/)) {
        const lineMatch = raw.trim().match(YRC_LINE_RE)
        if (!lineMatch) continue
        const lineStartMs = Number(lineMatch[1])
        const body = lineMatch[3] ?? ""
        const words: RawLyricWord[] = []
        for (const wordMatch of body.matchAll(YRC_WORD_RE)) {
            const startMs = Number(wordMatch[1])
            const durationMs = Number(wordMatch[2])
            const text = wordMatch[3] ?? ""
            if (!text) continue
            words.push({ start: startMs, duration: durationMs, text })
        }
        const fallbackText = words.length ? "" : body.trim()
        if (!words.length && !fallbackText) continue
        lines.push({
            time: lineStartMs / 1000,
            text: words.length ? words.map((word) => word.text).join("") : fallbackText,
            words,
        })
    }
    lines.sort((a, b) => a.time - b.time)
    return lines
}

/** 将 YRC 原始字时间规整为秒：兼容相对行首与绝对时间戳两种写法。 */
function normalizeWordTime(lineStartMs: number, wordStart: number, absolute: boolean): number {
    const ms = absolute ? wordStart : lineStartMs + wordStart
    return Math.max(0, ms / 1000)
}

function attachTranslations(
    lines: LyricLine[],
    translationLines: RawLyricLine[],
): LyricLine[] {
    if (!lines.length || !translationLines.length) return lines
    let next = 0
    for (const line of lines) {
        while (
            next + 1 < translationLines.length &&
            Math.abs(translationLines[next + 1].time - line.time) <=
                Math.abs(translationLines[next].time - line.time)
        ) {
            next++
        }
        const candidate = translationLines[next]
        if (!candidate || Math.abs(candidate.time - line.time) > 0.5) continue
        if (candidate.text !== line.text) line.translation = candidate.text
    }
    return lines
}

function parseYrcWithTranslations(yrc: string, ytlyric?: string, tlyric?: string): LyricLine[] {
    const rawLines = parseRawYrc(yrc)
    if (!rawLines.length) return []
    const lines: LyricLine[] = rawLines.map((line) => {
        const absolute =
            line.words.length > 0 && line.words[0].start >= line.time * 1000 - 20
        const lineStartMs = Math.round(line.time * 1000)
        return {
            time: line.time,
            text: line.text,
            words: line.words.length
                ? line.words.map((word) => ({
                      time: normalizeWordTime(lineStartMs, word.start, absolute),
                      duration: Math.max(0, word.duration / 1000),
                      text: word.text,
                  }))
                : undefined,
        }
    })
    const translations =
        parseRawLrc(ytlyric ?? "").lines.length > 0
            ? parseRawLrc(ytlyric ?? "").lines
            : parseRawLrc(tlyric ?? "").lines
    return attachTranslations(lines, translations)
}

/**
 * Parse original and translated LRC, attaching each translation to the closest
 * original line (NCM occasionally returns translations a few hundred ms apart).
 * 若提供逐字歌词 `yrc`（及可选 `ytlyric`），优先返回带逐字时间轴的结果。
 */
export function parseLyrics(lrc: string, tlyric?: string, yrc?: string, ytlyric?: string): LyricLine[] {
    const original = parseRawLrc(lrc)
    if (yrc && yrc.trim()) {
        const yrcLines = parseYrcWithTranslations(yrc, ytlyric, tlyric)
        if (yrcLines.length) {
            return original.offsetSeconds ? applyOffset(yrcLines, original.offsetSeconds) : yrcLines
        }
    }
    const lines: LyricLine[] = original.lines.map((line) => ({ ...line }))
    const translations = parseRawLrc(tlyric ?? "")
    if (!lines.length || !translations.lines.length)
        return applyOffset(lines, original.offsetSeconds)

    // 先用原始时间戳匹配，再把源歌词的 offset 统一应用到合并后的结果。
    attachTranslations(lines, translations.lines)
    return applyOffset(lines, original.offsetSeconds)
}

/** Find the index of the current lyric line based on playback time */
export function getCurrentLine(lyrics: LyricLine[], time: number): number {
    for (let i = lyrics.length - 1; i >= 0; i--) {
        if (lyrics[i].time <= time) return i
    }
    return -1
}
