<script setup lang="ts">
import { computed, onMounted, ref } from "vue"
import { useRoute, useRouter } from "vue-router"
import {
    Compass,
    Home,
    ListMusic,
    RefreshCw,
    Search,
    Settings,
    PanelLeftClose,
    PanelLeftOpen,
} from "@lucide/vue"
import { loadConfig } from "@/lib/store"
import { ncmUserPlaylist, type PlaylistSimple, type UserProfile } from "@/lib/api"
import AppIconButton from "@/components/kit/AppIconButton.vue"
import AppCover from "@/components/kit/AppCover.vue"
import AppTooltip from "@/components/kit/AppTooltip.vue"

const props = defineProps<{ collapsed: boolean }>()
const emit = defineEmits<{ toggle: [] }>()

const route = useRoute()
const router = useRouter()

const profile = ref<UserProfile | null>(null)
const playlists = ref<PlaylistSimple[]>([])
const loading = ref(true)
const failed = ref(false)

const nav = [
    { to: "/app", label: "首页", icon: Home, exact: true },
    { to: "/app/discover", label: "发现", icon: Compass, exact: false },
    { to: "/app/search", label: "搜索", icon: Search, exact: false },
    { to: "/app/playlists", label: "歌单", icon: ListMusic, exact: false },
]

function isActive(to: string, exact: boolean) {
    if (exact) return route.path === to
    return route.path === to || route.path.startsWith(`${to}/`)
}

const displayPlaylists = computed(() => playlists.value.filter((p) => p.id !== 0).slice(0, 40))

async function load() {
    loading.value = true
    failed.value = false
    try {
        const cfg = await loadConfig()
        profile.value = cfg.ncmProfile
        if (cfg.ncmProfile?.userId) {
            const res = await ncmUserPlaylist(cfg.ncmProfile.userId, cfg.ncmCookie || undefined)
            playlists.value = res.playlist ?? []
        } else {
            playlists.value = []
        }
    } catch {
        failed.value = true
    } finally {
        loading.value = false
    }
}

onMounted(load)

function openPlaylist(id: number) {
    router.push(`/app/playlists/${id}`)
}
</script>

<template>
    <aside class="sidebar" :class="props.collapsed && 'sidebar--collapsed'">
        <div class="brand">
            <RouterLink to="/app" class="brand-mark" aria-label="Flozen 首页">
                <span class="brand-glyph">F</span>
            </RouterLink>
            <span v-if="!props.collapsed" class="brand-name">Flozen</span>
            <AppIconButton
                v-if="!props.collapsed"
                label="收起侧边栏"
                size="sm"
                class="ml-auto"
                @click="emit('toggle')"
            >
                <PanelLeftClose :size="15" />
            </AppIconButton>
        </div>

        <nav class="nav scroll-area">
            <div class="group">
                <RouterLink
                    v-for="item in nav"
                    :key="item.to"
                    :to="item.to"
                    class="nav-item"
                    :class="isActive(item.to, item.exact) && 'is-active'"
                    :aria-current="isActive(item.to, item.exact) ? 'page' : undefined"
                >
                    <AppTooltip v-if="props.collapsed" :content="item.label" side="right">
                        <component :is="item.icon" :size="16" class="shrink-0" />
                    </AppTooltip>
                    <component :is="item.icon" v-else :size="16" class="shrink-0" />
                    <span v-if="!props.collapsed" class="truncate">{{ item.label }}</span>
                </RouterLink>
            </div>

            <div v-if="!props.collapsed" class="group">
                <div class="group-head">
                    <span class="group-label">我的歌单</span>
                    <AppIconButton label="刷新歌单" size="xs" :disabled="loading" @click="load">
                        <RefreshCw :size="12" :class="loading && 'animate-spin'" />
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
                        :key="p.id"
                        type="button"
                        class="nav-item nav-item--sub"
                        :class="route.path === `/app/playlists/${p.id}` && 'is-active'"
                        @click="openPlaylist(p.id)"
                    >
                        <AppCover
                            :src="p.coverImgUrl ? `${p.coverImgUrl}?param=60y60` : ''"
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

                <p v-if="!loading && displayPlaylists.length === 0" class="empty-hint">
                    {{ failed ? "歌单加载失败" : "登录后显示你的歌单" }}
                </p>
            </div>
        </nav>

        <div class="foot">
            <RouterLink
                to="/app/settings"
                class="nav-item"
                :class="route.path.startsWith('/app/settings') && 'is-active'"
            >
                <Settings :size="16" class="shrink-0" />
                <span v-if="!props.collapsed">设置</span>
            </RouterLink>

            <button
                type="button"
                class="account"
                :class="props.collapsed && 'account--collapsed'"
                @click="router.push('/app/settings/ncm')"
            >
                <span class="avatar">
                    <img v-if="profile?.avatarUrl" :src="profile.avatarUrl" alt="" />
                    <span v-else>{{ profile ? profile.nickname.slice(0, 1) : "?" }}</span>
                </span>
                <span v-if="!props.collapsed" class="min-w-0 flex-1 text-left">
                    <span class="block truncate text-[12px] font-medium">
                        {{ profile?.nickname ?? "未登录" }}
                    </span>
                    <span class="block truncate text-[10px] text-subtle">
                        {{ profile ? "网易云音乐" : "点击登录账号" }}
                    </span>
                </span>
            </button>

            <AppIconButton
                v-if="props.collapsed"
                label="展开侧边栏"
                size="sm"
                class="mx-auto"
                @click="emit('toggle')"
            >
                <PanelLeftOpen :size="15" />
            </AppIconButton>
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
    transition: width 200ms cubic-bezier(0.32, 0.72, 0, 1);
}

.sidebar--collapsed {
    width: 64px;
}

/* 收起后所有行只留图标，居中显示 */
.sidebar--collapsed .brand {
    justify-content: center;
    padding: 0;
}

.sidebar--collapsed .nav-item {
    justify-content: center;
    padding: 0;
}

.sidebar--collapsed .nav {
    padding: 4px 10px 8px;
}

.sidebar--collapsed .foot {
    padding: 6px 10px 8px;
}

.brand {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 44px;
    padding: 0 8px 0 12px;
    flex-shrink: 0;
}

.brand-mark {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    flex-shrink: 0;
    border-radius: 7px;
    background: var(--accent);
    color: #fff;
    box-shadow: 0 1px 2px rgb(0 0 0 / 0.18);
}

.brand-glyph {
    font-size: 13px;
    font-weight: 700;
    line-height: 1;
    letter-spacing: -0.02em;
}

.brand-name {
    font-size: 13px;
    font-weight: 600;
    letter-spacing: -0.01em;
}

.nav {
    flex: 1;
    min-height: 0;
    padding: 4px 8px 8px;
}

.group + .group {
    margin-top: 14px;
}

.group-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 24px;
    padding: 0 4px 0 8px;
    margin-bottom: 2px;
}

.group-label {
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--fg-3);
}

.nav-item {
    display: flex;
    align-items: center;
    gap: 9px;
    width: 100%;
    height: 30px;
    padding: 0 8px;
    border-radius: 6px;
    font-size: 12.5px;
    font-weight: 500;
    color: var(--fg-2);
    transition:
        background-color 120ms ease,
        color 120ms ease;
}

.nav-item:hover {
    background: color-mix(in oklab, var(--fg) 6%, transparent);
    color: var(--fg);
}

.nav-item.is-active {
    background: color-mix(in oklab, var(--fg) 9%, transparent);
    color: var(--fg);
}

.nav-item.is-active :deep(svg) {
    color: var(--accent);
}

.nav-item--sub {
    height: 32px;
    font-size: 12px;
    font-weight: 400;
}

.empty-hint {
    padding: 6px 8px;
    font-size: 11px;
    color: var(--fg-3);
}

.foot {
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 6px 8px 8px;
    border-top: 1px solid var(--sep);
}

.account {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 38px;
    padding: 0 6px;
    margin-top: 2px;
    border-radius: 7px;
    transition: background-color 120ms ease;
}

.account:hover {
    background: color-mix(in oklab, var(--fg) 6%, transparent);
}

.account--collapsed {
    justify-content: center;
    padding: 0;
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
