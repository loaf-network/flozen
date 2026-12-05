<script setup lang="ts">
import { onMounted } from "vue"
import { useRouter } from "vue-router"
import { loadConfig, saveConfig } from "@/lib/store"
import { getNcmAccount } from "@/lib/api"

const router = useRouter()

/**
 * 启动页只做一件事：读本地配置，立刻决定去哪。
 * 账号信息刷新放到后台，绝不阻塞首屏（HIG: show something as soon as possible）。
 */
onMounted(async () => {
    const config = await loadConfig()
    router.replace(config.onboarded ? "/app" : "/landing")

    if (!config.ncmCookie) return
    try {
        const res = await Promise.race([
            getNcmAccount(config.ncmCookie),
            new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 4000)),
        ])
        if (res.code === 200 && res.profile) await saveConfig("ncmProfile", res.profile)
    } catch {
        // 后台同步失败保持静默：下次启动或进入账号页会再试
    }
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
    animation: splash-fadein 0.5s cubic-bezier(0.16, 1, 0.3, 1) both;
}

@keyframes splash-fadein {
    from {
        opacity: 0;
        transform: scale(0.97);
    }
}
</style>
