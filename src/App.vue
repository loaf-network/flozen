<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue"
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
        <TitleBar v-if="!onSplash" :overlay="onPlayer" @search="palette = true" />
        <div class="app-body">
            <RouterView />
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
