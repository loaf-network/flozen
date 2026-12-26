import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue"
import { useRoute, useRouter } from "vue-router"
import { LayoutGrid, List } from "@lucide/vue"
import { toast } from "vue-sonner"
import { type SearchSong } from "@/lib/api"
import {
    musicService,
    NETEASE_PROVIDER_ID,
    trackKey,
    trackToSearchSong,
    type MusicProvider,
} from "@/lib/providers"
import { loadConfig, saveConfig } from "@/lib/store"
import { errorText } from "@/lib/utils"
import { addToQueue, moveQueueItem, play, player } from "@/lib/player"
import { isSongLiked } from "@/lib/ncmActions"
import { isNeteaseSong, toggleTrackLike } from "@/lib/libraryActions"
import { loadLocalLibrary, localLiked } from "@/lib/localLibrary"
import { loadSearchHistory, recordSearchHistory, searchState } from "@/lib/searchState"

// 返回搜索页时接续上次浏览；已提交的关键词不随输入框里的草稿改变。
const pageCache = {
    keyword: "",
    total: 0,
    view: "grid" as "grid" | "list",
    provider: "",
}
let searchSeq = 0

// 分页节奏沿用旧版：首屏 35 首，续拉 14 首
const PAGE_SIZE = 35
const MORE_SIZE = 14
const SUGGEST_DEBOUNCE = 300

export function useSearchPage() {
    const router = useRouter()
    const route = useRoute()

    const rootEl = ref<HTMLElement>()
    const searchWrap = ref<HTMLElement>()
    const sentinel = ref<HTMLElement>()

    const loading = ref(false)
    const loadingMore = ref(false)
    const error = ref("")
    const moreError = ref(false)
    const totalCount = ref(pageCache.total)
    const view = ref<string>(pageCache.view)
    const availableProviders = ref<MusicProvider[]>([])
    const providersReady = ref(false)
    const selectedProvider = ref(pageCache.provider || "")
    const likedIds = ref<Set<number>>(new Set())
    const localLikedKeys = computed(() => new Set(localLiked.map((song) => trackKey(song))))
    const checkedIds = new Set<number>()

    const suggestOpen = ref(false)
    const suggestIndex = ref(-1)

    let debounceTimer: ReturnType<typeof setTimeout> | undefined
    let suggestSeq = 0
    let scroller: HTMLElement | null = null
    let observer: IntersectionObserver | null = null

    const results = computed(() => searchState.results)
    const hasQuery = computed(() => searchState.query.trim().length > 0)
    const isGrid = computed(() => view.value !== "list")
    const likedList = computed(() => [...likedIds.value])
    const suggestItems = computed(() => searchState.suggests)
    const showSuggest = computed(() => suggestOpen.value && hasQuery.value && !loading.value)
    const total = computed(() => Math.max(totalCount.value, searchState.results.length))
    const showWelcome = computed(
        () =>
            providersReady.value &&
            availableProviders.value.length > 0 &&
            !loading.value &&
            !error.value &&
            !searchState.searched &&
            searchState.results.length === 0,
    )
    const noProviders = computed(
        () => providersReady.value && availableProviders.value.length === 0,
    )
    const headerTitle = computed(() => {
        if (loading.value) return "正在搜索…"
        if (error.value) return "搜索失败"
        if (!searchState.searched) return "搜索结果"
        return `找到 ${total.value} 首`
    })
    const liveText = computed(() => {
        if (loading.value) return "正在搜索"
        if (error.value) return "搜索失败"
        if (!searchState.searched) return ""
        return `找到 ${total.value} 首`
    })
    const viewOptions = [
        { value: "grid", label: "网格", icon: LayoutGrid },
        { value: "list", label: "列表", icon: List },
    ]
    const currentProvider = computed(
        () =>
            availableProviders.value.find((provider) => provider.id === selectedProvider.value) ??
            null,
    )
    const showRankings = computed(() => selectedProvider.value === NETEASE_PROVIDER_ID)
    const providerLabel = computed(() => currentProvider.value?.name ?? "选择音源")
    const providerItems = computed(() =>
        availableProviders.value.map((provider) => ({ key: provider.id, label: provider.name })),
    )

    async function loadProviders() {
        try {
            availableProviders.value = await musicService.providers()
        } catch {
            availableProviders.value = []
        }
        providersReady.value = true
        let preferred = pageCache.provider
        if (!preferred) {
            try {
                preferred = (await loadConfig()).defaultProviderId
            } catch {
                preferred = ""
            }
        }
        if (availableProviders.value.some((provider) => provider.id === preferred)) {
            selectedProvider.value = preferred
        } else {
            selectedProvider.value = availableProviders.value[0]?.id ?? ""
        }
        pageCache.provider = selectedProvider.value
    }

    function onProviderSelect(key: string) {
        if (!availableProviders.value.some((provider) => provider.id === key)) return
        selectedProvider.value = key
        pageCache.provider = key
        void saveConfig("defaultProviderId", key).catch(() => {
            // 配置写入失败不应阻止本次切换；下次启动会回退到第一个可用音源。
        })
        searchState.suggests = []
        suggestOpen.value = false
        if (pageCache.keyword) void doSearch(pageCache.keyword)
    }

    function isLiked(song: SearchSong) {
        return isNeteaseSong(song)
            ? likedIds.value.has(song.id)
            : localLikedKeys.value.has(trackKey(song))
    }

    function applyLike(id: number, liked: boolean) {
        const next = new Set(likedIds.value)
        if (liked) next.add(id)
        else next.delete(id)
        likedIds.value = next
    }

    // 逐首水合喜欢状态：isSongLiked 内部会缓存整张 likelist，后续调用为 O(1)
    async function syncLikes(songs: SearchSong[]) {
        void loadLocalLibrary()
        const fresh = songs.filter((song) => isNeteaseSong(song) && !checkedIds.has(song.id))
        if (fresh.length === 0) return
        const flags = await Promise.all(
            fresh.map((song) => isSongLiked(song.id).catch(() => false)),
        )
        const next = new Set(likedIds.value)
        fresh.forEach((song, i) => {
            checkedIds.add(song.id)
            if (flags[i]) next.add(song.id)
            else next.delete(song.id)
        })
        likedIds.value = next
    }

    async function onLike(song: SearchSong) {
        if (!isNeteaseSong(song)) {
            try {
                const nowLiked = await toggleTrackLike(song)
                toast.success(nowLiked ? "已添加到喜欢的音乐" : "已取消喜欢")
            } catch {
                toast.error("操作失败，请稍后重试。")
            }
            return
        }
        const wasLiked = likedIds.value.has(song.id)
        checkedIds.add(song.id)
        applyLike(song.id, !wasLiked)
        try {
            const nowLiked = await toggleTrackLike(song)
            applyLike(song.id, nowLiked)
            toast.success(nowLiked ? "已添加到喜欢的音乐" : "已取消喜欢")
        } catch (e) {
            applyLike(song.id, wasLiked)
            const reason = errorText(e, "")
            toast.error(
                reason === "not-logged-in" ? "请先登录网易云账号。" : "操作失败，请稍后重试。",
            )
        }
    }

    function onPlay(song: SearchSong) {
        play(song).catch(() => {})
        router.push("/player")
    }

    function onMenu(key: string, song: SearchSong) {
        if (key === "play") {
            onPlay(song)
            return
        }
        if (key === "like") {
            void onLike(song)
            return
        }
        addToQueue(song)
        if (key === "next") {
            // 队列没有「插播」接口：先入队，再把这首歌移到当前曲目之后
            const from = player.queue.findIndex((item) => trackKey(item) === trackKey(song))
            const to = player.queueIndex + 1
            if (from >= 0 && from !== to) moveQueueItem(from, to)
            toast.success("已设为下一首播放")
            return
        }
        toast.success("已加入播放队列")
    }

    async function fetchSuggest(keyword: string) {
        const provider = currentProvider.value
        if (!provider || typeof provider.suggest !== "function") {
            searchState.suggests = []
            return
        }
        const seq = ++suggestSeq
        try {
            const tracks = await provider.suggest(keyword)
            if (seq !== suggestSeq || searchState.query.trim() !== keyword) return
            searchState.suggests = tracks.slice(0, 6).map(trackToSearchSong)
        } catch {
            if (seq === suggestSeq) searchState.suggests = []
        }
    }

    async function doSearch(keyword: string) {
        const q = keyword.trim()
        if (!q) return
        if (!selectedProvider.value) await loadProviders()
        if (!selectedProvider.value) {
            toast.error("暂无可用音乐插件，请先在设置中启用音源。")
            return
        }
        const seq = ++searchSeq
        ++suggestSeq
        clearTimeout(debounceTimer)
        recordSearchHistory(q)
        pageCache.keyword = q
        searchState.query = q
        searchState.searched = true
        searchState.results = []
        searchState.offset = 0
        searchState.hasMore = true
        searchState.suggests = []
        searchState.scrollTop = 0
        suggestOpen.value = false
        suggestIndex.value = -1
        checkedIds.clear()
        likedIds.value = new Set()
        totalCount.value = 0
        pageCache.total = 0
        error.value = ""
        moreError.value = false
        loadingMore.value = false
        loading.value = true
        scroller?.scrollTo({ top: 0 })
        try {
            const res = await musicService.search(selectedProvider.value, q, {
                limit: PAGE_SIZE,
                offset: 0,
            })
            if (seq !== searchSeq) return
            const songs = res.tracks.map(trackToSearchSong)
            searchState.results = songs
            searchState.offset = songs.length
            searchState.hasMore = songs.length >= PAGE_SIZE
            totalCount.value = res.total ?? songs.length
            pageCache.total = totalCount.value
            void syncLikes(songs)
        } catch {
            if (seq !== searchSeq) return
            searchState.results = []
            searchState.hasMore = false
            error.value = "无法获取搜索结果，请检查网络连接后重试。"
            toast.error("搜索失败，请稍后重试。")
        } finally {
            if (seq === searchSeq) {
                loading.value = false
                void fillIfNeeded()
            }
        }
    }

    async function loadMore() {
        if (loading.value || loadingMore.value) return
        if (!searchState.searched || !searchState.hasMore) return
        const q = pageCache.keyword
        if (!q) return
        const seq = searchSeq
        loadingMore.value = true
        moreError.value = false
        try {
            const res = await musicService.search(selectedProvider.value, q, {
                limit: MORE_SIZE,
                offset: searchState.offset,
            })
            if (seq !== searchSeq) return
            const more = res.tracks.map(trackToSearchSong)
            searchState.offset += more.length
            searchState.results = [...searchState.results, ...more]
            searchState.hasMore = more.length >= MORE_SIZE
            void syncLikes(more)
        } catch {
            if (seq === searchSeq) {
                moreError.value = true
                toast.error("加载更多失败，请稍后重试。")
            }
        } finally {
            if (seq === searchSeq) {
                loadingMore.value = false
                void fillIfNeeded()
            }
        }
    }

    // 结果不足一屏时（少量命中）继续补拉，避免页面上半屏留白且无法触发滚动加载
    async function fillIfNeeded() {
        await nextTick()
        if (loading.value || loadingMore.value || moreError.value) return
        if (!searchState.hasMore || !sentinel.value) return
        const viewport = scroller?.clientHeight ?? window.innerHeight
        if (sentinel.value.getBoundingClientRect().top < viewport - 24) void loadMore()
    }

    function submit() {
        const q = searchState.query.trim()
        if (!q) return
        void doSearch(q)
    }

    function searchRankedKeyword(keyword: string) {
        void doSearch(keyword)
        void nextTick(focusInput)
    }

    function playRankedSong(song: SearchSong) {
        void play(song).catch(() => {})
    }

    function pickSuggestion(index: number) {
        const song = index > 0 ? suggestItems.value[index - 1] : undefined
        const keyword = (song?.name ?? searchState.query).trim()
        if (!keyword) return
        void doSearch(keyword)
    }

    function retry() {
        void doSearch(pageCache.keyword)
    }

    function onKeydown(e: KeyboardEvent) {
        if (e.isComposing || !(e.target instanceof HTMLInputElement)) return
        if (e.key === "Escape") {
            suggestOpen.value = false
            suggestIndex.value = -1
            return
        }
        if (!showSuggest.value) {
            if (e.key === "Enter") submit()
            return
        }
        const count = suggestItems.value.length + 1
        if (e.key === "ArrowDown") {
            e.preventDefault()
            suggestIndex.value = (suggestIndex.value + 1) % count
            return
        }
        if (e.key === "ArrowUp") {
            e.preventDefault()
            suggestIndex.value = suggestIndex.value <= 0 ? count - 1 : suggestIndex.value - 1
            return
        }
        if (e.key === "Enter") {
            e.preventDefault()
            pickSuggestion(suggestIndex.value)
        }
    }

    function onFocusIn() {
        if (hasQuery.value && suggestItems.value.length > 0) suggestOpen.value = true
    }

    function focusInput() {
        searchWrap.value?.querySelector<HTMLInputElement>("input")?.focus()
    }

    // 页面内 / 聚焦搜索框，不拦截 ⌘K 等全局快捷键
    function onGlobalKey(e: KeyboardEvent) {
        if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
        const target = e.target as HTMLElement | null
        const typing =
            target?.tagName === "INPUT" ||
            target?.tagName === "TEXTAREA" ||
            target?.isContentEditable === true
        if (typing) return
        e.preventDefault()
        focusInput()
    }

    function onScrollTrack() {
        if (scroller) searchState.scrollTop = scroller.scrollTop
    }

    // 点到面板外就收起建议（用 mousedown 而不是 blur，避免点击建议项时面板先关掉）
    function onDocumentPointer(e: MouseEvent) {
        if (!suggestOpen.value) return
        const target = e.target as Node | null
        if (target && searchWrap.value?.contains(target)) return
        suggestOpen.value = false
        suggestIndex.value = -1
    }

    watch(
        () => searchState.query,
        (value) => {
            clearTimeout(debounceTimer)
            ++suggestSeq
            const q = value.trim()
            if (!q) {
                searchState.suggests = []
                suggestOpen.value = false
                suggestIndex.value = -1
                // 清空查询回到榜单，已取消的请求不得重新填入结果。
                if (searchState.searched) {
                    ++searchSeq
                    pageCache.keyword = ""
                    pageCache.total = 0
                    totalCount.value = 0
                    searchState.searched = false
                    searchState.results = []
                    searchState.offset = 0
                    searchState.hasMore = false
                    searchState.scrollTop = 0
                    loading.value = false
                    loadingMore.value = false
                    error.value = ""
                    moreError.value = false
                    scroller?.scrollTo({ top: 0 })
                }
                const focused = document.activeElement
                if (focused instanceof HTMLButtonElement && searchWrap.value?.contains(focused)) {
                    void nextTick(focusInput)
                }
                return
            }
            if (q === pageCache.keyword) {
                suggestOpen.value = false
                return
            }
            suggestOpen.value = true
            suggestIndex.value = -1
            debounceTimer = setTimeout(() => void fetchSuggest(q), SUGGEST_DEBOUNCE)
        },
    )

    watch(view, (value) => {
        pageCache.view = value === "list" ? "list" : "grid"
    })

    watch(sentinel, (el, old) => {
        if (old) observer?.unobserve(old)
        if (el) observer?.observe(el)
    })

    function routeKeyword(raw: unknown): string {
        const q = typeof raw === "string" ? raw.trim() : ""
        return q !== pageCache.keyword || q !== searchState.query.trim() || !searchState.searched
            ? q
            : ""
    }

    // 同一页面内通过路由再次带 ?q= 进入时也要响应路由关键词。
    watch(
        () => route.query.q,
        (raw) => {
            const q = routeKeyword(raw)
            if (q) void doSearch(q)
        },
    )

    onMounted(() => {
        void loadProviders()
        void loadSearchHistory()
        void loadLocalLibrary()
        scroller = (rootEl.value?.closest(".app-main") as HTMLElement | null) ?? null
        scroller?.addEventListener("scroll", onScrollTrack, { passive: true })
        window.addEventListener("keydown", onGlobalKey)
        document.addEventListener("mousedown", onDocumentPointer)

        observer = new IntersectionObserver(
            (entries) => {
                if (entries.some((entry) => entry.isIntersecting)) void loadMore()
            },
            { root: scroller, rootMargin: "0px 0px 240px 0px", threshold: 0 },
        )
        if (sentinel.value) observer.observe(sentinel.value)

        const q = routeKeyword(route.query.q)
        if (q) {
            void doSearch(q)
        } else if (!searchState.searched) {
            void nextTick(focusInput)
        } else {
            // 返回搜索页：接续上次的结果与浏览位置
            void syncLikes(searchState.results)
            if (searchState.scrollTop > 0 && scroller) {
                // 等 AppLayout 的「切页回顶」先执行，再恢复上次位置
                void nextTick(() => {
                    requestAnimationFrame(() => scroller?.scrollTo({ top: searchState.scrollTop }))
                })
            }
        }
    })

    onBeforeUnmount(() => {
        clearTimeout(debounceTimer)
        ++suggestSeq
        window.removeEventListener("keydown", onGlobalKey)
        document.removeEventListener("mousedown", onDocumentPointer)
        scroller?.removeEventListener("scroll", onScrollTrack)
        observer?.disconnect()
        observer = null
        scroller = null
    })

    return {
        router,
        rootEl,
        searchWrap,
        sentinel,
        loading,
        loadingMore,
        error,
        moreError,
        view,
        viewOptions,
        providersReady,
        suggestIndex,
        localLikedKeys,
        likedList,
        results,
        hasQuery,
        isGrid,
        suggestItems,
        showSuggest,
        showWelcome,
        noProviders,
        headerTitle,
        liveText,
        showRankings,
        providerLabel,
        providerItems,
        onProviderSelect,
        isLiked,
        onLike,
        onPlay,
        onMenu,
        loadMore,
        searchRankedKeyword,
        playRankedSong,
        pickSuggestion,
        retry,
        onKeydown,
        onFocusIn,
    }
}
