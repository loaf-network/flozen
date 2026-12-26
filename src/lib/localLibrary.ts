import { isTauri } from "@tauri-apps/api/core"
import { load } from "@tauri-apps/plugin-store"
import { reactive, ref } from "vue"
import type { PlaylistSimple, SearchSong } from "./api"
import { collectTrackSources, trackKey } from "./providers/identity"

export const LOCAL_PROVIDER_ID = "local"
/** 本地喜欢列表使用保留的负数 ID，与网易云正数歌单 ID 隔离。 */
export const LOCAL_LIKED_PLAYLIST_ID = -1

export interface LocalPlaylist {
    /** 负数 ID，避免与在线歌单 ID 冲突。 */
    id: number
    name: string
    createdAt: number
    updatedAt: number
    tracks: SearchSong[]
}

interface LibrarySnapshot {
    playlists: LocalPlaylist[]
    liked: SearchSong[]
}

const STORE_FILE = "flozen-library.json"
const STORAGE_KEY = "flozen-library"

export const localPlaylists = reactive<LocalPlaylist[]>([])
export const localLiked = reactive<SearchSong[]>([])
export const localLibraryLoaded = ref(false)

let store: ReturnType<typeof load> | undefined
let loading: Promise<void> | null = null
let writes = Promise.resolve()

function getStore() {
    return (store ??= load(STORE_FILE, { autoSave: false }).catch((error) => {
        store = undefined
        throw error
    }))
}

/** 规整曲目并补齐多平台来源信息，方便后续跨平台解析。 */
export function normalizeLocalTrack(song: SearchSong): SearchSong {
    return {
        ...song,
        providerId: song.providerId ?? "netease",
        sources: collectTrackSources(song),
    }
}

function normalizeStoredTracks(value: unknown): SearchSong[] {
    if (!Array.isArray(value)) return []
    const seen = new Set<string>()
    const result: SearchSong[] = []
    for (const item of value) {
        if (!item || typeof item !== "object") continue
        const song = item as SearchSong
        if (typeof song.name !== "string" || !song.name || !Array.isArray(song.ar)) continue
        if (typeof song.id !== "number" || !Number.isFinite(song.id)) continue
        const normalized = normalizeLocalTrack(song)
        const key = trackKey(normalized)
        if (seen.has(key)) continue
        seen.add(key)
        result.push(normalized)
    }
    return result
}

function normalizeSnapshot(raw: unknown): LibrarySnapshot {
    const data = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
    const playlists: LocalPlaylist[] = []
    if (Array.isArray(data.playlists)) {
        for (const item of data.playlists) {
            if (!item || typeof item !== "object") continue
            const record = item as Record<string, unknown>
            const id = Number(record.id)
            const name = typeof record.name === "string" ? record.name.trim() : ""
            if (!Number.isFinite(id) || id >= 0 || !name) continue
            const createdAt = typeof record.createdAt === "number" ? record.createdAt : Date.now()
            const updatedAt = typeof record.updatedAt === "number" ? record.updatedAt : createdAt
            playlists.push({
                id,
                name,
                createdAt,
                updatedAt,
                tracks: normalizeStoredTracks(record.tracks),
            })
        }
    }
    return { playlists, liked: normalizeStoredTracks(data.liked) }
}

async function readStored(): Promise<LibrarySnapshot> {
    if (isTauri()) {
        try {
            const s = await getStore()
            const [playlists, liked] = await Promise.all([s.get("playlists"), s.get("liked")])
            return normalizeSnapshot({ playlists, liked })
        } catch {
            return { playlists: [], liked: [] }
        }
    }
    try {
        const raw = localStorage.getItem(STORAGE_KEY)
        return raw ? normalizeSnapshot(JSON.parse(raw)) : { playlists: [], liked: [] }
    } catch {
        return { playlists: [], liked: [] }
    }
}

async function saveStored(): Promise<void> {
    const snapshot: LibrarySnapshot = {
        playlists: localPlaylists.map((playlist) => ({
            ...playlist,
            tracks: playlist.tracks.map(normalizeLocalTrack),
        })),
        liked: localLiked.map(normalizeLocalTrack),
    }
    if (!isTauri()) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot))
        } catch {
            /* 忽略存储失败 */
        }
        return
    }
    const s = await getStore()
    await s.set("playlists", snapshot.playlists)
    await s.set("liked", snapshot.liked)
    await s.save()
}

function enqueueSave() {
    writes = writes.then(saveStored).catch(() => {
        /* 写盘失败不影响当前会话 */
    })
    return writes
}

export function loadLocalLibrary(): Promise<void> {
    if (localLibraryLoaded.value) return Promise.resolve()
    if (loading) return loading
    loading = readStored()
        .then((snapshot) => {
            localPlaylists.splice(0, localPlaylists.length, ...snapshot.playlists)
            localLiked.splice(0, localLiked.length, ...snapshot.liked)
            localLibraryLoaded.value = true
        })
        .finally(() => {
            loading = null
        })
    return loading
}

function nextLocalId(): number {
    let id = -Date.now()
    while (
        localPlaylists.some((playlist) => playlist.id === id) ||
        id === LOCAL_LIKED_PLAYLIST_ID
    ) {
        id -= 1
    }
    return id
}

export function createLocalPlaylist(name: string): LocalPlaylist | null {
    const value = name.trim()
    if (!value) return null
    const now = Date.now()
    const playlist: LocalPlaylist = {
        id: nextLocalId(),
        name: value,
        createdAt: now,
        updatedAt: now,
        tracks: [],
    }
    localPlaylists.unshift(playlist)
    void enqueueSave()
    return playlist
}

export function deleteLocalPlaylist(id: number): boolean {
    const index = localPlaylists.findIndex((playlist) => playlist.id === id)
    if (index === -1) return false
    localPlaylists.splice(index, 1)
    void enqueueSave()
    return true
}

export function getLocalPlaylist(id: number): LocalPlaylist | undefined {
    return localPlaylists.find((playlist) => playlist.id === id)
}

export function addSongToLocalPlaylist(
    id: number,
    song: SearchSong,
): "added" | "duplicate" | "not-found" {
    const playlist = getLocalPlaylist(id)
    if (!playlist) return "not-found"
    const key = trackKey(song)
    if (playlist.tracks.some((item) => trackKey(item) === key)) return "duplicate"
    playlist.tracks.push(normalizeLocalTrack(song))
    playlist.updatedAt = Date.now()
    void enqueueSave()
    return "added"
}

export function removeSongFromLocalPlaylist(id: number, song: SearchSong): boolean {
    const playlist = getLocalPlaylist(id)
    if (!playlist) return false
    const key = trackKey(song)
    const index = playlist.tracks.findIndex((item) => trackKey(item) === key)
    if (index === -1) return false
    playlist.tracks.splice(index, 1)
    playlist.updatedAt = Date.now()
    void enqueueSave()
    return true
}

export function isLocalLiked(song: SearchSong): boolean {
    const key = trackKey(song)
    return localLiked.some((item) => trackKey(item) === key)
}

export function toggleLocalLike(song: SearchSong): boolean {
    const key = trackKey(song)
    const index = localLiked.findIndex((item) => trackKey(item) === key)
    if (index !== -1) {
        localLiked.splice(index, 1)
        void enqueueSave()
        return false
    }
    localLiked.unshift(normalizeLocalTrack(song))
    void enqueueSave()
    return true
}

export function toLocalPlaylistSimple(playlist: LocalPlaylist): PlaylistSimple {
    return {
        id: playlist.id,
        name: playlist.name,
        coverImgUrl: playlist.tracks[0]?.al?.picUrl ?? "",
        trackCount: playlist.tracks.length,
        playCount: 0,
        creator: { nickname: "本地歌单", userId: 0 },
        providerId: LOCAL_PROVIDER_ID,
    }
}

export function toLikedPlaylistSimple(): PlaylistSimple {
    return {
        id: LOCAL_LIKED_PLAYLIST_ID,
        name: "我喜欢的音乐（本地）",
        coverImgUrl: localLiked[0]?.al?.picUrl ?? "",
        trackCount: localLiked.length,
        playCount: 0,
        creator: { nickname: "本地收藏", userId: 0 },
        providerId: LOCAL_PROVIDER_ID,
    }
}

export function getLocalPlaylistTracks(id: number): SearchSong[] {
    if (id === LOCAL_LIKED_PLAYLIST_ID) return [...localLiked]
    const playlist = getLocalPlaylist(id)
    return playlist ? [...playlist.tracks] : []
}

/** 本地歌曲元数据更新后，同步替换本地收藏与本地歌单里的快照。 */
export function replaceLocalLibraryTrack(song: SearchSong): boolean {
    const key = trackKey(song)
    let changed = false
    const replaceIn = (list: SearchSong[]) => {
        for (let i = 0; i < list.length; i++) {
            if (trackKey(list[i]) !== key) continue
            list[i] = normalizeLocalTrack(song)
            changed = true
        }
    }
    replaceIn(localLiked)
    for (const playlist of localPlaylists) replaceIn(playlist.tracks)
    if (changed) void enqueueSave()
    return changed
}

/** 批量同步本地曲目元数据到本地收藏与本地歌单快照。 */
export function replaceLocalLibraryTracks(songs: readonly SearchSong[]): boolean {
    if (songs.length === 0) return false
    const byKey = new Map<string, SearchSong>()
    for (const song of songs) byKey.set(trackKey(song), normalizeLocalTrack(song))
    let changed = false
    const apply = (list: SearchSong[]) => {
        for (let i = 0; i < list.length; i++) {
            const next = byKey.get(trackKey(list[i]))
            if (!next) continue
            list[i] = { ...next }
            changed = true
        }
    }
    apply(localLiked)
    for (const playlist of localPlaylists) apply(playlist.tracks)
    if (changed) void enqueueSave()
    return changed
}

/** 从本地音乐库移除曲目时，一并清理本地收藏与本地歌单里的对应条目。 */
export function removeLocalTrackFromLibrary(songOrKey: SearchSong | string): boolean {
    const key = typeof songOrKey === "string" ? songOrKey : trackKey(songOrKey)
    let changed = false
    for (let i = localLiked.length - 1; i >= 0; i--) {
        if (trackKey(localLiked[i]) === key) {
            localLiked.splice(i, 1)
            changed = true
        }
    }
    for (const playlist of localPlaylists) {
        let playlistChanged = false
        for (let i = playlist.tracks.length - 1; i >= 0; i--) {
            if (trackKey(playlist.tracks[i]) === key) {
                playlist.tracks.splice(i, 1)
                changed = true
                playlistChanged = true
            }
        }
        if (playlistChanged) playlist.updatedAt = Date.now()
    }
    if (changed) void enqueueSave()
    return changed
}
