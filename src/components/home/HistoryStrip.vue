<script setup lang="ts">
import { computed, ref } from "vue"
import { Play } from "@lucide/vue"
import SectionHeader from "@/components/kit/SectionHeader.vue"
import AppButton from "@/components/kit/AppButton.vue"
import AppCover from "@/components/kit/AppCover.vue"
import type { HistoryEntry } from "@/lib/playerPersist"
import { trackCover } from "@/lib/covers"
import { trackKey } from "@/lib/providers"

const props = defineProps<{
    entries: HistoryEntry[]
    loading: boolean
}>()

const emit = defineEmits<{
    play: [entry: HistoryEntry]
    clear: []
}>()

const INITIAL_ENTRIES = 4
const MAX_ENTRIES = 12
const expanded = ref(false)
const visibleEntries = computed(() =>
    props.entries.slice(0, expanded.value ? MAX_ENTRIES : INITIAL_ENTRIES).map((entry) => {
        const { ar } = entry.song
        return {
            entry,
            artists: ar.map((artist) => artist.name).join(" / ") || "未知歌手",
            cover: trackCover(entry.song, 120),
            key: trackKey(entry.song),
        }
    }),
)
</script>

<template>
    <section class="section" data-section="history" aria-label="听歌历史">
        <SectionHeader title="听歌历史">
            <template #trailing>
                <div v-if="!loading && entries.length" class="history-actions">
                    <AppButton
                        v-if="entries.length > INITIAL_ENTRIES"
                        variant="plain"
                        size="sm"
                        :aria-expanded="expanded"
                        aria-controls="home-recent-songs"
                        @click="expanded = !expanded"
                    >
                        {{ expanded ? "收起" : "更多" }}
                    </AppButton>
                    <AppButton
                        variant="plain"
                        size="sm"
                        aria-label="清除听歌历史"
                        @click="emit('clear')"
                    >
                        清除
                    </AppButton>
                </div>
            </template>
        </SectionHeader>

        <p v-if="loading" class="t-body history-message" role="status">正在读取听歌历史…</p>
        <p v-else-if="entries.length === 0" class="t-body history-message">
            还没有听歌记录。播放过的歌曲会出现在这里。
        </p>
        <ul v-else id="home-recent-songs" role="list" class="history-grid">
            <li v-for="{ entry, artists, cover, key } in visibleEntries" :key="key">
                <button
                    type="button"
                    class="history-button"
                    :aria-label="`播放 ${entry.song.name}，${artists}`"
                    @click="emit('play', entry)"
                >
                    <AppCover :src="cover" rounded="sm" :icon-size="14" class="history-cover" />
                    <span class="min-w-0 flex-1">
                        <span class="t-body history-name block truncate" :title="entry.song.name">
                            {{ entry.song.name }}
                        </span>
                        <span class="t-callout history-artist block truncate" :title="artists">
                            {{ artists }}
                        </span>
                    </span>
                    <Play :size="14" class="history-play" aria-hidden="true" />
                </button>
            </li>
        </ul>
    </section>
</template>

<style scoped>
.history-actions {
    display: flex;
    gap: 4px;
}

.history-message {
    padding: 12px 16px;
    border-block: 1px solid var(--sep);
    color: var(--fg-2);
}

.history-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 8px;
}

.history-button {
    display: flex;
    width: 100%;
    min-width: 0;
    align-items: center;
    gap: 8px;
    padding: 8px;
    border: 1px solid var(--sep);
    border-radius: var(--radius-md);
    background: var(--surface);
    text-align: start;
    transition: background-color var(--dur-2) var(--ease-out);
}

.history-button:hover,
.history-button:focus-visible {
    background: var(--surface-hover);
}

.history-cover {
    width: 36px;
    height: 36px;
    flex-shrink: 0;
}

.history-artist,
.history-play {
    color: var(--fg-2);
}

.history-name {
    font-weight: 600;
}

.history-play {
    flex-shrink: 0;
}

@container home (max-width: 38rem) {
    .history-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
}

@container home (max-width: 19rem) {
    .history-grid {
        grid-template-columns: minmax(0, 1fr);
    }

    .history-actions {
        flex-wrap: wrap;
        justify-content: flex-end;
    }
}

@media (prefers-reduced-motion: reduce) {
    .history-button {
        transition: none;
    }
}
</style>
