<script setup lang="ts">
import { ref, shallowReactive, useId } from "vue"
import { ArrowRight, ChevronRight, Play, Search } from "@lucide/vue"
import AppButton from "@/components/kit/AppButton.vue"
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
const expanded = ref(new Set<RankingKey>())
const panels = shallowReactive<Partial<Record<RankingKey, Panel>>>({})

function triggerId(key: RankingKey) {
    return `${id}-ranking-${key}`
}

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

function toggle(ranking: Ranking) {
    if (expanded.value.delete(ranking.key)) return
    expanded.value.add(ranking.key)
    void populate(ranking)
}

function retry(ranking: Ranking) {
    // 重试按钮将移除，焦点留在仍可操作的对应榜单标题。
    document.getElementById(triggerId(ranking.key))?.focus()
    void populate(ranking)
}

function announce(ranking: Ranking) {
    if (!expanded.value.has(ranking.key)) return ""
    const panel = panels[ranking.key]
    if (!panel || panel.status === "loading") return `正在加载${ranking.title}`
    if (panel.status === "error") return `${ranking.title}加载失败，请重试`
    return panel.entries.length ? `${ranking.title}已加载` : `${ranking.title}暂无排名`
}

function activate(entry: RankingEntry) {
    if (entry.song) emit("play", entry.song)
    else emit("search", entry.title)
}
</script>

<template>
    <ul class="rankings" role="list" aria-label="网易云音乐排行榜" data-part="ranking-list">
        <li v-for="ranking in SEARCH_RANKINGS" :key="ranking.key" class="ranking">
            <AppListRow
                :id="triggerId(ranking.key)"
                :title="ranking.title"
                :subtitle="ranking.description"
                :aria-expanded="expanded.has(ranking.key)"
                :aria-controls="`${triggerId(ranking.key)}-panel`"
                class="ranking-trigger"
                @click="toggle(ranking)"
            >
                <template #leading>
                    <ChevronRight :size="16" class="ranking-chevron" aria-hidden="true" />
                </template>
            </AppListRow>

            <p role="status" class="sr-only">{{ announce(ranking) }}</p>
            <div
                :id="`${triggerId(ranking.key)}-panel`"
                :hidden="!expanded.has(ranking.key)"
                class="ranking-panel"
            >
                <template v-if="expanded.has(ranking.key)">
                    <p
                        v-if="panels[ranking.key]?.status === 'loading'"
                        class="ranking-message t-callout"
                        aria-hidden="true"
                    >
                        正在加载…
                    </p>
                    <div
                        v-else-if="panels[ranking.key]?.status === 'error'"
                        class="ranking-message"
                    >
                        <span class="t-callout" aria-hidden="true">加载失败，请重试。</span>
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
                    <ol
                        v-else-if="panels[ranking.key]?.entries.length"
                        :class="{ 'ranking-keywords': ranking.key === 'search' }"
                        role="list"
                        :aria-label="`${ranking.title}排名`"
                    >
                        <li v-for="entry in panels[ranking.key]?.entries" :key="entry.rank">
                            <AppListRow
                                :title="entry.title"
                                :subtitle="entry.subtitle"
                                :compact="!entry.song"
                                :aria-label="`${entry.rank}，${entry.song ? '播放' : '搜索'} ${entry.title}${entry.subtitle ? `，${entry.subtitle}` : ''}`"
                                class="ranking-entry"
                                :class="{ 'ranking-song': entry.song }"
                                @click="activate(entry)"
                            >
                                <template #leading>
                                    <span class="ranking-index t-subhead" aria-hidden="true">
                                        {{ entry.rank }}
                                    </span>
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
                    <p v-else class="ranking-message t-callout" aria-hidden="true">暂无排名</p>

                    <RouterLink
                        v-if="'playlistId' in ranking && panels[ranking.key]?.status !== 'loading'"
                        :to="{ name: 'playlist-detail', params: { id: ranking.playlistId } }"
                        :aria-label="`查看完整榜单：${ranking.title}`"
                        class="ranking-full t-callout"
                    >
                        查看完整榜单
                        <ArrowRight :size="14" aria-hidden="true" />
                    </RouterLink>
                </template>
            </div>
        </li>
    </ul>
</template>

<style scoped>
.rankings {
    padding: 4px;
    border: 1px solid var(--sep);
    border-radius: var(--radius-lg);
    background: var(--surface);
}

.ranking + .ranking {
    border-top: 1px solid var(--sep);
}

.ranking-trigger,
.ranking-entry {
    height: auto;
    padding-block: 8px;
    cursor: pointer;
}

.ranking-trigger {
    min-height: 52px;
}

.ranking-chevron,
.ranking-icon {
    flex: none;
    color: var(--fg-2);
}

.ranking-chevron {
    transition: transform var(--dur-2) var(--ease-out);
}

.ranking-trigger[aria-expanded="true"] .ranking-chevron {
    transform: rotate(90deg);
}

.ranking-panel {
    padding: 0 8px 8px 20px;
}

.ranking-keywords {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
    gap: 0 8px;
}

.ranking-entry {
    min-height: 36px;
}

.ranking-song {
    min-height: 44px;
}

.ranking-index {
    flex: 0 0 2ch;
    color: var(--fg-2);
    font-variant-numeric: tabular-nums;
    text-align: end;
}

.ranking-message,
.ranking-full {
    display: flex;
    min-height: 32px;
    align-items: center;
    gap: 8px;
    padding: 4px 12px;
    color: var(--fg-2);
}

.ranking-full {
    display: inline-flex;
    border-radius: var(--radius-sm);
}

.ranking-full:hover {
    color: var(--fg);
    background: var(--surface-hover);
}

/* 键盘滚动到榜单控件时，为吸顶搜索栏留出空间。 */
.ranking-trigger,
.ranking-entry,
.ranking-full,
.ranking-retry {
    scroll-margin-block-start: 56px;
}

.ranking-trigger:focus-visible,
.ranking-entry:focus-visible,
.ranking-full:focus-visible {
    outline-offset: -2px;
}

@media (pointer: coarse) {
    .ranking-entry,
    .ranking-full,
    .ranking-retry {
        min-height: 44px;
    }
}
</style>
