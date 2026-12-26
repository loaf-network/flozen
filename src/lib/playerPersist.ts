import { load } from "@tauri-apps/plugin-store"
import type { SearchSong } from "./api"
import { trackKey } from "./providers/identity"

export interface PlayerSnapshot {
    queue: SearchSong[]
    queueIndex: number
    currentTime: number
    volume: number
    quality: "standard" | "higher" | "exhigh" | "lossless" | "hires" | "jymaster"
    repeatMode: "none" | "all" | "one"
    shuffle: boolean
    positionKey?: string
}

export interface HistoryEntry {
    song: SearchSong
    playedAt: number
}

interface PlaybackPosition {
    positionKey?: string
    songId: number
    songTrackKey?: string
    seconds: number
}

let store: ReturnType<typeof load> | undefined
let positionStore: ReturnType<typeof load> | undefined
let positionKey: string | undefined
let writes = Promise.resolve()

function getStore() {
    return (store ??= load("flozen-player.json", { autoSave: false }))
}

function getPositionStore() {
    // 播放中的定期更新只传一个小对象，由 Store 合并写盘，不重写队列或历史。
    return (positionStore ??= load("flozen-player-position.json", { autoSave: 100 }))
}

function enqueueWrite(write: () => Promise<void>) {
    writes = writes.then(write).catch(() => {
        /* 非 Tauri 环境或写盘失败不影响播放 */
    })
    return writes
}

export async function loadPlayerSnapshot(): Promise<PlayerSnapshot | null> {
    try {
        const s = await getStore()
        const snap = await s.get<PlayerSnapshot>("snapshot")
        if (!snap) return null
        positionKey ??= snap.positionKey
        const index = Math.min(Math.max(snap.queueIndex, 0), snap.queue.length - 1)
        const song = snap.queue[index]
        if (!song) return snap
        try {
            const positions = await getPositionStore()
            const position = await positions.get<PlaybackPosition>("position")
            // 只接续当前快照对应的进度；兼容没有 positionKey 的旧文件。
            if (
                position &&
                position.positionKey === snap.positionKey &&
                position.songId === song.id &&
                (!position.songTrackKey || position.songTrackKey === trackKey(song)) &&
                Number.isFinite(position.seconds) &&
                position.seconds >= 0
            ) {
                snap.currentTime = position.seconds
            }
        } catch {
            /* 进度文件不可用时，回退到快照自身记录的进度 */
        }
        return snap
    } catch {
        return null
    }
}

export function savePlayerSnapshot(snap: PlayerSnapshot) {
    positionKey = `${Date.now()}-${Math.random().toString(36).slice(2)}`
    const snapshot = { ...snap, positionKey }
    return enqueueWrite(async () => {
        const s = await getStore()
        await s.set("snapshot", snapshot)
        await s.save()
    })
}

export function savePlaybackPosition(
    song: Pick<SearchSong, "id" | "providerId" | "providerTrackId">,
    seconds: number,
    flush = false,
) {
    const position: PlaybackPosition = {
        positionKey,
        songId: song.id,
        songTrackKey: trackKey(song),
        seconds,
    }
    return enqueueWrite(async () => {
        const s = await getPositionStore()
        await s.set("position", position)
        if (flush) await s.save()
    })
}

export async function loadHistory(): Promise<HistoryEntry[]> {
    try {
        const s = await getStore()
        return ((await s.get("history")) as HistoryEntry[] | undefined) ?? []
    } catch {
        return []
    }
}

export function saveHistory(entries: HistoryEntry[]) {
    return enqueueWrite(async () => {
        const s = await getStore()
        await s.set("history", entries)
        await s.save()
    })
}
