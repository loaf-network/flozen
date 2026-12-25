import { watch } from "vue"
import { loadConfig, ncmSession } from "./store"
import { invalidateDetail, invalidateList } from "./playlistCache"
import {
    ncmLikeSong,
    ncmLikelist,
    ncmVipInfo,
    ncmUserPlaylist,
    ncmCreatePlaylist,
    ncmDeletePlaylist,
    ncmPlaylistTracksOp,
    type PlaylistSimple,
    type SearchSong,
} from "./api"

export type VipLevel = "none" | "vip" | "svip"
const CACHE_TTL_MS = 5 * 60_000

interface CacheEntry<T> {
    value?: T
    expires?: number
    pending?: Promise<T>
}

interface AccountCache {
    cookie: string
    uid: number
    vip: CacheEntry<VipLevel>
    likes: CacheEntry<Set<number>>
    playlists: CacheEntry<PlaylistSimple[]>
}

let cache: AccountCache | undefined
watch([() => ncmSession.cookie, () => ncmSession.profile?.userId], () => (cache = undefined), {
    flush: "sync",
})

async function getAccount() {
    await loadConfig()
    const { cookie, profile } = ncmSession
    if (!cookie || !profile?.userId) return null
    if (cache?.cookie !== cookie || cache.uid !== profile.userId) {
        cache = { cookie, uid: profile.userId, vip: {}, likes: {}, playlists: {} }
    }
    return { account: cache, profile }
}

async function requireAccount() {
    const session = await getAccount()
    if (!session) throw new Error("not-logged-in")
    return session.account
}

function readCached<T>(entry: CacheEntry<T>, load: () => Promise<T>, force = false): Promise<T> {
    if (entry.pending) return entry.pending
    if (!force && entry.value !== undefined && (entry.expires ?? 0) > Date.now()) {
        return Promise.resolve(entry.value)
    }
    const pending = load().then((value) => {
        entry.value = value
        entry.expires = Date.now() + CACHE_TTL_MS
        return value
    })
    entry.pending = pending
    const clear = () => (entry.pending = undefined)
    void pending.then(clear, clear)
    return pending
}

export async function getVipLevel(force = false): Promise<VipLevel> {
    const session = await getAccount()
    if (!session) return "none"
    const { account, profile } = session
    const fallback = profile.vipType > 0 ? "vip" : "none"
    return readCached(
        account.vip,
        async () => {
            const res = await ncmVipInfo(account.cookie)
            if (res.code !== 200) throw new Error("vip-info-failed")
            const d = res.data
            const redLevel = d?.redVipLevel ?? 0
            if (d?.musicPackage?.vipCode || d?.musicPackage?.id || redLevel >= 7) return "svip"
            return redLevel > 0 ? "vip" : fallback
        },
        force,
    ).catch(() => fallback)
}

function getLikes(account: AccountCache) {
    return readCached(account.likes, async () => {
        const res = await ncmLikelist(account.uid, account.cookie)
        if (res.code !== 200) throw new Error("like-list-failed")
        return new Set(res.ids ?? [])
    })
}

export async function isSongLiked(id: number): Promise<boolean> {
    try {
        const session = await getAccount()
        return session ? (await getLikes(session.account)).has(id) : false
    } catch {
        return false
    }
}

/** 读取当前账号的喜欢曲目 ID 集合（复用 5 分钟缓存）。 */
export async function getLikedIds(): Promise<Set<number>> {
    try {
        const session = await getAccount()
        if (!session) return new Set()
        return new Set(await getLikes(session.account))
    } catch {
        return new Set()
    }
}

export async function toggleLike(song: SearchSong): Promise<boolean> {
    const account = await requireAccount()
    const ids = await getLikes(account)
    const next = !ids.has(song.id)
    const res = await ncmLikeSong(song.id, next, account.cookie)
    if (res.code !== 200) throw new Error("like-failed")
    if (next) ids.add(song.id)
    else ids.delete(song.id)
    return next
}

export async function getMyPlaylists(force = false): Promise<PlaylistSimple[]> {
    const account = await requireAccount()
    return readCached(
        account.playlists,
        async () => {
            const res = await ncmUserPlaylist(account.uid, account.cookie)
            if (res.code !== 200) throw new Error("playlist-load-failed")
            return res.playlist ?? []
        },
        force,
    )
}

async function mutatePlaylistTracks(
    account: AccountCache,
    pid: number,
    op: "add" | "del",
    songId: number,
) {
    const res = await ncmPlaylistTracksOp(op, pid, [songId], account.cookie)
    if (res.code !== 200) {
        const msg = res.message ?? res.msg
        throw new Error(msg && msg !== "系统错误" ? msg : `${op}-failed`)
    }
    account.playlists = {}
    invalidateDetail(pid)
    invalidateList(account.uid)
}

export async function addSongToPlaylist(pid: number, songId: number): Promise<void> {
    return mutatePlaylistTracks(await requireAccount(), pid, "add", songId)
}

export async function removeSongFromPlaylist(pid: number, songId: number): Promise<void> {
    return mutatePlaylistTracks(await requireAccount(), pid, "del", songId)
}

export async function createPlaylist(name: string): Promise<number> {
    const account = await requireAccount()
    const res = await ncmCreatePlaylist(name, undefined, account.cookie)
    if (res.code !== 200 || !res.id) {
        const msg = (res as { message?: string }).message
        throw new Error(msg && msg !== "系统错误" ? msg : "create-failed")
    }
    account.playlists = {}
    invalidateList(account.uid)
    return res.id
}

export async function createPlaylistAndAdd(name: string, songId: number): Promise<void> {
    const account = await requireAccount()
    const res = await ncmCreatePlaylist(name, undefined, account.cookie)
    if (res.code !== 200 || !res.id) {
        const msg = (res as { message?: string }).message
        throw new Error(msg && msg !== "系统错误" ? msg : "create-failed")
    }
    account.playlists = {}
    invalidateList(account.uid)
    await mutatePlaylistTracks(account, res.id, "add", songId)
}

export async function deletePlaylist(pid: number): Promise<void> {
    const account = await requireAccount()
    const res = await ncmDeletePlaylist(pid, account.cookie)
    if (res.code !== 200) {
        const msg = (res as { message?: string }).message
        throw new Error(msg && msg !== "系统错误" ? msg : "delete-failed")
    }
    account.playlists = {}
    invalidateList(account.uid)
    invalidateDetail(pid)
}
