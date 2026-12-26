export interface ProviderArtist {
    id?: string | number
    name: string
}

export interface ProviderAlbum {
    id?: string | number
    name: string
    coverUrl?: string
}

/**
 * 同一首歌在某个 Provider 下的来源引用。
 * 多平台同曲映射的基础单元：后续匹配服务可为同一首逻辑歌曲汇总多个来源。
 */
export interface TrackSource {
    providerId: string
    trackId: string | number
    /** 来源优先级（越大越优先；未设置时按列表顺序） */
    priority?: number
    /** 匹配置信度 0~1（可选） */
    confidence?: number
}

/** 跨平台聚合后的逻辑歌曲（预留：后续同曲多源匹配的输出结构）。 */
export interface CanonicalTrack {
    /** 逻辑歌曲聚合键（由规范化标题与歌手生成） */
    key: string
    title: string
    artists: string[]
    album?: string
    durationMs?: number
    coverUrl?: string
    sources: TrackSource[]
}

/** 播放器与插件共用的歌曲结构，providerId 指向 MusicProvider.id。 */
export interface Track {
    id: string | number
    providerId: string
    name: string
    artists: ProviderArtist[]
    album?: ProviderAlbum
    duration?: number
    /** 跨平台匹配到的逻辑歌曲 ID（预留；后续同曲多源匹配填充）。 */
    canonicalId?: string
    /** 同一首歌的其它平台来源（预留；可包含或省略自身，读取时统一去重）。 */
    sources?: TrackSource[]
    raw?: unknown
}

export interface ProviderSearchOptions {
    limit?: number
    offset?: number
}

export interface ProviderSongUrlOptions {
    quality?: string
    cookie?: string
}

export interface ProviderSearchResult {
    tracks: Track[]
    total: number
}

export interface ProviderSongUrlResult {
    url: string | null
    br?: number
    fee?: number
}

export interface ProviderLyricResult {
    lrc: string
    tlyric?: string
    /** 逐字歌词（网易云 yrc / 第三方逐字格式），可选。 */
    yrc?: string
    ytlyric?: string
}

/**
 * 音乐 Provider 能力接口：`search / songUrl / lyric` 为必备能力，
 * 其余为可选能力，调用方需先检查方法是否存在或 `capabilities` 是否声明。
 */
export interface MusicProvider {
    id: string
    name: string
    version: string
    capabilities: ReadonlyArray<string>
    search(keywords: string, options?: ProviderSearchOptions): Promise<ProviderSearchResult>
    songUrl(track: Track, options?: ProviderSongUrlOptions): Promise<ProviderSongUrlResult>
    lyric(track: Track): Promise<ProviderLyricResult>
    /** 搜索建议（可选）。 */
    suggest?(keywords: string): Promise<Track[]>
    /** 热搜关键词（可选）。 */
    hotSearch?(): Promise<string[]>
    /** 批量获取歌曲详情（可选）。 */
    songDetail?(ids: Array<string | number>): Promise<Track[]>
}
