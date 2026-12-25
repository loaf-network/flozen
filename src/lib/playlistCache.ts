import { watch } from "vue"
import type { PlaylistSimple, SearchSong } from "./api"
import { ncmSession } from "./store"

const TTL = 10 * 60 * 1000

interface Entry<T> {
    data: T
    ts: number
}

interface DetailData {
    detail: PlaylistSimple
    songs: SearchSong[]
    // songs 是否为完整曲目列表。发现页用 /playlist/detail 只能拿到前若干首，
    // 而歌单详情页需要 /playlist/track/all 的完整列表；用此标记区分两种来源，
    // 避免发现页写入的部分列表污染详情页（曾导致打开热歌榜只显示 20 首）。
    complete: boolean
}

const detailCache = new Map<number, Entry<DetailData>>()
const listCache = new Map<number, Entry<PlaylistSimple[]>>()

// requireComplete 为 true 时，只接受完整曲目列表的缓存（歌单详情页使用）
export function getCachedDetail(id: number, requireComplete = false) {
    const e = detailCache.get(id)
    if (!e) return null
    if (Date.now() - e.ts > TTL) return null
    if (requireComplete && !e.data.complete) return null
    return e.data
}

export function setCachedDetail(
    id: number,
    detail: PlaylistSimple,
    songs: SearchSong[],
    complete = true,
) {
    // 完整列表优先：不允许部分列表覆盖同一歌单已缓存的完整列表
    const existing = detailCache.get(id)
    if (!complete && existing && existing.data.complete && Date.now() - existing.ts <= TTL) return
    detailCache.set(id, { data: { detail, songs, complete }, ts: Date.now() })
}

export function getCachedList(userId: number): PlaylistSimple[] | null {
    const e = listCache.get(userId)
    if (!e) return null
    if (Date.now() - e.ts > TTL) return null
    return e.data
}

export function setCachedList(userId: number, list: PlaylistSimple[]) {
    listCache.set(userId, { data: list, ts: Date.now() })
}

export function invalidateDetail(id: number) {
    detailCache.delete(id)
}

export function invalidateList(userId: number) {
    listCache.delete(userId)
}

export function clearPlaylistCache() {
    detailCache.clear()
    listCache.clear()
}

// 退出登录或切换账号后立即丢弃上一个账号的歌单缓存。
watch(
    () => [ncmSession.cookie, ncmSession.profile?.userId] as const,
    () => clearPlaylistCache(),
    { flush: "sync" },
)
