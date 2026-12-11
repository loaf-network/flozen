<script setup lang="ts">
import { onMounted, ref } from "vue"
import { useRouter } from "vue-router"
import { Disc3, RefreshCw } from "@lucide/vue"
import { toast } from "vue-sonner"
import SectionHeader from "@/components/kit/SectionHeader.vue"
import AppButton from "@/components/kit/AppButton.vue"
import AppEmpty from "@/components/kit/AppEmpty.vue"
import AppSkeleton from "@/components/kit/AppSkeleton.vue"
import SongRow from "@/components/SongRow.vue"
import PlaylistCard from "@/components/discover/PlaylistCard.vue"
import SectionError from "@/components/discover/SectionError.vue"
import { ncmLikelist, ncmPlaylistDetail, ncmToplist, type SearchSong } from "@/lib/api"
import { post } from "@/lib/api/request"
import { addToQueue, play, player } from "@/lib/player"
import { getCachedDetail, setCachedDetail } from "@/lib/playlistCache"
import { toggleLike } from "@/lib/ncmActions"
import { loadConfig } from "@/lib/store"
import type { FeaturedPlaylist } from "@/components/home/types"

interface PersonalizedRes {
    code: number
    result?: { id: number; name: string; picUrl?: string; playCount?: number }[]
}

interface PlaylistCardData {
    id: number
    name: string
    cover?: string
    playCount?: number
}

// 网易云「新歌榜」歌单，用作新歌速递的数据源
const NEW_SONG_PLAYLIST_ID = 3779629
const RECOMMEND_LIMIT = 10
const NEW_SONG_LIMIT = 8
const CHART_LIMIT = 12

const emit = defineEmits<{
    featured: [item: FeaturedPlaylist | null]
}>()

const router = useRouter()

const recommended = ref<PlaylistCardData[]>([])
const recLoading = ref(true)
const recError = ref(false)
const recFallback = ref(false)

const newSongs = ref<SearchSong[]>([])
const songsLoading = ref(true)
const songsError = ref(false)

const charts = ref<PlaylistCardData[]>([])
const chartLoading = ref(true)
const chartError = ref(false)

const likedIds = ref<number[]>([])
const refreshing = ref(false)

// 推荐与排行榜共用 /toplist 请求，避免同一次刷新重复拉取
let chartPromise: Promise<PlaylistCardData[]> | null = null

function syncFeatured() {
    emit("featured", recommended.value[0] ?? null)
}

function fetchCharts(): Promise<PlaylistCardData[]> {
    if (!chartPromise) {
        chartPromise = ncmToplist()
            .then((res) =>
                (res.list ?? []).map((item) => ({
                    id: item.id,
                    name: item.name,
                    cover: item.coverImgUrl,
                    playCount: item.playCount,
                })),
            )
            .catch((err: unknown) => {
                chartPromise = null
                throw err
            })
    }
    return chartPromise
}

async function loadRecommended(): Promise<boolean> {
    recLoading.value = recommended.value.length === 0
    recError.value = false
    try {
        const res = await post<PersonalizedRes>("/personalized", {
            limit: String(RECOMMEND_LIMIT),
        })
        const list = (res.result ?? []).map((item) => ({
            id: item.id,
            name: item.name,
            cover: item.picUrl,
            playCount: item.playCount,
        }))
        if (list.length === 0) throw new Error("empty-personalized")
        recommended.value = list
        recFallback.value = false
        syncFeatured()
        return true
    } catch {
        // 个性化推荐不可用时退回榜单数据，首屏不留空白
        try {
            const fallback = (await fetchCharts()).slice(0, RECOMMEND_LIMIT)
            if (fallback.length === 0) throw new Error("empty-fallback")
            recommended.value = fallback
            recFallback.value = true
            syncFeatured()
            return true
        } catch {
            recFallback.value = false
            if (recommended.value.length === 0) recError.value = true
            return false
        }
    } finally {
        recLoading.value = false
    }
}

async function loadNewSongs(force = false): Promise<boolean> {
    songsLoading.value = newSongs.value.length === 0
    songsError.value = false
    try {
        if (!force) {
            const cached = getCachedDetail(NEW_SONG_PLAYLIST_ID)
            if (cached && cached.songs.length > 0) {
                newSongs.value = cached.songs.slice(0, NEW_SONG_LIMIT)
                return true
            }
        }
        const config = await loadConfig()
        const res = await ncmPlaylistDetail(NEW_SONG_PLAYLIST_ID, config.ncmCookie || undefined)
        const tracks = res.playlist?.tracks ?? []
        if (tracks.length === 0) throw new Error("empty-new-songs")
        newSongs.value = tracks.slice(0, NEW_SONG_LIMIT)
        // 缓存未截断的曲目并标记 complete=false，避免首页的部分列表污染歌单详情页
        if (res.playlist) setCachedDetail(NEW_SONG_PLAYLIST_ID, res.playlist, tracks, false)
        return true
    } catch {
        if (newSongs.value.length === 0) songsError.value = true
        return false
    } finally {
        songsLoading.value = false
    }
}

async function loadCharts(force = false): Promise<boolean> {
    chartLoading.value = charts.value.length === 0
    chartError.value = false
    if (force) chartPromise = null
    try {
        const list = await fetchCharts()
        if (list.length === 0) throw new Error("empty-charts")
        charts.value = list.slice(0, CHART_LIMIT)
        return true
    } catch {
        if (charts.value.length === 0) chartError.value = true
        return false
    } finally {
        chartLoading.value = false
    }
}

async function loadLiked() {
    try {
        const config = await loadConfig()
        if (!config.ncmCookie || !config.ncmProfile) return
        const res = await ncmLikelist(config.ncmProfile.userId, config.ncmCookie)
        likedIds.value = res.ids ?? []
    } catch {
        // 喜欢状态是次要信息，失败时保持为空，不打断页面
    }
}

async function refreshAll() {
    if (refreshing.value) return
    refreshing.value = true
    try {
        const [rec, songs, chart] = await Promise.all([
            loadRecommended(),
            loadNewSongs(true),
            loadCharts(true),
        ])
        void loadLiked()
        if (rec && songs && chart) toast.success("已刷新")
        else if (rec || songs || chart) toast.error("部分内容刷新失败，请稍后重试。")
        else toast.error("刷新失败，请检查网络后重试。")
    } finally {
        refreshing.value = false
    }
}

function onPlay(song: SearchSong) {
    void play(song)
}

function playNext(song: SearchSong) {
    const at = player.queueIndex >= 0 ? player.queueIndex + 1 : player.queue.length
    player.queue.splice(Math.min(at, player.queue.length), 0, song)
    toast.success("已设为下一首播放")
}

async function onLike(song: SearchSong) {
    try {
        const liked = await toggleLike(song)
        likedIds.value = liked
            ? Array.from(new Set([...likedIds.value, song.id]))
            : likedIds.value.filter((id) => id !== song.id)
        toast.success(liked ? "已添加到我喜欢的音乐" : "已取消喜欢")
    } catch (err) {
        const notLoggedIn = err instanceof Error && err.message === "not-logged-in"
        toast.error(notLoggedIn ? "请先登录网易云账号。" : "操作失败，请稍后重试。")
    }
}

function onMenu(key: string, song: SearchSong) {
    if (key === "next") playNext(song)
    else if (key === "queue") {
        addToQueue(song)
        toast.success("已加入播放队列")
    } else if (key === "like") {
        void onLike(song)
    }
}

function openNewSongPlaylist() {
    void router.push(`/app/playlists/${NEW_SONG_PLAYLIST_ID}`)
}

onMounted(() => {
    void loadRecommended()
    void loadNewSongs()
    void loadCharts()
    void loadLiked()
})
</script>

<template>
    <div class="discover-feed">
        <!-- 推荐歌单 -->
        <section
            class="section"
            data-section="recommended"
            aria-label="推荐歌单"
            :aria-busy="recLoading"
        >
            <SectionHeader title="推荐歌单">
                <template #trailing>
                    <AppButton
                        variant="plain"
                        size="sm"
                        :loading="refreshing"
                        aria-label="刷新推荐内容"
                        @click="refreshAll"
                    >
                        <template #icon>
                            <RefreshCw :size="13" aria-hidden="true" />
                        </template>
                        刷新
                    </AppButton>
                </template>
            </SectionHeader>

            <div
                v-if="recLoading"
                class="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5"
                role="status"
            >
                <span class="sr-only">正在加载推荐歌单</span>
                <div v-for="i in 10" :key="i">
                    <AppSkeleton rounded="lg" class="aspect-square w-full" />
                    <AppSkeleton class="mt-2 h-3.5 w-11/12" />
                    <AppSkeleton class="mt-1 h-3.5 w-2/3" />
                    <AppSkeleton class="mt-2 h-3 w-1/3" />
                </div>
            </div>

            <SectionError
                v-else-if="recError"
                title="推荐歌单加载失败"
                description="没能拿到为你挑选的歌单，检查网络后再试一次。"
                @retry="loadRecommended"
            />

            <AppEmpty
                v-else-if="recommended.length === 0"
                title="暂无推荐歌单"
                description="稍后刷新，或先去搜索喜欢的音乐。"
            >
                <template #icon>
                    <Disc3 :size="20" :stroke-width="1.5" aria-hidden="true" />
                </template>
            </AppEmpty>

            <ul
                v-else
                role="list"
                class="stagger grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5"
            >
                <li v-for="item in recommended" :key="item.id" class="min-w-0">
                    <PlaylistCard
                        :id="item.id"
                        :name="item.name"
                        :cover="item.cover"
                        :play-count="item.playCount"
                    />
                </li>
            </ul>
        </section>

        <!-- 新歌速递 -->
        <section
            class="section"
            data-section="new-songs"
            aria-label="新歌速递"
            :aria-busy="songsLoading"
        >
            <SectionHeader title="新歌速递" action="查看歌单" @action="openNewSongPlaylist" />

            <div v-if="songsLoading" role="status">
                <span class="sr-only">正在加载新歌</span>
                <div v-for="i in 6" :key="i" class="flex h-12 items-center gap-3 px-2">
                    <AppSkeleton rounded="sm" class="h-8 w-8 shrink-0" />
                    <div class="min-w-0 flex-1">
                        <AppSkeleton class="h-3.5 w-2/5" />
                        <AppSkeleton class="mt-1 h-3 w-1/4" />
                    </div>
                    <AppSkeleton class="h-3 w-8 shrink-0" />
                </div>
            </div>

            <SectionError
                v-else-if="songsError"
                title="新歌加载失败"
                description="新歌榜暂时没有响应，稍后重试即可。"
                @retry="loadNewSongs(true)"
            />

            <AppEmpty
                v-else-if="newSongs.length === 0"
                title="暂无新歌"
                description="新歌榜还在更新，稍后再来看看。"
            >
                <template #icon>
                    <Disc3 :size="20" :stroke-width="1.5" aria-hidden="true" />
                </template>
            </AppEmpty>

            <ul v-else role="list" class="stagger">
                <li v-for="(song, index) in newSongs" :key="song.id">
                    <SongRow
                        :song="song"
                        :index="index"
                        :liked="likedIds.includes(song.id)"
                        @play="onPlay"
                        @like="onLike"
                        @menu="onMenu"
                    />
                </li>
            </ul>
        </section>

        <!-- 排行榜（推荐歌单已退回榜单时不再重复展示） -->
        <section
            v-if="!recFallback"
            class="section"
            data-section="charts"
            aria-label="排行榜"
            :aria-busy="chartLoading"
        >
            <SectionHeader title="排行榜" />

            <div v-if="chartLoading" class="flex gap-4 overflow-hidden" role="status">
                <span class="sr-only">正在加载排行榜</span>
                <div v-for="i in 6" :key="i" class="w-[140px] shrink-0">
                    <AppSkeleton rounded="lg" class="aspect-square w-full" />
                    <AppSkeleton class="mt-2 h-3.5 w-11/12" />
                    <AppSkeleton class="mt-2 h-3 w-1/3" />
                </div>
            </div>

            <SectionError
                v-else-if="chartError"
                title="排行榜加载失败"
                description="榜单暂时不可用，检查网络后再试一次。"
                @retry="loadCharts(true)"
            />

            <AppEmpty v-else-if="charts.length === 0" title="暂无榜单" description="稍后刷新试试。">
                <template #icon>
                    <Disc3 :size="20" :stroke-width="1.5" aria-hidden="true" />
                </template>
            </AppEmpty>

            <ul
                v-else
                role="list"
                class="stagger no-scrollbar -mx-1 flex snap-x gap-4 overflow-x-auto overscroll-x-contain px-1 py-1"
            >
                <li v-for="item in charts" :key="item.id" class="w-[140px] shrink-0 snap-start">
                    <PlaylistCard
                        :id="item.id"
                        :name="item.name"
                        :cover="item.cover"
                        :play-count="item.playCount"
                    />
                </li>
            </ul>
        </section>
    </div>
</template>
