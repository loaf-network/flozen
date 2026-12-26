export interface AudioByteReader {
    size: number
    read(offset: number, length: number): Promise<Uint8Array>
}

export interface ParsedCover {
    bytes: Uint8Array
    mime: string
    ext: string
}

export interface ParsedAudioTags {
    title?: string
    artists: string[]
    album?: string
    albumArtist?: string
    trackNumber?: number
    year?: string
    genre?: string
    durationMs: number
    bitrateKbps?: number
    sampleRateHz?: number
    cover?: ParsedCover
    embeddedLyrics?: string
}

function emptyTags(): ParsedAudioTags {
    return { artists: [], durationMs: 0 }
}

function mergeTags(target: ParsedAudioTags, patch: ParsedAudioTags): ParsedAudioTags {
    if (!target.title && patch.title) target.title = patch.title
    if (target.artists.length === 0 && patch.artists.length > 0) {
        target.artists = [...patch.artists]
    }
    if (!target.album && patch.album) target.album = patch.album
    if (!target.albumArtist && patch.albumArtist) target.albumArtist = patch.albumArtist
    if (target.trackNumber === undefined && patch.trackNumber !== undefined) {
        target.trackNumber = patch.trackNumber
    }
    if (!target.year && patch.year) target.year = patch.year
    if (!target.genre && patch.genre) target.genre = patch.genre
    if (target.durationMs <= 0 && patch.durationMs > 0) target.durationMs = patch.durationMs
    if (target.bitrateKbps === undefined && patch.bitrateKbps !== undefined) {
        target.bitrateKbps = patch.bitrateKbps
    }
    if (target.sampleRateHz === undefined && patch.sampleRateHz !== undefined) {
        target.sampleRateHz = patch.sampleRateHz
    }
    if (!target.cover && patch.cover) target.cover = patch.cover
    if (!target.embeddedLyrics && patch.embeddedLyrics) {
        target.embeddedLyrics = patch.embeddedLyrics
    }
    return target
}

function concatBytes(...arrays: Uint8Array[]): Uint8Array {
    const total = arrays.reduce((sum, item) => sum + item.length, 0)
    const out = new Uint8Array(total)
    let offset = 0
    for (const item of arrays) {
        out.set(item, offset)
        offset += item.length
    }
    return out
}

function ascii(bytes: Uint8Array, start: number, length: number): string {
    const end = Math.min(bytes.length, start + length)
    let out = ""
    for (let i = Math.max(0, start); i < end; i++) out += String.fromCharCode(bytes[i])
    return out
}

function boxType(bytes: Uint8Array, start: number): string {
    if (start + 4 > bytes.length) return ""
    return String.fromCharCode(bytes[start], bytes[start + 1], bytes[start + 2], bytes[start + 3])
}

function view(bytes: Uint8Array, offset: number, length: number): DataView | null {
    if (offset < 0 || length < 0 || offset + length > bytes.length) return null
    return new DataView(bytes.buffer, bytes.byteOffset + offset, length)
}

function u16be(bytes: Uint8Array, offset: number): number {
    const dv = view(bytes, offset, 2)
    return dv ? dv.getUint16(0, false) : 0
}

function u32be(bytes: Uint8Array, offset: number): number {
    const dv = view(bytes, offset, 4)
    return dv ? dv.getUint32(0, false) : 0
}

function u32le(bytes: Uint8Array, offset: number): number {
    const dv = view(bytes, offset, 4)
    return dv ? dv.getUint32(0, true) : 0
}

function u64be(bytes: Uint8Array, offset: number): number {
    const dv = view(bytes, offset, 8)
    if (!dv) return 0
    return Number(dv.getBigUint64(0, false))
}

function i64le(bytes: Uint8Array, offset: number): number {
    const dv = view(bytes, offset, 8)
    if (!dv) return 0
    return Number(dv.getBigInt64(0, true))
}

function synchsafe(bytes: Uint8Array, offset: number): number {
    if (offset + 4 > bytes.length) return 0
    return (
        ((bytes[offset] & 0x7f) << 21) |
        ((bytes[offset + 1] & 0x7f) << 14) |
        ((bytes[offset + 2] & 0x7f) << 7) |
        (bytes[offset + 3] & 0x7f)
    )
}

function findBytes(haystack: Uint8Array, needle: Uint8Array): number {
    if (needle.length === 0 || haystack.length < needle.length) return -1
    const limit = haystack.length - needle.length
    outer: for (let i = 0; i <= limit; i++) {
        for (let j = 0; j < needle.length; j++) {
            if (haystack[i + j] !== needle[j]) continue outer
        }
        return i
    }
    return -1
}

function asciiBytes(value: string): Uint8Array {
    const out = new Uint8Array(value.length)
    for (let i = 0; i < value.length; i++) out[i] = value.charCodeAt(i) & 0xff
    return out
}

function base64ToBytes(value: string): Uint8Array | null {
    const clean = value.replace(/\s+/g, "")
    if (!clean) return null
    try {
        const binary = atob(clean)
        const out = new Uint8Array(binary.length)
        for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i)
        return out
    } catch {
        return null
    }
}

function sniffImage(bytes: Uint8Array): { mime: string; ext: string } | null {
    if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
        return { mime: "image/jpeg", ext: "jpg" }
    }
    if (
        bytes.length >= 8 &&
        bytes[0] === 0x89 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x4e &&
        bytes[3] === 0x47
    ) {
        return { mime: "image/png", ext: "png" }
    }
    if (bytes.length >= 6 && ascii(bytes, 0, 4) === "GIF8") {
        return { mime: "image/gif", ext: "gif" }
    }
    if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") {
        return { mime: "image/webp", ext: "webp" }
    }
    if (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d) {
        return { mime: "image/bmp", ext: "bmp" }
    }
    return null
}

function extFromMime(mime: string): string {
    const lower = mime.toLowerCase()
    if (lower.includes("png")) return "png"
    if (lower.includes("webp")) return "webp"
    if (lower.includes("gif")) return "gif"
    if (lower.includes("bmp")) return "bmp"
    return "jpg"
}

function decodeLegacyText(bytes: Uint8Array): string {
    let allAscii = true
    for (const byte of bytes) {
        if (byte >= 0x80) {
            allAscii = false
            break
        }
    }
    if (allAscii) return new TextDecoder("utf-8").decode(bytes)
    try {
        return new TextDecoder("utf-8", { fatal: true }).decode(bytes)
    } catch {
        /* 非 UTF-8：尝试 GBK */
    }
    try {
        const gbk = new TextDecoder("gbk").decode(bytes)
        if (/[\u3400-\u9fff]/.test(gbk)) return gbk
    } catch {
        /* 环境不支持 GBK 时回退 Latin-1 */
    }
    return new TextDecoder("iso-8859-1").decode(bytes)
}

function decodeId3Text(raw: Uint8Array, encoding: number): string {
    if (raw.length === 0) return ""
    let text: string
    if (encoding === 1) {
        if (raw.length >= 2 && raw[0] === 0xff && raw[1] === 0xfe) {
            text = new TextDecoder("utf-16le").decode(raw.subarray(2))
        } else if (raw.length >= 2 && raw[0] === 0xfe && raw[1] === 0xff) {
            text = new TextDecoder("utf-16be").decode(raw.subarray(2))
        } else {
            text = new TextDecoder("utf-16le").decode(raw)
        }
    } else if (encoding === 2) {
        text = new TextDecoder("utf-16be").decode(raw)
    } else if (encoding === 3) {
        text = new TextDecoder("utf-8").decode(raw)
    } else {
        text = decodeLegacyText(raw)
    }
    return text.replace(/\0+$/g, "").trim()
}

function findTerminator(bytes: Uint8Array, start: number, encoding: number): number {
    if (encoding === 1 || encoding === 2) {
        for (let i = start; i + 1 < bytes.length; i += 2) {
            if (bytes[i] === 0 && bytes[i + 1] === 0) return i
        }
        return -1
    }
    for (let i = start; i < bytes.length; i++) {
        if (bytes[i] === 0) return i
    }
    return -1
}

export function splitArtists(raw: string): string[] {
    return raw
        .split(/\s*[/／;；、]\s*/)
        .map((part) => part.trim())
        .filter(Boolean)
}

function cleanGenre(raw: string): string {
    const value = raw.trim()
    if (!value) return ""
    const match = value.match(/^\((\d+)\)(.*)$/)
    if (match && match[2].trim()) return match[2].trim()
    if (match) return ""
    return value
}

function parseYear(raw: string): string {
    const value = raw.trim()
    const match = value.match(/(?:19|20)\d{2}/)
    return match ? match[0] : value.slice(0, 16)
}

function parseTrackNumber(raw: string): number | undefined {
    const match = raw.match(/\d+/)
    if (!match) return undefined
    const value = Number(match[0])
    return Number.isFinite(value) && value > 0 ? value : undefined
}

function removeUnsync(bytes: Uint8Array): Uint8Array {
    const out: number[] = []
    for (let i = 0; i < bytes.length; i++) {
        const byte = bytes[i]
        out.push(byte)
        if (byte === 0xff && i + 1 < bytes.length && bytes[i + 1] === 0x00) i++
    }
    return Uint8Array.from(out)
}

interface Id3Result {
    tags: Partial<ParsedAudioTags>
    totalSize: number
}

function parseApic(payload: Uint8Array, v22: boolean): { type: number; cover: ParsedCover } | null {
    if (payload.length < 5) return null
    const encoding = payload[0]
    let pos = 1
    let mime: string
    if (v22) {
        const format = ascii(payload, 1, 3).toLowerCase()
        mime = format === "png" ? "image/png" : "image/jpeg"
        pos = 4
    } else {
        const end = payload.indexOf(0, pos)
        if (end === -1) return null
        mime = ascii(payload, pos, end - pos)
        pos = end + 1
    }
    if (pos >= payload.length) return null
    const type = payload[pos]
    pos += 1
    const descEnd = findTerminator(payload, pos, encoding)
    if (descEnd === -1) return null
    pos = descEnd + (encoding === 1 || encoding === 2 ? 2 : 1)
    if (pos >= payload.length) return null
    const image = payload.subarray(pos)
    const sniffed = sniffImage(image)
    const finalMime = sniffed?.mime ?? (mime || "image/jpeg")
    const ext = sniffed?.ext ?? extFromMime(finalMime)
    return { type, cover: { bytes: image, mime: finalMime, ext } }
}

function parseUslt(payload: Uint8Array): string {
    if (payload.length < 5) return ""
    const encoding = payload[0]
    let pos = 4
    const descEnd = findTerminator(payload, pos, encoding)
    if (descEnd !== -1) pos = descEnd + (encoding === 1 || encoding === 2 ? 2 : 1)
    if (pos >= payload.length) return ""
    return decodeId3Text(payload.subarray(pos), encoding)
}

function decodeTextValues(payload: Uint8Array): string[] {
    if (payload.length < 2) return []
    const encoding = payload[0]
    const text = decodeId3Text(payload.subarray(1), encoding)
    return text
        .split(/\0+/)
        .map((part) => part.trim())
        .filter(Boolean)
}

async function parseId3v2(reader: AudioByteReader): Promise<Id3Result | null> {
    if (reader.size < 10) return null
    const header = await reader.read(0, 10)
    if (header.length < 10 || ascii(header, 0, 3) !== "ID3") return null
    const major = header[3]
    const flags = header[5]
    const tagSize = synchsafe(header, 6)
    const footer = major >= 4 && (flags & 0x10) !== 0 ? 10 : 0
    const totalSize = 10 + tagSize + footer
    const tags: Partial<ParsedAudioTags> = {}
    if (tagSize <= 0 || tagSize > 32 * 1024 * 1024) return { tags, totalSize }
    let body = await reader.read(10, tagSize)
    if ((flags & 0x80) !== 0) body = removeUnsync(body)
    let offset = 0
    if ((flags & 0x40) !== 0) {
        if (major >= 4) {
            const extSize = synchsafe(body, 0)
            offset += extSize > 0 ? extSize : 6
        } else if (body.length >= 4) {
            offset += 4 + u32be(body, 0)
        }
    }
    let bestCoverType = -1
    let lyrics = ""
    while (offset < body.length) {
        if (body[offset] === 0) break
        const frameStart = offset
        let id: string
        let size: number
        let payloadStart: number
        let formatFlags = 0
        if (major === 2) {
            if (frameStart + 6 > body.length) break
            id = ascii(body, frameStart, 3)
            size = (body[frameStart + 3] << 16) | (body[frameStart + 4] << 8) | body[frameStart + 5]
            payloadStart = frameStart + 6
        } else {
            if (frameStart + 10 > body.length) break
            id = ascii(body, frameStart, 4)
            size = major >= 4 ? synchsafe(body, frameStart + 4) : u32be(body, frameStart + 4)
            formatFlags = body[frameStart + 9]
            payloadStart = frameStart + 10
            if (major === 3) {
                if ((formatFlags & 0xc0) !== 0) {
                    offset = frameStart + 10 + size
                    continue
                }
                if ((formatFlags & 0x20) !== 0) payloadStart += 1
            } else if (major >= 4) {
                if ((formatFlags & 0x0c) !== 0) {
                    offset = frameStart + 10 + size
                    continue
                }
                if ((formatFlags & 0x40) !== 0) payloadStart += 1
                if ((formatFlags & 0x01) !== 0) payloadStart += 4
            }
        }
        const frameEnd = (major === 2 ? frameStart + 6 : frameStart + 10) + size
        if (
            !/^[A-Z0-9]{3,4}$/.test(id) ||
            size <= 0 ||
            payloadStart > frameEnd ||
            frameEnd > body.length
        )
            break
        let payload = body.subarray(payloadStart, frameEnd)
        if (major >= 4 && (formatFlags & 0x02) !== 0) payload = removeUnsync(payload)
        offset = frameEnd
        if (id === "TIT2" || id === "TT2") {
            const values = decodeTextValues(payload)
            if (values[0]) tags.title = values[0]
        } else if (id === "TPE1" || id === "TP1") {
            const values = decodeTextValues(payload)
            const artists = values.flatMap(splitArtists)
            if (artists.length) tags.artists = artists
        } else if (id === "TALB" || id === "TAL") {
            const values = decodeTextValues(payload)
            if (values[0]) tags.album = values[0]
        } else if (id === "TPE2" || id === "TP2") {
            const values = decodeTextValues(payload)
            if (values[0]) tags.albumArtist = values[0]
        } else if (id === "TRCK" || id === "TRK") {
            const values = decodeTextValues(payload)
            const track = parseTrackNumber(values[0] ?? "")
            if (track !== undefined) tags.trackNumber = track
        } else if (id === "TYER" || id === "TDRC" || id === "TYE") {
            const values = decodeTextValues(payload)
            if (values[0]) tags.year = parseYear(values[0])
        } else if (id === "TCON" || id === "TCO") {
            const values = decodeTextValues(payload)
            const genre = cleanGenre(values[0] ?? "")
            if (genre) tags.genre = genre
        } else if (id === "APIC" || id === "PIC") {
            const parsed = parseApic(payload, id === "PIC")
            if (parsed && bestCoverType !== 3 && (parsed.type === 3 || bestCoverType === -1)) {
                bestCoverType = parsed.type
                tags.cover = parsed.cover
            }
        } else if (id === "USLT" || id === "ULT") {
            const text = parseUslt(payload)
            if (text && !lyrics) lyrics = text
        }
    }
    if (lyrics) tags.embeddedLyrics = lyrics
    return { tags, totalSize }
}

async function parseId3v1(reader: AudioByteReader): Promise<Partial<ParsedAudioTags> | null> {
    if (reader.size < 128) return null
    const tail = await reader.read(reader.size - 128, 128)
    if (tail.length < 128 || ascii(tail, 0, 3) !== "TAG") return null
    const field = (start: number, length: number) => {
        const slice = tail.subarray(start, start + length)
        const end = slice.indexOf(0)
        return decodeLegacyText(end === -1 ? slice : slice.subarray(0, end)).trim()
    }
    const tags: Partial<ParsedAudioTags> = {}
    const title = field(3, 30)
    const artist = field(33, 30)
    const album = field(63, 30)
    const year = field(93, 4)
    if (title) tags.title = title
    if (artist) tags.artists = splitArtists(artist)
    if (album) tags.album = album
    if (year) tags.year = parseYear(year)
    if (tail[125] === 0 && tail[126] !== 0) tags.trackNumber = tail[126]
    return tags
}

interface Mp3FrameInfo {
    version: number
    layer: number
    bitrate: number
    sampleRate: number
    samplesPerFrame: number
    frameLength: number
    mono: boolean
    protected: boolean
}

function parseMp3FrameHeader(bytes: Uint8Array, offset: number): Mp3FrameInfo | null {
    if (offset + 4 > bytes.length) return null
    const b0 = bytes[offset]
    const b1 = bytes[offset + 1]
    const b2 = bytes[offset + 2]
    const b3 = bytes[offset + 3]
    if (b0 !== 0xff || (b1 & 0xe0) !== 0xe0) return null
    const versionBits = (b1 >> 3) & 0x03
    const layerBits = (b1 >> 1) & 0x03
    if (versionBits === 1 || layerBits === 0) return null
    const version = versionBits === 3 ? 1 : versionBits === 2 ? 2 : 25
    const layer = 4 - layerBits
    const bitrateIndex = (b2 >> 4) & 0x0f
    const sampleIndex = (b2 >> 2) & 0x03
    if (bitrateIndex === 0 || bitrateIndex === 15 || sampleIndex === 3) return null
    const bitrateTable =
        layer === 1
            ? version === 1
                ? [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448]
                : [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256]
            : layer === 2
              ? version === 1
                  ? [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384]
                  : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]
              : version === 1
                ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
                : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]
    const sampleTable =
        version === 1
            ? [44100, 48000, 32000]
            : version === 2
              ? [22050, 24000, 16000]
              : [11025, 12000, 8000]
    const bitrate = bitrateTable[bitrateIndex]
    const sampleRate = sampleTable[sampleIndex]
    if (!bitrate || !sampleRate) return null
    const padding = (b2 >> 1) & 0x01
    const channelMode = (b3 >> 6) & 0x03
    const samplesPerFrame = layer === 1 ? 384 : layer === 2 ? 1152 : version === 1 ? 1152 : 576
    let frameLength: number
    if (layer === 1) frameLength = Math.floor((12 * bitrate * 1000) / sampleRate + padding) * 4
    else {
        const coefficient = layer === 3 && version !== 1 ? 72 : 144
        frameLength = Math.floor((coefficient * bitrate * 1000) / sampleRate + padding)
    }
    if (frameLength < 24) return null
    return {
        version,
        layer,
        bitrate,
        sampleRate,
        samplesPerFrame,
        frameLength,
        mono: channelMode === 3,
        protected: (b1 & 0x01) === 0,
    }
}

async function parseMp3Info(
    reader: AudioByteReader,
    audioStart: number,
    hasId3v1: boolean,
): Promise<{ durationMs: number; bitrateKbps?: number; sampleRateHz?: number } | null> {
    if (audioStart >= reader.size) return null
    const probe = await reader.read(audioStart, Math.min(16384, reader.size - audioStart))
    let frameOffset = -1
    let info: Mp3FrameInfo | null = null
    for (let i = 0; i + 4 <= probe.length; i++) {
        const parsed = parseMp3FrameHeader(probe, i)
        if (!parsed) continue
        // 需要下一帧也在附近，避免文件里的同步字节误判。
        const nextOffset = i + parsed.frameLength
        if (nextOffset + 4 <= probe.length && !parseMp3FrameHeader(probe, nextOffset)) continue
        frameOffset = i
        info = parsed
        break
    }
    if (!info || frameOffset === -1) return null
    const audioBytes = Math.max(0, reader.size - audioStart - (hasId3v1 ? 128 : 0))
    const sideInfo = info.version === 1 ? (info.mono ? 17 : 32) : info.mono ? 9 : 17
    const crc = info.protected ? 2 : 0
    const xingOffset = frameOffset + 4 + crc + sideInfo
    if (xingOffset + 16 <= probe.length) {
        const tag = ascii(probe, xingOffset, 4)
        if (tag === "Xing" || tag === "Info") {
            const flags = u32be(probe, xingOffset + 4)
            let frames = 0
            let bytes = 0
            if ((flags & 0x01) !== 0) frames = u32be(probe, xingOffset + 8)
            if ((flags & 0x02) !== 0) bytes = u32be(probe, xingOffset + 12)
            if (frames > 0) {
                const durationMs = (frames * info.samplesPerFrame * 1000) / info.sampleRate
                const bitrateKbps =
                    bytes > 0 && durationMs > 0
                        ? Math.round((bytes * 8) / (durationMs / 1000) / 1000)
                        : info.bitrate
                return { durationMs, bitrateKbps, sampleRateHz: info.sampleRate }
            }
        }
    }
    const vbriOffset = frameOffset + 36
    if (vbriOffset + 18 <= probe.length && ascii(probe, vbriOffset, 4) === "VBRI") {
        const frames = u32be(probe, vbriOffset + 14)
        if (frames > 0) {
            const durationMs = (frames * info.samplesPerFrame * 1000) / info.sampleRate
            return { durationMs, bitrateKbps: info.bitrate, sampleRateHz: info.sampleRate }
        }
    }
    const durationMs = (audioBytes * 8 * 1000) / (info.bitrate * 1000)
    return {
        durationMs: Number.isFinite(durationMs) ? durationMs : 0,
        bitrateKbps: info.bitrate,
        sampleRateHz: info.sampleRate,
    }
}

function applyVorbisComments(bytes: Uint8Array, result: ParsedAudioTags): void {
    let pos = 0
    if (pos + 4 > bytes.length) return
    const vendorLen = u32le(bytes, pos)
    pos += 4
    if (pos + vendorLen + 4 > bytes.length) return
    pos += vendorLen
    const count = u32le(bytes, pos)
    pos += 4
    for (let i = 0; i < count && pos + 4 <= bytes.length; i++) {
        const len = u32le(bytes, pos)
        pos += 4
        if (pos + len > bytes.length) break
        const entry = new TextDecoder("utf-8").decode(bytes.subarray(pos, pos + len))
        pos += len
        const eq = entry.indexOf("=")
        if (eq <= 0) continue
        const key = entry.slice(0, eq).trim().toUpperCase()
        const value = entry.slice(eq + 1).trim()
        if (!value) continue
        if (key === "TITLE" && !result.title) result.title = value
        else if (key === "ARTIST") {
            for (const artist of splitArtists(value)) {
                if (!result.artists.includes(artist)) result.artists.push(artist)
            }
        } else if (key === "ALBUM" && !result.album) result.album = value
        else if ((key === "ALBUMARTIST" || key === "ALBUM ARTIST") && !result.albumArtist) {
            result.albumArtist = value
        } else if (key === "TRACKNUMBER" && result.trackNumber === undefined) {
            const track = parseTrackNumber(value)
            if (track !== undefined) result.trackNumber = track
        } else if ((key === "DATE" || key === "YEAR") && !result.year) {
            result.year = parseYear(value)
        } else if (key === "GENRE" && !result.genre) {
            const genre = cleanGenre(value)
            if (genre) result.genre = genre
        } else if (
            (key === "LYRICS" || key === "UNSYNCEDLYRICS" || key === "SYNCEDLYRICS") &&
            !result.embeddedLyrics
        ) {
            result.embeddedLyrics = value
        } else if (key === "METADATA_BLOCK_PICTURE") {
            const decoded = base64ToBytes(value)
            if (decoded) {
                const picture = parseFlacPicture(decoded)
                if (picture && (!result.cover || picture.type === 3)) {
                    result.cover = picture.cover
                }
            }
        } else if (key === "COVERART" && !result.cover) {
            const decoded = base64ToBytes(value)
            if (decoded) {
                const sniffed = sniffImage(decoded)
                if (sniffed) result.cover = { bytes: decoded, ...sniffed }
            }
        }
    }
}

function parseFlacPicture(bytes: Uint8Array): { type: number; cover: ParsedCover } | null {
    if (bytes.length < 32) return null
    const type = u32be(bytes, 0)
    const mimeLen = u32be(bytes, 4)
    let pos = 8
    if (pos + mimeLen + 4 > bytes.length) return null
    const mime = ascii(bytes, pos, mimeLen)
    pos += mimeLen
    const descLen = u32be(bytes, pos)
    pos += 4 + descLen
    if (pos + 16 + 4 > bytes.length) return null
    pos += 16
    const dataLen = u32be(bytes, pos)
    pos += 4
    if (dataLen <= 0 || pos + dataLen > bytes.length) return null
    const data = bytes.subarray(pos, pos + dataLen)
    const sniffed = sniffImage(data)
    const finalMime = sniffed?.mime ?? (mime || "image/jpeg")
    return {
        type,
        cover: { bytes: data, mime: finalMime, ext: sniffed?.ext ?? extFromMime(finalMime) },
    }
}

async function parseFlac(reader: AudioByteReader): Promise<ParsedAudioTags> {
    const result = emptyTags()
    const magic = await reader.read(0, 4)
    if (ascii(magic, 0, 4) !== "fLaC") return result
    let offset = 4
    let bestCoverType = -1
    while (offset + 4 <= reader.size) {
        const header = await reader.read(offset, 4)
        if (header.length < 4) break
        const last = (header[0] & 0x80) !== 0
        const type = header[0] & 0x7f
        const length = (header[1] << 16) | (header[2] << 8) | header[3]
        offset += 4
        if (length < 0 || offset + length > reader.size || length > 32 * 1024 * 1024) break
        if (type === 0) {
            const block = await reader.read(offset, Math.min(length, 64))
            if (block.length >= 18) {
                const sampleRate = (block[10] << 12) | (block[11] << 4) | (block[12] >> 4)
                const totalSamples = (block[13] & 0x0f) * 2 ** 32 + u32be(block, 14)
                if (sampleRate > 0 && totalSamples > 0) {
                    result.sampleRateHz = sampleRate
                    result.durationMs = (totalSamples / sampleRate) * 1000
                }
            }
        } else if (type === 4) {
            const block = await reader.read(offset, length)
            applyVorbisComments(block, result)
        } else if (type === 6) {
            const block = await reader.read(offset, length)
            const picture = parseFlacPicture(block)
            if (picture && bestCoverType !== 3 && (picture.type === 3 || bestCoverType === -1)) {
                bestCoverType = picture.type
                result.cover = picture.cover
            }
        }
        offset += length
        if (last) break
    }
    return result
}

interface Mp4Box {
    type: string
    start: number
    headerSize: number
    size: number
}

async function readMp4BoxHeader(
    reader: AudioByteReader,
    offset: number,
    end: number,
): Promise<Mp4Box | null> {
    if (offset + 8 > end) return null
    const head = await reader.read(offset, 16)
    if (head.length < 8) return null
    let size = u32be(head, 0)
    const type = boxType(head, 4)
    let headerSize = 8
    if (size === 1) {
        if (head.length < 16) return null
        size = u64be(head, 8)
        headerSize = 16
    } else if (size === 0) {
        size = end - offset
    }
    if (!type || size < headerSize || offset + size > end) return null
    return { type, start: offset, headerSize, size }
}

function parseMp4BytesBoxes(
    bytes: Uint8Array,
    start: number,
    end: number,
): { type: string; payload: Uint8Array }[] {
    const boxes: { type: string; payload: Uint8Array }[] = []
    let offset = start
    while (offset + 8 <= end) {
        let size = u32be(bytes, offset)
        const type = boxType(bytes, offset + 4)
        let headerSize = 8
        if (size === 1) {
            if (offset + 16 > end) break
            size = u64be(bytes, offset + 8)
            headerSize = 16
        } else if (size === 0) {
            size = end - offset
        }
        if (!type || size < headerSize || offset + size > end) break
        boxes.push({
            type,
            payload: bytes.subarray(offset + headerSize, offset + size),
        })
        offset += size
    }
    return boxes
}

function applyMp4Data(
    itemType: string,
    dataType: number,
    data: Uint8Array,
    result: ParsedAudioTags,
    state: { bestCoverType: number },
): void {
    if (!data.length) return
    const text = () => new TextDecoder("utf-8").decode(data).replace(/\0+$/g, "").trim()
    if (itemType === "©nam") {
        const value = text()
        if (value) result.title = value
    } else if (itemType === "©ART") {
        const value = text()
        const artists = splitArtists(value)
        if (artists.length) result.artists = artists
    } else if (itemType === "aART") {
        const value = text()
        if (value) result.albumArtist = value
    } else if (itemType === "©alb") {
        const value = text()
        if (value) result.album = value
    } else if (itemType === "©day") {
        const value = text()
        if (value) result.year = parseYear(value)
    } else if (itemType === "©gen") {
        const value = text()
        if (value) result.genre = cleanGenre(value)
    } else if (itemType === "trkn") {
        if (data.length >= 4) {
            const track = u16be(data, 2)
            if (track > 0) result.trackNumber = track
        }
    } else if (itemType === "covr") {
        if (state.bestCoverType === 3) return
        const sniffed = sniffImage(data)
        const mime =
            sniffed?.mime ??
            (dataType === 14 ? "image/png" : dataType === 13 ? "image/jpeg" : "image/jpeg")
        result.cover = {
            bytes: data,
            mime,
            ext: sniffed?.ext ?? extFromMime(mime),
        }
        state.bestCoverType = 3
    } else if (itemType === "©lyr") {
        const value = text()
        if (value && !result.embeddedLyrics) result.embeddedLyrics = value
    }
}

function parseMp4Container(
    bytes: Uint8Array,
    start: number,
    end: number,
    result: ParsedAudioTags,
    state: { bestCoverType: number; mdhdDuration: number },
): void {
    const boxes = parseMp4BytesBoxes(bytes, start, end)
    for (const box of boxes) {
        const { type, payload } = box
        if (type === "mvhd" || (type === "mdhd" && result.durationMs <= 0)) {
            if (payload.length < 20) continue
            const version = payload[0]
            let timescale: number
            let duration: number
            if (version === 1 && payload.length >= 32) {
                timescale = u32be(payload, 20)
                duration = u64be(payload, 24)
            } else {
                timescale = u32be(payload, 12)
                duration = u32be(payload, 16)
            }
            if (timescale > 0 && duration > 0) {
                const ms = (duration / timescale) * 1000
                if (type === "mvhd") result.durationMs = ms
                else state.mdhdDuration = ms
            }
            continue
        }
        if (type === "meta") {
            const childrenStart = payload.length >= 4 ? 4 : 0
            parseMp4Container(payload, childrenStart, payload.length, result, state)
            continue
        }
        if (type === "ilst") {
            for (const item of parseMp4BytesBoxes(payload, 0, payload.length)) {
                if (item.type === "----") {
                    const freeform = parseMp4BytesBoxes(item.payload, 0, item.payload.length)
                    let name = ""
                    for (const child of freeform) {
                        if (child.type === "name") {
                            name = new TextDecoder("utf-8").decode(child.payload).trim()
                        } else if (child.type === "data" && child.payload.length > 8) {
                            const data = child.payload.subarray(8)
                            if (/lyric/i.test(name)) {
                                const value = new TextDecoder("utf-8")
                                    .decode(data)
                                    .replace(/\0+$/g, "")
                                    .trim()
                                if (value && !result.embeddedLyrics) {
                                    result.embeddedLyrics = value
                                }
                            }
                        }
                    }
                    continue
                }
                for (const child of parseMp4BytesBoxes(item.payload, 0, item.payload.length)) {
                    if (child.type !== "data" || child.payload.length < 8) continue
                    const dataType = u32be(child.payload, 0)
                    applyMp4Data(item.type, dataType, child.payload.subarray(8), result, state)
                }
            }
            continue
        }
        if (["udta", "trak", "mdia", "minf", "stbl"].includes(type)) {
            parseMp4Container(payload, 0, payload.length, result, state)
        }
    }
}

async function parseMp4(reader: AudioByteReader): Promise<ParsedAudioTags> {
    const result = emptyTags()
    let offset = 0
    let moov: Mp4Box | null = null
    while (offset + 8 <= reader.size) {
        const box = await readMp4BoxHeader(reader, offset, reader.size)
        if (!box) break
        if (box.type === "moov") {
            moov = box
            break
        }
        offset = box.start + box.size
    }
    if (!moov) return result
    const payloadSize = moov.size - moov.headerSize
    if (payloadSize <= 0 || payloadSize > 48 * 1024 * 1024) return result
    const data = await reader.read(moov.start + moov.headerSize, payloadSize)
    const state = { bestCoverType: -1, mdhdDuration: 0 }
    parseMp4Container(data, 0, data.length, result, state)
    if (result.durationMs <= 0 && state.mdhdDuration > 0) result.durationMs = state.mdhdDuration
    if (result.durationMs > 0) {
        result.bitrateKbps = Math.round((reader.size * 8) / (result.durationMs / 1000) / 1000)
    }
    return result
}

async function parseOgg(reader: AudioByteReader): Promise<ParsedAudioTags> {
    const result = emptyTags()
    const head = await reader.read(0, Math.min(reader.size, 128 * 1024))
    if (ascii(head, 0, 4) !== "OggS") return result
    const payloads: Uint8Array[] = []
    let offset = 0
    while (offset + 27 <= head.length) {
        if (ascii(head, offset, 4) !== "OggS") break
        const segCount = head[offset + 26]
        const tableStart = offset + 27
        const tableEnd = tableStart + segCount
        if (tableEnd > head.length) break
        let bodySize = 0
        for (let i = 0; i < segCount; i++) bodySize += head[tableStart + i]
        const bodyStart = tableEnd
        const bodyEnd = bodyStart + bodySize
        if (bodyEnd > head.length) break
        payloads.push(head.subarray(bodyStart, bodyEnd))
        offset = bodyEnd
    }
    const stream = concatBytes(...payloads)
    let isOpus = false
    let preSkip = 0
    let sampleRate = 0
    const vorbisId = findBytes(stream, Uint8Array.from([0x01, ...asciiBytes("vorbis")]))
    const opusId = findBytes(stream, asciiBytes("OpusHead"))
    if (vorbisId !== -1 && vorbisId + 16 <= stream.length) {
        sampleRate = u32le(stream, vorbisId + 12)
    } else if (opusId !== -1 && opusId + 12 <= stream.length) {
        isOpus = true
        preSkip = stream[opusId + 10] | (stream[opusId + 11] << 8)
        sampleRate = u32le(stream, opusId + 12)
    }
    if (sampleRate > 0) result.sampleRateHz = sampleRate
    const vorbisComment = findBytes(stream, Uint8Array.from([0x03, ...asciiBytes("vorbis")]))
    const opusTags = findBytes(stream, asciiBytes("OpusTags"))
    if (vorbisComment !== -1) {
        applyVorbisComments(stream.subarray(vorbisComment + 7), result)
    } else if (opusTags !== -1) {
        applyVorbisComments(stream.subarray(opusTags + 8), result)
    }
    const tailSize = Math.min(reader.size, 128 * 1024)
    const tail = await reader.read(reader.size - tailSize, tailSize)
    for (let i = tail.length - 4; i >= 0; i--) {
        if (
            tail[i] === 0x4f &&
            tail[i + 1] === 0x67 &&
            tail[i + 2] === 0x67 &&
            tail[i + 3] === 0x53
        ) {
            if (i + 14 > tail.length) continue
            const granule = i64le(tail, i + 6)
            if (granule > 0) {
                if (isOpus) result.durationMs = (Math.max(0, granule - preSkip) / 48000) * 1000
                else if (sampleRate > 0) result.durationMs = (granule / sampleRate) * 1000
            }
            break
        }
    }
    return result
}

async function parseWav(reader: AudioByteReader): Promise<ParsedAudioTags> {
    const result = emptyTags()
    const head = await reader.read(0, Math.min(reader.size, 128 * 1024))
    if (ascii(head, 0, 4) !== "RIFF" || ascii(head, 8, 4) !== "WAVE") return result
    let offset = 12
    let byteRate = 0
    let sampleRate = 0
    let dataSize = 0
    while (offset + 8 <= head.length) {
        const id = ascii(head, offset, 4)
        const size = u32le(head, offset + 4)
        const bodyStart = offset + 8
        if (id === "fmt " && bodyStart + 12 <= head.length) {
            sampleRate = u32le(head, bodyStart + 4)
            byteRate = u32le(head, bodyStart + 8)
        } else if (id === "data") {
            dataSize = size
            break
        }
        offset = bodyStart + size + (size & 1)
    }
    if (sampleRate > 0) result.sampleRateHz = sampleRate
    if (byteRate > 0 && dataSize > 0) {
        result.durationMs = (dataSize / byteRate) * 1000
        result.bitrateKbps = Math.round((byteRate * 8) / 1000)
    }
    return result
}

async function parseAdts(reader: AudioByteReader, audioStart: number): Promise<ParsedAudioTags> {
    const result = emptyTags()
    if (audioStart + 9 > reader.size) return result
    const head = await reader.read(audioStart, 9)
    if (head.length < 9 || head[0] !== 0xff || (head[1] & 0xf0) !== 0xf0) return result
    const sampleRates = [
        96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350,
    ]
    const sampleIndex = (head[2] >> 2) & 0x0f
    const sampleRate = sampleRates[sampleIndex] ?? 0
    const frameLength = ((head[3] & 0x03) << 11) | (head[4] << 3) | (head[5] >> 5)
    if (sampleRate > 0) result.sampleRateHz = sampleRate
    if (sampleRate > 0 && frameLength > 0) {
        const frames = Math.max(1, Math.floor((reader.size - audioStart) / frameLength))
        result.durationMs = (frames * 1024 * 1000) / sampleRate
        result.bitrateKbps = Math.round((reader.size * 8) / (result.durationMs / 1000) / 1000)
    }
    return result
}

function applyFilenameFallback(tags: ParsedAudioTags, fileName: string): void {
    const stem = fileName.replace(/\.[^.]+$/, "").trim()
    if (!tags.title) {
        const match = stem.match(/^(.+?)\s+-\s+(.+)$/)
        if (match && tags.artists.length === 0) {
            tags.artists = splitArtists(match[1])
            tags.title = match[2].trim()
        } else {
            tags.title = stem
        }
    }
    if (tags.album === undefined) tags.album = ""
}

export function decodeTextBytes(bytes: Uint8Array): string {
    if (bytes.length === 0) return ""
    if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
        return new TextDecoder("utf-8").decode(bytes.subarray(3))
    }
    if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
        return new TextDecoder("utf-16le").decode(bytes.subarray(2))
    }
    if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
        return new TextDecoder("utf-16be").decode(bytes.subarray(2))
    }
    try {
        return new TextDecoder("utf-8", { fatal: true }).decode(bytes)
    } catch {
        try {
            return new TextDecoder("gbk").decode(bytes)
        } catch {
            return new TextDecoder("utf-8").decode(bytes)
        }
    }
}

export async function parseAudioTags(
    reader: AudioByteReader,
    format: string,
    fileName: string,
): Promise<ParsedAudioTags> {
    const ext = format.toLowerCase()
    const head = await reader.read(0, 16)
    const magic = ascii(head, 0, 4)
    const result = emptyTags()

    if (magic === "fLaC" || ext === "flac") {
        mergeTags(result, await parseFlac(reader))
    } else if (magic === "OggS" || ["ogg", "oga", "opus"].includes(ext)) {
        mergeTags(result, await parseOgg(reader))
    } else if ((magic === "RIFF" && ascii(head, 8, 4) === "WAVE") || ext === "wav") {
        mergeTags(result, await parseWav(reader))
    } else if (ascii(head, 4, 4) === "ftyp" || ["m4a", "mp4", "m4b"].includes(ext)) {
        mergeTags(result, await parseMp4(reader))
    } else {
        let audioStart = 0
        if (magic === "ID3" || ext === "mp3" || ext === "aac") {
            const id3 = await parseId3v2(reader)
            if (id3) {
                audioStart = id3.totalSize
                if (id3.tags.title) result.title = id3.tags.title
                if (id3.tags.artists) result.artists = id3.tags.artists
                if (id3.tags.album !== undefined) result.album = id3.tags.album
                if (id3.tags.albumArtist) result.albumArtist = id3.tags.albumArtist
                if (id3.tags.trackNumber !== undefined) result.trackNumber = id3.tags.trackNumber
                if (id3.tags.year) result.year = id3.tags.year
                if (id3.tags.genre) result.genre = id3.tags.genre
                if (id3.tags.cover) result.cover = id3.tags.cover
                if (id3.tags.embeddedLyrics) result.embeddedLyrics = id3.tags.embeddedLyrics
            }
        }
        if (ext === "aac") {
            mergeTags(result, await parseAdts(reader, audioStart))
        } else if (ext === "mp3" || magic === "ID3" || audioStart > 0) {
            const v1 = await parseId3v1(reader)
            if (v1) mergeTags(result, { ...emptyTags(), ...v1 })
            const info = await parseMp3Info(reader, audioStart, Boolean(v1))
            if (info) {
                result.durationMs = info.durationMs
                result.bitrateKbps = info.bitrateKbps
                result.sampleRateHz = info.sampleRateHz
            }
        }
    }
    applyFilenameFallback(result, fileName)
    return result
}
