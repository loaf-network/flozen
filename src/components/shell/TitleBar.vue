<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { useRoute, useRouter } from "vue-router"
import { ChevronLeft, ChevronRight, Minus, Search, Settings, Square, X } from "@lucide/vue"
import AppIconButton from "@/components/kit/AppIconButton.vue"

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

const isMac =
    typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.platform ?? "")
const shortcutLabel = isMac ? "⌘K" : "Ctrl K"

const TITLES: Record<string, string> = {
    home: "首页",
    search: "搜索",
    "local-music": "本地音乐",
    playlists: "歌单",
    "playlist-detail": "歌单",
    settings: "设置",
    "settings-loaf": "Loaf 账号",
    "settings-ncm": "网易云账号",
    "settings-appearance": "外观",
    "settings-privacy": "隐私",
    "settings-toolbox": "工具箱",
    "settings-taskbar-lyrics": "任务栏歌词",
    "settings-listening-stats": "听歌统计",
    "settings-plugins": "插件",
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
const settingsActive = computed(() => {
    const name = String(route.name)
    return name.startsWith("settings") && name !== "settings-listening-stats"
})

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
                v-if="!props.overlay"
                type="button"
                class="brand-mark"
                aria-label="Flozen 首页"
                title="Flozen 首页"
                @click="router.push('/app')"
            >
                <span class="brand-logo" aria-hidden="true" />
            </button>

            <span v-if="!props.overlay" class="hairline" aria-hidden="true" />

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
                    v-if="!props.overlay"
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

            <div v-if="!props.overlay" class="crumb">
                <span class="crumb-title">{{ title }}</span>
            </div>
        </div>

        <div class="drag-fill" data-tauri-drag-region />

        <div class="zone zone--right" data-tauri-drag-region>
            <button
                type="button"
                class="search-pill"
                aria-label="全局搜索"
                aria-keyshortcuts="Control+K Meta+K"
                :title="`全局搜索（${shortcutLabel}）`"
                @click="emit('search')"
            >
                <Search
                    :size="14"
                    :stroke-width="1.8"
                    class="search-pill-icon"
                    aria-hidden="true"
                />
                <span class="search-pill-label">搜索歌曲或命令</span>
                <kbd class="search-pill-kbd" aria-hidden="true">{{ shortcutLabel }}</kbd>
            </button>
            <AppIconButton
                label="设置"
                size="sm"
                class="tb-icon"
                :active="settingsActive"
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
    display: flex;
    align-items: center;
    height: 28px;
    flex-shrink: 0;
    padding: 0 4px;
    border-radius: 6px;
    color: var(--fg);
    transition:
        opacity var(--dur-1) var(--ease-out),
        transform var(--dur-1) var(--ease-out);
}

.brand-mark:hover {
    opacity: 0.78;
}

.brand-mark:active {
    transform: scale(0.97);
}

.brand-logo {
    display: block;
    height: 19px;
    aspect-ratio: 777 / 242;
    background-color: currentColor;
    -webkit-mask: url("/flozen-wordmark.png") center / contain no-repeat;
    mask: url("/flozen-wordmark.png") center / contain no-repeat;
}

.titlebar--overlay .brand-mark {
    color: #fff;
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

.tb-icon {
    color: var(--fg-2);
}

.search-pill {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    width: 216px;
    height: 30px;
    flex-shrink: 0;
    margin-right: 4px;
    padding: 0 8px 0 10px;
    border: 1px solid var(--sep);
    border-radius: 999px;
    background: var(--surface-2);
    color: var(--fg-3);
    font-size: 12px;
    line-height: 1;
    text-align: left;
    transition:
        background-color var(--dur-1) var(--ease-out),
        border-color var(--dur-1) var(--ease-out),
        color var(--dur-1) var(--ease-out);
}

.search-pill:hover {
    background: var(--surface-hover);
    border-color: var(--sep-strong);
    color: var(--fg-2);
}

.search-pill:active {
    transform: scale(0.99);
}

.search-pill:focus-visible {
    outline: 2px solid color-mix(in oklab, var(--accent) 55%, transparent);
    outline-offset: 1px;
}

.search-pill-icon {
    flex-shrink: 0;
    color: var(--fg-3);
    transition: color var(--dur-1) var(--ease-out);
}

.search-pill:hover .search-pill-icon {
    color: var(--fg-2);
}

.search-pill-label {
    min-width: 0;
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.search-pill-kbd {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 20px;
    flex-shrink: 0;
    padding: 0 6px;
    border-radius: 6px;
    background: var(--surface);
    box-shadow: inset 0 0 0 1px var(--sep);
    color: var(--fg-3);
    font-family: var(--font-mono);
    font-size: 11px;
    font-weight: 500;
    line-height: 1;
}

.titlebar--overlay .tb-icon {
    color: rgb(255 255 255 / 0.74);
}

.titlebar--overlay .search-pill {
    border-color: rgb(255 255 255 / 0.2);
    background: rgb(255 255 255 / 0.12);
    color: rgb(255 255 255 / 0.82);
    backdrop-filter: blur(12px) saturate(1.4);
}

.titlebar--overlay .search-pill:hover {
    border-color: rgb(255 255 255 / 0.32);
    background: rgb(255 255 255 / 0.2);
    color: #fff;
}

.titlebar--overlay .search-pill-icon {
    color: rgb(255 255 255 / 0.82);
}

.titlebar--overlay .search-pill:hover .search-pill-icon {
    color: #fff;
}

.titlebar--overlay .search-pill-kbd {
    background: rgb(255 255 255 / 0.14);
    box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.22);
    color: rgb(255 255 255 / 0.86);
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

@media (max-width: 760px) {
    .crumb-title {
        max-width: 120px;
    }
}

@media (max-width: 640px) {
    .search-pill {
        justify-content: center;
        width: 30px;
        padding: 0;
    }
    .search-pill-label,
    .search-pill-kbd {
        display: none;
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
    .brand-mark {
        transition: none;
    }
}
</style>
