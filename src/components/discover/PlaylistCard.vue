<script setup lang="ts">
import { computed } from "vue"
import { RouterLink } from "vue-router"
import AppCover from "@/components/kit/AppCover.vue"

const props = withDefaults(
    defineProps<{
        id: number
        name: string
        cover?: string
        playCount?: number
    }>(),
    { cover: undefined, playCount: undefined },
)

const to = computed(() => `/app/playlists/${props.id}`)

// 网易云图片地址统一带尺寸参数，避免拉取原始大图
const src = computed(() => {
    if (!props.cover) return null
    return props.cover.includes("?") ? props.cover : `${props.cover}?param=400y400`
})

// 播放量以万为单位展示（如 12.3万），与网易云客户端一致
const plays = computed(() => {
    const n = props.playCount ?? 0
    if (n <= 0) return ""
    if (n >= 100000000) return `${(n / 100000000).toFixed(1)}亿`
    if (n >= 10000) return `${(n / 10000).toFixed(1)}万`
    return String(n)
})

const label = computed(() =>
    plays.value ? `打开歌单 ${props.name}，播放量 ${plays.value}` : `打开歌单 ${props.name}`,
)
</script>

<template>
    <RouterLink :to="to" class="group block min-w-0 rounded-lg" :aria-label="label">
        <div class="relative aspect-square overflow-hidden rounded-lg">
            <AppCover :src="src" :alt="name" rounded="lg" :icon-size="22" class="h-full w-full" />
            <div
                class="absolute inset-0 rounded-lg bg-foreground/0 transition-colors duration-200 group-hover:bg-foreground/6"
                aria-hidden="true"
            />
        </div>
        <p class="mt-2 line-clamp-2 min-h-9 text-[13px] font-medium leading-[18px] text-foreground">
            {{ name }}
        </p>
        <p class="mt-1 min-h-4 text-[11px] tabular-nums text-subtle">{{ plays }}</p>
    </RouterLink>
</template>
