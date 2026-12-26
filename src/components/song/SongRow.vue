<script setup lang="ts">
import { computed, ref } from "vue"
import { Heart, MoreHorizontal, Play } from "@lucide/vue"
import { player, formatTime } from "@/lib/player"
import { trackCover } from "@/lib/covers"
import { trackKey } from "@/lib/providers"
import AppCover from "@/components/kit/AppCover.vue"
import AppEqualizer from "@/components/kit/AppEqualizer.vue"
import AppMenu from "@/components/kit/AppMenu.vue"
import type { SearchSong } from "@/lib/api"

const props = withDefaults(
    defineProps<{
        song: SearchSong
        index?: number
        liked?: boolean
        showAlbum?: boolean
        showCover?: boolean
        removable?: boolean
        extraMenuItems?: { key: string; label: string; danger?: boolean }[]
    }>(),
    {
        index: undefined,
        liked: false,
        showAlbum: true,
        showCover: true,
        removable: false,
        extraMenuItems: () => [],
    },
)

const emit = defineEmits<{
    play: [song: SearchSong]
    like: [song: SearchSong]
    menu: [key: string, song: SearchSong]
}>()

const active = computed(() =>
    Boolean(player.currentSong && trackKey(player.currentSong) === trackKey(props.song)),
)
const artists = computed(() => props.song.ar.map((a) => a.name).join(" / ") || "未知歌手")
const cover = computed(() => trackCover(props.song, 120))

const menuItems = computed(() => {
    const items: { key: string; label: string; danger?: boolean }[] = [
        { key: "next", label: "下一首播放" },
        { key: "queue", label: "加入播放队列" },
        ...props.extraMenuItems,
    ]
    if (props.removable) items.push({ key: "remove", label: "从歌单中移除" })
    items.push({ key: "like", label: props.liked ? "取消喜欢" : "喜欢" })
    return items
})

const rowRoot = ref<HTMLElement>()
const playButton = ref<HTMLButtonElement>()
const menuRef = ref<InstanceType<typeof AppMenu> | null>(null)

const ROW_SELECTOR = "[data-song-row]"
const LIST_SELECTOR = '[role="list"], ul, ol'

function isTextEntry(target: EventTarget | null) {
    const el = target as HTMLElement | null
    if (!el) return false
    if (el.isContentEditable) return true
    return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT"
}

function getRows(): HTMLElement[] {
    const row = rowRoot.value
    if (!row) return []

    const list = row.closest<HTMLElement>(LIST_SELECTOR)
    if (list) {
        const rows = Array.from(list.querySelectorAll<HTMLElement>(ROW_SELECTOR)).filter(
            (item) => item.closest(LIST_SELECTOR) === list,
        )
        if (rows.includes(row)) return rows
    }

    let container: HTMLElement | null = row.parentElement
    while (container) {
        const rows = Array.from(container.querySelectorAll<HTMLElement>(ROW_SELECTOR))
        if (rows.length > 1) return rows
        container = container.parentElement
    }
    return [row]
}

function focusRow(row: HTMLElement) {
    const button = row.querySelector<HTMLElement>("[data-song-row-play]")
    if (!button) return
    button.focus({ preventScroll: true })
    button.scrollIntoView({ block: "nearest", inline: "nearest" })
}

function onKeydown(e: KeyboardEvent) {
    const target = e.target as HTMLElement | null
    if (!target || e.defaultPrevented) return
    if (target.closest('[role="menu"]')) return
    if (isTextEntry(target)) return

    if (e.key === "Escape") {
        const active = document.activeElement as HTMLElement | null
        const current = active && rowRoot.value?.contains(active) ? active : target
        if (
            playButton.value &&
            !playButton.value.contains(current) &&
            rowRoot.value?.contains(current)
        ) {
            e.preventDefault()
            e.stopPropagation()
            playButton.value.focus()
        }
        return
    }

    if ((e.key === "l" || e.key === "L") && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault()
        emit("like", props.song)
        return
    }

    if ((e.key === "F10" && e.shiftKey) || e.key === "ContextMenu") {
        e.preventDefault()
        e.stopPropagation()
        menuRef.value?.openMenu()
        return
    }

    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault()
        const rows = getRows()
        const row = rowRoot.value
        if (!row) return
        const index = rows.indexOf(row)
        if (index === -1) return
        const next = rows[index + (e.key === "ArrowDown" ? 1 : -1)]
        if (next) focusRow(next)
        return
    }

    if (e.key === "Home" || e.key === "End") {
        e.preventDefault()
        const rows = getRows()
        const next = e.key === "Home" ? rows[0] : rows[rows.length - 1]
        if (next) focusRow(next)
    }
}
</script>

<template>
    <div
        ref="rowRoot"
        data-song-row
        class="group flex h-12 items-center gap-3 rounded-md px-2 transition-colors duration-150 hover:bg-accent"
        :class="active && 'bg-primary/[0.07]'"
        @keydown="onKeydown"
    >
        <button
            ref="playButton"
            type="button"
            data-song-row-play
            class="flex min-w-0 flex-1 items-center gap-3 text-left"
            :aria-label="`播放 ${song.name}`"
            @click="emit('play', song)"
        >
            <span
                v-if="index !== undefined"
                class="w-4 shrink-0 text-center text-[11px] tabular-nums text-subtle"
                :class="active && 'text-primary'"
            >
                <AppEqualizer
                    v-if="active"
                    :playing="player.playing"
                    :bars="3"
                    class="mx-auto text-primary"
                />
                <template v-else>{{ index + 1 }}</template>
            </span>

            <span v-if="showCover" class="relative h-8 w-8 shrink-0">
                <AppCover :src="cover" :alt="song.al.name" rounded="sm" class="h-full w-full" />
                <span
                    class="absolute inset-0 grid place-items-center rounded-sm bg-black/35 text-white opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100"
                >
                    <Play :size="12" fill="currentColor" class="ml-0.5" />
                </span>
            </span>

            <span class="min-w-0 flex-1">
                <span
                    class="block truncate text-[13px] font-medium"
                    :class="active ? 'text-primary' : 'text-foreground'"
                >
                    {{ song.name }}
                </span>
                <span class="mt-0.5 block truncate text-[11px] text-muted-foreground">
                    {{ artists }}
                </span>
            </span>

            <span
                v-if="showAlbum"
                class="hidden w-40 shrink-0 truncate text-[11px] text-muted-foreground lg:block"
            >
                {{ song.al.name }}
            </span>
        </button>

        <button
            type="button"
            class="press grid h-6 w-6 shrink-0 place-items-center rounded-sm"
            :class="
                liked
                    ? 'text-primary'
                    : 'text-subtle opacity-0 hover:text-foreground group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100'
            "
            :aria-label="liked ? '取消喜欢' : '喜欢'"
            @click="emit('like', song)"
        >
            <Heart :size="13" :fill="liked ? 'currentColor' : 'none'" />
        </button>

        <span class="w-9 shrink-0 text-right text-[11px] tabular-nums text-subtle">
            {{ formatTime(song.dt / 1000) }}
        </span>

        <div
            class="shrink-0 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100"
        >
            <AppMenu ref="menuRef" :items="menuItems" @select="emit('menu', $event, song)">
                <template #trigger>
                    <button
                        type="button"
                        aria-label="更多操作"
                        class="grid h-6 w-6 place-items-center rounded-sm text-muted-foreground hover:bg-accent"
                    >
                        <MoreHorizontal :size="14" />
                    </button>
                </template>
            </AppMenu>
        </div>
    </div>
</template>
