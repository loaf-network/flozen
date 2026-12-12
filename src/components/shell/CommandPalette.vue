<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue"
import { CornerDownLeft, Search } from "@lucide/vue"
import { toast } from "vue-sonner"
import { ncmSearch, type SearchSong } from "@/lib/api"
import { play, playHistory, playQueue } from "@/lib/player"
import { webUiManager, type WebPluginCommand } from "@/lib/plugins"
import AppCover from "@/components/kit/AppCover.vue"
import AppSpinner from "@/components/kit/AppSpinner.vue"

const props = defineProps<{ returnFocus: HTMLElement | null }>()
const open = defineModel<boolean>({ default: false })

const query = ref("")
const results = ref<SearchSong[]>([])
const loading = ref(false)
const cursor = ref(0)
const input = ref<HTMLInputElement>()
const panel = ref<HTMLElement>()
let timer: number | undefined
let seq = 0

const items = computed<SearchSong[]>(() =>
    query.value.trim() ? results.value : playHistory.slice(0, 6).map((entry) => entry.song),
)

const hint = computed(() => (query.value.trim() ? "搜索网易云曲库" : "最近播放"))

const pluginCommands = computed<WebPluginCommand[]>(() => {
    const keyword = query.value.trim().toLowerCase()
    if (!keyword) return []
    return webUiManager.commands.value
        .filter(
            (command) =>
                command.title.toLowerCase().includes(keyword) ||
                command.description?.toLowerCase().includes(keyword),
        )
        .slice(0, 4)
})

watch(open, async (value) => {
    if (!value) {
        ++seq
        window.clearTimeout(timer)
        query.value = ""
        results.value = []
        loading.value = false
        cursor.value = 0
        const trigger = props.returnFocus
        await nextTick() // 应用解除 inert 之后再还原触发器焦点。
        if (!open.value) trigger?.focus({ preventScroll: true })
        return
    }
    await nextTick()
    if (open.value) input.value?.focus({ preventScroll: true })
})

watch(query, (value) => {
    window.clearTimeout(timer)
    const current = ++seq
    cursor.value = 0
    results.value = []
    const keyword = value.trim()
    loading.value = Boolean(keyword)
    if (keyword) timer = window.setTimeout(() => void search(keyword, current), 260)
})

async function search(keyword: string, current: number) {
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
    const el = panel.value?.querySelector<HTMLElement>(`[data-cmd-index="${cursor.value}"]`)
    el?.scrollIntoView({ block: "nearest" })
}

async function choose(song: SearchSong | undefined) {
    if (!song) return
    const list = items.value
    const index = list.findIndex((item) => item.id === song.id)
    const fromSearch = Boolean(query.value.trim()) && list.length > 1
    open.value = false
    if (fromSearch) await playQueue(list, Math.max(index, 0))
    else await play(song)
}

async function runPluginCommand(command: WebPluginCommand) {
    open.value = false
    try {
        await command.run()
    } catch (error) {
        toast.error(`插件命令执行失败：${error instanceof Error ? error.message : String(error)}`)
    }
}

function onKeydown(e: KeyboardEvent) {
    if (e.isComposing) return
    if (e.key === "Tab") {
        const first = input.value
        const buttons = panel.value?.querySelectorAll("button")
        const last = buttons?.[buttons.length - 1] ?? first
        const target =
            e.shiftKey && e.target === first
                ? last
                : !e.shiftKey && e.target === last
                  ? first
                  : null
        if (target) {
            e.preventDefault()
            target.focus()
        }
        return
    }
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
                <div class="cmdk-scrim absolute inset-0" @click="open = false" />

                <div
                    ref="panel"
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
                        <p class="t-callout px-2 py-1.5 text-muted-foreground">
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
                            @focus="cursor = i"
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
                                <span class="t-callout block truncate text-muted-foreground">
                                    {{ song.ar.map((a) => a.name).join(" / ") }}
                                </span>
                            </span>
                            <CornerDownLeft
                                v-if="i === cursor"
                                :size="12"
                                class="shrink-0 text-subtle"
                            />
                        </button>

                        <template v-if="pluginCommands.length">
                            <p class="t-callout px-2 pt-2 pb-1 text-muted-foreground">插件命令</p>
                            <button
                                v-for="command in pluginCommands"
                                :key="command.key"
                                type="button"
                                class="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-accent"
                                @click="runPluginCommand(command)"
                            >
                                <span
                                    class="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"
                                >
                                    <CornerDownLeft :size="12" />
                                </span>
                                <span class="min-w-0 flex-1">
                                    <span class="block truncate text-[12.5px] font-medium">
                                        {{ command.title }}
                                    </span>
                                    <span
                                        v-if="command.description"
                                        class="t-callout block truncate text-muted-foreground"
                                    >
                                        {{ command.description }}
                                    </span>
                                </span>
                            </button>
                        </template>

                        <p
                            v-if="items.length === 0 && pluginCommands.length === 0 && !loading"
                            class="px-2 py-6 text-center text-[12px] text-subtle"
                        >
                            {{ query.trim() ? "没有找到相关歌曲" : "还没有播放记录，试着搜索一首" }}
                        </p>
                    </div>

                    <div
                        class="t-callout flex items-center gap-3 border-t border-border px-3.5 py-2 text-muted-foreground"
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
.cmdk-scrim {
    background: var(--scrim);
}
.cmdk-enter-active,
.cmdk-leave-active {
    transition: opacity var(--dur-2) var(--ease-out);
}
.cmdk-leave-active {
    pointer-events: none;
}
.cmdk-enter-active .cmdk-panel,
.cmdk-leave-active .cmdk-panel {
    transition: transform var(--dur-2) var(--ease-out);
}
.cmdk-enter-from,
.cmdk-leave-to {
    opacity: 0;
}
.cmdk-enter-from .cmdk-panel,
.cmdk-leave-to .cmdk-panel {
    transform: translateY(-4px);
}
</style>
