<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue"
import { CornerDownLeft, Search } from "@lucide/vue"
import { ncmSearch, type SearchSong } from "@/lib/api"
import { play, playHistory, setQueue } from "@/lib/player"
import AppCover from "@/components/kit/AppCover.vue"
import AppSpinner from "@/components/kit/AppSpinner.vue"

const open = defineModel<boolean>({ default: false })

const query = ref("")
const results = ref<SearchSong[]>([])
const loading = ref(false)
const cursor = ref(0)
const input = ref<HTMLInputElement>()
let timer: number | undefined
let seq = 0
let lastFocus: HTMLElement | null = null

const items = computed<SearchSong[]>(() =>
    query.value.trim() ? results.value : playHistory.slice(0, 6).map((entry) => entry.song),
)

const hint = computed(() => (query.value.trim() ? "搜索网易云曲库" : "最近播放"))

watch(open, async (value) => {
    if (!value) {
        query.value = ""
        results.value = []
        cursor.value = 0
        // 关闭后把焦点还给触发它的元素（通常是标题栏搜索按钮）
        lastFocus?.focus?.()
        lastFocus = null
        return
    }
    lastFocus = document.activeElement as HTMLElement | null
    await nextTick()
    input.value?.focus()
})

watch(query, (value) => {
    window.clearTimeout(timer)
    cursor.value = 0
    const keyword = value.trim()
    if (!keyword) {
        results.value = []
        loading.value = false
        return
    }
    timer = window.setTimeout(() => void search(keyword), 260)
})

async function search(keyword: string) {
    const current = ++seq
    loading.value = true
    try {
        const res = await ncmSearch(keyword, 8, 0)
        if (current !== seq) return
        results.value = res.result?.songs ?? []
    } catch {
        if (current === seq) results.value = []
    } finally {
        if (current === seq) loading.value = false
    }
}

function move(step: number) {
    if (items.value.length === 0) return
    const next = cursor.value + step
    cursor.value = (next + items.value.length) % items.value.length
    const el = document.querySelector<HTMLElement>(`[data-cmd-index="${cursor.value}"]`)
    el?.scrollIntoView({ block: "nearest" })
}

async function choose(song: SearchSong | undefined) {
    if (!song) return
    const list = items.value
    const index = list.findIndex((item) => item.id === song.id)
    if (query.value.trim() && list.length > 1) setQueue(list, Math.max(index, 0))
    open.value = false
    await play(song)
}

function onKeydown(e: KeyboardEvent) {
    if (e.key === "Escape") {
        e.preventDefault()
        open.value = false
        return
    }
    if (e.key === "ArrowDown") {
        e.preventDefault()
        move(1)
        return
    }
    if (e.key === "ArrowUp") {
        e.preventDefault()
        move(-1)
        return
    }
    if (e.key === "Enter") {
        e.preventDefault()
        void choose(items.value[cursor.value])
    }
}

onBeforeUnmount(() => window.clearTimeout(timer))
</script>

<template>
    <Teleport to="body">
        <Transition name="cmdk">
            <div
                v-if="open"
                class="fixed inset-0 z-[420] flex items-start justify-center px-6 pt-[14vh]"
            >
                <div
                    class="absolute inset-0 bg-black/25 backdrop-blur-[2px]"
                    @click="open = false"
                />

                <div
                    role="dialog"
                    aria-modal="true"
                    aria-label="全局搜索"
                    tabindex="-1"
                    class="cmdk-panel relative flex w-full max-w-[560px] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-3 outline-none"
                    @keydown="onKeydown"
                >
                    <div class="flex items-center gap-2.5 px-3.5">
                        <Search :size="15" class="shrink-0 text-subtle" />
                        <input
                            ref="input"
                            v-model="query"
                            type="text"
                            class="h-11 min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-subtle"
                            placeholder="搜索歌曲、歌手、专辑"
                            aria-label="搜索"
                            spellcheck="false"
                        />
                        <AppSpinner v-if="loading" :size="14" class="text-subtle" />
                    </div>

                    <div class="hairline-b" />

                    <div class="max-h-[46vh] overflow-y-auto p-1.5">
                        <p class="px-2 py-1.5 text-[10px] font-semibold tracking-wide text-subtle">
                            {{ hint }}
                        </p>

                        <button
                            v-for="(song, i) in items"
                            :key="song.id"
                            :data-cmd-index="i"
                            type="button"
                            class="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left"
                            :class="i === cursor ? 'bg-primary/10' : 'hover:bg-accent'"
                            @mouseenter="cursor = i"
                            @click="choose(song)"
                        >
                            <AppCover
                                :src="song.al.picUrl ? `${song.al.picUrl}?param=80y80` : ''"
                                :alt="song.al.name"
                                rounded="xs"
                                class="h-7 w-7 shrink-0"
                            />
                            <span class="min-w-0 flex-1">
                                <span class="block truncate text-[12.5px] font-medium">{{
                                    song.name
                                }}</span>
                                <span class="block truncate text-[11px] text-muted-foreground">
                                    {{ song.ar.map((a) => a.name).join(" / ") }}
                                </span>
                            </span>
                            <CornerDownLeft
                                v-if="i === cursor"
                                :size="12"
                                class="shrink-0 text-subtle"
                            />
                        </button>

                        <p
                            v-if="items.length === 0 && !loading"
                            class="px-2 py-6 text-center text-[12px] text-subtle"
                        >
                            {{ query.trim() ? "没有找到相关歌曲" : "还没有播放记录，试着搜索一首" }}
                        </p>
                    </div>

                    <div
                        class="hairline-t flex items-center gap-3 px-3.5 py-2 text-[10px] text-subtle"
                    >
                        <span>↑↓ 选择</span>
                        <span>↵ 播放</span>
                        <span>esc 关闭</span>
                    </div>
                </div>
            </div>
        </Transition>
    </Teleport>
</template>

<style scoped>
.cmdk-enter-active,
.cmdk-leave-active {
    transition: opacity 160ms var(--ease-out);
}

.cmdk-enter-active .cmdk-panel,
.cmdk-leave-active .cmdk-panel {
    transition:
        transform 200ms var(--ease-out),
        opacity 200ms var(--ease-out);
}

.cmdk-enter-from,
.cmdk-leave-to {
    opacity: 0;
}

.cmdk-enter-from .cmdk-panel,
.cmdk-leave-to .cmdk-panel {
    transform: translateY(-6px) scale(0.99);
    opacity: 0;
}
</style>
