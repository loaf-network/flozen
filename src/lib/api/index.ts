// ─── Unified types ───

export type { PlaylistSimple, SearchSong, UserProfile } from "./ncm"

// ─── Re-export NCM ───

export {
    getNcmAccount,
    ncmCreatePlaylist,
    ncmDeletePlaylist,
    ncmLikeSong,
    ncmLikelist,
    ncmPlaylistDetail,
    ncmPlaylistTracks,
    ncmPlaylistTracksOp,
    ncmScrobble,
    ncmSearchHot,
    ncmSubmitPlayState,
    ncmUserPlaylist,
    ncmVipInfo,
} from "./ncm"
