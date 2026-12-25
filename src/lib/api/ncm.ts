import { post } from "./request"
import type { TrackSource } from "../providers/types"

// ─── Types ───

export interface QrKeyRes {
    code: number
    data: { code: number; unikey: string }
}

export interface QrCreateRes {
    code: number
    data: { qrurl: string; qrimg?: string }
}

export interface QrCheckRes {
    code: number
    message: string
    cookie?: string
}

export interface UserProfile {
    userId: number
    nickname: string
    avatarUrl: string
    vipType: number
    eventCount: number
    followeds: number
    follows: number
}

export interface UserAccountRes {
    code: number
    profile: UserProfile | null
}

export interface SearchRes {
    code: number
    result: {
        songs: SearchSong[]
        songCount: number
    }
}

export interface SearchSong {
    id: number
    name: string
    ar: { id: number; name: string }[]
    al: { id: number; name: string; picUrl: string }
    dt: number
    /** 插件 Provider 的歌曲会带上来源；网易云歌曲留空。 */
    providerId?: string
    /** 插件原始 ID（可能不是数字），播放时交给对应 Provider。 */
    providerTrackId?: string | number
    /** 跨平台匹配到的逻辑歌曲 ID（预留；后续多平台同曲匹配填充）。 */
    canonicalId?: string
    /** 同一首歌在其它 Provider 的候选来源（预留；后续多平台同曲匹配填充）。 */
    sources?: TrackSource[]
}

// /search/suggest 返回结构与 /cloudsearch 不同：songs 使用 artists/album/duration，
// 而非 cloudsearch 的 ar/al/dt（见 SearchSong），此处单独声明其原始结构
export interface SearchSuggestSong {
    id: number
    name: string
    artists?: { id: number; name: string }[]
    album?: { id: number; name: string; picUrl?: string }
    duration?: number
}

export interface SearchSuggestRes {
    code: number
    result: {
        songs?: SearchSuggestSong[]
    }
}

export interface SearchHotRes {
    code: number
    result: {
        hots: { first: string; second: number }[]
    }
}

export interface SongUrlRes {
    code: number
    data: { url: string | null; br: number; fee?: number }[]
}

export interface LyricRes {
    code: number
    lrc: { lyric: string }
    tlyric?: { lyric: string }
}

export interface SongDetailRes {
    code: number
    songs: SearchSong[]
}

export interface PlaylistSimple {
    id: number
    name: string
    coverImgUrl: string
    trackCount: number
    playCount: number
    creator?: { nickname: string; userId: number }
    /** 歌单所属平台 Provider ID（预留：当前网易云歌单可留空，后续多平台歌单汇总时填写）。 */
    providerId?: string
}

export interface PlaylistDetailRes {
    code: number
    playlist: PlaylistSimple & { tracks: SearchSong[] }
}

export interface UserPlaylistRes {
    code: number
    playlist: PlaylistSimple[]
}

export interface PlaylistCreateRes {
    code: number
    id: number
}

export interface LikeRes {
    code: number
    message: string
}

export interface LikeListRes {
    code: number
    ids: number[]
}

export interface VipInfoRes {
    code: number
    data?: {
        redVipLevel?: number
        musicPackage?: { id?: number; name?: string; vipCode?: number }
    } | null
}

// ─── Auth ───

export function getQrKey() {
    return post<QrKeyRes>("/login/qr/key")
}

export function createQr(key: string) {
    return post<QrCreateRes>("/login/qr/create", { key, qrimg: "true" })
}

export function checkQr(key: string) {
    return post<QrCheckRes>("/login/qr/check", { key })
}

export function ncmLogout() {
    return post<void>("/logout")
}

export function getNcmAccount(cookie: string) {
    return post<UserAccountRes>("/user/account", { cookie })
}

// ─── Recommendations ───

export interface NcmRecommendedPlaylist {
    id: number
    name: string
    cover?: string
    playCount?: number
}

export async function ncmRecommendedPlaylists(cookie: string): Promise<NcmRecommendedPlaylist[]> {
    if (!cookie.trim()) throw new Error("请先登录网易云音乐")
    const res = await post<{
        code: number
        recommend?: { id: number; name: string; picUrl?: string; playcount?: number }[]
    }>("/recommend/resource", { cookie })
    if (res.code !== 200 || !Array.isArray(res.recommend)) throw new Error("未能获取你的推荐歌单")
    return res.recommend
        .filter((item) => item && Number.isSafeInteger(item.id) && item.id > 0 && item.name)
        .map((item) => ({
            id: item.id,
            name: item.name,
            cover: item.picUrl,
            playCount: item.playcount,
        }))
}

// ─── Search ───

export function ncmSearch(keywords: string, limit = 60, offset = 0) {
    return post<SearchRes>("/cloudsearch", {
        keywords,
        limit: String(limit),
        offset: String(offset),
    })
}

export function ncmSearchSuggest(keywords: string) {
    return post<SearchSuggestRes>("/search/suggest", { keywords })
}

export function ncmSearchHot() {
    return post<SearchHotRes>("/search/hot/detail")
}

export function ncmSongUrl(id: number, level = "exhigh", cookie?: string) {
    const params: Record<string, string> = { id: String(id), level }
    if (cookie) params.cookie = cookie
    return post<SongUrlRes>("/song/url/v1", params)
}

// ─── Song & Lyrics ───

export function ncmLyric(id: number) {
    return post<LyricRes>("/lyric", { id: String(id) })
}

export function ncmSongDetail(ids: number[]) {
    return post<SongDetailRes>("/song/detail", { ids: ids.join(",") })
}

// ─── Like ───

export function ncmLikeSong(id: number, like: boolean, cookie?: string) {
    const params: Record<string, string> = { id: String(id), like: String(like) }
    if (cookie) params.cookie = cookie
    return post<LikeRes>("/like", params)
}

export function ncmLikelist(uid: number, cookie?: string) {
    const params: Record<string, string> = { uid: String(uid) }
    if (cookie) params.cookie = cookie
    return post<LikeListRes>("/likelist", params)
}

export function ncmVipInfo(cookie?: string) {
    const params: Record<string, string> = {}
    if (cookie) params.cookie = cookie
    return post<VipInfoRes>("/vip/info", params)
}

// ─── Playlist ───

export function ncmUserPlaylist(uid: number, cookie?: string) {
    const params: Record<string, string> = { uid: String(uid) }
    if (cookie) params.cookie = cookie
    return post<UserPlaylistRes>("/user/playlist", params)
}

export function ncmPlaylistDetail(id: number, cookie?: string) {
    const params: Record<string, string> = { id: String(id) }
    if (cookie) params.cookie = cookie
    return post<PlaylistDetailRes>("/playlist/detail", params)
}

export function ncmPlaylistTracks(id: number, cookie?: string, limit?: number, offset?: number) {
    const params: Record<string, string> = {
        id: String(id),
        limit: String(limit ?? 1000),
        offset: String(offset ?? 0),
    }
    if (cookie) params.cookie = cookie
    return post<{ code: number; songs: SearchSong[] }>("/playlist/track/all", params)
}

export function ncmCreatePlaylist(name: string, privacy?: string, cookie?: string) {
    const params: Record<string, string> = { name }
    if (privacy) params.privacy = privacy
    if (cookie) params.cookie = cookie
    return post<PlaylistCreateRes>("/playlist/create", params)
}

export function ncmDeletePlaylist(id: number, cookie?: string) {
    const params: Record<string, string> = { id: String(id) }
    if (cookie) params.cookie = cookie
    return post<PlaylistCreateRes>("/playlist/delete", params)
}

export function ncmPlaylistTracksOp(
    op: "add" | "del",
    pid: number,
    tracks: number[],
    cookie?: string,
) {
    const params: Record<string, string> = {
        op,
        pid: String(pid),
        tracks: tracks.join(","),
    }
    if (cookie) params.cookie = cookie
    return post<{ code: number; message?: string; msg?: string }>("/playlist/tracks", params)
}

// ─── Toplist ───

export interface ToplistItem {
    id: number
    name: string
    coverImgUrl: string
    description: string
    trackCount: number
    playCount: number
    updateFrequency?: string
}

export interface ToplistRes {
    code: number
    list: ToplistItem[]
}

export function ncmToplist() {
    return post<ToplistRes>("/toplist")
}

// ─── Scrobble (听歌打卡) ───

export interface ScrobbleRes {
    code: number
    message?: string
}

export function ncmScrobble(id: number, sourceid: number, time: number, cookie?: string) {
    const params: Record<string, string> = {
        id: String(id),
        sourceid: String(sourceid),
        time: String(time),
    }
    if (cookie) params.cookie = cookie
    return post<ScrobbleRes>("/scrobble", params)
}

// ─── Submit Play State (提交播放状态) ───

export interface SubmitPlayStateRes {
    code: number
    message?: string
}

export function ncmSubmitPlayState(
    id: number,
    progress: number,
    playMode: string = "list_loop",
    sessionId?: string,
    cookie?: string,
) {
    const params: Record<string, string> = {
        id: String(id),
        progress: String(progress),
        playMode,
        type: "song",
    }
    if (sessionId) params.sessionId = sessionId
    if (cookie) params.cookie = cookie
    return post<SubmitPlayStateRes>("/relay/play/state/submit", params)
}
