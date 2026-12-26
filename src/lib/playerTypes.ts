import type { SearchSong } from "./api"
import type { LyricLine } from "./lyrics"
import type { VipLevel } from "./ncmActions"

export type PlaybackQuality = "standard" | "higher" | "exhigh" | "lossless" | "hires" | "jymaster"

export type RepeatMode = "none" | "all" | "one"

export interface PlayerState {
    audio: HTMLAudioElement
    currentSong: SearchSong | null
    queue: SearchSong[]
    queueIndex: number
    playing: boolean
    currentTime: number
    duration: number
    volume: number
    quality: PlaybackQuality
    actualQuality: PlaybackQuality
    repeatMode: RepeatMode
    shuffle: boolean
    lyrics: LyricLine[]
    currentLyricIndex: number
    /** 当前歌曲的歌词时间偏移（秒），正数表示歌词延后显示 */
    lyricOffset: number
    loading: boolean
}

export interface QualityOption {
    value: PlaybackQuality
    label: string
    desc: string
    vip?: VipLevel
}

// 音质由码率/封装区分，vip 字段标记该档位所需的最低会员等级（文案与网易云官方一致）
export const QUALITY_OPTIONS: QualityOption[] = [
    { value: "standard", label: "标准", desc: "128K" },
    { value: "higher", label: "较高", desc: "192K" },
    { value: "exhigh", label: "极高", desc: "320K" },
    { value: "lossless", label: "无损", desc: "FLAC", vip: "vip" },
    { value: "hires", label: "高清臻音", desc: "Hi-Res", vip: "svip" },
    { value: "jymaster", label: "超清母带", desc: "母带", vip: "svip" },
]

export function qualityIndex(q: PlaybackQuality): number {
    return QUALITY_OPTIONS.findIndex((o) => o.value === q)
}

// 各会员等级可用的最高音质
export const VIP_QUALITY_LIMIT: Record<VipLevel, PlaybackQuality> = {
    none: "exhigh",
    vip: "lossless",
    svip: "jymaster",
}

export type PlayMode = "sequence" | "all" | "one" | "shuffle"

export const PLAY_MODE_LABEL: Record<PlayMode, string> = {
    sequence: "顺序播放",
    all: "列表循环",
    one: "单曲循环",
    shuffle: "随机播放",
}
