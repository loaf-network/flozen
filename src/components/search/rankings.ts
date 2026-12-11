import { ncmPlaylistDetail, ncmSearchHot, type SearchSong } from "@/lib/api"

// 与网易云官网及 /toplist 一致；直接请求对应歌单，不必先加载榜单目录。
export const SEARCH_RANKINGS = [
    { key: "search", title: "热搜榜", description: "大家正在搜索的关键词" },
    { key: "hot", title: "热歌榜", description: "当前热门歌曲", playlistId: 3778678 },
    { key: "rising", title: "飙升榜", description: "热度上升的歌曲", playlistId: 19723756 },
    { key: "new", title: "新歌榜", description: "近期发布的热门歌曲", playlistId: 3779629 },
] as const

export type Ranking = (typeof SEARCH_RANKINGS)[number]
export type RankingKey = Ranking["key"]
export interface RankingEntry {
    rank: number
    title: string
    subtitle: string
    song?: SearchSong
}

interface HotSearchPayload {
    code: number
    data?: { searchWord?: string; content?: string }[]
    result?: { hots?: { first?: string }[] }
}

const RANKING_PREVIEW_SIZE = 15
const CACHE_TTL = 10 * 60_000
// 这里只缓存公开预览，不能把截取的前几首写进完整歌单缓存。
const cache = new Map<RankingKey, { entries: RankingEntry[]; expiresAt: number }>()
const pending = new Map<RankingKey, Promise<RankingEntry[]>>()

export function getCachedRanking(key: RankingKey) {
    const stored = cache.get(key)
    return stored && stored.expiresAt > Date.now() ? stored.entries : undefined
}

async function fetchRanking(ranking: Ranking): Promise<RankingEntry[]> {
    if ("playlistId" in ranking) {
        const res = await ncmPlaylistDetail(ranking.playlistId)
        if (
            res?.code !== 200 ||
            res.playlist?.id !== ranking.playlistId ||
            !Array.isArray(res.playlist.tracks)
        ) {
            throw new Error("无法读取榜单歌曲")
        }
        return res.playlist.tracks.slice(0, RANKING_PREVIEW_SIZE).flatMap((song, index) => {
            if (!Number.isSafeInteger(song?.id) || !song.name) return []
            const subtitle =
                song.ar
                    ?.map((artist) => artist.name)
                    .filter(Boolean)
                    .join(" / ") || "未知歌手"
            return [{ rank: index + 1, title: song.name, subtitle, song }]
        })
    }

    // 热搜项是关键词而非歌曲；使用接口原本提供的描述，不推断歌手或专辑。
    const res: HotSearchPayload = await ncmSearchHot()
    if (res?.code !== 200) throw new Error("无法读取热搜词")
    const terms = Array.isArray(res.data)
        ? res.data.map((item) => ({ word: item?.searchWord, content: item?.content }))
        : res.result?.hots?.map((item) => ({ word: item?.first, content: undefined }))
    if (!terms) throw new Error("无法读取热搜词")
    return terms.slice(0, RANKING_PREVIEW_SIZE).flatMap(({ word, content }, index) => {
        const title = typeof word === "string" ? word.trim() : ""
        const subtitle = (typeof content === "string" && content.trim()) || "热搜关键词"
        return title ? [{ rank: index + 1, title, subtitle }] : []
    })
}

export function loadRanking(ranking: Ranking): Promise<RankingEntry[]> {
    const { key } = ranking
    const cached = getCachedRanking(key)
    if (cached) return Promise.resolve(cached)
    const inflight = pending.get(key)
    if (inflight) return inflight

    const request = fetchRanking(ranking)
        .then((entries) => {
            cache.set(key, { entries, expiresAt: Date.now() + CACHE_TTL })
            return entries
        })
        .finally(() => pending.delete(key))
    pending.set(key, request)
    return request
}
