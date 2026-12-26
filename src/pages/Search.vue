<script setup lang="ts">
import { CloudOff, History, RotateCw, Search, SearchX, X } from "@lucide/vue"
import AppButton from "@/components/kit/AppButton.vue"
import AppCard from "@/components/kit/AppCard.vue"
import AppCover from "@/components/kit/AppCover.vue"
import AppEmpty from "@/components/kit/AppEmpty.vue"
import AppInput from "@/components/kit/AppInput.vue"
import AppMenu from "@/components/kit/AppMenu.vue"
import AppSegmented from "@/components/kit/AppSegmented.vue"
import AppSkeleton from "@/components/kit/AppSkeleton.vue"
import AppSpinner from "@/components/kit/AppSpinner.vue"
import SectionHeader from "@/components/kit/SectionHeader.vue"
import SearchRankings from "@/components/search/SearchRankings.vue"
import SongGrid from "@/components/search/SongGrid.vue"
import SongRow from "@/components/song/SongRow.vue"
import { trackCover } from "@/lib/covers"
import { trackKey } from "@/lib/providers"
import {
    clearSearchHistory,
    removeSearchHistory,
    searchHistory,
    searchState,
} from "@/lib/searchState"
import { useSearchPage } from "./search/useSearchPage"

const {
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
} = useSearchPage()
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
