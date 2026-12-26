import type { SearchSong } from "@/lib/api"

export type PlayerEventType = "song-change" | "play" | "pause" | "track-complete"

export interface PlayerEvent {
    type: PlayerEventType
    song: SearchSong | null
}

type Listener = (event: PlayerEvent) => void

const listeners = new Set<Listener>()

/** 把播放器事件广播给 web 插件；插件异常不能影响播放器。 */
export function emitPlayerEvent(event: PlayerEvent) {
    for (const listener of [...listeners]) {
        try {
            listener(event)
        } catch (error) {
            console.warn("[Flozen] 插件播放器事件处理失败", error)
        }
    }
}

export function onPlayerEvent(listener: Listener): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
}
