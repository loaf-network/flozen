import type { SearchSong } from "./api"
import { NETEASE_PROVIDER_ID } from "./providers/netease"
import { isSongLiked, toggleLike } from "./ncmActions"
import { isLocalLiked, loadLocalLibrary, toggleLocalLike } from "./localLibrary"

export function isNeteaseSong(song: Pick<SearchSong, "providerId">): boolean {
    return (song.providerId ?? NETEASE_PROVIDER_ID) === NETEASE_PROVIDER_ID
}

/**
 * 统一收藏查询：网易云曲目查询账号喜欢列表，其它平台曲目走本地收藏。
 */
export async function isTrackLiked(song: SearchSong): Promise<boolean> {
    if (isNeteaseSong(song)) return isSongLiked(song.id)
    await loadLocalLibrary()
    return isLocalLiked(song)
}

/**
 * 统一收藏切换：网易云曲目写入账号收藏，其它平台曲目写入本地收藏。
 * 返回切换后的收藏状态。
 */
export async function toggleTrackLike(song: SearchSong): Promise<boolean> {
    if (isNeteaseSong(song)) return toggleLike(song)
    await loadLocalLibrary()
    return toggleLocalLike(song)
}
