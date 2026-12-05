<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from "vue"
import { useRoute } from "vue-router"
import AppSidebar from "@/components/shell/AppSidebar.vue"
import { loadConfig, saveConfig } from "@/lib/store"

const route = useRoute()
const collapsed = ref(false)
const mainEl = ref<HTMLElement>()

onMounted(async () => {
    const cfg = await loadConfig()
    collapsed.value = Boolean(cfg.sidebarCollapsed) || window.innerWidth < 780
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
    void saveConfig("sidebarCollapsed", collapsed.value)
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
