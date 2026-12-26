import {
    LOCAL_PROVIDER_ID,
    replaceLocalLibraryTrack,
    replaceLocalLibraryTracks,
    removeLocalTrackFromLibrary,
} from "./localLibrary"
import { getLocalTrack, localTrackToSearchSong, localTracks } from "./localMusic"
import {
    player,
    refreshCurrentLyrics,
    replacePlayerSongMetadata,
    replacePlayerSongsMetadata,
} from "./player"
import { trackKey } from "./providers/identity"

/** 本地歌曲编辑后，把最新元数据同步到本地歌单、播放历史和当前播放器。 */
export async function syncLocalTrackToApp(path: string): Promise<void> {
    const track = getLocalTrack(path)
    if (!track) return
    const song = localTrackToSearchSong(track)
    replaceLocalLibraryTrack(song)
    const isCurrent = Boolean(player.currentSong && trackKey(player.currentSong) === trackKey(song))
    replacePlayerSongMetadata(song)
    if (isCurrent) await refreshCurrentLyrics()
}

/** 导入或重扫后批量同步所有本地歌曲元数据，保持队列、历史与歌单快照一致。 */
export async function syncAllLocalTracksToApp(): Promise<void> {
    if (localTracks.length === 0) return
    const songs = localTracks.map(localTrackToSearchSong)
    replaceLocalLibraryTracks(songs)
    replacePlayerSongsMetadata(songs)
    if (player.currentSong?.providerId === LOCAL_PROVIDER_ID) {
        await refreshCurrentLyrics()
    }
}

/** 从本地音乐库移除曲目时，同步清理本地收藏与本地歌单中的记录。 */
export function removeLocalTrackFromApp(path: string): void {
    removeLocalTrackFromLibrary(`${LOCAL_PROVIDER_ID}:${path}`)
}
