<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { useMediaQuery } from "@vueuse/core"
import { useRoute, useRouter } from "vue-router"
import { ChevronLeft, ChevronRight, Minus, Search, Settings, Square, X } from "@lucide/vue"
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

const compact = useMediaQuery("(max-width: 760px)")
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

function onTitlebarDblClick(event: MouseEvent) {
    const target = event.target as HTMLElement | null
    if (target?.closest("button, a, input")) return
    void toggleMaximize()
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
        @dblclick="onTitlebarDblClick"
    >
        <div class="zone zone--left" data-tauri-drag-region>
            <button
                type="button"
                class="brand-mark"
                aria-label="Flozen 首页"
                title="Flozen 首页"
                @click="router.push('/app')"
            >
                <span class="brand-glyph">F</span>
            </button>

            <span class="hairline" aria-hidden="true" />

            <div class="nav-group">
                <button
                    type="button"
                    class="chrome-btn"
                    aria-label="后退"
                    title="后退"
                    :disabled="!canBack"
                    @click="router.back()"
                >
                    <ChevronLeft :size="15" />
                </button>
                <button
                    type="button"
                    class="chrome-btn"
                    aria-label="前进"
                    title="前进"
                    :disabled="!canForward"
                    @click="router.forward()"
                >
                    <ChevronRight :size="15" />
                </button>
            </div>

            <div class="crumb">
                <span class="crumb-title">{{ title }}</span>
            </div>
        </div>

        <div class="drag-fill" data-tauri-drag-region />

        <div class="zone zone--right" data-tauri-drag-region>
            <button
                v-if="showChip"
                type="button"
                class="now-chip"
                :aria-label="`正在播放 ${song?.name}，打开播放页`"
                @click="openPlayer"
            >
                <AppCover :src="cover" alt="" rounded="xs" class="h-[18px] w-[18px] shrink-0" />
                <span class="now-chip-title">{{ song?.name }}</span>
                <span class="now-chip-artist">{{ artists }}</span>
                <AppEqualizer
                    v-if="!compact"
                    :playing="player.playing"
                    :bars="3"
                    class="now-chip-eq shrink-0"
                />
            </button>

            <AppIconButton
                label="全局搜索"
                aria-keyshortcuts="Control+K Meta+K"
                size="sm"
                class="tb-icon"
                @click="emit('search')"
            >
                <Search :size="15" />
            </AppIconButton>
            <AppIconButton
                label="设置"
                size="sm"
                class="tb-icon"
                :active="String(route.name).startsWith('settings')"
                @click="router.push('/app/settings')"
            >
                <Settings :size="15" />
            </AppIconButton>

            <span class="hairline hairline--before-window" aria-hidden="true" />

            <div class="window-controls">
                <button
                    type="button"
                    class="window-btn"
                    aria-label="最小化窗口"
                    title="最小化"
                    @click="minimize"
                >
                    <Minus :size="14" :stroke-width="1.5" />
                </button>
                <button
                    type="button"
                    class="window-btn"
                    aria-label="最大化窗口"
                    title="最大化"
                    @click="toggleMaximize"
                >
                    <Square :size="11" :stroke-width="1.5" />
                </button>
                <button
                    type="button"
                    class="window-btn window-btn--close"
                    aria-label="关闭窗口"
                    title="关闭"
                    @click="closeWindow"
                >
                    <X :size="14" :stroke-width="1.6" />
                </button>
            </div>
        </div>
    </header>
</template>

<style scoped>
.titlebar {
    position: relative;
    z-index: 400;
    display: flex;
    align-items: stretch;
    width: 100%;
    height: var(--titlebar-h);
    flex-shrink: 0;
    padding-left: 10px;
    background: var(--surface);
    border-bottom: 1px solid var(--sep);
    color: var(--fg-2);
    user-select: none;
}

.titlebar--overlay {
    position: absolute;
    inset: 0 0 auto 0;
    background: linear-gradient(to bottom, rgb(0 0 0 / 0.34), rgb(0 0 0 / 0));
    border-bottom: 0;
    color: var(--media-fg-2);
}

.zone {
    display: flex;
    align-items: center;
    min-width: 0;
    height: 100%;
}

.zone--left {
    gap: 8px;
    flex-shrink: 0;
}

.zone--right {
    gap: 2px;
    flex-shrink: 0;
    padding-left: 6px;
}

.drag-fill {
    flex: 1;
    min-width: 16px;
    height: 100%;
}

.hairline {
    width: 1px;
    height: 16px;
    flex-shrink: 0;
    background: var(--sep);
}

.hairline--before-window {
    margin: 0 4px 0 6px;
}

.brand-mark {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    flex-shrink: 0;
    border-radius: 6px;
    background: var(--accent);
    color: var(--accent-fg);
    box-shadow: var(--shadow-1);
    transition:
        opacity var(--dur-1) var(--ease-out),
        transform var(--dur-1) var(--ease-out);
}

.brand-mark:hover {
    opacity: 0.9;
}

.brand-mark:active {
    transform: scale(0.94);
}

.brand-glyph {
    font-size: 13px;
    font-weight: 700;
    line-height: 1;
    letter-spacing: -0.02em;
}

.titlebar--overlay .brand-mark {
    background: rgb(255 255 255 / 0.18);
    color: #fff;
    box-shadow: none;
}

.nav-group {
    display: flex;
    align-items: center;
    gap: 1px;
}

.chrome-btn {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    border-radius: 6px;
    color: var(--fg-2);
    transition:
        background-color var(--dur-1) var(--ease-out),
        color var(--dur-1) var(--ease-out);
}

.chrome-btn:hover:not(:disabled) {
    background: color-mix(in oklab, var(--fg) 8%, transparent);
    color: var(--fg);
}

.chrome-btn:disabled {
    opacity: 0.28;
    pointer-events: none;
}

.titlebar--overlay .chrome-btn {
    color: rgb(255 255 255 / 0.74);
}

.titlebar--overlay .chrome-btn:hover:not(:disabled) {
    background: rgb(255 255 255 / 0.14);
    color: #fff;
}

.crumb {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    margin-left: 3px;
    padding-right: 10px;
}

.crumb-title {
    max-width: 180px;
    overflow: hidden;
    font-size: 12px;
    font-weight: 600;
    line-height: 1;
    letter-spacing: -0.01em;
    color: var(--fg);
    text-overflow: ellipsis;
    white-space: nowrap;
}

.titlebar--overlay .crumb-title {
    color: rgb(255 255 255 / 0.92);
}

.now-chip {
    display: flex;
    align-items: center;
    gap: 6px;
    max-width: 260px;
    height: 26px;
    margin-right: 4px;
    padding: 0 8px 0 4px;
    border: 1px solid var(--sep);
    border-radius: 999px;
    background: var(--surface-2);
    color: var(--fg);
    transition:
        background-color var(--dur-2) var(--ease-out),
        border-color var(--dur-2) var(--ease-out);
}

.now-chip:hover {
    background: var(--surface-hover);
    border-color: var(--sep-strong);
}

.now-chip-title {
    min-width: 0;
    overflow: hidden;
    font-size: 12px;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.now-chip-artist {
    min-width: 0;
    max-width: 96px;
    overflow: hidden;
    font-size: 12px;
    color: var(--fg-2);
    text-overflow: ellipsis;
    white-space: nowrap;
}

.now-chip-eq {
    margin-left: 1px;
    color: var(--accent);
}

.tb-icon {
    color: var(--fg-2);
}

.titlebar--overlay .tb-icon {
    color: rgb(255 255 255 / 0.74);
}

.titlebar--overlay :deep(.tb-icon:hover) {
    background: rgb(255 255 255 / 0.14);
    color: #fff;
}

.window-controls {
    display: flex;
    align-items: stretch;
    height: 100%;
    margin-left: 2px;
}

.window-btn {
    display: grid;
    place-items: center;
    width: 36px;
    height: 100%;
    color: var(--fg-2);
    transition:
        background-color var(--dur-1) var(--ease-out),
        color var(--dur-1) var(--ease-out);
}

.window-btn:hover {
    background: color-mix(in oklab, var(--fg) 8%, transparent);
    color: var(--fg);
}

.window-btn--close:hover {
    background: var(--danger);
    color: var(--media-fg);
}

.titlebar--overlay .window-btn {
    color: var(--media-fg-2);
}

.titlebar--overlay .window-btn:hover {
    background: rgb(255 255 255 / 0.14);
    color: #fff;
}

.titlebar--overlay .window-btn--close:hover {
    background: var(--danger);
    color: var(--media-fg);
}

@media (max-width: 880px) {
    .now-chip {
        max-width: 166px;
    }
    .now-chip-artist {
        display: none;
    }
}

@media (max-width: 760px) {
    .now-chip {
        min-width: 28px;
        justify-content: center;
        padding: 0 4px;
    }
    .now-chip-title {
        display: none;
    }
    .crumb-title {
        max-width: 120px;
    }
}

@media (max-width: 410px) {
    .crumb {
        display: none;
    }
    .drag-fill {
        min-width: 0;
    }
}

@media (prefers-reduced-motion: reduce) {
    .brand-mark,
    .now-chip {
        transition: none;
    }
}
</style>
