<script lang="ts">
// 视图偏好与命中总数不在 searchState 里，用模块级缓存让「返回搜索页」时能接续上次浏览
const pageCache = {
    total: 0,
    view: "grid" as "grid" | "list",
}
</script>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue"
import { useRoute, useRouter } from "vue-router"
import { CloudOff, LayoutGrid, List, RotateCw, Search, SearchX } from "@lucide/vue"
import { toast } from "vue-sonner"
import { ncmSearch, ncmSearchHot, ncmSearchSuggest, type SearchSong } from "@/lib/api"
import { addToQueue, moveQueueItem, play, player } from "@/lib/player"
import { isSongLiked, toggleLike } from "@/lib/ncmActions"
import { searchState } from "@/lib/searchState"
import AppButton from "@/components/kit/AppButton.vue"
import AppCover from "@/components/kit/AppCover.vue"
import AppEmpty from "@/components/kit/AppEmpty.vue"
import AppInput from "@/components/kit/AppInput.vue"
import AppSegmented from "@/components/kit/AppSegmented.vue"
import AppSkeleton from "@/components/kit/AppSkeleton.vue"
import AppSpinner from "@/components/kit/AppSpinner.vue"
import SectionHeader from "@/components/kit/SectionHeader.vue"
import SongGrid from "@/components/SongGrid.vue"
import SongRow from "@/components/SongRow.vue"

const router = useRouter()
const route = useRoute()

// 分页节奏沿用旧版：首屏 35 首，续拉 14 首
const PAGE_SIZE = 35
const MORE_SIZE = 14
const SUGGEST_DEBOUNCE = 300
const HOT_SKELETON_WIDTHS = ["w-14", "w-20", "w-24", "w-16", "w-28", "w-20", "w-24", "w-14"]

const rootEl = ref<HTMLElement>()
const searchWrap = ref<HTMLElement>()
const sentinel = ref<HTMLElement>()

const loading = ref(false)
const loadingMore = ref(false)
const error = ref("")
const moreError = ref(false)
const totalCount = ref(pageCache.total)
const view = ref<string>(pageCache.view)
const likedIds = ref<Set<number>>(new Set())
const checkedIds = new Set<number>()

const hotLoading = ref(false)
const hotError = ref(false)

const suggestOpen = ref(false)
const suggestIndex = ref(-1)

let debounceTimer: ReturnType<typeof setTimeout> | undefined
let searchSeq = 0
let suggestSeq = 0
let lastCommitted = ""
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
        !loading.value && !error.value && !searchState.searched && searchState.results.length === 0,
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

function isLiked(id: number) {
    return likedIds.value.has(id)
}

function applyLike(id: number, liked: boolean) {
    const next = new Set(likedIds.value)
    if (liked) next.add(id)
    else next.delete(id)
    likedIds.value = next
}

// 逐首水合喜欢状态：isSongLiked 内部会缓存整张 likelist，后续调用为 O(1)
async function syncLikes(songs: SearchSong[]) {
    const fresh = songs.filter((song) => !checkedIds.has(song.id))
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
    const wasLiked = likedIds.value.has(song.id)
    checkedIds.add(song.id)
    applyLike(song.id, !wasLiked)
    try {
        const nowLiked = await toggleLike(song)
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
        const from = player.queue.findIndex((item) => item.id === song.id)
        const to = player.queueIndex + 1
        if (from >= 0 && from !== to) moveQueueItem(from, to)
        toast.success("已设为下一首播放")
        return
    }
    toast.success("已加入播放队列")
}

async function fetchSuggest(keyword: string) {
    const seq = ++suggestSeq
    try {
        const res = await ncmSearchSuggest(keyword)
        if (seq !== suggestSeq || searchState.query.trim() !== keyword) return
        // /search/suggest 用 artists/album/duration 字段，归一化成标准 SearchSong
        searchState.suggests = (res.result?.songs ?? []).slice(0, 6).map((s) => ({
            id: s.id,
            name: s.name,
            ar: (s.artists ?? []).map((a) => ({ id: a.id, name: a.name })),
            al: s.album
                ? { id: s.album.id, name: s.album.name, picUrl: s.album.picUrl ?? "" }
                : { id: -1, name: "", picUrl: "" },
            dt: s.duration ?? 0,
        }))
    } catch {
        if (seq === suggestSeq) searchState.suggests = []
    }
}

async function loadHot() {
    if (hotLoading.value) return
    hotLoading.value = true
    hotError.value = false
    try {
        const res = await ncmSearchHot()
        searchState.hotTags = res.result?.hots ?? []
    } catch {
        hotError.value = true
    } finally {
        hotLoading.value = false
    }
}

async function doSearch(keyword: string) {
    const q = keyword.trim()
    if (!q) return
    const seq = ++searchSeq
    lastCommitted = q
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
    loading.value = true
    scroller?.scrollTo({ top: 0 })
    try {
        const res = await ncmSearch(q, PAGE_SIZE, 0)
        if (seq !== searchSeq) return
        const songs = res.result?.songs ?? []
        searchState.results = songs
        searchState.offset = songs.length
        searchState.hasMore = songs.length >= PAGE_SIZE
        totalCount.value = res.result?.songCount ?? songs.length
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
    const q = searchState.query.trim()
    if (!q) return
    const seq = searchSeq
    loadingMore.value = true
    moreError.value = false
    try {
        const res = await ncmSearch(q, MORE_SIZE, searchState.offset)
        if (seq !== searchSeq) return
        const more = res.result?.songs ?? []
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

function searchKeyword(keyword: string) {
    void doSearch(keyword)
}

function pickSuggestion(index: number) {
    const song = index > 0 ? suggestItems.value[index - 1] : undefined
    const keyword = (song?.name ?? searchState.query).trim()
    if (!keyword) return
    void doSearch(keyword)
}

function retry() {
    const q = searchState.query.trim()
    if (q) void doSearch(q)
    else void loadHot()
}

function onKeydown(e: KeyboardEvent) {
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
        const q = value.trim()
        if (!q) {
            searchState.suggests = []
            suggestOpen.value = false
            suggestIndex.value = -1
            // 清空输入且没有任何结果时，退回热搜首页
            if (searchState.results.length === 0) {
                searchState.searched = false
                searchState.hasMore = false
                error.value = ""
                moreError.value = false
            }
            return
        }
        if (q === lastCommitted) {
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

// 同一页面内通过路由再次带 ?q= 进入时也要重新搜索
watch(
    () => route.query.q,
    (raw) => {
        const q = (typeof raw === "string" ? raw : "").trim()
        if (q && q !== lastCommitted) void doSearch(q)
    },
)

onMounted(() => {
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

    if (searchState.hotTags.length === 0) void loadHot()

    const raw = route.query.q
    const q = (typeof raw === "string" ? raw : "").trim()
    const shouldSearch = Boolean(q) && (q !== searchState.query || !searchState.searched)
    if (shouldSearch) {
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
        <!-- 搜索栏：内容区唯一使用玻璃的位置，吸顶后随滚动常驻 -->
        <div class="search-toolbar glass hairline-b" data-part="search-toolbar">
            <div class="search-inner">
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
                            class="suggest-panel glass"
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
                                :key="song.id"
                                type="button"
                                class="suggest-row"
                                :class="{ 'is-active': suggestIndex === i + 1 }"
                                :aria-label="`搜索 ${song.name}`"
                                @click="pickSuggestion(i + 1)"
                            >
                                <AppCover
                                    :src="song.al.picUrl ? `${song.al.picUrl}?param=64y64` : ''"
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
            </div>
        </div>

        <!-- 未搜索：热搜 + 用法提示 -->
        <section v-if="showWelcome" class="section mt-6" data-section="discover">
            <SectionHeader title="热门搜索" />
            <div v-if="hotLoading" class="flex flex-wrap gap-2" aria-hidden="true">
                <AppSkeleton
                    v-for="(width, i) in HOT_SKELETON_WIDTHS"
                    :key="i"
                    rounded="full"
                    class="h-7"
                    :class="width"
                />
            </div>
            <div
                v-else-if="hotError"
                class="flex items-center gap-3 text-[12px] text-muted-foreground"
                role="alert"
            >
                <span>热搜加载失败</span>
                <AppButton variant="plain" size="sm" @click="loadHot">重试</AppButton>
            </div>
            <div v-else-if="searchState.hotTags.length === 0" class="text-[12px] text-subtle">
                暂无热搜内容
            </div>
            <div v-else class="flex flex-wrap gap-2">
                <button
                    v-for="(tag, i) in searchState.hotTags"
                    :key="tag.first"
                    type="button"
                    class="hot-chip press"
                    :aria-label="`搜索 ${tag.first}`"
                    @click="searchKeyword(tag.first)"
                >
                    <span class="hot-rank" :class="{ 'is-top': i < 3 }">{{ i + 1 }}</span>
                    <span class="truncate">{{ tag.first }}</span>
                </button>
            </div>
            <p class="mt-6 text-[12px] leading-5 text-subtle">
                回车搜索，↑ ↓ 选择建议，Esc 收起建议；页面内按 / 可随时回到搜索框。
            </p>
        </section>

        <!-- 结果区 -->
        <section v-else class="section mt-6" data-section="results">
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
                        :key="song.id"
                        :song="song"
                        :index="i"
                        :liked="isLiked(song.id)"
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
/* 搜索栏贴住滚动容器顶部，负边距抵消 .page 内边距，让玻璃延伸到内容区边缘 */
.search-toolbar {
    position: sticky;
    top: 0;
    z-index: 30;
    margin: -20px -24px 0;
    padding: 8px 24px;
}

.search-inner {
    max-width: 1440px;
    margin: 0 auto;
}

.search-box {
    position: relative;
    max-width: 520px;
    margin: 0 auto;
}

.suggest-panel {
    position: absolute;
    top: calc(100% + 6px);
    left: 0;
    right: 0;
    z-index: 40;
    padding: 4px;
    border-radius: var(--radius-xl);
    box-shadow: var(--shadow-2);
    overflow: hidden;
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
    transition: background-color 160ms cubic-bezier(0.32, 0.72, 0, 1);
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

.hot-chip {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    max-width: 100%;
    height: 28px;
    padding: 0 12px;
    border-radius: 999px;
    background: var(--surface-2);
    color: var(--fg);
    font-size: 12px;
    transition: background-color 160ms cubic-bezier(0.32, 0.72, 0, 1);
}

.hot-chip:hover {
    background: var(--surface-hover);
}

.hot-rank {
    width: 12px;
    text-align: right;
    color: var(--fg-3);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
}

.hot-rank.is-top {
    color: var(--accent);
    font-weight: 600;
}

.pop-enter-active,
.pop-leave-active {
    transition: opacity 160ms cubic-bezier(0.32, 0.72, 0, 1);
}

.pop-enter-from,
.pop-leave-to {
    opacity: 0;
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
