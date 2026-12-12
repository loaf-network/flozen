export interface ProviderArtist {
    id?: string | number
    name: string
}

export interface ProviderAlbum {
    id?: string | number
    name: string
    coverUrl?: string
}

/** 播放器与插件共用的歌曲结构，providerId 指向 MusicProvider.id。 */
export interface Track {
    id: string | number
    providerId: string
    name: string
    artists: ProviderArtist[]
    album?: ProviderAlbum
    duration?: number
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
}

export interface MusicProvider {
    id: string
    name: string
    version: string
    builtin: boolean
    capabilities: ReadonlyArray<string>
    search(keywords: string, options?: ProviderSearchOptions): Promise<ProviderSearchResult>
    songUrl(track: Track, options?: ProviderSongUrlOptions): Promise<ProviderSongUrlResult>
    lyric(track: Track): Promise<ProviderLyricResult>
}
