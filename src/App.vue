<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue"
import { useRoute } from "vue-router"
import { isTauri } from "@tauri-apps/api/core"
import { listen, type UnlistenFn } from "@tauri-apps/api/event"
import { Toaster } from "vue-sonner"
import TitleBar from "@/components/shell/TitleBar.vue"
import CommandPalette from "@/components/shell/CommandPalette.vue"
import {
    applyTheme,
    getThemeSync,
    loadAppearance,
    loadConfig,
    loadTheme,
    watchSystemTheme,
} from "@/lib/store"
import { next, player, prev, toggle } from "@/lib/player"
import { trackKey } from "@/lib/providers"
import { setTrayState, syncCloseToTray } from "@/lib/desktop"
import { disposeTaskbarLyrics, initTaskbarLyrics } from "@/lib/taskbarLyrics"
import { disposeListeningStats, initListeningStats } from "@/lib/listeningStats"
import { applyCustomization, installCustomizeApi } from "@/lib/customize"
import { webUiManager } from "@/lib/plugins"
import "vue-sonner/style.css"

const route = useRoute()
const onSplash = computed(() => route.name === "splash")
const onPlayer = computed(() => route.name === "player")
const palette = ref(false)
let paletteTrigger: HTMLElement | null = null

function openPalette() {
    const active = document.activeElement
    paletteTrigger = active instanceof HTMLElement ? active : null
    palette.value = true
}

const transitionName = ref<"page" | "show-player" | "hide-player">("page")
watch(
    () => route.matched[0],
    (current, previous) => {
        transitionName.value =
            current?.name === "player"
                ? "show-player"
                : previous?.name === "player"
                  ? "hide-player"
                  : "page"
    },
    { flush: "sync" },
)

const toastOptions = { closeButtonAriaLabel: "关闭通知" }

function makeLeavingPageInert(el: Element) {
    el.setAttribute("inert", "")
}

installCustomizeApi()

function onKeydown(e: KeyboardEvent) {
    if (
        !onSplash.value &&
        !e.repeat &&
        !e.isComposing &&
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === "k"
    ) {
        e.preventDefault()
        if (palette.value) palette.value = false
        else openPalette()
    }
}

// 首帧用 localStorage 同步缓存立即上色，避免启动闪烁
applyTheme(getThemeSync())
watchSystemTheme()

let unlistenTray: UnlistenFn[] = []
let stopTrayStateWatch: (() => void) | undefined

onMounted(async () => {
    window.addEventListener("keydown", onKeydown)
    try {
        const config = await loadConfig()
        applyTheme(await loadTheme())
        applyCustomization(await loadAppearance())
        void syncCloseToTray(config.closeToTray).catch(() => {})
    } catch {
        // 无 Tauri Store 的浏览器保留首帧外观及快捷键。
    }
    if (isTauri()) {
        try {
            unlistenTray = await Promise.all([
                listen("flozen:tray-toggle", () => toggle()),
                listen("flozen:tray-prev", () => prev()),
                listen("flozen:tray-next", () => next()),
            ])
        } catch {
            // 托盘事件不可用时忽略，不影响主界面
        }
        stopTrayStateWatch = watch(
            () =>
                [
                    player.currentSong ? trackKey(player.currentSong) : "",
                    player.currentSong?.name ?? "",
                    player.currentSong?.ar?.map((artist) => artist.name).join(" / ") ?? "",
                    player.playing,
                ] as const,
            ([, title, artist, playing]) => {
                void setTrayState({
                    title: title || undefined,
                    artist: artist || undefined,
                    playing,
                }).catch(() => {})
            },
            { immediate: true },
        )
    }
    void webUiManager.refresh()
    void initTaskbarLyrics()
    void initListeningStats()
})

onBeforeUnmount(() => {
    window.removeEventListener("keydown", onKeydown)
    for (const stop of unlistenTray) stop()
    unlistenTray = []
    stopTrayStateWatch?.()
    disposeTaskbarLyrics()
    disposeListeningStats()
})
</script>

<template>
    <div class="app-root" :inert="palette || undefined">
        <!-- 固定高度的标题栏槽位：播放页的 overlay 标题栏也保留占位，避免 app-body 高度突变 -->
        <div v-if="!onSplash" class="titlebar-slot">
            <TitleBar :overlay="onPlayer" @search="openPalette" />
        </div>
        <div class="app-body">
            <RouterView v-slot="{ Component }">
                <Transition :name="transitionName" @before-leave="makeLeavingPageInert">
                    <component :is="Component" />
                </Transition>
            </RouterView>
        </div>
    </div>

    <CommandPalette v-if="!onSplash" v-model="palette" :return-focus="paletteTrigger" />
    <Toaster
        position="bottom-right"
        :duration="1600"
        :visible-toasts="3"
        close-button
        close-button-position="top-right"
        :toast-options="toastOptions"
    />
</template>

<style>
.app-root {
    position: relative;
    display: flex;
    flex-direction: column;
    width: 100vw;
    height: 100vh;
    overflow: hidden;
    background: var(--bg);
}

.titlebar-slot {
    position: relative;
    z-index: 400;
    height: var(--titlebar-h);
    flex-shrink: 0;
}

.app-body {
    position: relative;
    display: flex;
    flex: 1;
    min-height: 0;
}

/* vue-sonner 使用语义 token，跟随主题 */
:root {
    --normal-bg: var(--surface);
    --normal-text: var(--fg);
    --normal-border: var(--sep);
}

/* 提示条靠右下角悬浮，不拦截正文点击；只有关闭/操作按钮可点 */
[data-sonner-toaster] {
    pointer-events: none;
}

[data-sonner-toaster] [data-close-button],
[data-sonner-toaster] [data-button] {
    pointer-events: auto;
}

[data-sonner-toaster] [data-sonner-toast] [data-close-button] {
    width: 24px;
    height: 24px;
    color: var(--fg-2);
    background: var(--surface);
    border-color: var(--sep-strong);
}

[data-sonner-toaster] [data-sonner-toast] [data-close-button]:hover {
    color: var(--fg);
    background: var(--surface-hover);
    border-color: var(--sep-strong);
}

[data-sonner-toaster] [data-sonner-toast] [data-close-button]:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
}
</style>
