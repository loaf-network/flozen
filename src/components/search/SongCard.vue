<script setup lang="ts">
import { computed } from "vue"
import { Play, Pause, MoreHorizontal, Heart } from "@lucide/vue"
import { player } from "@/lib/player"
import { trackCover } from "@/lib/covers"
import { trackKey } from "@/lib/providers"
import AppCover from "@/components/kit/AppCover.vue"
import AppMenu from "@/components/kit/AppMenu.vue"
import type { SearchSong } from "@/lib/api"

const props = withDefaults(
    defineProps<{
        song: SearchSong
        liked?: boolean
        showMenu?: boolean
        extraMenuItems?: { key: string; label: string; danger?: boolean }[]
    }>(),
    { liked: false, showMenu: true, extraMenuItems: () => [] },
)

const emit = defineEmits<{
    play: [song: SearchSong]
    menu: [key: string, song: SearchSong]
}>()

const active = computed(() =>
    Boolean(player.currentSong && trackKey(player.currentSong) === trackKey(props.song)),
)
const playing = computed(() => active.value && player.playing)

const artists = computed(() => props.song.ar.map((a) => a.name).join(" / ") || "未知歌手")
const cover = computed(() => trackCover(props.song, 400))

const menuItems = computed(() => [
    { key: "play", label: "立即播放" },
    { key: "next", label: "下一首播放" },
    { key: "queue", label: "加入播放队列" },
    ...props.extraMenuItems,
    { key: "like", label: props.liked ? "取消喜欢" : "喜欢" },
])
</script>

<template>
    <div class="group relative">
        <button
            type="button"
            class="block w-full rounded-lg text-left outline-offset-4"
            :aria-label="`播放 ${song.name}`"
            @click="emit('play', song)"
        >
            <div class="relative aspect-square overflow-hidden rounded-lg bg-muted">
                <AppCover :src="cover" :alt="song.al.name" rounded="lg" class="h-full w-full" />
                <div
                    class="absolute inset-0 bg-black/0 transition-colors duration-200 group-hover:bg-black/20"
                />
                <span
                    class="absolute right-2 bottom-2 grid h-8 w-8 place-items-center rounded-full bg-black/45 text-white shadow-2 backdrop-blur-sm transition-all duration-200"
                    :class="
                        playing || active
                            ? 'translate-y-0 opacity-100'
                            : 'translate-y-1 opacity-0 group-hover:translate-y-0 group-hover:opacity-100'
                    "
                >
                    <Pause v-if="playing" :size="14" fill="currentColor" />
                    <Play v-else :size="14" fill="currentColor" class="ml-0.5" />
                </span>
                <Heart
                    v-if="liked"
                    :size="12"
                    fill="currentColor"
                    class="absolute top-2 left-2 text-white/90 drop-shadow"
                />
            </div>
            <p
                class="mt-2 truncate text-[13px] font-medium transition-colors duration-150"
                :class="active ? 'text-primary' : 'text-foreground'"
            >
                {{ song.name }}
            </p>
            <p class="mt-0.5 truncate text-[11px] text-muted-foreground">{{ artists }}</p>
        </button>

        <div
            v-if="showMenu"
            class="absolute top-1.5 right-1.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100"
        >
            <AppMenu :items="menuItems" @select="emit('menu', $event, song)">
                <template #trigger>
                    <span
                        class="grid h-6 w-6 place-items-center rounded-full bg-black/35 text-white backdrop-blur-sm hover:bg-black/55"
                    >
                        <MoreHorizontal :size="14" />
                    </span>
                </template>
            </AppMenu>
        </div>
    </div>
</template>
