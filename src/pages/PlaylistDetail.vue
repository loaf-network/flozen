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
    Plus,
    RefreshCw,
    Shuffle,
    Trash2,
} from "@lucide/vue"
import { toast } from "vue-sonner"
import PageHeader from "@/components/kit/PageHeader.vue"
import SectionHeader from "@/components/kit/SectionHeader.vue"
import AppButton from "@/components/kit/AppButton.vue"
import AppIconButton from "@/components/kit/AppIconButton.vue"
import AppInput from "@/components/kit/AppInput.vue"
import AppSheet from "@/components/kit/AppSheet.vue"
import AppTooltip from "@/components/kit/AppTooltip.vue"
import AppEmpty from "@/components/kit/AppEmpty.vue"
import AppSkeleton from "@/components/kit/AppSkeleton.vue"
import AppCover from "@/components/kit/AppCover.vue"
import AppMenu from "@/components/kit/AppMenu.vue"
import SongRow from "@/components/song/SongRow.vue"
import {
    ncmPlaylistDetail,
    ncmPlaylistTracks,
    ncmUserPlaylist,
    type PlaylistSimple,
    type SearchSong,
    type UserProfile,
} from "@/lib/api"
import { loadConfig } from "@/lib/store"
import { coverUrl as buildCoverUrl } from "@/lib/covers"
import { musicService, NETEASE_PROVIDER_ID, trackKey } from "@/lib/providers"
import { getCachedDetail, getCachedList, setCachedDetail, setCachedList } from "@/lib/playlistCache"
import { addToQueue, player, setQueue } from "@/lib/player"
import { shuffleArray } from "@/lib/utils"
import {
    createPlaylist,
    deletePlaylist,
    getLikedIds,
    removeSongFromPlaylist,
} from "@/lib/ncmActions"
import { isNeteaseSong, toggleTrackLike } from "@/lib/libraryActions"
import {
    LOCAL_LIKED_PLAYLIST_ID,
    createLocalPlaylist,
    deleteLocalPlaylist,
    getLocalPlaylist,
    getLocalPlaylistTracks,
    loadLocalLibrary,
    localLiked,
    localPlaylists,
    removeSongFromLocalPlaylist,
    toLikedPlaylistSimple,
    toLocalPlaylistSimple,
    toggleLocalLike,
} from "@/lib/localLibrary"

const route = useRoute()
const router = useRouter()

// 同一个组件承担两个路由：/app/playlists（列表）与 /app/playlists/:id（详情）
const isList = computed(() => !route.params.id)
const detailId = computed(() => Number(route.params.id))
const isLocalDetail = computed(() => Number.isFinite(detailId.value) && detailId.value < 0)

const loggedIn = ref(false)
const profile = ref<UserProfile | null>(null)
const ncmAvailable = ref(true)

const playlists = ref<PlaylistSimple[]>([])
const listLoading = ref(isList.value)
const listError = ref(false)

const playlist = ref<PlaylistSimple | null>(null)
const songs = ref<SearchSong[]>([])
const detailLoading = ref(!isList.value)
const detailError = ref(false)
const likedIds = ref<Set<number>>(new Set())
const likeBusy = ref<string | null>(null)
const showCreateSheet = ref(false)
const createLocalPlaylistFlag = ref(false)
const newPlaylistName = ref("")
const creatingPlaylist = ref(false)
const showDeleteSheet = ref(false)
const deletingPlaylist = ref(false)
const removingId = ref<number | null>(null)

// 请求序号：快速切换歌单时丢弃过期响应
let detailSeq = 0
let listSeq = 0

const coverUrl = computed(() => playlistCover(playlist.value, 400))
const glowUrl = computed(() => playlistCover(playlist.value, 120))
const creatorName = computed(
    () =>
        playlist.value?.creator?.nickname ??
        (playlist.value?.providerId === "local" ? "本地歌单" : "网易云音乐"),
)
const trackCount = computed(() => Math.max(songs.value.length, playlist.value?.trackCount ?? 0))
const totalDuration = computed(() =>
    formatTotalDuration(songs.value.reduce((total, song) => total + (song.dt || 0), 0)),
)
const localLikedKeys = computed(() => new Set(localLiked.map((song) => trackKey(song))))
const localItems = computed<PlaylistSimple[]>(() => {
    const items = localPlaylists.map(toLocalPlaylistSimple)
    if (localLiked.length) items.unshift(toLikedPlaylistSimple())
    return items
})
const displayPlaylists = computed<PlaylistSimple[]>(() => [...localItems.value, ...playlists.value])
const isOwnPlaylist = computed(() => {
    if (isLocalDetail.value) return true
    const uid = profile.value?.userId
    const creatorId = playlist.value?.creator?.userId
    return Boolean(uid && creatorId && uid === creatorId)
})
const canDeletePlaylist = computed(
    () =>
        isOwnPlaylist.value && !(isLocalDetail.value && detailId.value === LOCAL_LIKED_PLAYLIST_ID),
)
const isLiked = (song: SearchSong) =>
    isNeteaseSong(song) ? likedIds.value.has(song.id) : localLikedKeys.value.has(trackKey(song))

const listDescription = computed(() => {
    const localCount = localItems.value.length
    if (!loggedIn.value) {
        return localCount ? `本地歌单 · 共 ${localCount} 个` : "登录后同步你的网易云歌单"
    }
    const nickname = profile.value?.nickname
    if (!nickname) return "你的歌单"
    const count = displayPlaylists.value.length
    return count ? `${nickname} 的歌单 · 共 ${count} 个` : `${nickname} 的歌单`
})

const playlistMenuItems = computed(() => [
    { key: "queue", label: "全部加入播放队列", icon: ListPlus, disabled: !songs.value.length },
    {
        key: "refresh",
        label: "刷新歌单",
        icon: RefreshCw,
        disabled: detailLoading.value && !isLocalDetail.value,
    },
    ...(canDeletePlaylist.value
        ? [
              {
                  key: "delete",
                  label: "删除歌单",
                  icon: Trash2,
                  danger: true,
                  disabled: detailLoading.value || deletingPlaylist.value,
              },
          ]
        : []),
])

function playlistCover(p: PlaylistSimple | null, size: number) {
    const providerId = p?.providerId === "local" ? NETEASE_PROVIDER_ID : p?.providerId
    return buildCoverUrl(p?.coverImgUrl, size, providerId, true) || null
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
    if (isLocalDetail.value || loggedIn.value) return true
    toast.error("请先登录网易云账号。")
    return false
}

function openCreateSheet(local = false) {
    if (local) {
        createLocalPlaylistFlag.value = true
    } else {
        if (!ensureLogin()) return
        createLocalPlaylistFlag.value = false
    }
    newPlaylistName.value = ""
    showCreateSheet.value = true
}

async function submitCreatePlaylist() {
    const name = newPlaylistName.value.trim()
    if (!name || creatingPlaylist.value) return
    if (createLocalPlaylistFlag.value) {
        createLocalPlaylist(name)
        showCreateSheet.value = false
        newPlaylistName.value = ""
        toast.success(`已创建本地歌单「${name}」。`)
        await loadList()
        return
    }
    if (!ensureLogin()) return
    creatingPlaylist.value = true
    try {
        await createPlaylist(name)
        showCreateSheet.value = false
        newPlaylistName.value = ""
        toast.success(`已创建歌单「${name}」。`)
        await loadList(true)
    } catch (e) {
        const msg = e instanceof Error ? e.message : ""
        if (msg === "not-logged-in") toast.error("请先登录网易云账号。")
        else if (msg && msg !== "create-failed") toast.error(`创建失败：${msg}。`)
        else toast.error("创建失败，请稍后重试。")
    } finally {
        creatingPlaylist.value = false
    }
}

async function confirmDeletePlaylist() {
    if (!playlist.value || deletingPlaylist.value) return
    const target = playlist.value
    deletingPlaylist.value = true
    try {
        if (isLocalDetail.value) {
            deleteLocalPlaylist(target.id)
            showDeleteSheet.value = false
            toast.success(`已删除歌单「${target.name}」。`)
            await router.push("/app/playlists")
            return
        }
        await deletePlaylist(target.id)
        showDeleteSheet.value = false
        toast.success(`已删除歌单「${target.name}」。`)
        await router.push("/app/playlists")
    } catch (e) {
        const msg = e instanceof Error ? e.message : ""
        if (msg === "not-logged-in") toast.error("请先登录网易云账号。")
        else if (msg && msg !== "delete-failed") toast.error(`删除失败：${msg}。`)
        else toast.error("删除失败，请稍后重试。")
    } finally {
        deletingPlaylist.value = false
    }
}

async function removeSongFromCurrentPlaylist(song: SearchSong) {
    if (!playlist.value || !isOwnPlaylist.value || !ensureLogin()) return
    if (removingId.value !== null) return
    const pid = playlist.value.id
    removingId.value = song.id
    try {
        if (isLocalDetail.value) {
            if (pid === LOCAL_LIKED_PLAYLIST_ID) toggleLocalLike(song)
            else removeSongFromLocalPlaylist(pid, song)
        } else {
            await removeSongFromPlaylist(pid, song.id)
        }
        const index = songs.value.findIndex((item) => trackKey(item) === trackKey(song))
        if (index !== -1) songs.value.splice(index, 1)
        if (playlist.value) {
            const previous = playlist.value.trackCount
            const nextCount = typeof previous === "number" ? previous - 1 : songs.value.length
            playlist.value = {
                ...playlist.value,
                trackCount: Math.max(0, nextCount),
                coverImgUrl:
                    (index === 0 ? songs.value[0]?.al?.picUrl : playlist.value.coverImgUrl) ??
                    playlist.value.coverImgUrl,
            }
        }
        toast.success("已从歌单中移除。")
    } catch (e) {
        const msg = e instanceof Error ? e.message : ""
        if (msg === "not-logged-in") toast.error("请先登录网易云账号。")
        else if (msg && msg !== "del-failed") toast.error(`移除失败：${msg}。`)
        else toast.error("移除失败，请稍后重试。")
    } finally {
        removingId.value = null
    }
}

async function loadList(force = false) {
    const seq = ++listSeq
    await loadLocalLibrary()
    if (!ncmAvailable.value) {
        if (seq !== listSeq) return
        listLoading.value = false
        listError.value = false
        playlists.value = []
        return
    }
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
    if (Number.isFinite(id) && id < 0) {
        await loadLocalLibrary()
        if (seq !== detailSeq) return
        detailLoading.value = false
        playlist.value =
            id === LOCAL_LIKED_PLAYLIST_ID
                ? toLikedPlaylistSimple()
                : toLocalPlaylistSimple(
                      getLocalPlaylist(id) ?? {
                          id,
                          name: "",
                          createdAt: 0,
                          updatedAt: 0,
                          tracks: [],
                      },
                  )
        if (id !== LOCAL_LIKED_PLAYLIST_ID && !getLocalPlaylist(id)) {
            playlist.value = null
            songs.value = []
            return
        }
        songs.value = getLocalPlaylistTracks(id)
        void loadLiked()
        return
    }
    if (!Number.isFinite(id) || id <= 0 || !ncmAvailable.value) {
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
    if (!ncmAvailable.value) {
        likedIds.value = new Set()
        return
    }
    try {
        likedIds.value = await getLikedIds()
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
    const index = songs.value.findIndex((item) => trackKey(item) === trackKey(song))
    // setQueue(songs, index) 会把整张歌单设为队列并从该曲开始播放
    setQueue(songs.value, index === -1 ? 0 : index)
    router.push("/player")
}

async function onLike(song: SearchSong) {
    if (!ensureLogin()) return
    const key = trackKey(song)
    if (likeBusy.value === key) return
    likeBusy.value = key
    try {
        const wasLiked = isLiked(song)
        const liked = await toggleTrackLike(song)
        if (isNeteaseSong(song)) {
            const next = new Set(likedIds.value)
            if (liked) next.add(song.id)
            else next.delete(song.id)
            likedIds.value = next
        }
        if (
            !liked &&
            isLocalDetail.value &&
            detailId.value === LOCAL_LIKED_PLAYLIST_ID &&
            wasLiked
        ) {
            const index = songs.value.findIndex((item) => trackKey(item) === key)
            if (index !== -1) songs.value.splice(index, 1)
            if (playlist.value) {
                playlist.value = {
                    ...playlist.value,
                    trackCount: Math.max(0, songs.value.length),
                }
            }
        }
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
    if (key === "remove") {
        void removeSongFromCurrentPlaylist(song)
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
        if (player.queue.some((item) => trackKey(item) === trackKey(song))) {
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
    if (key === "delete") {
        if (!ensureLogin() || !playlist.value || !canDeletePlaylist.value) return
        showDeleteSheet.value = true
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
    if (route.params.id) {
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
        const providers = await musicService.providers()
        ncmAvailable.value = providers.some((provider) => provider.id === NETEASE_PROVIDER_ID)
    } catch {
        ncmAvailable.value = false
    }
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
                    <AppButton variant="secondary" size="sm" @click="openCreateSheet(true)">
                        <template #icon>
                            <Plus :size="14" />
                        </template>
                        新建本地歌单
                    </AppButton>
                    <AppButton
                        v-if="loggedIn && ncmAvailable"
                        variant="primary"
                        size="sm"
                        @click="openCreateSheet()"
                    >
                        <template #icon>
                            <Plus :size="14" />
                        </template>
                        新建歌单
                    </AppButton>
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
                    v-if="listLoading && displayPlaylists.length === 0"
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

                <div
                    v-else-if="displayPlaylists.length"
                    class="stagger grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
                >
                    <RouterLink
                        v-for="p in displayPlaylists"
                        :key="`${p.providerId ?? 'netease'}-${p.id}`"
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

                <AppEmpty
                    v-else-if="!ncmAvailable"
                    title="需要网易云音乐插件"
                    description="歌单功能由插件提供，请先安装并启用网易云音乐插件。"
                >
                    <template #icon>
                        <ListMusic :size="20" :stroke-width="1.5" />
                    </template>
                    <template #action>
                        <AppButton variant="primary" @click="router.push('/app/settings/plugins')">
                            打开插件设置
                        </AppButton>
                    </template>
                </AppEmpty>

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
                    v-else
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
                v-else-if="!ncmAvailable && !isLocalDetail"
                title="需要网易云音乐插件"
                description="歌单功能由插件提供，请先安装并启用网易云音乐插件。"
                class="mt-6"
            >
                <template #icon>
                    <ListMusic :size="20" :stroke-width="1.5" />
                </template>
                <template #action>
                    <AppButton variant="primary" @click="router.push('/app/settings/plugins')">
                        打开插件设置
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
                            class="playlist-hero__backdrop"
                            :style="{
                                backgroundImage: glowUrl ? `url('${glowUrl}')` : 'none',
                            }"
                            aria-hidden="true"
                        />
                        <div class="playlist-hero__glass glass">
                            <AppCover
                                :src="coverUrl"
                                :alt="playlist.name"
                                rounded="xl"
                                :icon-size="36"
                                class="playlist-hero__cover"
                            />

                            <div class="playlist-hero__info">
                                <h1 class="playlist-hero__title t-display">
                                    {{ playlist.name }}
                                </h1>
                                <p class="playlist-hero__meta">
                                    <span class="truncate">{{ creatorName }}</span>
                                    <span class="playlist-hero__dot" aria-hidden="true">·</span>
                                    <span class="tabular-nums">
                                        {{ formatPlayCount(playlist.playCount) }} 次播放
                                    </span>
                                    <span class="playlist-hero__dot" aria-hidden="true">·</span>
                                    <span class="tabular-nums">{{ trackCount }} 首</span>
                                    <span class="playlist-hero__dot" aria-hidden="true">·</span>
                                    <span class="tabular-nums">{{ totalDuration }}</span>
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
                            :key="trackKey(song)"
                            :song="song"
                            :index="index"
                            :liked="isLiked(song)"
                            :removable="isOwnPlaylist"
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

        <AppSheet
            v-model="showCreateSheet"
            title="新建歌单"
            :description="
                createLocalPlaylistFlag
                    ? '创建后会立即出现在你的本地歌单列表。'
                    : '创建后会立即出现在你的歌单列表。'
            "
            side="center"
            :width="360"
        >
            <AppInput
                v-model="newPlaylistName"
                placeholder="歌单名称"
                aria-label="歌单名称"
                clearable
                @keyup.enter="submitCreatePlaylist"
            />
            <template #footer>
                <AppButton variant="secondary" size="sm" @click="showCreateSheet = false">
                    取消
                </AppButton>
                <AppButton
                    variant="primary"
                    size="sm"
                    :loading="creatingPlaylist"
                    :disabled="!newPlaylistName.trim()"
                    @click="submitCreatePlaylist"
                >
                    {{ createLocalPlaylistFlag ? "创建本地歌单" : "创建" }}
                </AppButton>
            </template>
        </AppSheet>

        <AppSheet
            v-model="showDeleteSheet"
            title="删除歌单"
            :description="playlist ? `确定删除歌单「${playlist.name}」吗？此操作不可撤销。` : ''"
            side="center"
            :width="360"
        >
            <p class="t-callout text-muted-foreground">
                歌单中的歌曲不会从音乐平台删除，但歌单本身会被永久移除。
            </p>
            <template #footer>
                <AppButton variant="secondary" size="sm" @click="showDeleteSheet = false">
                    取消
                </AppButton>
                <AppButton
                    variant="danger"
                    size="sm"
                    :loading="deletingPlaylist"
                    @click="confirmDeletePlaylist"
                >
                    删除
                </AppButton>
            </template>
        </AppSheet>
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
    border-radius: var(--radius-xl);
    background: var(--surface-2);
    isolation: isolate;
}

.playlist-hero__backdrop {
    position: absolute;
    inset: -35%;
    background-position: center;
    background-size: cover;
    filter: blur(64px) saturate(1.4);
    opacity: 0.55;
    pointer-events: none;
    transform: translateZ(0);
}

.playlist-hero__glass {
    position: relative;
    display: flex;
    align-items: center;
    gap: 24px;
    padding: 24px;
    border: 1px solid var(--sep);
    border-radius: inherit;
    box-shadow: var(--shadow-1);
}

.playlist-hero__cover {
    flex: none;
    width: 160px;
    aspect-ratio: 1;
    box-shadow: var(--shadow-2);
}

.playlist-hero__info {
    display: flex;
    flex-direction: column;
    align-self: stretch;
    min-width: 0;
    flex: 1;
}

.playlist-hero__title {
    display: -webkit-box;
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
    margin-top: 8px;
    margin-bottom: auto;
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

@container playlist-hero (max-width: 560px) {
    .playlist-hero__glass {
        padding: 18px;
        flex-wrap: wrap;
        align-items: flex-start;
        gap: 18px;
    }

    .playlist-hero__cover {
        width: 128px;
    }

    .playlist-hero__info {
        flex: 1 1 220px;
    }
}

@container playlist-hero (max-width: 400px) {
    .playlist-hero__cover {
        width: 104px;
    }

    .playlist-hero__info {
        flex-basis: 100%;
    }
}

@media (prefers-reduced-transparency: reduce) {
    .playlist-hero__backdrop {
        display: none;
    }
}
</style>
