<script setup lang="ts">
import { computed } from "vue"
import { Heart, MoreHorizontal, Play } from "@lucide/vue"
import { player, formatTime } from "@/lib/player"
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
    }>(),
    { index: undefined, liked: false, showAlbum: true, showCover: true },
)

const emit = defineEmits<{
    play: [song: SearchSong]
    like: [song: SearchSong]
    menu: [key: string, song: SearchSong]
}>()

const active = computed(() => player.currentSong?.id === props.song.id)
const artists = computed(() => props.song.ar.map((a) => a.name).join(" / ") || "未知歌手")
const cover = computed(() => `${props.song.al.picUrl}?param=120y120`)

const menuItems = computed(() => [
    { key: "next", label: "下一首播放" },
    { key: "queue", label: "加入播放队列" },
    { key: "like", label: props.liked ? "取消喜欢" : "喜欢" },
])
</script>

<template>
    <div
        class="group flex h-12 items-center gap-3 rounded-md px-2 transition-colors duration-150 hover:bg-accent"
        :class="active && 'bg-primary/[0.07]'"
    >
        <button
            type="button"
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
            <AppMenu :items="menuItems" @select="emit('menu', $event, song)">
                <template #trigger>
                    <span
                        class="grid h-6 w-6 place-items-center rounded-sm text-muted-foreground hover:bg-accent"
                    >
                        <MoreHorizontal :size="14" />
                    </span>
                </template>
            </AppMenu>
        </div>
    </div>
</template>
