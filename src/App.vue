<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue"
import { useRoute } from "vue-router"
import { Toaster } from "vue-sonner"
import TitleBar from "@/components/shell/TitleBar.vue"
import CommandPalette from "@/components/shell/CommandPalette.vue"
import { applyTheme, getThemeSync, loadAppearance, loadTheme, watchSystemTheme } from "@/lib/store"
import { applyCustomization, installCustomizeApi } from "@/lib/customize"
import "vue-sonner/style.css"

const route = useRoute()
const onSplash = computed(() => route.name === "splash")
const onPlayer = computed(() => route.name === "player")
const palette = ref(false)

/** 根级路由切换方向：进入播放页 player，退出播放页 player-back，其余 page */
type TransitionName = "page" | "player" | "player-back"
const transitionName = ref<TransitionName>("page")
let previousRouteName = route.name

watch(
    () => route.name,
    () => {
        const enteringPlayer = route.name === "player" && previousRouteName !== "player"
        const leavingPlayer = previousRouteName === "player" && route.name !== "player"
        transitionName.value = enteringPlayer ? "player" : leavingPlayer ? "player-back" : "page"
        previousRouteName = route.name
    },
)

installCustomizeApi()

function onKeydown(e: KeyboardEvent) {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        palette.value = !palette.value
    }
}

// 首帧用 localStorage 同步缓存立即上色，避免启动闪烁
applyTheme(getThemeSync())
watchSystemTheme()

onMounted(async () => {
    // 再用 Tauri Store 的权威值纠正（Store 是主题的唯一数据源）
    applyTheme(await loadTheme())
    // 外观（强调色/玻璃/动效/密度）+ 用户自定义 CSS/JS
    applyCustomization(await loadAppearance())
    window.addEventListener("keydown", onKeydown)
})

onBeforeUnmount(() => window.removeEventListener("keydown", onKeydown))
</script>

<template>
    <div class="app-root">
        <!-- 固定高度的标题栏槽位：播放页的 overlay 标题栏也保留占位，避免 app-body 高度突变 -->
        <div v-if="!onSplash" class="titlebar-slot">
            <TitleBar :overlay="onPlayer" @search="palette = true" />
        </div>
        <div class="app-body">
            <RouterView v-slot="{ Component }">
                <Transition :name="transitionName">
                    <component :is="Component" />
                </Transition>
            </RouterView>
        </div>
    </div>

    <CommandPalette v-if="!onSplash" v-model="palette" />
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

/* vue-sonner 使用语义 token，跟随主题 */
:root {
    --normal-bg: var(--surface);
    --normal-text: var(--fg);
    --normal-border: var(--sep);
}
</style>
