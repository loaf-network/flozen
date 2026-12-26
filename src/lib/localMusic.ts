import { isTauri } from "@tauri-apps/api/core"
import { load } from "@tauri-apps/plugin-store"
import { reactive, ref } from "vue"
import type { SearchSong } from "./api"
import { LOCAL_PROVIDER_ID } from "./localLibrary"
import { deleteCachedLyrics } from "./lyricsCache"
import { decodeTextBytes, parseAudioTags, type AudioByteReader } from "./localTags"
import {
    localFileUrl,
    readLocalBytes,
    registerLocalPaths,
    saveLocalCover,
    scanLocalMusic,
    type LocalScanEntry,
} from "./localFiles"
import { trackNumericId } from "./providers/convert"
import type { Track } from "./providers/types"

export type LocalCoverSource = "embedded" | "file" | "custom" | ""
export type LocalLyricSource = "file" | "embedded" | "custom" | ""

export interface LocalTrackOverrides {
    title?: string
    artists?: string[]
    album?: string
    coverPath?: string
    /** 浏览器预览会话中的自定义封面对象地址（不写盘） */
    coverUrl?: string
    lyrics?: string
    lyricName?: string
}

export interface LocalTrack {
    path: string
    fileName: string
    format: string
    size: number
    mtimeMs: number
    addedAt: number
    durationMs: number
    bitrateKbps?: number
    sampleRateHz?: number
    title: string
    artists: string[]
    album: string
    albumArtist?: string
    trackNumber?: number
    year?: string
    genre?: string
    coverPath?: string
    coverSource: LocalCoverSource
    lyricPath?: string
    embeddedLyrics?: string
    lyricSource: LocalLyricSource
    overrides: LocalTrackOverrides
}

export interface LocalImportSummary {
    added: number
    updated: number
    skipped: number
    failed: number
    total: number
}

const STORE_FILE = "flozen-local-music.json"
const STORE_KEY = "tracks"
const AUDIO_EXT_RE = /\.(mp3|flac|m4a|aac|ogg|oga|opus|wav|wma|webm)$/i
const IMAGE_EXT_RE = /\.(jpg|jpeg|png|webp|bmp|gif)$/i
const COVER_NAMES = ["cover", "folder", "front", "album", "artwork", "thumb"]

export const localTracks = reactive<LocalTrack[]>([])
export const localMusicLoaded = ref(false)
export const localImporting = ref(false)
export const localImportError = ref("")
export const localImportProgress = reactive({
    current: 0,
    total: 0,
    fileName: "",
})

const browserAudioUrls = new Map<string, string>()
const browserCoverUrls = new Map<string, string>()
const browserLyricTexts = new Map<string, string>()
const browserFiles = new Map<string, File>()
const lyricCache = new Map<string, string>()

let store: ReturnType<typeof load> | undefined
let loading: Promise<void> | null = null
let writes = Promise.resolve()

function getStore() {
    return (store ??= load(STORE_FILE, { autoSave: false }).catch((error) => {
        store = undefined
        throw error
    }))
}

function pathKey(path: string): string {
    return /^[a-zA-Z]:[\\/]/.test(path) ? path.toLowerCase() : path
}

function findTrackIndex(path: string): number {
    const key = pathKey(path)
    return localTracks.findIndex((track) => pathKey(track.path) === key)
}

function hashString(input: string): string {
    let h1 = 0x811c9dc5
    let h2 = 0x9e3779b9
    for (let i = 0; i < input.length; i++) {
        const code = input.charCodeAt(i)
        h1 = Math.imul(h1 ^ code, 0x01000193) >>> 0
        h2 = Math.imul(h2 ^ code, 0x85ebca6b) >>> 0
    }
    return `${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`
}

function normalizeStoredTrack(raw: unknown): LocalTrack | null {
    if (!raw || typeof raw !== "object") return null
    const record = raw as Record<string, unknown>
    const path = typeof record.path === "string" ? record.path : ""
    if (!path) return null
    const fileName =
        typeof record.fileName === "string" && record.fileName
            ? record.fileName
            : (path.split(/[\\/]/).pop() ?? path)
    const overrideRaw =
        record.overrides && typeof record.overrides === "object"
            ? (record.overrides as Record<string, unknown>)
            : {}
    const overrides: LocalTrackOverrides = {}
    if (typeof overrideRaw.title === "string" && overrideRaw.title.trim()) {
        overrides.title = overrideRaw.title
    }
    if (Array.isArray(overrideRaw.artists)) {
        const artists = overrideRaw.artists
            .filter((item): item is string => typeof item === "string")
            .map((item) => item.trim())
            .filter(Boolean)
        if (artists.length) overrides.artists = artists
    }
    if (typeof overrideRaw.album === "string") overrides.album = overrideRaw.album
    if (typeof overrideRaw.coverPath === "string" && overrideRaw.coverPath) {
        overrides.coverPath = overrideRaw.coverPath
    }
    if (typeof overrideRaw.lyrics === "string") overrides.lyrics = overrideRaw.lyrics
    if (typeof overrideRaw.lyricName === "string" && overrideRaw.lyricName.trim()) {
        overrides.lyricName = overrideRaw.lyricName
    }
    const artists = Array.isArray(record.artists)
        ? record.artists.filter((item): item is string => typeof item === "string")
        : []
    const coverSource: LocalCoverSource =
        record.coverSource === "embedded" ||
        record.coverSource === "file" ||
        record.coverSource === "custom"
            ? record.coverSource
            : ""
    const lyricSource: LocalLyricSource =
        record.lyricSource === "file" ||
        record.lyricSource === "embedded" ||
        record.lyricSource === "custom"
            ? record.lyricSource
            : ""
    return {
        path,
        fileName,
        format: typeof record.format === "string" ? record.format : "",
        size: typeof record.size === "number" ? record.size : 0,
        mtimeMs: typeof record.mtimeMs === "number" ? record.mtimeMs : 0,
        addedAt: typeof record.addedAt === "number" ? record.addedAt : Date.now(),
        durationMs: typeof record.durationMs === "number" ? record.durationMs : 0,
        bitrateKbps: typeof record.bitrateKbps === "number" ? record.bitrateKbps : undefined,
        sampleRateHz: typeof record.sampleRateHz === "number" ? record.sampleRateHz : undefined,
        title: typeof record.title === "string" ? record.title : "",
        artists,
        album: typeof record.album === "string" ? record.album : "",
        albumArtist: typeof record.albumArtist === "string" ? record.albumArtist : undefined,
        trackNumber: typeof record.trackNumber === "number" ? record.trackNumber : undefined,
        year: typeof record.year === "string" ? record.year : undefined,
        genre: typeof record.genre === "string" ? record.genre : undefined,
        coverPath: typeof record.coverPath === "string" ? record.coverPath : undefined,
        coverSource,
        lyricPath: typeof record.lyricPath === "string" ? record.lyricPath : undefined,
        embeddedLyrics:
            typeof record.embeddedLyrics === "string" ? record.embeddedLyrics : undefined,
        lyricSource,
        overrides,
    }
}

function collectTrackPaths(tracks: LocalTrack[]): string[] {
    const paths: string[] = []
    for (const track of tracks) {
        paths.push(track.path)
        if (track.coverPath) paths.push(track.coverPath)
        if (track.lyricPath) paths.push(track.lyricPath)
        if (track.overrides.coverPath) paths.push(track.overrides.coverPath)
    }
    return paths
}

function serializableTrack(track: LocalTrack): LocalTrack {
    const overrides: LocalTrackOverrides = { ...track.overrides }
    delete overrides.coverUrl
    if (overrides.artists) overrides.artists = [...overrides.artists]
    return { ...track, artists: [...track.artists], overrides }
}

function persist() {
    writes = writes
        .then(async () => {
            if (!isTauri()) return
            const s = await getStore()
            await s.set(STORE_KEY, localTracks.map(serializableTrack))
            await s.save()
        })
        .catch(() => {
            /* 写盘失败不影响当前会话 */
        })
    return writes
}

export function loadLocalMusic(): Promise<void> {
    if (localMusicLoaded.value) return Promise.resolve()
    if (loading) return loading
    loading = (async () => {
        if (!isTauri()) {
            localMusicLoaded.value = true
            return
        }
        try {
            const s = await getStore()
            const raw = await s.get(STORE_KEY)
            if (Array.isArray(raw)) {
                const list = raw
                    .map(normalizeStoredTrack)
                    .filter((track): track is LocalTrack => track !== null)
                localTracks.splice(0, localTracks.length, ...list)
                await registerLocalPaths(collectTrackPaths(list))
            }
        } catch {
            /* 读取失败时使用空本地音乐库 */
        } finally {
            localMusicLoaded.value = true
            loading = null
        }
    })()
    return loading
}

export function getLocalTrack(path: string): LocalTrack | undefined {
    const index = findTrackIndex(path)
    return index === -1 ? undefined : localTracks[index]
}

export function getLocalTrackBySong(song: SearchSong): LocalTrack | undefined {
    if ((song.providerId ?? "") !== LOCAL_PROVIDER_ID) return undefined
    const path = song.providerTrackId !== undefined ? String(song.providerTrackId) : ""
    return path ? getLocalTrack(path) : undefined
}

export function localTrackTitle(track: LocalTrack): string {
    const custom = track.overrides.title?.trim()
    if (custom) return custom
    return track.title.trim() || track.fileName.replace(/\.[^.]+$/, "") || "未知歌曲"
}

export function localTrackArtists(track: LocalTrack): string[] {
    if (track.overrides.artists) {
        const custom = track.overrides.artists.map((name) => name.trim()).filter(Boolean)
        if (custom.length) return custom
    }
    const parsed = track.artists.map((name) => name.trim()).filter(Boolean)
    return parsed.length ? parsed : ["未知歌手"]
}

export function localTrackAlbum(track: LocalTrack): string {
    if (track.overrides.album !== undefined) return track.overrides.album.trim()
    return track.album.trim()
}

function localTrackCoverPath(track: LocalTrack): string {
    return track.overrides.coverPath || track.coverPath || ""
}

export function localTrackCoverUrl(track: LocalTrack): string {
    if (track.overrides.coverUrl) return track.overrides.coverUrl
    const path = localTrackCoverPath(track)
    if (!path) return ""
    if (isTauri()) return localFileUrl(path)
    return browserCoverUrls.get(path) ?? ""
}

/** 忽略用户自定义封面，返回从音频标签或同目录读取到的封面地址。 */
export function localTrackDefaultCoverUrl(track: LocalTrack): string {
    if (!track.coverPath) return ""
    if (isTauri()) return localFileUrl(track.coverPath)
    return browserCoverUrls.get(track.coverPath) ?? ""
}

/** 忽略用户自定义歌词，返回同目录 .lrc 或内嵌歌词来源。 */
export function localTrackDefaultLyricSource(track: LocalTrack): LocalLyricSource {
    if (track.lyricPath) return "file"
    if (track.embeddedLyrics) return "embedded"
    return ""
}

export function formatFileSize(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) return "0 B"
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
    return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`
}

export function localTrackAudioUrl(track: LocalTrack): string {
    if (isTauri()) return localFileUrl(track.path)
    return browserAudioUrls.get(track.path) ?? ""
}

export function localTrackToSearchSong(track: LocalTrack): SearchSong {
    const artists = localTrackArtists(track)
    return {
        id: trackNumericId({ id: track.path, providerId: LOCAL_PROVIDER_ID }),
        providerId: LOCAL_PROVIDER_ID,
        providerTrackId: track.path,
        name: localTrackTitle(track),
        ar: artists.map((name, index) => ({ id: -(index + 1), name })),
        al: { id: 0, name: localTrackAlbum(track), picUrl: localTrackCoverUrl(track) },
        dt: Math.round(track.durationMs || 0),
        sources: [{ providerId: LOCAL_PROVIDER_ID, trackId: track.path, priority: 0 }],
    }
}

export function localTrackToTrack(track: LocalTrack): Track {
    const artists = localTrackArtists(track)
    return {
        id: track.path,
        providerId: LOCAL_PROVIDER_ID,
        name: localTrackTitle(track),
        artists: artists.map((name, index) => ({ id: -(index + 1), name })),
        album: {
            id: 0,
            name: localTrackAlbum(track),
            coverUrl: localTrackCoverUrl(track),
        },
        duration: Math.round(track.durationMs || 0),
        sources: [{ providerId: LOCAL_PROVIDER_ID, trackId: track.path, priority: 0 }],
    }
}

function upsertLocalTrack(record: LocalTrack, existing?: LocalTrack) {
    if (existing) {
        const index = findTrackIndex(existing.path)
        if (index !== -1) {
            localTracks[index] = record
            return
        }
    }
    localTracks.push(record)
}

function probeDurationMs(url: string): Promise<number> {
    if (!url) return Promise.resolve(0)
    return new Promise((resolve) => {
        const audio = new Audio()
        audio.preload = "metadata"
        let done = false
        const finish = (value: number) => {
            if (done) return
            done = true
            window.clearTimeout(timer)
            audio.removeAttribute("src")
            audio.load()
            resolve(Number.isFinite(value) && value > 0 ? Math.round(value * 1000) : 0)
        }
        const timer = window.setTimeout(() => finish(0), 2500)
        audio.addEventListener("loadedmetadata", () => finish(audio.duration))
        audio.addEventListener("error", () => finish(0))
        audio.src = url
    })
}

async function buildTrackFromPath(
    entry: LocalScanEntry,
    existing?: LocalTrack,
): Promise<LocalTrack> {
    const reader: AudioByteReader = {
        size: entry.size,
        read: (offset, length) =>
            readLocalBytes(entry.path, offset, Math.max(1, Math.min(length, 4 * 1024 * 1024))),
    }
    const parsed = await parseAudioTags(reader, entry.format, entry.fileName)
    let coverPath: string | undefined
    let coverSource: LocalCoverSource = ""
    if (parsed.cover) {
        try {
            const key = hashString(`${entry.path}|${entry.size}|${entry.mtimeMs}`)
            coverPath = await saveLocalCover(key, parsed.cover.ext, parsed.cover.bytes)
            coverSource = "embedded"
        } catch {
            coverPath = undefined
        }
    }
    if (!coverPath && entry.coverPath) {
        coverPath = entry.coverPath
        coverSource = "file"
    }
    if (
        !coverPath &&
        existing &&
        existing.size === entry.size &&
        existing.mtimeMs === entry.mtimeMs
    ) {
        coverPath = existing.coverPath
        coverSource = existing.coverSource
    }
    let durationMs = Math.round(parsed.durationMs || 0)
    if (durationMs <= 0) durationMs = await probeDurationMs(localFileUrl(entry.path))
    const lyricSource: LocalLyricSource = entry.lyricPath
        ? "file"
        : parsed.embeddedLyrics
          ? "embedded"
          : ""
    return {
        path: entry.path,
        fileName: entry.fileName,
        format: entry.format,
        size: entry.size,
        mtimeMs: entry.mtimeMs,
        addedAt: existing?.addedAt ?? Date.now(),
        durationMs,
        bitrateKbps: parsed.bitrateKbps,
        sampleRateHz: parsed.sampleRateHz,
        title: parsed.title ?? entry.fileName.replace(/\.[^.]+$/, ""),
        artists: parsed.artists,
        album: parsed.album ?? "",
        albumArtist: parsed.albumArtist,
        trackNumber: parsed.trackNumber,
        year: parsed.year,
        genre: parsed.genre,
        coverPath,
        coverSource,
        lyricPath: entry.lyricPath ?? undefined,
        embeddedLyrics: parsed.embeddedLyrics,
        lyricSource,
        overrides: existing?.overrides ? { ...existing.overrides } : {},
    }
}

function emptySummary(total = 0): LocalImportSummary {
    return { added: 0, updated: 0, skipped: 0, failed: 0, total }
}

export async function importLocalPaths(
    inputPaths: string[],
    options: { force?: boolean } = {},
): Promise<LocalImportSummary> {
    await loadLocalMusic()
    if (localImporting.value || inputPaths.length === 0) return emptySummary()
    localImporting.value = true
    localImportError.value = ""
    try {
        const entries = await scanLocalMusic(inputPaths)
        const summary = emptySummary(entries.length)
        localImportProgress.total = entries.length
        localImportProgress.current = 0
        localImportProgress.fileName = ""
        lyricCache.clear()
        let next = 0
        const worker = async () => {
            while (true) {
                const index = next++
                if (index >= entries.length) return
                const entry = entries[index]
                localImportProgress.fileName = entry.fileName
                const existing = getLocalTrack(entry.path)
                if (
                    existing &&
                    !options.force &&
                    existing.size === entry.size &&
                    existing.mtimeMs === entry.mtimeMs
                ) {
                    summary.skipped++
                    localImportProgress.current++
                    continue
                }
                try {
                    const record = await buildTrackFromPath(entry, existing)
                    upsertLocalTrack(record, existing)
                    if (existing) summary.updated++
                    else summary.added++
                } catch {
                    summary.failed++
                }
                localImportProgress.current++
            }
        }
        await Promise.all(Array.from({ length: Math.min(4, entries.length) }, () => worker()))
        await persist()
        return summary
    } catch (error) {
        localImportError.value = error instanceof Error ? error.message : "扫描本地音乐失败"
        throw error
    } finally {
        localImporting.value = false
        localImportProgress.fileName = ""
    }
}

export async function importBrowserFiles(
    files: File[],
    options: { force?: boolean } = {},
): Promise<LocalImportSummary> {
    await loadLocalMusic()
    if (localImporting.value || files.length === 0) return emptySummary()
    localImporting.value = true
    localImportError.value = ""
    try {
        const list = Array.from(files)
        const audioFiles = list.filter((file) => AUDIO_EXT_RE.test(file.name))
        const byDir = new Map<string, File[]>()
        for (const file of list) {
            const relative =
                (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name
            const dir = relative.includes("/") ? relative.slice(0, relative.lastIndexOf("/")) : ""
            const key = dir.toLowerCase()
            const bucket = byDir.get(key) ?? []
            bucket.push(file)
            byDir.set(key, bucket)
        }
        const summary = emptySummary(audioFiles.length)
        localImportProgress.total = audioFiles.length
        localImportProgress.current = 0
        localImportProgress.fileName = ""
        lyricCache.clear()
        let next = 0
        const worker = async () => {
            while (true) {
                const index = next++
                if (index >= audioFiles.length) return
                const file = audioFiles[index]
                const relative =
                    (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name
                const dir = relative.includes("/")
                    ? relative.slice(0, relative.lastIndexOf("/"))
                    : ""
                const dirFiles = byDir.get(dir.toLowerCase()) ?? []
                const stem = file.name.replace(/\.[^.]+$/, "")
                const path = `browser://${relative}:${file.size}:${file.lastModified}`
                localImportProgress.fileName = file.name
                const existing = getLocalTrack(path)
                if (
                    existing &&
                    !options.force &&
                    existing.size === file.size &&
                    existing.mtimeMs === file.lastModified
                ) {
                    summary.skipped++
                    localImportProgress.current++
                    continue
                }
                try {
                    browserFiles.set(path, file)
                    if (!browserAudioUrls.has(path)) {
                        browserAudioUrls.set(path, URL.createObjectURL(file))
                    }
                    const lrcFile = dirFiles.find(
                        (item) => item.name.toLowerCase() === `${stem.toLowerCase()}.lrc`,
                    )
                    let lyricPath: string | undefined
                    if (lrcFile) {
                        lyricPath = `${path}#lyric`
                        browserLyricTexts.set(lyricPath, await lrcFile.text())
                    } else if (
                        existing &&
                        existing.size === file.size &&
                        existing.mtimeMs === file.lastModified
                    ) {
                        lyricPath = existing.lyricPath
                    }
                    const imageFiles = dirFiles.filter((item) => IMAGE_EXT_RE.test(item.name))
                    const sameStem = imageFiles.find(
                        (item) =>
                            item.name.replace(/\.[^.]+$/, "").toLowerCase() === stem.toLowerCase(),
                    )
                    const folderCover = COVER_NAMES.map((name) =>
                        imageFiles.find(
                            (item) => item.name.replace(/\.[^.]+$/, "").toLowerCase() === name,
                        ),
                    ).find(Boolean)
                    const coverFile = sameStem ?? folderCover
                    const reader: AudioByteReader = {
                        size: file.size,
                        read: async (offset, length) =>
                            new Uint8Array(await file.slice(offset, offset + length).arrayBuffer()),
                    }
                    const format = file.name.split(".").pop()?.toLowerCase() ?? ""
                    const parsed = await parseAudioTags(reader, format, file.name)
                    let coverPath: string | undefined
                    let coverSource: LocalCoverSource = ""
                    if (parsed.cover) {
                        const key = `${path}#embedded-cover`
                        if (!browserCoverUrls.has(key)) {
                            browserCoverUrls.set(
                                key,
                                URL.createObjectURL(
                                    new Blob([parsed.cover.bytes], {
                                        type: parsed.cover.mime,
                                    }),
                                ),
                            )
                        }
                        coverPath = key
                        coverSource = "embedded"
                    } else if (coverFile) {
                        const key = `${path}#file-cover`
                        if (!browserCoverUrls.has(key)) {
                            browserCoverUrls.set(key, URL.createObjectURL(coverFile))
                        }
                        coverPath = key
                        coverSource = "file"
                    } else if (
                        existing &&
                        existing.size === file.size &&
                        existing.mtimeMs === file.lastModified
                    ) {
                        coverPath = existing.coverPath
                        coverSource = existing.coverSource
                    }
                    let durationMs = Math.round(parsed.durationMs || 0)
                    if (durationMs <= 0) {
                        durationMs = await probeDurationMs(browserAudioUrls.get(path) ?? "")
                    }
                    const lyricSource: LocalLyricSource = lyricPath
                        ? "file"
                        : parsed.embeddedLyrics
                          ? "embedded"
                          : ""
                    const record: LocalTrack = {
                        path,
                        fileName: file.name,
                        format,
                        size: file.size,
                        mtimeMs: file.lastModified,
                        addedAt: existing?.addedAt ?? Date.now(),
                        durationMs,
                        bitrateKbps: parsed.bitrateKbps,
                        sampleRateHz: parsed.sampleRateHz,
                        title: parsed.title ?? stem,
                        artists: parsed.artists,
                        album: parsed.album ?? "",
                        albumArtist: parsed.albumArtist,
                        trackNumber: parsed.trackNumber,
                        year: parsed.year,
                        genre: parsed.genre,
                        coverPath,
                        coverSource,
                        lyricPath,
                        embeddedLyrics: parsed.embeddedLyrics,
                        lyricSource,
                        overrides: existing?.overrides ? { ...existing.overrides } : {},
                    }
                    upsertLocalTrack(record, existing)
                    if (existing) summary.updated++
                    else summary.added++
                } catch {
                    summary.failed++
                }
                localImportProgress.current++
            }
        }
        await Promise.all(Array.from({ length: Math.min(4, audioFiles.length) }, () => worker()))
        await persist()
        return summary
    } finally {
        localImporting.value = false
        localImportProgress.fileName = ""
    }
}

export async function rescanLocalMusic(): Promise<LocalImportSummary> {
    await loadLocalMusic()
    if (localImporting.value) return emptySummary()
    if (isTauri()) {
        const paths = localTracks.map((track) => track.path)
        if (paths.length === 0) return emptySummary()
        return importLocalPaths(paths, { force: true })
    }
    const files = [...browserFiles.values()]
    if (files.length === 0) return emptySummary()
    return importBrowserFiles(files, { force: true })
}

export async function getDefaultLocalTrackLyrics(track: LocalTrack): Promise<string> {
    if (track.lyricPath) {
        if (!isTauri()) return browserLyricTexts.get(track.lyricPath) ?? ""
        const cached = lyricCache.get(track.lyricPath)
        if (cached !== undefined) return cached
        try {
            const bytes = await readLocalBytes(track.lyricPath, 0, 2 * 1024 * 1024)
            const text = decodeTextBytes(bytes)
            lyricCache.set(track.lyricPath, text)
            return text
        } catch {
            /* 读取歌词失败时回退内嵌歌词 */
        }
    }
    return track.embeddedLyrics ?? ""
}

export async function getLocalTrackLyrics(track: LocalTrack): Promise<string> {
    if (track.overrides.lyrics !== undefined) return track.overrides.lyrics
    return getDefaultLocalTrackLyrics(track)
}

function cleanOverrides(input: LocalTrackOverrides): LocalTrackOverrides {
    const out: LocalTrackOverrides = {}
    if (input.title?.trim()) out.title = input.title.trim()
    if (input.artists) {
        const artists = input.artists.map((name) => name.trim()).filter(Boolean)
        if (artists.length) out.artists = artists
    }
    if (input.album !== undefined) out.album = input.album.trim()
    if (input.coverPath) out.coverPath = input.coverPath
    if (input.coverUrl) out.coverUrl = input.coverUrl
    if (input.lyrics !== undefined) out.lyrics = input.lyrics
    if (input.lyricName?.trim()) out.lyricName = input.lyricName.trim()
    return out
}

export async function updateLocalTrack(
    path: string,
    overrides: LocalTrackOverrides,
): Promise<LocalTrack | null> {
    await loadLocalMusic()
    const index = findTrackIndex(path)
    if (index === -1) return null
    const current = localTracks[index]
    const next: LocalTrack = { ...current, overrides: cleanOverrides(overrides) }
    localTracks[index] = next
    await persist()
    return next
}

export async function resetLocalTrackOverrides(path: string): Promise<LocalTrack | null> {
    await loadLocalMusic()
    const index = findTrackIndex(path)
    if (index === -1) return null
    const current = localTracks[index]
    const next: LocalTrack = { ...current, overrides: {} }
    localTracks[index] = next
    await persist()
    return next
}

export async function removeLocalTrack(path: string): Promise<boolean> {
    await loadLocalMusic()
    const index = findTrackIndex(path)
    if (index === -1) return false
    const [removed] = localTracks.splice(index, 1)
    const audioUrl = browserAudioUrls.get(path)
    if (audioUrl) {
        URL.revokeObjectURL(audioUrl)
        browserAudioUrls.delete(path)
    }
    browserFiles.delete(path)
    for (const [key, url] of [...browserCoverUrls]) {
        if (
            key.startsWith(`${path}#`) ||
            key === removed?.coverPath ||
            key === removed?.overrides.coverPath
        ) {
            URL.revokeObjectURL(url)
            browserCoverUrls.delete(key)
        }
    }
    if (removed?.lyricPath) {
        lyricCache.delete(removed.lyricPath)
        browserLyricTexts.delete(removed.lyricPath)
    }
    deleteCachedLyrics(`${LOCAL_PROVIDER_ID}:${path}`)
    await persist()
    return true
}

// 应用启动时尽早载入本地音乐库并授权路径，保证恢复播放队列与封面立即可用。
void loadLocalMusic()
