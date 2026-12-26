<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue"
import { useMediaQuery } from "@vueuse/core"
import { useRoute } from "vue-router"
import AppSidebar from "@/components/shell/AppSidebar.vue"
import NowPlayingBar from "@/components/shell/NowPlayingBar.vue"
import { player } from "@/lib/player"
import { loadConfig, saveConfig } from "@/lib/store"

const route = useRoute()
const narrow = useMediaQuery("(max-width: 819px)")
const collapsed = ref(narrow.value)
const mainEl = ref<HTMLElement>()
const hasPlayer = computed(() => Boolean(player.currentSong))
const transitionName = ref("page")
let changedByUser = false

watch(narrow, (matches) => {
    if (matches) collapsed.value = true
})

function onKeydown(e: KeyboardEvent) {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
        e.preventDefault()
        toggle()
    }
}

onMounted(async () => {
    window.addEventListener("keydown", onKeydown)
    try {
        const cfg = await loadConfig()
        if (!changedByUser && cfg.sidebarCollapsed) collapsed.value = true
    } catch {
        // 浏览器预览没有 Tauri Store，使用窗口宽度推断的状态。
    }
})

onBeforeUnmount(() => window.removeEventListener("keydown", onKeydown))

// 切页回到顶部，避免新页面停在上一页的滚动位置
watch(
    () => route.path,
    async (to, from) => {
        transitionName.value = getPageTransition(to, from)
        await nextTick()
        mainEl.value?.scrollTo({ top: 0 })
    },
)

function getPageTransition(to: string, from: string): string {
    const inSettings = to.startsWith("/app/settings") && from.startsWith("/app/settings")
    if (!inSettings) return "page"
    const depth = (path: string) => path.split("/").filter(Boolean).length
    if (depth(to) > depth(from)) return "settings-forward"
    if (depth(to) < depth(from)) return "settings-back"
    return "settings-fade"
}

function makeLeavingPageInert(el: Element) {
    el.setAttribute("inert", "")
}

function toggle() {
    changedByUser = true
    collapsed.value = !collapsed.value
    // 浏览器预览没有 Tauri Store，保存失败不应影响界面
    void saveConfig("sidebarCollapsed", collapsed.value).catch(() => {})
}
</script>

<template>
    <div class="app-layout">
        <AppSidebar :collapsed="collapsed" @toggle="toggle" />

        <div class="app-main-shell">
            <main
                ref="mainEl"
                class="app-main scroll-area"
                :class="hasPlayer && 'app-main--with-player'"
            >
                <RouterView v-slot="{ Component }">
                    <Transition :name="transitionName" @before-leave="makeLeavingPageInert">
                        <component :is="Component" :key="route.path" />
                    </Transition>
                </RouterView>
            </main>
            <NowPlayingBar />
        </div>
    </div>
</template>

<style scoped>
.app-layout {
    display: flex;
    width: 100%;
    height: 100%;
    min-height: 0;
    overflow: hidden;
    background: var(--bg);
}

.app-main-shell {
    position: relative;
    display: flex;
    flex: 1;
    min-width: 0;
    min-height: 0;
    flex-direction: column;
    container-name: player-bar;
    container-type: inline-size;
}

.app-main {
    position: relative;
    flex: 1;
    min-width: 0;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    overscroll-behavior: contain;
}

/* 悬浮播放坞浮在内容之上：滚到底部时给内容留出避让空间（页面自带 40px 底边距） */
.app-main--with-player {
    padding-bottom: 64px;
}
</style>
