<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from "vue"
import { useRouter } from "vue-router"
import { Compass, Music, Play, Search, Trash2 } from "@lucide/vue"
import { toast } from "vue-sonner"
import { addToQueue, clearHistory, historyLoaded, play, player, playHistory } from "@/lib/player"
import { saveHistory, type HistoryEntry } from "@/lib/playerPersist"
import { isSongLiked, toggleLike } from "@/lib/ncmActions"
import type { SearchSong } from "@/lib/api"
import PageHeader from "@/components/kit/PageHeader.vue"
import SectionHeader from "@/components/kit/SectionHeader.vue"
import AppButton from "@/components/kit/AppButton.vue"
import AppCover from "@/components/kit/AppCover.vue"
import AppEmpty from "@/components/kit/AppEmpty.vue"
import AppSkeleton from "@/components/kit/AppSkeleton.vue"
import SongRow from "@/components/SongRow.vue"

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

const continueSongs = computed(() => playHistory.slice(0, 6).map((entry) => entry.song))
const recentSongs = computed(() => playHistory.slice(0, 20).map((entry) => entry.song))
const isEmpty = computed(() => historyLoaded.value && playHistory.length === 0)

function artistsOf(song: SearchSong) {
    return song.ar.map((artist) => artist.name).join(" / ") || "未知歌手"
}

function coverOf(song: SearchSong) {
    return song.al.picUrl ? `${song.al.picUrl}?param=160y160` : null
}

async function playEntry(song: SearchSong) {
    try {
        await play(song)
        // play() 内部已处理未登录的提示与跳转；只有真正切到这首歌才进入播放页
        if (player.currentSong?.id === song.id) router.push("/player")
    } catch {
        toast.error("播放失败，请稍后重试。")
    }
}

// 喜欢状态：列表加载后统一取一次，避免每行单独请求
const likedIds = reactive(new Set<number>())

async function refreshLikes() {
    const ids = recentSongs.value.map((song) => song.id)
    if (ids.length === 0) return
    try {
        const results = await Promise.all(
            ids.map(async (id) => [id, await isSongLiked(id)] as const),
        )
        for (const [id, liked] of results) {
            if (liked) likedIds.add(id)
            else likedIds.delete(id)
        }
    } catch {
        // 喜欢状态属于次要信息，加载失败时静默保留未点亮即可
    }
}

watch(() => recentSongs.value.map((song) => song.id), refreshLikes, { immediate: true })

async function onLike(song: SearchSong) {
    try {
        const liked = await toggleLike(song)
        if (liked) likedIds.add(song.id)
        else likedIds.delete(song.id)
        toast.success(liked ? "已喜欢这首歌。" : "已取消喜欢。")
    } catch (error) {
        const message = error instanceof Error ? error.message : ""
        if (message === "not-logged-in") toast.error("请先登录网易云账号。")
        else toast.error("操作失败，请稍后重试。")
    }
}

function onMenu(key: string, song: SearchSong) {
    if (key === "next") {
        const index = player.queueIndex >= 0 ? player.queueIndex + 1 : player.queue.length
        player.queue.splice(index, 0, song)
        toast.success("已设为下一首播放。")
    } else if (key === "queue") {
        addToQueue(song)
        toast.success("已加入播放队列。")
    } else if (key === "like") {
        void onLike(song)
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
</script>

<template>
    <div data-page="home" class="page">
        <PageHeader title="首页" :description="greeting">
            <template #actions>
                <AppButton variant="secondary" @click="router.push('/app/discover')">
                    <template #icon>
                        <Compass :size="14" aria-hidden="true" />
                    </template>
                    发现音乐
                </AppButton>
            </template>
        </PageHeader>

        <!-- 加载中：与真实内容同形的骨架，避免闪烁 -->
        <div v-if="!historyLoaded" role="status" aria-busy="true">
            <span class="sr-only">正在加载播放记录</span>

            <section data-section="continue" class="section">
                <div class="mb-3 flex items-baseline justify-between">
                    <AppSkeleton class="h-5 w-24" rounded="sm" />
                </div>
                <div class="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                    <div
                        v-for="i in 6"
                        :key="i"
                        class="flex items-center gap-3 rounded-lg border border-border bg-card p-3 shadow-1"
                    >
                        <AppSkeleton class="size-14 shrink-0" rounded="lg" />
                        <div class="min-w-0 flex-1 space-y-2">
                            <AppSkeleton class="h-4 w-3/4" rounded="sm" />
                            <AppSkeleton class="h-3.5 w-1/2" rounded="sm" />
                        </div>
                        <AppSkeleton class="size-7 shrink-0 self-end" rounded="full" />
                    </div>
                </div>
            </section>

            <section data-section="recent" class="section">
                <div class="mb-3">
                    <AppSkeleton class="h-5 w-20" rounded="sm" />
                </div>
                <div>
                    <div v-for="i in 6" :key="i" class="flex h-12 items-center gap-3 px-2">
                        <AppSkeleton class="size-8 shrink-0" rounded="sm" />
                        <div class="min-w-0 flex-1 space-y-2">
                            <AppSkeleton class="h-3.5 w-1/3" rounded="sm" />
                            <AppSkeleton class="h-3 w-1/5" rounded="sm" />
                        </div>
                        <AppSkeleton class="h-3 w-8" rounded="sm" />
                    </div>
                </div>
            </section>
        </div>

        <!-- 空状态 -->
        <section v-else-if="isEmpty" data-section="empty" class="section">
            <AppEmpty title="还没有播放记录" description="搜索并播放一首歌，这里会留下你的足迹。">
                <template #icon>
                    <Music :size="24" aria-hidden="true" />
                </template>
                <template #action>
                    <AppButton variant="primary" @click="router.push('/app/search')">
                        <template #icon>
                            <Search :size="14" aria-hidden="true" />
                        </template>
                        去搜索音乐
                    </AppButton>
                </template>
            </AppEmpty>
        </section>

        <template v-else>
            <!-- 继续聆听 -->
            <section data-section="continue" class="section">
                <SectionHeader title="继续聆听" />
                <div class="stagger grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                    <button
                        v-for="song in continueSongs"
                        :key="song.id"
                        type="button"
                        class="continue-card group flex items-center gap-3 rounded-lg border border-border bg-card p-3 text-left shadow-1 hover:bg-accent"
                        :aria-label="`播放 ${song.name}，${artistsOf(song)}`"
                        @click="playEntry(song)"
                    >
                        <AppCover
                            :src="coverOf(song)"
                            :alt="song.al.name"
                            rounded="lg"
                            class="size-14 shrink-0"
                        />
                        <span class="min-w-0 flex-1">
                            <span class="t-headline block truncate text-foreground">
                                {{ song.name }}
                            </span>
                            <span class="t-subhead mt-1 block truncate text-muted-foreground">
                                {{ artistsOf(song) }}
                            </span>
                        </span>
                        <span
                            class="grid size-7 shrink-0 self-end place-items-center rounded-full bg-primary text-primary-foreground"
                            aria-hidden="true"
                        >
                            <Play :size="12" fill="currentColor" class="ml-0.5" />
                        </span>
                    </button>
                </div>
            </section>

            <!-- 最近播放 -->
            <section data-section="recent" class="section">
                <SectionHeader title="最近播放">
                    <template #trailing>
                        <AppButton
                            variant="plain"
                            size="sm"
                            aria-label="清除播放记录"
                            @click="onClearHistory"
                        >
                            <template #icon>
                                <Trash2 :size="13" aria-hidden="true" />
                            </template>
                            清除
                        </AppButton>
                    </template>
                </SectionHeader>
                <div class="stagger" role="list" aria-label="最近播放">
                    <SongRow
                        v-for="song in recentSongs"
                        :key="song.id"
                        role="listitem"
                        :song="song"
                        :liked="likedIds.has(song.id)"
                        show-album
                        @play="playEntry"
                        @like="onLike"
                        @menu="onMenu"
                    />
                </div>
            </section>
        </template>
    </div>
</template>

<style scoped>
.continue-card {
    transition: background-color 160ms cubic-bezier(0.32, 0.72, 0, 1);
}
</style>
