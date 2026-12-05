<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { useRoute, useRouter } from "vue-router"
import { ChevronLeft, ChevronRight, Search, Settings } from "@lucide/vue"
import { player } from "@/lib/player"
import AppIconButton from "@/components/kit/AppIconButton.vue"
import AppCover from "@/components/kit/AppCover.vue"
import AppEqualizer from "@/components/kit/AppEqualizer.vue"

const props = withDefaults(
    defineProps<{
        overlay?: boolean
    }>(),
    { overlay: false },
)

const emit = defineEmits<{
    search: []
}>()

const route = useRoute()
const router = useRouter()

const TITLES: Record<string, string> = {
    home: "首页",
    discover: "发现",
    search: "搜索",
    playlists: "歌单",
    "playlist-detail": "歌单",
    settings: "设置",
    "settings-loaf": "Loaf 账号",
    "settings-ncm": "网易云账号",
    "settings-appearance": "外观",
    "settings-privacy": "隐私",
    "settings-toolbox": "工具箱",
    "settings-about": "关于",
    player: "正在播放",
}

const canBack = ref(false)
const canForward = ref(false)

function syncHistoryState() {
    const state = window.history.state as { back?: string | null; forward?: string | null } | null
    canBack.value = Boolean(state?.back)
    canForward.value = Boolean(state?.forward)
}

watch(() => route.fullPath, syncHistoryState, { immediate: true })

const title = computed(() => TITLES[String(route.name)] ?? "Flozen")
const song = computed(() => player.currentSong)
const cover = computed(() => (song.value ? `${song.value.al.picUrl}?param=80y80` : ""))
const artists = computed(() => song.value?.ar.map((a) => a.name).join(" / ") ?? "")
const showChip = computed(() => Boolean(song.value) && route.name !== "player")

async function minimize() {
    const { getCurrentWindow } = await import("@tauri-apps/api/window")
    await getCurrentWindow().minimize()
}
async function toggleMaximize() {
    const { getCurrentWindow } = await import("@tauri-apps/api/window")
    await getCurrentWindow().toggleMaximize()
}
async function closeWindow() {
    const { getCurrentWindow } = await import("@tauri-apps/api/window")
    await getCurrentWindow().close()
}

function openPlayer() {
    if (route.name !== "player") router.push("/player")
}
</script>

<template>
    <header
        class="titlebar"
        :class="props.overlay ? 'titlebar--overlay' : ''"
        data-tauri-drag-region
    >
        <div class="titlebar-left" data-tauri-drag-region>
            <div class="traffic">
                <button class="tl" aria-label="关闭窗口" @click="closeWindow">
                    <span class="dot dot--close">
                        <svg viewBox="0 0 12 12" aria-hidden="true">
                            <path d="M3.5 3.5l5 5M8.5 3.5l-5 5" />
                        </svg>
                    </span>
                </button>
                <button class="tl" aria-label="最小化窗口" @click="minimize">
                    <span class="dot dot--min">
                        <svg viewBox="0 0 12 12" aria-hidden="true">
                            <path d="M3 6h6" />
                        </svg>
                    </span>
                </button>
                <button class="tl" aria-label="最大化窗口" @click="toggleMaximize">
                    <span class="dot dot--max">
                        <svg viewBox="0 0 12 12" aria-hidden="true">
                            <path d="M3.5 8.5v-5h5" />
                            <path d="M8.5 3.5v5h-5" />
                        </svg>
                    </span>
                </button>
            </div>

            <div class="nav-group">
                <AppIconButton
                    label="后退"
                    size="sm"
                    :disabled="!canBack"
                    class="nav-btn"
                    @click="router.back()"
                >
                    <ChevronLeft :size="15" />
                </AppIconButton>
                <AppIconButton
                    label="前进"
                    size="sm"
                    :disabled="!canForward"
                    class="nav-btn"
                    @click="router.forward()"
                >
                    <ChevronRight :size="15" />
                </AppIconButton>
            </div>
        </div>

        <div class="titlebar-center" data-tauri-drag-region>
            <button
                v-if="showChip"
                type="button"
                class="now-chip"
                :aria-label="`正在播放 ${song?.name}，打开播放页`"
                @click="openPlayer"
            >
                <AppCover
                    :src="cover"
                    :alt="song?.al.name ?? ''"
                    rounded="xs"
                    class="h-4 w-4 shrink-0"
                />
                <span class="min-w-0 truncate text-[11px] font-medium">{{ song?.name }}</span>
                <span class="hidden min-w-0 truncate text-[11px] text-muted-foreground sm:inline">
                    {{ artists }}
                </span>
                <AppEqualizer
                    :playing="player.playing"
                    :bars="3"
                    class="ml-0.5 shrink-0 text-primary"
                />
            </button>
            <span v-else class="title-text">{{ title }}</span>
        </div>

        <div class="titlebar-right" data-tauri-drag-region>
            <AppIconButton label="搜索（⌘K）" size="sm" class="nav-btn" @click="emit('search')">
                <Search :size="15" />
            </AppIconButton>
            <AppIconButton
                label="设置"
                size="sm"
                class="nav-btn"
                :active="String(route.name).startsWith('settings')"
                @click="router.push('/app/settings')"
            >
                <Settings :size="15" />
            </AppIconButton>
        </div>
    </header>
</template>

<style scoped>
.titlebar {
    position: relative;
    z-index: 400;
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    height: var(--titlebar-h);
    flex-shrink: 0;
    padding: 0 10px 0 14px;
    background: var(--bg);
    color: var(--fg-2);
    user-select: none;
}

.titlebar--overlay {
    position: absolute;
    inset: 0 0 auto 0;
    background: linear-gradient(to bottom, rgb(0 0 0 / 0.32), rgb(0 0 0 / 0));
    color: rgb(255 255 255 / 0.82);
}

.titlebar-left,
.titlebar-right {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
}

.titlebar-right {
    justify-content: flex-end;
}

.titlebar-center {
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 0;
    max-width: 380px;
    padding: 0 8px;
}

/* ── traffic lights ── */
.traffic {
    display: flex;
    align-items: center;
    gap: 0;
    margin-left: -4px;
}

.tl {
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    border-radius: 999px;
}

.dot {
    display: grid;
    place-items: center;
    width: 12px;
    height: 12px;
    border-radius: 999px;
    transition: filter 120ms ease;
}

.dot svg {
    width: 12px;
    height: 12px;
    fill: none;
    stroke: rgb(0 0 0 / 0.55);
    stroke-width: 1.2;
    stroke-linecap: round;
    opacity: 0;
    transition: opacity 120ms ease;
}

.traffic:hover .dot svg {
    opacity: 1;
}

.dot--close {
    background: #ff5f57;
}
.dot--min {
    background: #febc2e;
}
.dot--max {
    background: #28c840;
}

.tl:active .dot {
    filter: brightness(0.82);
}

/* ── nav ── */
.nav-group {
    display: flex;
    align-items: center;
    gap: 2px;
}

.nav-btn {
    color: var(--fg-2);
}

.titlebar--overlay .nav-btn {
    color: rgb(255 255 255 / 0.72);
}

.titlebar--overlay .nav-btn:hover {
    background: rgb(255 255 255 / 0.14);
    color: #fff;
}

/* ── center ── */
.title-text {
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.01em;
    color: var(--fg-2);
    white-space: nowrap;
}

.now-chip {
    display: flex;
    align-items: center;
    gap: 6px;
    max-width: 100%;
    height: 24px;
    padding: 0 8px 0 4px;
    border-radius: 999px;
    background: color-mix(in oklab, var(--fg) 6%, transparent);
    color: var(--fg);
    transition:
        background-color 160ms ease,
        transform 120ms cubic-bezier(0.32, 0.72, 0, 1);
}

.now-chip:hover {
    background: color-mix(in oklab, var(--fg) 10%, transparent);
}

.now-chip:active {
    transform: scale(0.98);
}

.titlebar--overlay .now-chip {
    background: rgb(255 255 255 / 0.12);
    color: #fff;
}

.titlebar--overlay .now-chip:hover {
    background: rgb(255 255 255 / 0.18);
}

.titlebar--overlay .now-chip :deep(.text-muted-foreground) {
    color: rgb(255 255 255 / 0.6);
}
</style>
