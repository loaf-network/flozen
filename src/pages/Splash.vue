<script setup lang="ts">
import { onMounted } from "vue"
import { useRouter } from "vue-router"
import { loadConfig } from "@/lib/store"
import { refreshNcmSession } from "@/lib/ncmSession"

const router = useRouter()

onMounted(async () => {
    const config = await loadConfig().catch(() => null)
    void router.replace(config?.onboarded ? "/app" : "/landing")
    // 未完成引导时由引导页校验，避免同启两次请求；不阻塞路由。
    if (config?.onboarded && config.ncmCookie)
        void refreshNcmSession(config.ncmCookie).catch(() => {})
})
</script>

<template>
    <div class="splash">
        <img src="/flozen.png" alt="Flozen" class="splash-logo invert dark:invert-0" />
    </div>
</template>

<style scoped>
.splash {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--bg);
}

.splash-logo {
    width: min(46vw, 260px);
    height: auto;
}
</style>
