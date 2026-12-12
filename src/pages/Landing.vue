<script setup lang="ts">
import { ref } from "vue"
import { useRouter } from "vue-router"
import { Music, Puzzle } from "@lucide/vue"
import AppButton from "@/components/kit/AppButton.vue"
import { saveConfig } from "@/lib/store"

const router = useRouter()
const busy = ref(false)
const error = ref("")

async function enterApp() {
    if (busy.value) return
    busy.value = true
    error.value = ""
    try {
        await saveConfig("onboarded", true)
        await router.replace("/app")
    } catch {
        error.value = "保存设置失败，请重试。"
    } finally {
        busy.value = false
    }
}
</script>

<template>
    <div data-page="landing" class="landing scroll-area">
        <div class="landing-inner">
            <main class="landing-main">
                <header class="flex flex-col items-center text-center">
                    <div
                        class="mb-4 grid size-10 place-items-center rounded-lg border border-border bg-card text-muted-foreground shadow-1"
                        aria-hidden="true"
                    >
                        <Music :size="18" :stroke-width="1.7" />
                    </div>
                    <h1 class="t-display text-foreground">Flozen</h1>
                    <p class="mt-2 max-w-72 t-body text-muted-foreground">
                        本地优先的桌面音乐播放器，为你保留安静、专注的听歌体验。
                    </p>
                </header>

                <div
                    class="flex flex-col gap-3 rounded-lg border border-border bg-card px-4 py-3.5"
                >
                    <div class="flex items-start gap-2.5">
                        <Puzzle :size="15" class="mt-0.5 shrink-0 text-muted-foreground" />
                        <p class="text-[12px] leading-5 text-muted-foreground">
                            音源由插件提供。安装并启用插件后，即可在搜索页选择对应的音乐平台。
                        </p>
                    </div>
                </div>

                <p v-if="error" class="t-callout text-destructive" role="alert">{{ error }}</p>

                <AppButton variant="primary" size="lg" block :loading="busy" @click="enterApp">
                    开始使用
                </AppButton>
            </main>
        </div>
    </div>
</template>

<style scoped>
.landing {
    position: absolute;
    inset: 0;
    padding: 0 24px;
    background: var(--bg);
}

.landing-inner {
    display: flex;
    flex-direction: column;
    width: 100%;
    max-width: 420px;
    min-height: 100%;
    margin: 0 auto;
    padding: 24px 0 16px;
}

.landing-main {
    display: flex;
    flex: 1;
    flex-direction: column;
    justify-content: center;
    gap: 24px;
}
</style>
