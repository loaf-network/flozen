<script setup lang="ts">
import { computed } from "vue"
import { RouterLink } from "vue-router"
import { RefreshCw } from "@lucide/vue"
import AppButton from "@/components/kit/AppButton.vue"
import SectionHeader from "@/components/kit/SectionHeader.vue"
import PlaylistCard from "./PlaylistCard.vue"
import type { NcmRecommendedPlaylist } from "@/lib/api/ncm"
import type { RecommendationAudience, RecommendationState } from "./types"

const props = defineProps<{
    audience: RecommendationAudience
    status: RecommendationState["status"]
    playlists: readonly NcmRecommendedPlaylist[]
    busy: boolean
}>()

const emit = defineEmits<{ refresh: [] }>()
const statusText = computed(() => {
    if (props.status === "loading") {
        return props.audience === "pending" ? "正在读取账号状态…" : "正在加载推荐歌单…"
    }
    if (props.status === "unavailable") {
        return "当前音源暂不支持推荐歌单，安装并启用网易云音乐插件后可查看。"
    }
    if (props.status === "empty") {
        return props.audience === "account"
            ? "网易云音乐暂未返回你的推荐歌单，可稍后刷新。"
            : "暂无公开推荐歌单，可稍后刷新。"
    }
    if (props.status === "error") {
        return props.audience === "account"
            ? "暂时无法获取你的推荐，请检查网络后重试。"
            : "公开推荐加载失败，请检查网络后重试。"
    }
    return props.playlists.length ? "" : "本次只推荐了一张歌单，已在上方展示。"
})
</script>

<template>
    <section class="section" data-section="recommended" aria-label="推荐歌单">
        <SectionHeader :title="audience === 'account' ? '为你推荐' : '推荐歌单'">
            <template #trailing>
                <AppButton
                    v-if="audience !== 'pending' && status !== 'unavailable'"
                    size="sm"
                    variant="plain"
                    :aria-disabled="busy"
                    @click="emit('refresh')"
                >
                    <template #icon>
                        <RefreshCw :size="14" aria-hidden="true" />
                    </template>
                    {{ busy ? "加载中…" : status === "error" ? "重试" : "刷新" }}
                </AppButton>
            </template>
        </SectionHeader>

        <p
            v-if="audience === 'guest' && status !== 'unavailable'"
            class="t-body recommendation-note"
        >
            <RouterLink to="/app/settings/plugins?account=netease">登录网易云音乐</RouterLink
            >，查看你的每日推荐。
        </p>

        <div role="status" :class="statusText ? 't-body recommendation-status' : 'sr-only'">
            {{ statusText || (busy ? "正在刷新推荐歌单…" : "已加载推荐歌单。") }}
            <RouterLink v-if="status === 'unavailable'" to="/app/settings/plugins">
                前往插件设置
            </RouterLink>
            <template v-if="status === 'error' && audience === 'account'">
                登录过期时，请到<RouterLink to="/app/settings/plugins?account=netease"
                    >账号设置</RouterLink
                >重新登录。
            </template>
        </div>

        <div v-if="status === 'loading'" class="playlist-grid loading-grid" aria-hidden="true">
            <div v-for="index in 6" :key="index" class="playlist-placeholder" />
        </div>
        <ul v-else-if="playlists.length" role="list" class="playlist-grid">
            <li v-for="item in playlists" :key="item.id" class="min-w-0">
                <PlaylistCard v-bind="item" />
            </li>
        </ul>
    </section>
</template>

<style scoped>
.recommendation-note {
    margin-bottom: 12px;
    color: var(--fg-2);
}

.recommendation-note a,
.recommendation-status a {
    display: inline-block;
    min-height: 28px;
    align-content: center;
    border-radius: var(--radius-sm);
    color: var(--fg);
    text-decoration: underline;
    text-underline-offset: 0.16em;
}

.recommendation-status {
    padding: 12px 16px;
    border: 1px solid var(--sep);
    border-radius: var(--radius-lg);
    background: var(--surface);
    color: var(--fg-2);
}

.playlist-grid {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 16px;
}

.loading-grid {
    margin-top: 12px;
}

.playlist-placeholder {
    aspect-ratio: 1;
    border-radius: var(--radius-lg);
    background: var(--surface-2);
}

@container home (max-width: 56rem) {
    .playlist-grid {
        grid-template-columns: repeat(4, minmax(0, 1fr));
    }

    .playlist-placeholder:nth-child(n + 5) {
        display: none;
    }
}

@container home (max-width: 38rem) {
    .playlist-grid {
        grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    .playlist-placeholder:nth-child(n + 4) {
        display: none;
    }
}

@container home (max-width: 28rem) {
    .playlist-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .playlist-placeholder:nth-child(n + 3) {
        display: none;
    }
}
</style>
