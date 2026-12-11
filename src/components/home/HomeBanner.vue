<script setup lang="ts">
import { computed } from "vue"
import { ArrowUpRight, Play, Search, Sparkles } from "@lucide/vue"
import AppCover from "@/components/kit/AppCover.vue"
import type { FeaturedPlaylist } from "@/components/home/types"

const props = withDefaults(
    defineProps<{
        greeting: string
        featured?: FeaturedPlaylist | null
    }>(),
    { featured: null },
)

const emit = defineEmits<{
    open: [id: number]
    search: []
}>()

const coverSrc = computed(() => {
    if (!props.featured?.cover) return null
    const cover = props.featured.cover
    return cover.includes("?") ? cover : `${cover}?param=400y400`
})

const plays = computed(() => {
    const n = props.featured?.playCount ?? 0
    if (n <= 0) return ""
    if (n >= 100_000_000) return `${(n / 100_000_000).toFixed(1)} 亿`
    if (n >= 10_000) return `${(n / 10_000).toFixed(1)} 万`
    return String(n)
})
</script>

<template>
    <section class="banner" aria-label="每日推荐">
        <div class="banner-rings" aria-hidden="true">
            <span />
            <span />
            <span />
        </div>

        <div class="relative z-10 min-w-0 flex-1">
            <p class="banner-eyebrow">
                <Sparkles :size="12" aria-hidden="true" />
                每日发现
            </p>
            <h1 class="t-display mt-2 max-w-xl text-primary-foreground">
                {{ greeting }}
            </h1>
            <p class="banner-subtitle">从每日推荐、新歌速递与排行榜里，挑一首属于此刻的歌。</p>
            <div class="mt-5 flex flex-wrap items-center gap-2">
                <button
                    v-if="featured"
                    type="button"
                    class="banner-btn banner-btn--primary press"
                    @click="emit('open', featured.id)"
                >
                    <Play :size="14" fill="currentColor" aria-hidden="true" />
                    播放今日推荐
                </button>
                <button
                    type="button"
                    class="banner-btn banner-btn--ghost press"
                    @click="emit('search')"
                >
                    <Search :size="14" aria-hidden="true" />
                    搜索音乐
                </button>
            </div>
        </div>

        <button
            v-if="featured"
            type="button"
            class="banner-feature press"
            :aria-label="`打开歌单 ${featured.name}`"
            @click="emit('open', featured.id)"
        >
            <AppCover
                :src="coverSrc"
                :alt="featured.name"
                rounded="xl"
                :icon-size="30"
                class="banner-cover"
            />
            <span
                class="mt-3 flex items-center gap-1 text-[12px] font-medium text-primary-foreground/90"
            >
                <span class="truncate">{{ featured.name }}</span>
                <ArrowUpRight :size="13" class="shrink-0" aria-hidden="true" />
            </span>
            <span
                v-if="plays"
                class="mt-0.5 block text-[10px] tabular-nums text-primary-foreground/65"
            >
                {{ plays }} 次播放
            </span>
        </button>
    </section>
</template>

<style scoped>
.banner {
    position: relative;
    display: flex;
    align-items: center;
    gap: 28px;
    min-height: 224px;
    padding: 28px 32px;
    overflow: hidden;
    border-radius: var(--radius-2xl);
    background:
        radial-gradient(
            circle at 86% 16%,
            color-mix(in oklab, var(--accent-fg) 18%, transparent),
            transparent 46%
        ),
        radial-gradient(
            circle at 72% 108%,
            color-mix(in oklab, var(--accent-fg) 10%, transparent),
            transparent 42%
        ),
        var(--accent);
    box-shadow: 0 14px 40px -24px color-mix(in oklab, var(--accent) 70%, transparent);
}

.banner-eyebrow {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: color-mix(in oklab, var(--accent-fg) 82%, transparent);
}

.banner-subtitle {
    max-width: 34rem;
    margin-top: 8px;
    font-size: 13px;
    line-height: 19px;
    color: color-mix(in oklab, var(--accent-fg) 78%, transparent);
}

.banner-rings {
    position: absolute;
    inset: 0;
    pointer-events: none;
}

.banner-rings span {
    position: absolute;
    border: 1px solid color-mix(in oklab, var(--accent-fg) 12%, transparent);
    border-radius: 999px;
}

.banner-rings span:nth-child(1) {
    width: 320px;
    height: 320px;
    right: -64px;
    top: -120px;
}

.banner-rings span:nth-child(2) {
    width: 220px;
    height: 220px;
    right: -14px;
    top: -70px;
}

.banner-rings span:nth-child(3) {
    width: 420px;
    height: 420px;
    left: 38%;
    bottom: -320px;
}

.banner-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    height: 36px;
    padding: 0 16px;
    border-radius: var(--radius-md);
    font-size: 13px;
    font-weight: 600;
    transition:
        background-color 160ms cubic-bezier(0.32, 0.72, 0, 1),
        filter 160ms cubic-bezier(0.32, 0.72, 0, 1);
}

.banner-btn--primary {
    background: var(--accent-fg);
    color: var(--accent);
}

.banner-btn--primary:hover {
    filter: brightness(0.94);
}

.banner-btn--ghost {
    border: 1px solid color-mix(in oklab, var(--accent-fg) 32%, transparent);
    color: var(--accent-fg);
}

.banner-btn--ghost:hover {
    background: color-mix(in oklab, var(--accent-fg) 10%, transparent);
}

.banner-feature {
    position: relative;
    z-index: 10;
    width: 184px;
    flex-shrink: 0;
    text-align: left;
}

.banner-cover {
    width: 184px;
    height: 184px;
    border: 1px solid color-mix(in oklab, var(--accent-fg) 24%, transparent);
    box-shadow: 0 18px 36px -18px color-mix(in oklab, var(--accent-fg) 30%, transparent);
}

@media (max-width: 719px) {
    .banner {
        min-height: 0;
        padding: 20px;
        gap: 0;
        border-radius: var(--radius-xl);
    }

    .banner-feature {
        display: none;
    }
}
</style>
