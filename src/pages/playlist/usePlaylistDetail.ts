import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue"
import { useRoute, useRouter } from "vue-router"
import { ListPlus, RefreshCw, Trash2 } from "@lucide/vue"
import { toast } from "vue-sonner"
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

export function usePlaylistDetail() {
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
        if (count >= 100_000_000)
            return `${(count / 100_000_000).toFixed(1).replace(/\.0$/, "")} 亿`
        if (count >= 10_000) return `${(count / 10_000).toFixed(1).replace(/\.0$/, "")} 万`
        return count.toLocaleString("zh-CN")
    }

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
    const displayPlaylists = computed<PlaylistSimple[]>(() => [
        ...localItems.value,
        ...playlists.value,
    ])
    const isOwnPlaylist = computed(() => {
        if (isLocalDetail.value) return true
        const uid = profile.value?.userId
        const creatorId = playlist.value?.creator?.userId
        return Boolean(uid && creatorId && uid === creatorId)
    })
    const canDeletePlaylist = computed(
        () =>
            isOwnPlaylist.value &&
            !(isLocalDetail.value && detailId.value === LOCAL_LIKED_PLAYLIST_ID),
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

    return {
        router,
        isList,
        detailId,
        isLocalDetail,
        loggedIn,
        ncmAvailable,
        playlists,
        listLoading,
        listError,
        playlist,
        songs,
        detailLoading,
        detailError,
        showCreateSheet,
        createLocalPlaylistFlag,
        newPlaylistName,
        creatingPlaylist,
        showDeleteSheet,
        deletingPlaylist,
        coverUrl,
        glowUrl,
        creatorName,
        trackCount,
        totalDuration,
        displayPlaylists,
        isOwnPlaylist,
        isLiked,
        listDescription,
        playlistMenuItems,
        playlistCover,
        formatPlayCount,
        openCreateSheet,
        submitCreatePlaylist,
        confirmDeletePlaylist,
        loadList,
        loadDetail,
        playAll,
        shuffleAll,
        onPlay,
        onLike,
        onSongMenu,
        onPlaylistMenu,
        trackKey,
    }
}
