<script setup lang="ts">
import { computed } from "vue"
import { useRouter } from "vue-router"
import { toast } from "vue-sonner"
import { clearHistory, historyLoaded, play, player, playHistory } from "@/lib/player"
import { saveHistory, type HistoryEntry } from "@/lib/playerPersist"
import { trackKey } from "@/lib/providers"
import HomeBanner from "@/components/home/HomeBanner.vue"
import HistoryStrip from "@/components/home/HistoryStrip.vue"
import DiscoverFeed from "@/components/home/DiscoverFeed.vue"
import { useHomeRecommendations } from "@/components/home/useHomeRecommendations"

const router = useRouter()
const { audience, snapshot, busy, refresh } = useHomeRecommendations()
const featured = computed(() => snapshot.value.playlists[0] ?? null)
const otherPlaylists = computed(() => snapshot.value.playlists.slice(1))

async function playEntry(entry: HistoryEntry) {
    try {
        await play(entry.song)
        // play() 内部已处理未登录的提示与跳转；只有真正切到这首歌才进入播放页
        if (player.currentSong && trackKey(player.currentSong) === trackKey(entry.song))
            void router.push("/player")
    } catch {
        toast.error("播放失败，请稍后重试。")
    }
}

function onClearHistory() {
    if (playHistory.length === 0) return
    const backup = playHistory.map((entry) => ({ ...entry }))
    clearHistory()
    toast("已清除播放记录", {
        action: {
            label: "撤销",
            onClick: () => restoreHistory(backup),
        },
    })
}

function restoreHistory(backup: HistoryEntry[]) {
    const existing = new Set(playHistory.map((entry) => trackKey(entry.song)))
    const restored = [
        ...playHistory,
        ...backup.filter((entry) => !existing.has(trackKey(entry.song))),
    ]
    playHistory.splice(0, playHistory.length, ...restored.slice(0, 100))
    void saveHistory([...playHistory])
    toast.success("已恢复播放记录。")
}
</script>

<template>
    <div data-page="home" class="page home-page">
        <HomeBanner :audience="audience" :featured="featured" />

        <HistoryStrip
            :entries="playHistory"
            :loading="!historyLoaded"
            @play="playEntry"
            @clear="onClearHistory"
        />

        <DiscoverFeed
            :audience="audience"
            :status="snapshot.status"
            :playlists="otherPlaylists"
            :busy="busy"
            @refresh="refresh"
        />
    </div>
</template>

<style scoped>
.home-page {
    container: home / inline-size;
}
</style>
