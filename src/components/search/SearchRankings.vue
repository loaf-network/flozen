<script setup lang="ts">
import { onMounted, shallowReactive, useId } from "vue"
import { ArrowRight, Play, Search } from "@lucide/vue"
import AppButton from "@/components/kit/AppButton.vue"
import AppCover from "@/components/kit/AppCover.vue"
import AppListRow from "@/components/kit/AppListRow.vue"
import type { SearchSong } from "@/lib/api"
import {
    getCachedRanking,
    loadRanking,
    SEARCH_RANKINGS,
    type Ranking,
    type RankingEntry,
    type RankingKey,
} from "./rankings"

const emit = defineEmits<{ search: [keyword: string]; play: [song: SearchSong] }>()

interface Panel {
    status: "loading" | "ready" | "error"
    entries: RankingEntry[]
}

const id = useId()
const panels = shallowReactive<Partial<Record<RankingKey, Panel>>>({})
const headingId = (key: RankingKey) => `${id}-ranking-${key}`

async function populate(ranking: Ranking) {
    const { key } = ranking
    if (panels[key]?.status === "loading") return
    const cached = getCachedRanking(key)
    if (cached) {
        panels[key] = { status: "ready", entries: cached }
        return
    }
    panels[key] = { status: "loading", entries: [] }
    try {
        panels[key] = { status: "ready", entries: await loadRanking(ranking) }
    } catch {
        panels[key] = { status: "error", entries: [] }
    }
}

onMounted(() => {
    for (const ranking of SEARCH_RANKINGS) void populate(ranking)
})

function retry(ranking: Ranking) {
    document.getElementById(headingId(ranking.key))?.focus()
    void populate(ranking)
}

function coverSource(song: SearchSong) {
    const url = song.al?.picUrl
    if (!url) return undefined
    return `${url}${url.includes("?") ? "&" : "?"}param=80y80`
}

function activate(entry: RankingEntry) {
    if (entry.song) emit("play", entry.song)
    else emit("search", entry.title)
}
</script>

<template>
    <div
        class="rankings"
        data-part="ranking-list"
        role="region"
        aria-label="音乐排行榜"
        tabindex="0"
    >
        <section
            v-for="ranking in SEARCH_RANKINGS"
            :key="ranking.key"
            :aria-labelledby="headingId(ranking.key)"
            class="ranking"
        >
            <header class="ranking-header">
                <h3 :id="headingId(ranking.key)" tabindex="-1" class="t-title3 ranking-heading">
                    {{ ranking.title }}
                </h3>
                <RouterLink
                    v-if="'playlistId' in ranking"
                    :to="{ name: 'playlist-detail', params: { id: ranking.playlistId } }"
                    :aria-label="`查看完整榜单：${ranking.title}`"
                    class="ranking-full t-callout"
                >
                    完整榜单
                    <ArrowRight :size="14" aria-hidden="true" />
                </RouterLink>
                <p class="t-callout ranking-description text-muted-foreground">
                    {{ ranking.description }}
                </p>
            </header>

            <div v-if="panels[ranking.key]?.status === 'error'" class="ranking-message">
                <span class="t-callout" role="status">加载失败，请重试。</span>
                <AppButton
                    variant="plain"
                    size="sm"
                    :aria-label="`重试加载${ranking.title}`"
                    class="ranking-retry"
                    @click="retry(ranking)"
                >
                    重试
                </AppButton>
            </div>
            <p
                v-else-if="panels[ranking.key]?.status !== 'ready'"
                class="ranking-message t-callout"
                role="status"
            >
                正在加载…
            </p>
            <ol
                v-else-if="panels[ranking.key]?.entries.length"
                role="list"
                :aria-label="`${ranking.title}排名`"
            >
                <li v-for="entry in panels[ranking.key]?.entries" :key="entry.rank">
                    <AppListRow
                        :title="entry.title"
                        :subtitle="entry.subtitle"
                        :aria-label="`第 ${entry.rank} 名，${entry.song ? '播放' : '搜索'} ${entry.title}，${entry.subtitle}`"
                        class="ranking-entry"
                        @click="activate(entry)"
                    >
                        <template #leading>
                            <span
                                class="ranking-index t-headline"
                                :data-rank="entry.rank"
                                aria-hidden="true"
                            >
                                {{ entry.rank }}
                            </span>
                            <AppCover
                                v-if="entry.song"
                                :src="coverSource(entry.song)"
                                rounded="sm"
                                :icon-size="16"
                                class="ranking-cover"
                            />
                        </template>
                        <template #trailing>
                            <component
                                :is="entry.song ? Play : Search"
                                :size="14"
                                class="ranking-icon"
                                aria-hidden="true"
                            />
                        </template>
                    </AppListRow>
                </li>
            </ol>
            <p v-else class="ranking-message t-callout" role="status">暂无排名</p>
        </section>
    </div>
</template>

<style scoped>
.rankings {
    display: grid;
    grid-template-columns: repeat(4, minmax(10rem, 1fr));
    align-items: start;
    gap: 0.5rem;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scrollbar-width: thin;
    scrollbar-color: var(--scrollbar) transparent;
}

.rankings:focus-visible {
    outline-offset: -2px;
}

.ranking {
    min-width: 0;
    padding: 4px;
    border: 1px solid var(--sep);
    border-radius: var(--radius-lg);
    background: var(--surface);
    container-type: inline-size;
}

.ranking-header {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 2px 4px;
    padding: 4px 8px 4px;
}

.ranking-heading {
    display: flex;
    min-height: 32px;
    align-items: center;
}

.ranking-description {
    grid-column: 1 / -1;
}

.ranking-entry {
    min-height: 48px;
    height: auto;
    gap: 8px;
    padding: 6px 8px;
    cursor: pointer;
}

.ranking-index {
    display: grid;
    flex: 0 0 24px;
    min-height: 24px;
    place-items: center;
    border-radius: var(--radius-xs);
    color: var(--rank-color, var(--fg-2));
    font-variant-numeric: tabular-nums;
}

.ranking-index[data-rank="1"] {
    --rank-color: var(--rank-first);
}

.ranking-index[data-rank="2"] {
    --rank-color: var(--rank-second);
}

.ranking-index[data-rank="3"] {
    --rank-color: var(--rank-third);
}

.ranking-index:is([data-rank="1"], [data-rank="2"], [data-rank="3"]) {
    background: color-mix(in oklab, var(--rank-color) 12%, var(--surface));
}

.ranking-cover {
    width: 36px;
    height: 36px;
    flex: none;
}

.ranking-icon {
    flex: none;
    color: var(--fg-2);
}

.ranking-message,
.ranking-full {
    display: flex;
    min-height: 32px;
    align-items: center;
    gap: 8px;
    padding: 4px 8px;
    color: var(--fg-2);
}

.ranking-full {
    display: inline-flex;
    grid-column: 2;
    gap: 4px;
    padding-inline: 4px;
    border-radius: var(--radius-sm);
    white-space: nowrap;
}

.ranking-full:hover {
    color: var(--fg);
    background: var(--surface-hover);
}

/* 键盘滚动到榜单控件时，为吸顶搜索栏留出空间。 */
.ranking-heading,
.ranking-entry,
.ranking-full,
.ranking-retry {
    scroll-margin-block-start: 56px;
}

.ranking-entry:focus-visible,
.ranking-full:focus-visible {
    outline-offset: -2px;
}

@container (width < 11.5rem) {
    .ranking-entry {
        gap: 6px;
        padding-inline: 6px;
    }

    .ranking-index {
        flex-basis: 20px;
    }

    .ranking-cover {
        width: 28px;
        height: 28px;
    }

    .ranking-icon {
        display: none;
    }
}

@media (pointer: coarse) {
    .ranking-heading,
    .ranking-full,
    .ranking-retry {
        min-height: 44px;
    }
}
</style>
