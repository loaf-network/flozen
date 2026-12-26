<script lang="ts">
// 返回搜索页时接续上次浏览；已提交的关键词不随输入框里的草稿改变。
const pageCache = {
    keyword: "",
    total: 0,
    view: "grid" as "grid" | "list",
    provider: "",
}
let searchSeq = 0
</script>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue"
import { useRoute, useRouter } from "vue-router"
import { CloudOff, History, LayoutGrid, List, RotateCw, Search, SearchX, X } from "@lucide/vue"
import { toast } from "vue-sonner"
import { type SearchSong } from "@/lib/api"
import {
    musicService,
    NETEASE_PROVIDER_ID,
    trackKey,
    trackToSearchSong,
    type MusicProvider,
} from "@/lib/providers"
import { trackCover } from "@/lib/covers"
import { loadConfig, saveConfig } from "@/lib/store"
import { addToQueue, moveQueueItem, play, player } from "@/lib/player"
import { isSongLiked } from "@/lib/ncmActions"
import { isNeteaseSong, toggleTrackLike } from "@/lib/libraryActions"
import { loadLocalLibrary, localLiked } from "@/lib/localLibrary"
import {
    clearSearchHistory,
    loadSearchHistory,
    recordSearchHistory,
    removeSearchHistory,
    searchHistory,
    searchState,
} from "@/lib/searchState"
import AppButton from "@/components/kit/AppButton.vue"
import AppCard from "@/components/kit/AppCard.vue"
import AppCover from "@/components/kit/AppCover.vue"
import AppEmpty from "@/components/kit/AppEmpty.vue"
import AppInput from "@/components/kit/AppInput.vue"
import AppSegmented from "@/components/kit/AppSegmented.vue"
import AppSkeleton from "@/components/kit/AppSkeleton.vue"
import AppSpinner from "@/components/kit/AppSpinner.vue"
import AppMenu from "@/components/kit/AppMenu.vue"
import SectionHeader from "@/components/kit/SectionHeader.vue"
import SearchRankings from "@/components/search/SearchRankings.vue"
import SongGrid from "@/components/search/SongGrid.vue"
import SongRow from "@/components/song/SongRow.vue"

const router = useRouter()
const route = useRoute()

// 分页节奏沿用旧版：首屏 35 首，续拉 14 首
const PAGE_SIZE = 35
const MORE_SIZE = 14
const SUGGEST_DEBOUNCE = 300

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
const noProviders = computed(() => providersReady.value && availableProviders.value.length === 0)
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
        availableProviders.value.find((provider) => provider.id === selectedProvider.value) ?? null,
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
    const flags = await Promise.all(fresh.map((song) => isSongLiked(song.id).catch(() => false)))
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
        const reason = e instanceof Error ? e.message : ""
        toast.error(reason === "not-logged-in" ? "请先登录网易云账号。" : "操作失败，请稍后重试。")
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
</script>

<template>
    <div ref="rootEl" data-page="search" class="page">
        <div class="search-toolbar hairline-b" data-part="search-toolbar">
            <div class="search-inner flex items-center gap-2">
                <div ref="searchWrap" class="search-box">
                    <AppInput
                        v-model="searchState.query"
                        size="md"
                        clearable
                        :autofocus="!searchState.searched"
                        placeholder="搜索歌曲、歌手、专辑"
                        aria-label="搜索歌曲、歌手、专辑"
                        @keydown="onKeydown"
                        @focusin="onFocusIn"
                    >
                        <template #icon>
                            <Search :size="14" class="shrink-0 text-subtle" aria-hidden="true" />
                        </template>
                        <template #trailing>
                            <AppSpinner v-if="loading" :size="13" class="text-muted-foreground" />
                            <kbd v-else-if="!hasQuery" class="key-hint" aria-hidden="true">/</kbd>
                        </template>
                    </AppInput>

                    <Transition name="pop">
                        <div
                            v-if="showSuggest && suggestItems.length > 0"
                            class="suggest-panel"
                            role="group"
                            aria-label="搜索建议"
                        >
                            <button
                                type="button"
                                class="suggest-row"
                                :class="{ 'is-active': suggestIndex === 0 }"
                                @click="pickSuggestion(0)"
                            >
                                <Search
                                    :size="13"
                                    class="shrink-0 text-subtle"
                                    aria-hidden="true"
                                />
                                <span class="min-w-0 flex-1 truncate text-[13px] text-foreground">
                                    搜索“{{ searchState.query.trim() }}”
                                </span>
                            </button>
                            <button
                                v-for="(song, i) in suggestItems"
                                :key="trackKey(song)"
                                type="button"
                                class="suggest-row"
                                :class="{ 'is-active': suggestIndex === i + 1 }"
                                :aria-label="`搜索 ${song.name}`"
                                @click="pickSuggestion(i + 1)"
                            >
                                <AppCover
                                    :src="trackCover(song, 64)"
                                    :alt="song.al.name"
                                    rounded="sm"
                                    :icon-size="12"
                                    class="h-8 w-8 shrink-0"
                                />
                                <span class="min-w-0 flex-1">
                                    <span class="block truncate text-[13px] text-foreground">
                                        {{ song.name }}
                                    </span>
                                    <span
                                        class="mt-1 block truncate text-[11px] text-muted-foreground"
                                    >
                                        {{ song.ar.map((a) => a.name).join(" / ") || "未知歌手" }}
                                    </span>
                                </span>
                            </button>
                        </div>
                    </Transition>
                </div>
                <AppMenu
                    v-if="providerItems.length"
                    :items="providerItems"
                    align="left"
                    :label="`切换音源，当前 ${providerLabel}`"
                    @select="onProviderSelect"
                >
                    <template #trigger>
                        <AppButton variant="plain" size="sm" class="shrink-0">
                            {{ providerLabel }}
                        </AppButton>
                    </template>
                </AppMenu>
                <AppButton v-else variant="plain" size="sm" class="shrink-0" disabled>
                    暂无音源
                </AppButton>
            </div>
        </div>

        <section v-if="noProviders" class="section mt-6 max-w-7xl" data-section="no-provider">
            <AppCard :padded="false">
                <AppEmpty
                    title="暂无可用音源"
                    description="音乐由插件提供。请前往设置 → 插件启用或安装一个音乐 Provider。"
                >
                    <template #icon><CloudOff :size="20" /></template>
                    <template #action>
                        <AppButton size="sm" @click="router.push('/app/settings/plugins')">
                            打开插件设置
                        </AppButton>
                    </template>
                </AppEmpty>
            </AppCard>
        </section>

        <section
            v-if="showWelcome"
            class="section ranking-section mt-6 max-w-7xl"
            data-section="discover"
        >
            <div
                v-if="searchHistory.length"
                class="search-history-block"
                data-section="search-history"
            >
                <SectionHeader title="最近搜索">
                    <template #trailing>
                        <AppButton variant="plain" size="sm" @click="clearSearchHistory">
                            清空
                        </AppButton>
                    </template>
                </SectionHeader>
                <div class="search-history-list" role="list" aria-label="最近搜索">
                    <div
                        v-for="keyword in searchHistory"
                        :key="keyword"
                        class="search-history-item"
                        role="listitem"
                    >
                        <button
                            type="button"
                            class="search-history-chip"
                            :aria-label="`搜索 ${keyword}`"
                            @click="searchRankedKeyword(keyword)"
                        >
                            <History :size="13" class="shrink-0 text-subtle" aria-hidden="true" />
                            <span class="truncate">{{ keyword }}</span>
                        </button>
                        <button
                            type="button"
                            class="search-history-remove"
                            :aria-label="`移除搜索记录 ${keyword}`"
                            @click="removeSearchHistory(keyword)"
                        >
                            <X :size="12" aria-hidden="true" />
                        </button>
                    </div>
                </div>
            </div>

            <template v-if="showRankings">
                <SectionHeader title="排行榜">
                    <template #trailing>
                        <span class="ranking-scroll-hint t-callout text-muted-foreground"
                            >横向滚动查看更多</span
                        >
                    </template>
                </SectionHeader>
                <SearchRankings @search="searchRankedKeyword" @play="playRankedSong" />
                <p class="t-callout mt-4 text-muted-foreground">
                    回车搜索，↑ ↓ 选择建议，Esc 收起建议；页面内按 / 可随时回到搜索框。
                </p>
            </template>
            <AppCard v-else :padded="false">
                <div class="px-4 py-6 text-center">
                    <p class="t-headline text-foreground">输入关键词开始搜索</p>
                    <p class="t-callout mt-1 text-muted-foreground">
                        当前音源不支持榜单与搜索建议，直接输入歌曲、歌手或专辑名称即可搜索。
                    </p>
                </div>
            </AppCard>
        </section>

        <!-- 结果区 -->
        <section
            v-else-if="providersReady && !noProviders"
            class="section mt-6"
            data-section="results"
        >
            <SectionHeader :title="headerTitle">
                <template #trailing>
                    <div class="flex items-center gap-3 self-center">
                        <span v-if="loadingMore" class="text-[11px] text-subtle">加载中…</span>
                        <AppSegmented
                            v-model="view"
                            :options="viewOptions"
                            size="sm"
                            aria-label="切换结果视图"
                        />
                    </div>
                </template>
            </SectionHeader>
            <p class="sr-only" role="status" aria-live="polite">{{ liveText }}</p>

            <!-- 结果 / 骨架：网格 -->
            <template v-if="isGrid && (loading || results.length > 0)">
                <SongGrid
                    :songs="results"
                    :loading="loading"
                    :loading-more="loadingMore"
                    :has-more="searchState.hasMore"
                    :liked-ids="likedList"
                    :liked-keys="[...localLikedKeys]"
                    :skeleton-count="12"
                    @play="onPlay"
                    @menu="onMenu"
                />
                <div v-if="moreError" class="flex items-center justify-center py-8">
                    <AppButton variant="plain" size="sm" @click="loadMore">
                        <template #icon>
                            <RotateCw :size="12" />
                        </template>
                        加载失败，点击重试
                    </AppButton>
                </div>
            </template>

            <!-- 结果 / 骨架：列表 -->
            <template v-else-if="!isGrid && (loading || results.length > 0)">
                <div v-if="loading" class="flex flex-col" aria-hidden="true">
                    <div v-for="i in 8" :key="i" class="flex h-12 items-center gap-3 px-2">
                        <AppSkeleton rounded="sm" class="h-8 w-8 shrink-0" />
                        <div class="min-w-0 flex-1">
                            <AppSkeleton rounded="xs" class="h-3 w-2/5" />
                            <AppSkeleton rounded="xs" class="mt-1 h-2.5 w-1/4" />
                        </div>
                        <AppSkeleton rounded="xs" class="h-2.5 w-8" />
                    </div>
                </div>
                <div v-else class="stagger flex flex-col">
                    <SongRow
                        v-for="(song, i) in results"
                        :key="trackKey(song)"
                        :song="song"
                        :index="i"
                        :liked="isLiked(song)"
                        show-album
                        @play="onPlay"
                        @like="onLike"
                        @menu="onMenu"
                    />
                </div>
                <div
                    v-if="!loading && (loadingMore || moreError || !searchState.hasMore)"
                    class="flex items-center justify-center py-8"
                >
                    <AppSpinner v-if="loadingMore" :size="18" class="text-muted-foreground" />
                    <AppButton v-else-if="moreError" variant="plain" size="sm" @click="loadMore">
                        <template #icon>
                            <RotateCw :size="12" />
                        </template>
                        加载失败，点击重试
                    </AppButton>
                    <p v-else class="text-[11px] text-subtle">已经到底了</p>
                </div>
            </template>

            <!-- 请求失败 -->
            <AppEmpty v-else-if="error" title="搜索失败" :description="error" role="alert">
                <template #icon>
                    <CloudOff :size="20" aria-hidden="true" />
                </template>
                <template #action>
                    <AppButton variant="secondary" size="sm" @click="retry">
                        <template #icon>
                            <RotateCw :size="12" />
                        </template>
                        重试
                    </AppButton>
                </template>
            </AppEmpty>

            <!-- 无结果 -->
            <AppEmpty
                v-else-if="searchState.searched"
                title="没有找到相关歌曲"
                description="换个关键词试试，或检查是否有错别字。"
            >
                <template #icon>
                    <SearchX :size="20" aria-hidden="true" />
                </template>
            </AppEmpty>

            <!-- 滚动到底的观察目标（常驻，交给 IntersectionObserver） -->
            <div ref="sentinel" class="h-px w-full" aria-hidden="true" />
        </section>
    </div>
</template>

<style scoped>
.ranking-section {
    container-type: inline-size;
}

.ranking-scroll-hint {
    display: none;
}

/* 4 列最小宽度加上 3 个列间距。 */
@container (width < 41.5rem) {
    .ranking-scroll-hint {
        display: inline;
    }
}

/* 搜索栏贴住滚动容器顶部，负边距抵消 .page 内边距。 */
.search-toolbar {
    position: sticky;
    top: 0;
    z-index: 30;
    margin: -20px -24px 0;
    padding: 8px 24px;
    background: var(--bg);
}

.search-inner {
    width: 100%;
}

.search-box {
    position: relative;
    flex: 1 1 auto;
    width: 100%;
    max-width: 380px;
    margin: 0;
}

.suggest-panel {
    position: absolute;
    top: calc(100% + 8px);
    left: 0;
    right: 0;
    z-index: 40;
    padding: 4px;
    border: 1px solid var(--sep);
    border-radius: var(--radius-xl);
    background: var(--surface);
    box-shadow: var(--shadow-2);
}

.suggest-row {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    height: 40px;
    padding: 0 8px;
    border-radius: var(--radius-sm);
    text-align: left;
    transition: background-color var(--dur-2) var(--ease-out);
}

.suggest-row:hover,
.suggest-row.is-active {
    background: var(--surface-hover);
}

.key-hint {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 16px;
    height: 16px;
    padding: 0 4px;
    border-radius: var(--radius-xs);
    background: var(--surface);
    box-shadow: inset 0 0 0 1px var(--sep);
    color: var(--fg-3);
    font-family: var(--font-mono);
    font-size: 10px;
    line-height: 1;
}

.pop-enter-active,
.pop-leave-active {
    transition: opacity var(--dur-2) var(--ease-out);
}

.pop-enter-from,
.pop-leave-to {
    opacity: 0;
}

.search-history-block {
    margin-bottom: 20px;
}

.search-history-list {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}

.search-history-item {
    display: inline-flex;
    min-width: 0;
    max-width: 100%;
    align-items: center;
    border: 1px solid var(--sep);
    border-radius: 999px;
    background: var(--surface);
    transition:
        border-color var(--dur-1) var(--ease-out),
        background-color var(--dur-1) var(--ease-out);
}

.search-history-item:hover {
    border-color: var(--sep-strong);
    background: var(--surface-hover);
}

.search-history-chip {
    display: inline-flex;
    min-width: 0;
    max-width: 220px;
    height: 28px;
    align-items: center;
    gap: 6px;
    padding: 0 4px 0 10px;
    border-radius: 999px;
    color: var(--fg-2);
    font-size: 12px;
    text-align: left;
}

.search-history-chip:hover {
    color: var(--fg);
}

.search-history-remove {
    display: grid;
    width: 24px;
    height: 28px;
    flex-shrink: 0;
    place-items: center;
    border-radius: 999px;
    color: var(--fg-3);
    transition: color var(--dur-1) var(--ease-out);
}

.search-history-remove:hover {
    color: var(--fg);
}

.search-history-chip:focus-visible,
.search-history-remove:focus-visible {
    outline-offset: -2px;
}

@media (max-width: 719px) {
    .search-toolbar {
        margin: -16px -16px 0;
        padding: 8px 16px;
    }
}

/* 紧凑密度下 .page 顶部内边距是 12px，负边距同步收窄 */
:global(html[data-density="compact"]) .search-toolbar {
    margin-top: -12px;
}
</style>
