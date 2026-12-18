<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue"
import { useRoute } from "vue-router"
import { Toaster } from "vue-sonner"
import TitleBar from "@/components/shell/TitleBar.vue"
import NowPlayingBar from "@/components/shell/NowPlayingBar.vue"
import CommandPalette from "@/components/shell/CommandPalette.vue"
import { applyTheme, getThemeSync, loadAppearance, loadTheme, watchSystemTheme } from "@/lib/store"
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

onMounted(async () => {
    window.addEventListener("keydown", onKeydown)
    try {
        applyTheme(await loadTheme())
        applyCustomization(await loadAppearance())
    } catch {
        // 无 Tauri Store 的浏览器保留首帧外观及快捷键。
    }
    void webUiManager.refresh()
})

onBeforeUnmount(() => window.removeEventListener("keydown", onKeydown))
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
        <NowPlayingBar v-if="!onSplash && !onPlayer" />
    </div>

    <CommandPalette v-if="!onSplash" v-model="palette" :return-focus="paletteTrigger" />
    <Toaster position="bottom-center" :duration="2400" :visible-toasts="3" />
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

/* 底部浮层播放条不占布局高度，给可滚动内容留出同样的底部空隙。 */
.app-root:has(.now-playing) .app-main {
    padding-bottom: 96px;
    scroll-padding-bottom: 96px;
}

/* vue-sonner 使用语义 token，跟随主题 */
:root {
    --normal-bg: var(--surface);
    --normal-text: var(--fg);
    --normal-border: var(--sep);
}
</style>
