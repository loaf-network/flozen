<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue"
import { useRouter } from "vue-router"
import { toast } from "vue-sonner"
import { clearHistory, historyLoaded, play, player, playHistory } from "@/lib/player"
import { saveHistory, type HistoryEntry } from "@/lib/playerPersist"
import HomeBanner from "@/components/home/HomeBanner.vue"
import HistoryStrip from "@/components/home/HistoryStrip.vue"
import DiscoverFeed from "@/components/home/DiscoverFeed.vue"
import type { FeaturedPlaylist } from "@/components/home/types"

const router = useRouter()

// 按时间变化的问候；每分钟刷新一次，跨过整点时自动更新
const now = ref(new Date())
const greeting = computed(() => {
    const hour = now.value.getHours()
    if (hour >= 5 && hour < 12) return "早上好，用一首歌开启今天。"
    if (hour >= 12 && hour < 18) return "下午好，来点音乐放松一下。"
    return "晚上好，让音乐陪你收尾。"
})

let clock: ReturnType<typeof setInterval> | null = null
onMounted(() => {
    clock = setInterval(() => {
        now.value = new Date()
    }, 60_000)
})
onUnmounted(() => {
    if (clock) clearInterval(clock)
})

const featured = ref<FeaturedPlaylist | null>(null)

function openFeatured(id: number) {
    void router.push(`/app/playlists/${id}`)
}

async function playEntry(entry: HistoryEntry) {
    try {
        await play(entry.song)
        // play() 内部已处理未登录的提示与跳转；只有真正切到这首歌才进入播放页
        if (player.currentSong?.id === entry.song.id) router.push("/player")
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
    const existing = new Set(playHistory.map((entry) => entry.song.id))
    const restored = [...playHistory, ...backup.filter((entry) => !existing.has(entry.song.id))]
    playHistory.splice(0, playHistory.length, ...restored.slice(0, 100))
    void saveHistory([...playHistory])
    toast.success("已恢复播放记录。")
}

function onSearch() {
    void router.push("/app/search")
}
</script>

<template>
    <div data-page="home" class="page home-page">
        <HomeBanner
            class="mb-8"
            :greeting="greeting"
            :featured="featured"
            @open="openFeatured"
            @search="onSearch"
        />

        <HistoryStrip
            :entries="playHistory"
            :loading="!historyLoaded"
            @play="playEntry"
            @clear="onClearHistory"
            @search="onSearch"
        />

        <DiscoverFeed class="section" @featured="featured = $event" />
    </div>
</template>
