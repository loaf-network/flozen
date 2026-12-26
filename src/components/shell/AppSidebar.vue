<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from "vue"
import { useRoute, useRouter } from "vue-router"
import {
    Headphones,
    FileMusic,
    Home,
    ListMusic,
    RefreshCw,
    Search,
    Settings,
    PanelLeftClose,
    PanelLeftOpen,
} from "@lucide/vue"
import { loadConfig, ncmSession } from "@/lib/store"
import { getMyPlaylists } from "@/lib/ncmActions"
import { coverUrl } from "@/lib/covers"
import {
    loadLocalLibrary,
    localLiked,
    localPlaylists,
    toLikedPlaylistSimple,
    toLocalPlaylistSimple,
} from "@/lib/localLibrary"
import type { PlaylistSimple } from "@/lib/api"
import {
    formatListeningDuration,
    getTodayCompletedCount,
    getTodayListeningSeconds,
    listeningStatsSettings,
} from "@/lib/listeningStats"
import AppIconButton from "@/components/kit/AppIconButton.vue"
import AppButton from "@/components/kit/AppButton.vue"
import AppCover from "@/components/kit/AppCover.vue"
import AppTooltip from "@/components/kit/AppTooltip.vue"

const props = defineProps<{ collapsed: boolean }>()
const emit = defineEmits<{ toggle: [] }>()

const route = useRoute()
const router = useRouter()

const profile = computed(() => ncmSession.profile)
const playlists = shallowRef<PlaylistSimple[]>([])
const loading = ref(false)
const failed = ref(false)
let request = 0

const nav = [
    { to: "/app", label: "首页", icon: Home, exact: true },
    { to: "/app/search", label: "搜索", icon: Search, exact: false },
    { to: "/app/local", label: "本地音乐", icon: FileMusic, exact: false },
    { to: "/app/playlists", label: "歌单", icon: ListMusic, exact: false },
]

function isActive(to: string, exact: boolean) {
    if (exact) return route.path === to
    return route.path === to || route.path.startsWith(`${to}/`)
}

const localItems = computed<PlaylistSimple[]>(() => {
    const items = localPlaylists.map(toLocalPlaylistSimple)
    if (localLiked.length) items.unshift(toLikedPlaylistSimple())
    return items
})

const displayPlaylists = computed(() =>
    [...localItems.value, ...playlists.value.filter((p) => p.id !== 0)].slice(0, 40),
)

const todayListeningLabel = computed(
    () =>
        `今日听歌 ${formatListeningDuration(getTodayListeningSeconds())}，完整听歌 ${getTodayCompletedCount()} 次`,
)
const showListeningTime = computed(
    () => listeningStatsSettings.enabled && listeningStatsSettings.sidebar,
)
const onListeningStats = computed(() => route.path === "/app/settings/listening-stats")
const settingsNavActive = computed(
    () => route.path.startsWith("/app/settings") && !onListeningStats.value,
)

async function load(force = false) {
    const revision = ++request
    void loadLocalLibrary()
    if (props.collapsed) {
        loading.value = false
        return
    }
    if (!ncmSession.cookie || !profile.value?.userId) {
        loading.value = false
        return
    }
    loading.value = playlists.value.length === 0
    failed.value = false
    try {
        const result = await getMyPlaylists(force)
        if (revision === request) playlists.value = result
    } catch {
        if (revision === request) failed.value = true
    } finally {
        if (revision === request) loading.value = false
    }
}

watch(
    [() => ncmSession.cookie, () => profile.value?.userId],
    () => {
        playlists.value = []
        failed.value = false
        void load()
    },
    { immediate: true },
)
watch(
    () => props.collapsed,
    () => void load(),
)
onBeforeUnmount(() => request++)
if (!ncmSession.ready) void loadConfig().catch(() => {})

function openPlaylist(id: number) {
    router.push(`/app/playlists/${id}`)
}
</script>

<template>
    <aside class="sidebar" :class="props.collapsed && 'sidebar--collapsed'">
        <div class="side-head" :inert="props.collapsed">
            <span class="side-label">音乐库</span>
            <AppIconButton label="收起侧边栏" size="xs" @click="emit('toggle')">
                <PanelLeftClose :size="14" />
            </AppIconButton>
        </div>

        <nav class="nav scroll-area" aria-label="音乐库">
            <div class="group">
                <AppTooltip
                    v-for="item in nav"
                    :key="item.to"
                    :content="item.label"
                    side="right"
                    :disabled="!props.collapsed"
                    class="nav-trigger"
                >
                    <RouterLink
                        :to="item.to"
                        class="nav-item"
                        :class="isActive(item.to, item.exact) && 'is-active'"
                        :aria-label="props.collapsed ? item.label : undefined"
                        :aria-current="isActive(item.to, item.exact) ? 'page' : undefined"
                    >
                        <component :is="item.icon" :size="16" class="shrink-0" aria-hidden="true" />
                        <span class="nav-label">{{ item.label }}</span>
                    </RouterLink>
                </AppTooltip>
            </div>

            <div class="group group--playlists" :inert="props.collapsed">
                <div class="group-inner">
                    <div class="group-head">
                        <span class="group-label">我的歌单</span>
                        <AppIconButton
                            label="刷新歌单"
                            size="sm"
                            :disabled="!profile || loading"
                            @click="load(true)"
                        >
                            <RefreshCw :size="13" />
                        </AppIconButton>
                    </div>

                    <div v-if="loading" class="space-y-1 px-1">
                        <div v-for="i in 5" :key="i" class="flex h-8 items-center gap-2">
                            <div class="skeleton h-6 w-6 rounded-sm" />
                            <div class="skeleton h-2.5 flex-1 rounded-xs" />
                        </div>
                    </div>

                    <template v-else>
                        <button
                            v-for="p in displayPlaylists"
                            :key="`${p.providerId ?? 'netease'}-${p.id}`"
                            type="button"
                            class="nav-item nav-item--sub"
                            :class="route.path === `/app/playlists/${p.id}` && 'is-active'"
                            @click="openPlaylist(p.id)"
                        >
                            <AppCover
                                :src="coverUrl(p.coverImgUrl, 60, p.providerId)"
                                :alt="p.name"
                                rounded="xs"
                                class="h-6 w-6 shrink-0"
                            />
                            <span class="truncate">{{ p.name }}</span>
                            <span class="ml-auto shrink-0 text-[10px] tabular-nums text-subtle">
                                {{ p.trackCount }}
                            </span>
                        </button>
                    </template>

                    <p
                        v-if="!loading && (failed || !displayPlaylists.length)"
                        class="empty-hint"
                        role="status"
                    >
                        {{ failed ? "歌单加载失败" : profile ? "暂无歌单" : "登录后显示你的歌单" }}
                    </p>
                </div>
            </div>
        </nav>

        <div class="foot">
            <AppTooltip
                v-if="props.collapsed"
                content="设置"
                side="right"
                :disabled="!props.collapsed"
                class="nav-trigger"
            >
                <RouterLink
                    to="/app/settings"
                    class="nav-item"
                    :class="settingsNavActive && 'is-active'"
                    :aria-label="props.collapsed ? '设置' : undefined"
                >
                    <Settings :size="16" class="shrink-0" aria-hidden="true" />
                    <span class="nav-label">设置</span>
                </RouterLink>
            </AppTooltip>

            <div class="account-row">
                <button
                    type="button"
                    class="account"
                    :class="props.collapsed && 'account--collapsed'"
                    :aria-label="
                        props.collapsed
                            ? profile
                                ? '网易云账号设置'
                                : '登录网易云音乐'
                            : undefined
                    "
                    @click="router.push('/app/settings/plugins?account=netease')"
                >
                    <span class="avatar" aria-hidden="true">
                        <img v-if="profile?.avatarUrl" :src="profile.avatarUrl" alt="" />
                        <span v-else>{{ profile ? profile.nickname.slice(0, 1) : "?" }}</span>
                    </span>
                    <span class="account-text">
                        <span class="block truncate text-[12px] font-medium">
                            {{ profile?.nickname ?? "未登录" }}
                        </span>
                        <span class="block truncate text-[10px] text-subtle">
                            {{ profile ? "网易云音乐" : "点击登录账号" }}
                        </span>
                    </span>
                </button>

                <AppTooltip
                    v-if="showListeningTime && !props.collapsed"
                    :content="`${todayListeningLabel}，打开听歌统计`"
                >
                    <AppButton
                        variant="ghost"
                        size="sm"
                        class="listening-pill"
                        :class="onListeningStats && 'is-active'"
                        :aria-label="`${todayListeningLabel}，打开听歌统计`"
                        :aria-current="onListeningStats ? 'page' : undefined"
                        @click="router.push('/app/settings/listening-stats')"
                    >
                        <template #icon>
                            <Headphones :size="13" aria-hidden="true" />
                        </template>
                        今日 {{ formatListeningDuration(getTodayListeningSeconds()) }} · 完整听歌
                        {{ getTodayCompletedCount() }} 次
                    </AppButton>
                </AppTooltip>

                <AppTooltip v-if="!props.collapsed" content="设置">
                    <AppIconButton
                        label="设置"
                        size="sm"
                        class="settings-mini"
                        :active="settingsNavActive"
                        @click="router.push('/app/settings')"
                    >
                        <Settings :size="15" aria-hidden="true" />
                    </AppIconButton>
                </AppTooltip>
            </div>

            <div class="foot-toggle" :inert="!props.collapsed">
                <div class="foot-toggle-inner">
                    <AppIconButton label="展开侧边栏" size="sm" @click="emit('toggle')">
                        <PanelLeftOpen :size="15" />
                    </AppIconButton>
                </div>
            </div>
        </div>
    </aside>
</template>

<style scoped>
.sidebar {
    display: flex;
    flex-direction: column;
    width: var(--sidebar-w);
    flex-shrink: 0;
    height: 100%;
    overflow: hidden;
    background: var(--surface);
    border-right: 1px solid var(--sep);
    transition: width var(--dur-3) var(--ease-out);
}

.sidebar--collapsed {
    width: var(--sidebar-w-collapsed);
}

/* 收起后所有行只留图标：内边距收窄到 48px 宽度的正中，而不是瞬间改对齐方式 */
.sidebar--collapsed .nav-item {
    padding: 0 8px;
    gap: 0;
}

.sidebar--collapsed .nav {
    padding: 10px 8px 8px;
    /* 收起态只有导航图标，不需要任何纵向滚动 */
    overflow-y: hidden;
    scrollbar-width: none;
}

/* WebKit/Chromium（WebView2）下同样彻底隐藏收起态滚动条 */
.sidebar--collapsed .nav::-webkit-scrollbar {
    display: none;
    width: 0;
    height: 0;
}

.sidebar--collapsed .foot {
    padding: 6px 8px 8px;
}

.side-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 38px;
    flex-shrink: 0;
    padding: 6px 8px 0 16px;
    overflow: hidden;
    transition:
        height var(--dur-3) var(--ease-out),
        padding-top var(--dur-3) var(--ease-out),
        opacity var(--dur-2) var(--ease-out);
}

.sidebar--collapsed .side-head {
    height: 0;
    padding-top: 0;
    opacity: 0;
}

.side-label {
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.04em;
    color: var(--fg-3);
}

.nav {
    flex: 1;
    min-height: 0;
    padding: 4px 10px 10px;
    /* 宽度 240↔48px 过渡时避免内容横向溢出触发滚动条 */
    overflow-x: hidden;
    scrollbar-gutter: auto;
    transition: padding var(--dur-3) var(--ease-out);
}

.group + .group {
    margin-top: 16px;
}

.group--playlists {
    display: grid;
    grid-template-rows: 1fr;
    transition:
        grid-template-rows var(--dur-3) var(--ease-out),
        margin-top var(--dur-3) var(--ease-out),
        opacity var(--dur-2) var(--ease-out);
}

.group-inner {
    min-height: 0;
    overflow: hidden;
}

.sidebar--collapsed .group--playlists {
    grid-template-rows: 0fr;
    margin-top: 0;
    opacity: 0;
}

.group-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 32px;
    padding: 0 4px 0 10px;
    margin-bottom: 2px;
}

.group-label {
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.04em;
    color: var(--fg-3);
}

.nav-trigger {
    display: flex;
}

.nav-item {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    height: 32px;
    padding: 0 10px;
    border-radius: var(--radius-md);
    font-size: 13px;
    font-weight: 500;
    color: var(--fg-2);
    transition:
        background-color var(--dur-1) var(--ease-out),
        color var(--dur-1) var(--ease-out),
        padding var(--dur-3) var(--ease-out),
        gap var(--dur-3) var(--ease-out);
}

.nav-label {
    min-width: 0;
    max-width: 200px;
    overflow: hidden;
    white-space: nowrap;
    transition:
        max-width var(--dur-3) var(--ease-out),
        opacity var(--dur-2) var(--ease-out);
}

.sidebar--collapsed .nav-label {
    max-width: 0;
    opacity: 0;
}

.nav-item:hover {
    background: color-mix(in oklab, var(--fg) 6%, transparent);
    color: var(--fg);
}

.nav-item.is-active {
    background: var(--accent-soft);
    color: var(--fg);
}

.nav-item.is-active :deep(svg) {
    color: var(--accent);
}

.nav-item--sub {
    height: 34px;
    font-size: 12.5px;
    font-weight: 400;
}

.empty-hint {
    padding: 6px 10px;
    font-size: 11px;
    color: var(--fg-3);
}

.foot {
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 10px 10px;
    border-top: 1px solid var(--sep);
    transition: padding var(--dur-3) var(--ease-out);
}

.account-row {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    margin-top: 2px;
}

.account {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 9px;
    height: 42px;
    padding: 0 8px;
    overflow: hidden;
    border-radius: 7px;
    transition:
        background-color 120ms ease,
        padding var(--dur-3) var(--ease-out),
        gap var(--dur-3) var(--ease-out);
}

.account:hover {
    background: color-mix(in oklab, var(--fg) 6%, transparent);
}

.listening-pill {
    flex-shrink: 0;
    height: 24px;
    padding: 0 7px;
    gap: 4px;
    border-radius: 999px;
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    color: var(--fg-3);
}

.listening-pill:hover {
    color: var(--fg);
}

.listening-pill.is-active,
.listening-pill.is-active:hover {
    background: var(--accent-soft);
    color: var(--fg);
}

.listening-pill.is-active :deep(svg) {
    color: var(--accent);
}

.account--collapsed {
    padding: 0 4px;
    gap: 0;
}

.account-text {
    min-width: 0;
    flex: 1;
    max-width: 200px;
    overflow: hidden;
    white-space: nowrap;
    text-align: left;
    transition:
        max-width var(--dur-3) var(--ease-out),
        opacity var(--dur-2) var(--ease-out);
}

.sidebar--collapsed .account-text {
    max-width: 0;
    opacity: 0;
}

.foot-toggle {
    display: grid;
    grid-template-rows: 0fr;
    margin-top: 0;
    opacity: 0;
    transition:
        grid-template-rows var(--dur-3) var(--ease-out),
        margin-top var(--dur-3) var(--ease-out),
        opacity var(--dur-2) var(--ease-out);
}

.foot-toggle-inner {
    display: flex;
    justify-content: center;
    min-height: 0;
    overflow: hidden;
}

.sidebar--collapsed .foot-toggle {
    grid-template-rows: 1fr;
    margin-top: 2px;
    opacity: 1;
}

.avatar {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    flex-shrink: 0;
    overflow: hidden;
    border-radius: 999px;
    background: color-mix(in oklab, var(--fg) 12%, transparent);
    font-size: 11px;
    font-weight: 600;
    color: var(--fg-2);
}

.avatar img {
    width: 100%;
    height: 100%;
    object-fit: cover;
}
</style>
