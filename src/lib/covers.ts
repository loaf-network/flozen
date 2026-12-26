import type { SearchSong } from "@/lib/api"
import { NETEASE_PROVIDER_ID } from "@/lib/providers/netease"

function isLocalMediaUrl(url: string): boolean {
    return (
        url.startsWith("http://flozen-local.localhost/") ||
        url.startsWith("flozen-local://") ||
        url.startsWith("blob:") ||
        url.startsWith("data:")
    )
}

/**
 * 生成封面地址：仅网易云 CDN 支持 `?param=WxH` 缩放参数。
 * 其它 Provider 的封面地址与本地自定义协议地址原样返回，避免误加参数导致 404/裂图。
 */
export function coverUrl(
    url: string | null | undefined,
    size: number,
    providerId?: string,
    appendToQuery = false,
): string {
    if (!url) return ""
    if (isLocalMediaUrl(url)) return url
    const provider = providerId?.trim() || NETEASE_PROVIDER_ID
    // 本地歌单封面通常取自首首网易云曲目，仍沿用网易云裁剪参数。
    if (provider !== NETEASE_PROVIDER_ID && provider !== "local") return url
    const param = `param=${size}y${size}`
    if (!url.includes("?")) return `${url}?${param}`
    return appendToQuery ? `${url}&${param}` : url
}

/** 取 SearchSong 的封面地址；兼容网易云默认音源。 */
export function trackCover(
    song: Pick<SearchSong, "al" | "providerId"> | null | undefined,
    size: number,
): string {
    if (!song?.al?.picUrl) return ""
    return coverUrl(song.al.picUrl, size, song.providerId)
}
