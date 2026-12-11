<script setup lang="ts">
import { computed } from "vue"
import { RouterLink } from "vue-router"
import { ArrowRight, Search } from "@lucide/vue"
import AppCover from "@/components/kit/AppCover.vue"
import type { NcmRecommendedPlaylist } from "@/lib/api/ncm"
import type { RecommendationAudience } from "./types"

const props = defineProps<{
    audience: RecommendationAudience
    featured: NcmRecommendedPlaylist | null
}>()

const coverSrc = computed(() => {
    const cover = props.featured?.cover
    return cover && !cover.includes("?") ? `${cover}?param=400y400` : cover
})
</script>

<template>
    <section class="section banner" data-section="featured" aria-labelledby="home-feature-title">
        <div class="banner-copy">
            <p class="banner-kicker t-callout">
                {{
                    !featured ? "网易云音乐" : audience === "account" ? "今日为你推荐" : "公开推荐"
                }}
            </p>
            <h1 id="home-feature-title" class="t-display banner-title" :title="featured?.name">
                {{ featured?.name ?? "发现音乐" }}
            </h1>
            <p class="t-body banner-description">
                {{
                    featured
                        ? audience === "account"
                            ? "来自你的网易云音乐每日推荐。"
                            : "来自网易云音乐的公开推荐。"
                        : "从搜索开始，找到想听的歌。"
                }}
            </p>
            <RouterLink
                class="banner-action t-body"
                :to="featured ? `/app/playlists/${featured.id}` : '/app/search'"
            >
                <Search v-if="!featured" :size="15" aria-hidden="true" />
                {{ featured ? "打开歌单" : "搜索音乐" }}
                <ArrowRight v-if="featured" :size="15" aria-hidden="true" />
            </RouterLink>
        </div>

        <div class="banner-art" aria-hidden="true">
            <AppCover :src="coverSrc" rounded="lg" :icon-size="28" class="banner-cover" />
        </div>
    </section>
</template>

<style scoped>
.banner {
    display: grid;
    grid-template-columns: minmax(0, 1fr) clamp(72px, 26%, 200px);
    align-items: center;
    gap: 24px;
    padding: 24px 32px;
    border: 1px solid var(--sep);
    border-radius: var(--radius-xl);
    background: var(--surface);
}

.banner-copy {
    min-width: 0;
}

.banner-kicker,
.banner-description {
    color: var(--fg-2);
}

.banner-kicker {
    font-weight: 600;
}

.banner-title {
    display: -webkit-box;
    margin-block: 8px;
    max-width: 32rem;
    overflow: hidden;
    overflow-wrap: anywhere;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
}

.banner-action {
    display: inline-flex;
    min-height: 36px;
    align-items: center;
    justify-content: center;
    gap: 8px;
    margin-top: 16px;
    padding-inline: 12px;
    border: 1px solid var(--fg);
    border-radius: var(--radius-md);
    background: var(--fg);
    color: var(--surface);
    font-weight: 600;
    transition: background-color var(--dur-2) var(--ease-out);
}

.banner-action:hover {
    background: color-mix(in oklab, var(--fg) 88%, var(--surface));
}

/* 静止唱片只露出一侧，让封面保持视觉焦点。 */
.banner-art {
    position: relative;
    isolation: isolate;
}

.banner-art::before {
    position: absolute;
    z-index: -1;
    inset-block: 4%;
    inset-inline-end: 0;
    aspect-ratio: 1;
    border: 1px solid var(--sep-strong);
    border-radius: 50%;
    background: var(--surface-2);
    content: "";
}

.banner-cover {
    width: 86%;
    aspect-ratio: 1;
    box-shadow: var(--shadow-1);
}

@container home (max-width: 36rem) {
    .banner {
        gap: 16px;
        padding: 16px;
    }
}

@container home (max-width: 19rem) {
    .banner {
        grid-template-columns: minmax(0, 1fr);
    }

    .banner-art {
        grid-row: 1;
        width: 96px;
    }
}

@media (prefers-reduced-motion: reduce) {
    .banner-action {
        transition: none;
    }
}
</style>
