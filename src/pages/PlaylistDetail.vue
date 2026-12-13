<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue"
import { useRoute, useRouter } from "vue-router"
import {
    ArrowLeft,
    CircleAlert,
    Disc3,
    ListMusic,
    ListPlus,
    LogIn,
    MoreHorizontal,
    Play,
    RefreshCw,
    Shuffle,
} from "@lucide/vue"
import { toast } from "vue-sonner"
import PageHeader from "@/components/kit/PageHeader.vue"
import SectionHeader from "@/components/kit/SectionHeader.vue"
import AppButton from "@/components/kit/AppButton.vue"
import AppIconButton from "@/components/kit/AppIconButton.vue"
import AppTooltip from "@/components/kit/AppTooltip.vue"
import AppEmpty from "@/components/kit/AppEmpty.vue"
import AppSkeleton from "@/components/kit/AppSkeleton.vue"
import AppCover from "@/components/kit/AppCover.vue"
import AppMenu from "@/components/kit/AppMenu.vue"
import SongRow from "@/components/song/SongRow.vue"
import {
    ncmLikelist,
    ncmPlaylistDetail,
    ncmPlaylistTracks,
    ncmUserPlaylist,
    type PlaylistSimple,
    type SearchSong,
    type UserProfile,
} from "@/lib/api"
import { loadConfig } from "@/lib/store"
import { getCachedDetail, getCachedList, setCachedDetail, setCachedList } from "@/lib/playlistCache"
import { addToQueue, player, setQueue } from "@/lib/player"
import { shuffleArray } from "@/lib/utils"
import { toggleLike } from "@/lib/ncmActions"

const route = useRoute()
const router = useRouter()

// 同一个组件承担两个路由：/app/playlists（列表）与 /app/playlists/:id（详情）
const isList = computed(() => !route.params.id)
const detailId = computed(() => Number(route.params.id))

const loggedIn = ref(false)
const profile = ref<UserProfile | null>(null)

const playlists = ref<PlaylistSimple[]>([])
const listLoading = ref(isList.value)
const listError = ref(false)

const playlist = ref<PlaylistSimple | null>(null)
const songs = ref<SearchSong[]>([])
const detailLoading = ref(!isList.value)
const detailError = ref(false)
const likedIds = ref<Set<number>>(new Set())
const likeBusy = ref<number | null>(null)

// 请求序号：快速切换歌单时丢弃过期响应
let detailSeq = 0
let listSeq = 0

const coverUrl = computed(() => playlistCover(playlist.value, 400))
const glowUrl = computed(() => playlistCover(playlist.value, 120))
const creatorName = computed(() => playlist.value?.creator?.nickname ?? "网易云音乐")
const trackCount = computed(() => Math.max(songs.value.length, playlist.value?.trackCount ?? 0))
const totalDuration = computed(() =>
    formatTotalDuration(songs.value.reduce((total, song) => total + (song.dt || 0), 0)),
)

const listDescription = computed(() => {
    if (!loggedIn.value) return "登录后同步你的网易云歌单"
    const nickname = profile.value?.nickname
    if (!nickname) return "你的网易云歌单"
    const count = playlists.value.length
    return count ? `${nickname} 的歌单 · 共 ${count} 个` : `${nickname} 的歌单`
})

const playlistMenuItems = computed(() => [
    { key: "queue", label: "全部加入播放队列", icon: ListPlus, disabled: !songs.value.length },
    { key: "refresh", label: "刷新歌单", icon: RefreshCw, disabled: detailLoading.value },
])

function playlistCover(p: PlaylistSimple | null, size: number) {
    if (!p?.coverImgUrl) return null
    const separator = p.coverImgUrl.includes("?") ? "&" : "?"
    return `${p.coverImgUrl}${separator}param=${size}y${size}`
}

function formatTotalDuration(ms: number) {
    const minutes = Math.round(ms / 60000)
    if (minutes < 60) return `${minutes} 分钟`
    const hours = Math.floor(minutes / 60)
    const rest = minutes % 60
    return rest ? `${hours} 小时 ${rest} 分钟` : `${hours} 小时`
}

function formatPlayCount(count: number) {
    if (!Number.isFinite(count) || count <= 0) return "0"
    if (count >= 100_000_000) return `${(count / 100_000_000).toFixed(1).replace(/\.0$/, "")} 亿`
    if (count >= 10_000) return `${(count / 10_000).toFixed(1).replace(/\.0$/, "")} 万`
    return count.toLocaleString("zh-CN")
}

// 详情页曲目很长，切回列表时把外层滚动容器复位，避免停在空白处
function scrollToTop() {
    document.querySelector<HTMLElement>(".app-main")?.scrollTo({ top: 0 })
}

function ensureLogin() {
    if (loggedIn.value) return true
    toast.error("请先登录网易云账号。")
    return false
}

async function loadList(force = false) {
    const seq = ++listSeq
    listLoading.value = true
    listError.value = false
    try {
        const config = await loadConfig()
        if (seq !== listSeq) return
        profile.value = config.ncmProfile
        loggedIn.value = !!config.ncmCookie
        const { ncmCookie, ncmProfile } = config
        if (!ncmCookie || !ncmProfile) {
            playlists.value = []
            return
        }
        if (!force) {
            const cached = getCachedList(ncmProfile.userId)
            if (cached) {
                playlists.value = cached
                return
            }
        }
        const res = await ncmUserPlaylist(ncmProfile.userId, ncmCookie)
        if (seq !== listSeq) return
        if (res.code !== 200) throw new Error("playlist-list-failed")
        playlists.value = res.playlist ?? []
        setCachedList(ncmProfile.userId, playlists.value)
    } catch {
        if (seq === listSeq) {
            listError.value = true
            toast.error("歌单加载失败，请稍后重试。")
        }
    } finally {
        if (seq === listSeq) listLoading.value = false
    }
}

async function loadDetail(id: number, force = false) {
    const seq = ++detailSeq
    detailError.value = false
    if (!Number.isFinite(id) || id <= 0) {
        detailLoading.value = false
        playlist.value = null
        songs.value = []
        return
    }
    detailLoading.value = true
    if (!force) {
        playlist.value = null
        songs.value = []
        // 只接受完整曲目缓存，避免发现页写入的部分列表污染详情
        const cached = getCachedDetail(id, true)
        if (cached) {
            playlist.value = cached.detail
            songs.value = cached.songs
            detailLoading.value = false
            void loadLiked()
            return
        }
    }
    try {
        const config = await loadConfig()
        if (seq !== detailSeq) return
        const [detailRes, tracksRes] = await Promise.all([
            ncmPlaylistDetail(id, config.ncmCookie),
            ncmPlaylistTracks(id, config.ncmCookie),
        ])
        if (seq !== detailSeq) return
        if (detailRes.code !== 200 || !detailRes.playlist) {
            throw new Error("playlist-detail-failed")
        }
        playlist.value = detailRes.playlist
        const tracks = tracksRes.code === 200 ? tracksRes.songs : []
        songs.value = tracks?.length ? tracks : (detailRes.playlist.tracks ?? [])
        setCachedDetail(
            id,
            detailRes.playlist,
            songs.value,
            tracksRes.code === 200 && (tracks?.length ?? 0) > 0,
        )
        void loadLiked()
    } catch {
        if (seq === detailSeq) {
            detailError.value = true
            toast.error("歌单加载失败，请稍后重试。")
        }
    } finally {
        if (seq === detailSeq) detailLoading.value = false
    }
}

async function loadLiked() {
    try {
        const config = await loadConfig()
        const { ncmCookie, ncmProfile } = config
        if (!ncmCookie || !ncmProfile) {
            likedIds.value = new Set()
            return
        }
        const res = await ncmLikelist(ncmProfile.userId, ncmCookie)
        likedIds.value = new Set(res.ids ?? [])
    } catch {
        // 喜欢状态属于附加信息，失败时保持原状
    }
}

function playAll() {
    if (!ensureLogin() || !songs.value.length) return
    setQueue(songs.value)
    router.push("/player")
}

function shuffleAll() {
    if (!ensureLogin() || !songs.value.length) return
    setQueue(shuffleArray(songs.value))
    router.push("/player")
}

function onPlay(song: SearchSong) {
    if (!ensureLogin()) return
    const index = songs.value.findIndex((item) => item.id === song.id)
    // setQueue(songs, index) 会把整张歌单设为队列并从该曲开始播放
    setQueue(songs.value, index === -1 ? 0 : index)
    router.push("/player")
}

async function onLike(song: SearchSong) {
    if (!ensureLogin() || likeBusy.value === song.id) return
    likeBusy.value = song.id
    try {
        const liked = await toggleLike(song)
        const next = new Set(likedIds.value)
        if (liked) next.add(song.id)
        else next.delete(song.id)
        likedIds.value = next
        toast.success(liked ? "已添加到我喜欢的音乐" : "已取消喜欢")
    } catch {
        toast.error("操作失败，请稍后重试。")
    } finally {
        likeBusy.value = null
    }
}

function onSongMenu(key: string, song: SearchSong) {
    if (key === "like") {
        void onLike(song)
        return
    }
    if (!ensureLogin()) return
    if (key === "queue") {
        addToQueue(song)
        toast.success("已加入播放队列")
        return
    }
    if (key === "next") {
        if (!player.currentSong) {
            addToQueue(song)
            toast.success("已加入播放队列")
            return
        }
        if (player.queue.some((item) => item.id === song.id)) {
            toast.info("该歌曲已在播放队列中")
            return
        }
        player.queue.splice(player.queueIndex + 1, 0, song)
        toast.success("已设为下一首播放")
    }
}

function onPlaylistMenu(key: string) {
    if (key === "refresh") {
        void loadDetail(detailId.value, true)
        return
    }
    if (key === "queue") {
        if (!ensureLogin() || !songs.value.length) return
        songs.value.forEach((song) => addToQueue(song))
        toast.success(`已将 ${songs.value.length} 首歌加入播放队列`)
    }
}

function syncView() {
    scrollToTop()
    if (detailId.value) {
        listSeq++
        listLoading.value = false
        void loadDetail(detailId.value)
        return
    }
    detailSeq++
    detailLoading.value = false
    playlist.value = null
    songs.value = []
    detailError.value = false
    void loadList()
}

onMounted(async () => {
    try {
        const config = await loadConfig()
        loggedIn.value = !!config.ncmCookie
        profile.value = config.ncmProfile
    } catch {
        // 读取配置失败时按未登录处理
    }
    syncView()
})

// 必须监听 id：详情之间切换、以及返回列表时复用同一组件不会重新挂载
watch(
    () => route.params.id,
    () => syncView(),
)

onBeforeUnmount(() => {
    // 离开页面后丢弃在途响应，避免迟到请求弹错或写状态
    listSeq++
    detailSeq++
})
</script>

<template>
    <div class="page relative" :data-page="isList ? 'playlists' : 'playlist-detail'">
        <!-- ── 歌单列表 ── -->
        <template v-if="isList">
            <PageHeader eyebrow="资料库" title="歌单" :description="listDescription">
                <template #actions>
                    <AppTooltip v-if="loggedIn" content="刷新歌单" side="bottom">
                        <AppIconButton
                            label="刷新歌单"
                            :disabled="listLoading"
                            @click="loadList(true)"
                        >
                            <RefreshCw :size="15" :class="listLoading && 'animate-spin'" />
                        </AppIconButton>
                    </AppTooltip>
                </template>
            </PageHeader>

            <section data-section="playlists" :aria-busy="listLoading">
                <div
                    v-if="listLoading && playlists.length === 0"
                    role="status"
                    aria-label="正在加载歌单"
                    class="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
                >
                    <div v-for="i in 10" :key="i">
                        <AppSkeleton rounded="lg" class="aspect-square w-full" />
                        <AppSkeleton rounded="xs" class="mt-2 h-3 w-3/4" />
                        <AppSkeleton rounded="xs" class="mt-1 h-2.5 w-1/3" />
                    </div>
                </div>

                <AppEmpty
                    v-else-if="!loggedIn"
                    title="尚未登录"
                    description="登录网易云账号后，这里会显示你的歌单。"
                >
                    <template #icon>
                        <LogIn :size="20" :stroke-width="1.5" />
                    </template>
                    <template #action>
                        <AppButton
                            variant="primary"
                            @click="router.push('/app/settings/plugins?account=netease')"
                        >
                            去登录
                        </AppButton>
                    </template>
                </AppEmpty>

                <AppEmpty
                    v-else-if="listError && playlists.length === 0"
                    title="歌单加载失败"
                    description="请检查网络连接后重试。"
                >
                    <template #icon>
                        <CircleAlert :size="20" :stroke-width="1.5" />
                    </template>
                    <template #action>
                        <AppButton variant="secondary" @click="loadList(true)">重试</AppButton>
                    </template>
                </AppEmpty>

                <AppEmpty
                    v-else-if="playlists.length === 0"
                    title="还没有歌单"
                    description="在网易云音乐中创建歌单后，它会出现在这里。"
                >
                    <template #icon>
                        <ListMusic :size="20" :stroke-width="1.5" />
                    </template>
                    <template #action>
                        <AppButton variant="secondary" @click="loadList(true)">刷新</AppButton>
                    </template>
                </AppEmpty>

                <div
                    v-else
                    class="stagger grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
                >
                    <RouterLink
                        v-for="p in playlists"
                        :key="p.id"
                        :to="`/app/playlists/${p.id}`"
                        class="group block min-w-0 rounded-lg"
                        :aria-label="`打开歌单：${p.name}`"
                    >
                        <AppCover
                            :src="playlistCover(p, 400)"
                            rounded="lg"
                            class="cover-shadow aspect-square w-full transition-opacity duration-200 group-hover:opacity-90"
                        />
                        <p
                            class="mt-2 truncate text-[13px] font-medium text-foreground transition-colors duration-200 group-hover:text-primary"
                        >
                            {{ p.name }}
                        </p>
                        <p class="mt-1 text-[11px] tabular-nums text-muted-foreground">
                            {{ p.trackCount ?? 0 }} 首
                        </p>
                    </RouterLink>
                </div>
            </section>
        </template>

        <!-- ── 歌单详情 ── -->
        <template v-else>
            <div class="mb-1">
                <AppButton
                    variant="plain"
                    size="sm"
                    class="-ml-1"
                    @click="router.push('/app/playlists')"
                >
                    <template #icon>
                        <ArrowLeft :size="14" />
                    </template>
                    全部歌单
                </AppButton>
            </div>

            <div
                v-if="detailLoading && !playlist"
                role="status"
                aria-label="正在加载歌单详情"
                class="mt-2"
            >
                <div class="flex flex-wrap items-end gap-6">
                    <AppSkeleton rounded="xl" class="h-40 w-40 shrink-0" />
                    <div class="min-w-0 flex-1 space-y-3 pb-1">
                        <AppSkeleton rounded="xs" class="h-2.5 w-10" />
                        <AppSkeleton rounded="sm" class="h-8 w-3/5" />
                        <AppSkeleton rounded="xs" class="h-3 w-2/5" />
                        <div class="flex gap-2 pt-1">
                            <AppSkeleton rounded="md" class="h-8 w-24" />
                            <AppSkeleton rounded="md" class="h-8 w-24" />
                            <AppSkeleton rounded="md" class="h-8 w-8" />
                        </div>
                    </div>
                </div>
                <div class="mt-8">
                    <div class="mb-3 flex items-baseline justify-between">
                        <AppSkeleton rounded="xs" class="h-5 w-16" />
                        <AppSkeleton rounded="xs" class="h-2.5 w-8" />
                    </div>
                    <div class="space-y-1">
                        <div v-for="i in 8" :key="i" class="flex h-12 items-center gap-3 px-2">
                            <AppSkeleton rounded="xs" class="h-2.5 w-4 shrink-0" />
                            <AppSkeleton rounded="sm" class="h-8 w-8 shrink-0" />
                            <div class="min-w-0 flex-1 space-y-1.5">
                                <AppSkeleton rounded="xs" class="h-3 w-1/3" />
                                <AppSkeleton rounded="xs" class="h-2.5 w-1/5" />
                            </div>
                            <AppSkeleton rounded="xs" class="h-2.5 w-8 shrink-0" />
                        </div>
                    </div>
                </div>
            </div>

            <AppEmpty
                v-else-if="detailError && !playlist"
                title="歌单加载失败"
                description="请检查网络连接，或稍后重试。"
                class="mt-6"
            >
                <template #icon>
                    <CircleAlert :size="20" :stroke-width="1.5" />
                </template>
                <template #action>
                    <AppButton variant="secondary" @click="loadDetail(detailId, true)">
                        重试
                    </AppButton>
                </template>
            </AppEmpty>

            <AppEmpty
                v-else-if="!playlist"
                title="未找到该歌单"
                description="它可能已被删除或设为私密。"
            >
                <template #icon>
                    <Disc3 :size="20" :stroke-width="1.5" />
                </template>
                <template #action>
                    <AppButton variant="secondary" @click="router.push('/app/playlists')">
                        返回歌单
                    </AppButton>
                </template>
            </AppEmpty>

            <template v-else>
                <div class="playlist-hero-shell relative mt-2">
                    <section data-section="playlist-hero" class="playlist-hero">
                        <div
                            class="playlist-hero__wash"
                            :style="{
                                backgroundImage: glowUrl ? `url('${glowUrl}')` : 'none',
                            }"
                            aria-hidden="true"
                        />
                        <div class="playlist-hero__disc" aria-hidden="true" />

                        <div class="playlist-hero__content">
                            <div class="playlist-hero__cover-wrap">
                                <AppCover
                                    :src="coverUrl"
                                    :alt="playlist.name"
                                    rounded="lg"
                                    :icon-size="36"
                                    class="playlist-hero__cover"
                                />
                            </div>

                            <div class="playlist-hero__info">
                                <p class="playlist-hero__kicker">
                                    <span class="text-subtle">歌单</span>
                                    <span class="playlist-hero__kicker-line" aria-hidden="true" />
                                </p>
                                <h1 class="playlist-hero__title t-display">
                                    {{ playlist.name }}
                                </h1>
                                <p class="playlist-hero__meta">
                                    <span class="truncate">{{ creatorName }}</span>
                                    <span class="playlist-hero__dot" aria-hidden="true">·</span>
                                    <span class="tabular-nums">
                                        {{ formatPlayCount(playlist.playCount) }} 次播放
                                    </span>
                                </p>
                                <div class="playlist-hero__actions">
                                    <AppButton
                                        variant="primary"
                                        :disabled="!songs.length"
                                        @click="playAll"
                                    >
                                        <template #icon>
                                            <Play :size="14" fill="currentColor" />
                                        </template>
                                        播放全部
                                    </AppButton>
                                    <AppButton
                                        variant="secondary"
                                        :disabled="!songs.length"
                                        @click="shuffleAll"
                                    >
                                        <template #icon>
                                            <Shuffle :size="14" />
                                        </template>
                                        随机播放
                                    </AppButton>
                                    <AppMenu
                                        :items="playlistMenuItems"
                                        align="left"
                                        :width="176"
                                        @select="onPlaylistMenu"
                                    >
                                        <template #trigger>
                                            <AppTooltip content="更多操作" side="bottom">
                                                <AppIconButton label="更多歌单操作" size="lg">
                                                    <MoreHorizontal :size="16" />
                                                </AppIconButton>
                                            </AppTooltip>
                                        </template>
                                    </AppMenu>
                                </div>
                            </div>

                            <dl class="playlist-hero__stats">
                                <div class="playlist-hero__stat">
                                    <dt>曲目</dt>
                                    <dd class="tabular-nums">
                                        {{ trackCount }}<span class="playlist-hero__unit">首</span>
                                    </dd>
                                </div>
                                <div class="playlist-hero__stat">
                                    <dt>总时长</dt>
                                    <dd class="playlist-hero__stat-text tabular-nums">
                                        {{ totalDuration }}
                                    </dd>
                                </div>
                            </dl>
                        </div>
                    </section>
                </div>

                <section data-section="tracks" class="section relative z-10 mt-8">
                    <SectionHeader title="曲目">
                        <template #trailing>
                            <span class="t-subhead tabular-nums text-subtle">
                                {{ songs.length }} 首
                            </span>
                        </template>
                    </SectionHeader>

                    <div v-if="songs.length" class="-mx-2" :class="{ stagger: songs.length <= 60 }">
                        <SongRow
                            v-for="(song, index) in songs"
                            :key="song.id"
                            :song="song"
                            :index="index"
                            :liked="likedIds.has(song.id)"
                            show-album
                            @play="onPlay"
                            @like="onLike"
                            @menu="onSongMenu"
                        />
                    </div>

                    <AppEmpty
                        v-else
                        title="这个歌单还没有歌曲"
                        description="换一张歌单，或稍后再来看看。"
                    >
                        <template #icon>
                            <Disc3 :size="20" :stroke-width="1.5" />
                        </template>
                    </AppEmpty>
                </section>
            </template>
        </template>
    </div>
</template>

<style scoped>
.cover-shadow {
    box-shadow: var(--shadow-1);
}

.playlist-hero-shell {
    container: playlist-hero / inline-size;
}

.playlist-hero {
    position: relative;
    overflow: hidden;
    padding: 24px;
    border: 1px solid var(--sep);
    border-radius: var(--radius-lg);
    background: var(--surface);
    box-shadow: var(--shadow-1);
}

.playlist-hero__wash {
    position: absolute;
    inset: -15%;
    background-position: center;
    background-size: cover;
    filter: blur(56px) saturate(1.25);
    opacity: 0.16;
    pointer-events: none;
    -webkit-mask-image: linear-gradient(to right, transparent 4%, black 58%, transparent 96%);
    mask-image: linear-gradient(to right, transparent 4%, black 58%, transparent 96%);
}

.playlist-hero__disc {
    position: absolute;
    top: 20px;
    left: 136px;
    width: 208px;
    height: 208px;
    border: 1px solid var(--sep-strong);
    border-radius: 50%;
    background: var(--surface-2);
    opacity: 0.62;
}

.playlist-hero__content {
    position: relative;
    z-index: 1;
    display: flex;
    align-items: flex-end;
    gap: 24px;
}

.playlist-hero__cover-wrap {
    position: relative;
    z-index: 1;
    flex: none;
    width: 168px;
    padding: 6px;
    border: 1px solid var(--sep);
    border-radius: var(--radius-xl);
    background: var(--surface);
    box-shadow: var(--shadow-2);
}

.playlist-hero__cover {
    width: 100%;
    aspect-ratio: 1;
}

.playlist-hero__info {
    min-width: 0;
    flex: 1;
    padding-bottom: 2px;
}

.playlist-hero__kicker {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.1em;
    line-height: 13px;
    text-transform: uppercase;
}

.playlist-hero__kicker-line {
    width: 20px;
    height: 1px;
    background: var(--sep-strong);
}

.playlist-hero__title {
    display: -webkit-box;
    margin-top: 8px;
    max-width: 38rem;
    overflow: hidden;
    overflow-wrap: anywhere;
    color: var(--fg);
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
}

.playlist-hero__meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
    margin-top: 6px;
    color: var(--fg-2);
    font-size: 12px;
    line-height: 17px;
}

.playlist-hero__dot {
    color: var(--fg-3);
}

.playlist-hero__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-top: 16px;
}

.playlist-hero__stats {
    display: flex;
    flex: none;
    flex-direction: column;
    justify-content: flex-end;
    gap: 12px;
    width: 120px;
    align-self: stretch;
    margin: 0 0 2px;
    padding-left: 20px;
    border-left: 1px solid var(--sep);
}

.playlist-hero__stat dt {
    color: var(--fg-3);
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.08em;
    line-height: 13px;
}

.playlist-hero__stat dd {
    margin: 3px 0 0;
    color: var(--fg);
    font-size: 20px;
    font-weight: 700;
    letter-spacing: -0.02em;
    line-height: 24px;
}

.playlist-hero__unit {
    margin-left: 2px;
    color: var(--fg-3);
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 0;
}

.playlist-hero__stat .playlist-hero__stat-text {
    max-width: 120px;
    color: var(--fg-2);
    font-size: 12px;
    font-weight: 500;
    letter-spacing: 0;
    line-height: 17px;
}

@container playlist-hero (max-width: 560px) {
    .playlist-hero {
        padding: 18px;
    }

    .playlist-hero__content {
        flex-wrap: wrap;
        align-items: flex-start;
        gap: 18px;
    }

    .playlist-hero__cover-wrap {
        width: 148px;
    }

    .playlist-hero__info {
        flex: 1 1 220px;
    }

    .playlist-hero__stats {
        width: 100%;
        flex-direction: row;
        justify-content: flex-start;
        gap: 28px;
        align-self: auto;
        margin: 0;
        padding: 14px 0 0;
        border-top: 1px solid var(--sep);
        border-left: 0;
    }
}

@container playlist-hero (max-width: 400px) {
    .playlist-hero__cover-wrap {
        width: 124px;
    }

    .playlist-hero__info {
        flex-basis: 100%;
        margin-top: -2px;
    }
}

@media (prefers-reduced-transparency: reduce) {
    .playlist-hero__wash {
        display: none;
    }
}
</style>
