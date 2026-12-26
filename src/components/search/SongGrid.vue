<script setup lang="ts">
import SongCard from "./SongCard.vue"
import AppSkeleton from "@/components/kit/AppSkeleton.vue"
import AppSpinner from "@/components/kit/AppSpinner.vue"
import type { SearchSong } from "@/lib/api"
import { trackKey } from "@/lib/providers"

withDefaults(
    defineProps<{
        songs: SearchSong[]
        loading?: boolean
        loadingMore?: boolean
        hasMore?: boolean
        likedIds?: number[]
        likedKeys?: string[]
        showMenu?: boolean
        skeletonCount?: number
        extraMenuItems?: { key: string; label: string; danger?: boolean }[]
    }>(),
    {
        loading: false,
        loadingMore: false,
        hasMore: true,
        likedIds: () => [],
        likedKeys: () => [],
        showMenu: true,
        skeletonCount: 8,
        extraMenuItems: () => [],
    },
)

const emit = defineEmits<{
    play: [song: SearchSong]
    menu: [key: string, song: SearchSong]
}>()
</script>

<template>
    <div>
        <div
            v-if="loading"
            class="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6"
        >
            <div v-for="i in skeletonCount" :key="i">
                <AppSkeleton rounded="lg" class="aspect-square w-full" />
                <AppSkeleton rounded="xs" class="mt-2.5 h-3 w-3/4" />
                <AppSkeleton rounded="xs" class="mt-1.5 h-2.5 w-1/2" />
            </div>
        </div>

        <div
            v-else
            class="stagger grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6"
        >
            <SongCard
                v-for="song in songs"
                :key="trackKey(song)"
                :song="song"
                :liked="likedIds.includes(song.id) || likedKeys.includes(trackKey(song))"
                :show-menu="showMenu"
                :extra-menu-items="extraMenuItems"
                @play="emit('play', $event)"
                @menu="(key, s) => emit('menu', key, s)"
            />
        </div>

        <div v-if="loadingMore" class="flex justify-center py-8 text-muted-foreground">
            <AppSpinner :size="18" />
        </div>
        <p
            v-else-if="!hasMore && songs.length > 0"
            class="py-8 text-center text-[11px] text-subtle"
        >
            已经到底了
        </p>
    </div>
</template>
