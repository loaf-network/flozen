<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue"
import { useRoute } from "vue-router"
import AppSidebar from "@/components/shell/AppSidebar.vue"
import { loadConfig, saveConfig } from "@/lib/store"

const route = useRoute()
const collapsed = ref(false)
const mainEl = ref<HTMLElement>()

function autoCollapse() {
    if (window.innerWidth < 820) collapsed.value = true
}

function onKeydown(e: KeyboardEvent) {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
        e.preventDefault()
        toggle()
    }
}

onMounted(async () => {
    autoCollapse()
    window.addEventListener("resize", autoCollapse, { passive: true })
    window.addEventListener("keydown", onKeydown)
    try {
        const cfg = await loadConfig()
        if (cfg.sidebarCollapsed) collapsed.value = true
    } catch {
        // 浏览器预览等没有 Tauri Store 的环境：保留按窗口宽度推断的状态
    }
})

onBeforeUnmount(() => {
    window.removeEventListener("resize", autoCollapse)
    window.removeEventListener("keydown", onKeydown)
})

// 切页回到顶部，避免新页面停在上一页的滚动位置
watch(
    () => route.path,
    async () => {
        await nextTick()
        mainEl.value?.scrollTo({ top: 0 })
    },
)

function toggle() {
    collapsed.value = !collapsed.value
    // 浏览器预览没有 Tauri Store，保存失败不应影响界面
    void saveConfig("sidebarCollapsed", collapsed.value).catch(() => {})
}
</script>

<template>
    <div class="app-layout">
        <AppSidebar :collapsed="collapsed" @toggle="toggle" />

        <main ref="mainEl" class="app-main scroll-area">
            <div :key="route.path" class="page-host">
                <RouterView />
            </div>
        </main>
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

.app-main {
    flex: 1;
    min-width: 0;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    overscroll-behavior: contain;
}

.page-host {
    animation: page-in 180ms cubic-bezier(0.32, 0.72, 0, 1) both;
}

@keyframes page-in {
    from {
        opacity: 0;
        transform: translateY(4px);
    }
    to {
        opacity: 1;
        transform: none;
    }
}

@media (prefers-reduced-motion: reduce) {
    .page-host {
        animation: none;
    }
}
</style>
