<script setup lang="ts">
import { Music2, Play, Trash2 } from "@lucide/vue"
import SectionHeader from "@/components/kit/SectionHeader.vue"
import AppButton from "@/components/kit/AppButton.vue"
import AppCover from "@/components/kit/AppCover.vue"
import AppSkeleton from "@/components/kit/AppSkeleton.vue"
import type { HistoryEntry } from "@/lib/playerPersist"

withDefaults(
    defineProps<{
        entries: HistoryEntry[]
        loading?: boolean
    }>(),
    { loading: false },
)

const emit = defineEmits<{
    play: [entry: HistoryEntry]
    clear: []
    search: []
}>()

function artistsOf(entry: HistoryEntry) {
    return entry.song.ar.map((artist) => artist.name).join(" / ") || "未知歌手"
}

function coverOf(entry: HistoryEntry) {
    return entry.song.al.picUrl ? `${entry.song.al.picUrl}?param=120y120` : null
}

function playedLabel(time: number) {
    const diff = Date.now() - time
    if (diff < 60_000) return "刚刚"
    if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`
    if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`
    return `${Math.floor(diff / 86_400_000)} 天前`
}
</script>

<template>
    <section class="section" data-section="history" aria-label="听歌历史">
        <SectionHeader title="听歌历史">
            <template #trailing>
                <AppButton
                    v-if="entries.length > 0"
                    variant="plain"
                    size="sm"
                    aria-label="清除听歌历史"
                    @click="emit('clear')"
                >
                    <template #icon>
                        <Trash2 :size="13" aria-hidden="true" />
                    </template>
                    清除
                </AppButton>
            </template>
        </SectionHeader>

        <div v-if="loading" class="flex gap-2 overflow-hidden" role="status">
            <span class="sr-only">正在加载听歌历史</span>
            <div
                v-for="i in 6"
                :key="i"
                class="flex w-[190px] shrink-0 items-center gap-2.5 rounded-md border border-border bg-card p-2"
            >
                <AppSkeleton class="size-9 shrink-0" rounded="sm" />
                <div class="min-w-0 flex-1 space-y-1.5">
                    <AppSkeleton class="h-3 w-3/4" rounded="xs" />
                    <AppSkeleton class="h-2.5 w-1/2" rounded="xs" />
                </div>
            </div>
        </div>

        <div
            v-else-if="entries.length === 0"
            class="flex items-center gap-3 rounded-lg border border-dashed border-border px-4 py-3"
        >
            <span class="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-subtle">
                <Music2 :size="15" aria-hidden="true" />
            </span>
            <p class="min-w-0 flex-1 text-[12px] text-muted-foreground">
                还没有听歌记录，播放过的歌曲会出现在这里。
            </p>
            <AppButton variant="plain" size="sm" @click="emit('search')">去搜索</AppButton>
        </div>

        <ul
            v-else
            role="list"
            class="no-scrollbar -mx-1 flex snap-x gap-2 overflow-x-auto overscroll-x-contain px-1 py-1"
        >
            <li
                v-for="entry in entries.slice(0, 12)"
                :key="entry.song.id"
                class="w-[190px] shrink-0 snap-start"
            >
                <button
                    type="button"
                    class="history-card group flex w-full items-center gap-2.5 rounded-md border border-border bg-card p-2 text-left shadow-1"
                    :aria-label="`播放 ${entry.song.name}，${artistsOf(entry)}`"
                    @click="emit('play', entry)"
                >
                    <span class="relative shrink-0">
                        <AppCover
                            :src="coverOf(entry)"
                            :alt="entry.song.al.name"
                            rounded="sm"
                            :icon-size="14"
                            class="size-9"
                        />
                        <span
                            class="absolute inset-0 grid place-items-center rounded-sm bg-foreground/35 opacity-0 transition-opacity duration-150 group-hover:opacity-100"
                            aria-hidden="true"
                        >
                            <Play :size="12" fill="currentColor" class="text-primary-foreground" />
                        </span>
                    </span>
                    <span class="min-w-0 flex-1">
                        <span class="block truncate text-[12px] font-medium text-foreground">
                            {{ entry.song.name }}
                        </span>
                        <span class="mt-0.5 block truncate text-[10px] text-subtle">
                            {{ artistsOf(entry) }}
                        </span>
                    </span>
                    <span class="shrink-0 text-[9px] tabular-nums text-subtle">
                        {{ playedLabel(entry.playedAt) }}
                    </span>
                </button>
            </li>
        </ul>
    </section>
</template>

<style scoped>
.history-card {
    transition: background-color 160ms cubic-bezier(0.32, 0.72, 0, 1);
}

.history-card:hover {
    background: var(--surface-hover);
}
</style>
