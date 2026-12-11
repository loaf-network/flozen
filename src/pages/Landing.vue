<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue"
import { useRouter } from "vue-router"
import { KeyRound, Music, QrCode, ShieldCheck, UserRound, WifiOff } from "@lucide/vue"
import { toast } from "vue-sonner"
import AppButton from "@/components/kit/AppButton.vue"
import AppCheckbox from "@/components/kit/AppCheckbox.vue"
import AppEmpty from "@/components/kit/AppEmpty.vue"
import AppInput from "@/components/kit/AppInput.vue"
import AppSegmented from "@/components/kit/AppSegmented.vue"
import AppSkeleton from "@/components/kit/AppSkeleton.vue"
import { refreshNcmSession, signInNcm } from "@/lib/ncmSession"
import { loadConfig, ncmSession, saveConfig } from "@/lib/store"
import { useNcmQr } from "@/lib/useNcmQr"

const router = useRouter()

const methods = [
    { value: "qr", label: "扫码登录", icon: QrCode },
    { value: "cookie", label: "Cookie 登录", icon: KeyRound },
]

/* ─── 状态 ─── */
const method = ref("qr")
const agreed = ref(false)
const error = ref("")
const busy = ref(false)

const cookieInput = ref("")
const profile = computed(() => ncmSession.profile)
const hasCookie = computed(() => Boolean(ncmSession.cookie && ncmSession.profile))
let alive = true
let initialized = false

const {
    image: qrImg,
    status: qrStatus,
    hint: qrHint,
    start: startQr,
    stop: stopQr,
} = useNcmQr(async (cookie, current) => {
    try {
        const next = await signInNcm(cookie, current)
        if (!current()) return
        if (!next) throw new Error("无效的登录状态")
        toast.success(`已登录 ${next.nickname}`)
    } catch (cause) {
        if (current()) error.value = "登录校验失败，请刷新二维码后重试。"
        throw cause
    }
})
const qrBusy = computed(
    () =>
        method.value === "qr" &&
        !hasCookie.value &&
        ["loading", "authorizing"].includes(qrStatus.value),
)

const primaryLabel = computed(() => {
    if (hasCookie.value) return "进入 Flozen"
    if (method.value === "cookie") return "登录并继续"
    switch (qrStatus.value) {
        case "loading":
            return "正在生成二维码"
        case "error":
            return "重新生成二维码"
        case "expired":
            return "刷新二维码"
        case "scanned":
            return "请在手机上确认"
        case "authorizing":
            return "正在验证账号"
        default:
            return "等待扫码确认"
    }
})

const primaryDisabled = computed(() => {
    if (hasCookie.value) return false
    if (method.value === "cookie") return busy.value
    return qrStatus.value !== "expired" && qrStatus.value !== "error"
})

function maybeStartQr() {
    if (alive && initialized && method.value === "qr" && !hasCookie.value) void startQr()
}

/* ─── Cookie 登录 ─── */
async function submitCookie() {
    const value = cookieInput.value.trim()
    if (!value) {
        error.value = "请粘贴网易云音乐 Cookie。"
        return
    }
    if (!value.includes("MUSIC_U")) {
        error.value = "Cookie 中缺少 MUSIC_U，请复制完整内容。"
        return
    }
    if (!agreed.value) {
        error.value = "请先勾选同意隐私政策。"
        return
    }
    busy.value = true
    error.value = ""
    const current = () => alive && method.value === "cookie"
    try {
        const next = await signInNcm(value, current)
        if (!current()) return
        if (!next) {
            error.value = "Cookie 无效或已过期，请重新获取。"
            return
        }
        cookieInput.value = ""
        toast.success(`已登录 ${next.nickname}`)
    } catch {
        if (current()) error.value = "暂时无法验证 Cookie，请稍后重试。"
    } finally {
        busy.value = false
    }
}

/* ─── 进入应用 ─── */
async function enterApp() {
    error.value = ""
    try {
        await saveConfig("onboarded", true)
        await router.replace("/app")
    } catch {
        error.value = "保存设置失败，请重试。"
    }
}

function onSubmit() {
    if (busy.value) return
    if (hasCookie.value) {
        void enterApp()
        return
    }
    if (method.value === "qr") {
        if (qrStatus.value === "expired" || qrStatus.value === "error") {
            error.value = ""
            void startQr()
        }
        return
    }
    void submitCookie()
}

/* ─── 生命周期 ─── */
onMounted(async () => {
    try {
        const config = await loadConfig()
        if (config.ncmCookie) await refreshNcmSession(config.ncmCookie).catch(() => null)
    } catch {
        error.value = "无法读取本地登录状态，可重试或先跳过。"
    } finally {
        initialized = true
        maybeStartQr()
    }
})

onBeforeUnmount(() => {
    alive = false
})

watch(
    method,
    (next) => {
        error.value = ""
        if (next === "qr") maybeStartQr()
        else stopQr()
    },
    { flush: "sync" },
)

watch(cookieInput, () => {
    if (error.value) error.value = ""
})

watch(agreed, () => {
    if (error.value) error.value = ""
})
</script>

<template>
    <div data-page="landing" class="landing scroll-area">
        <div class="landing-inner">
            <main class="landing-main">
                <header class="flex flex-col items-center text-center">
                    <div
                        class="mb-3 grid size-8 place-items-center rounded-md border border-border bg-card text-muted-foreground shadow-1"
                        aria-hidden="true"
                    >
                        <Music :size="15" :stroke-width="1.8" />
                    </div>
                    <h1 class="t-display text-foreground">Flozen</h1>
                    <p class="mt-2 t-body text-muted-foreground">
                        登录网易云音乐，把喜欢的歌留在桌面。
                    </p>
                </header>

                <form novalidate aria-label="登录" @submit.prevent="onSubmit">
                    <div v-if="!hasCookie" class="mb-4 flex justify-center">
                        <AppSegmented v-model="method" :options="methods" aria-label="登录方式" />
                    </div>

                    <div class="form-body">
                        <div class="form-body-inner">
                            <!-- 已登录 -->
                            <div v-if="hasCookie" class="signed">
                                <div
                                    class="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-muted text-subtle"
                                >
                                    <img
                                        v-if="profile?.avatarUrl"
                                        :src="profile.avatarUrl"
                                        alt=""
                                        class="size-full object-cover"
                                    />
                                    <UserRound v-else :size="16" :stroke-width="1.6" />
                                </div>
                                <div class="min-w-0">
                                    <p class="t-headline truncate text-foreground">
                                        {{ profile?.nickname || "网易云音乐账号" }}
                                    </p>
                                    <p class="t-callout text-muted-foreground">
                                        已连接，可以开始听歌了
                                    </p>
                                </div>
                            </div>

                            <!-- 扫码 -->
                            <div v-else-if="method === 'qr'" class="qr">
                                <div v-if="qrStatus === 'error'" class="w-full">
                                    <AppEmpty
                                        class="qr-empty"
                                        title="二维码加载失败"
                                        description="请检查网络连接，然后重新生成"
                                    >
                                        <template #icon>
                                            <WifiOff :size="20" :stroke-width="1.6" />
                                        </template>
                                    </AppEmpty>
                                </div>
                                <template v-else>
                                    <div
                                        class="relative grid size-36 place-items-center rounded-lg border border-border bg-card p-1"
                                    >
                                        <AppSkeleton
                                            v-if="qrStatus === 'loading'"
                                            rounded="lg"
                                            class="size-full"
                                        />
                                        <template v-else>
                                            <img
                                                :src="qrImg"
                                                alt="网易云音乐登录二维码"
                                                class="size-full object-contain transition-opacity duration-200"
                                                :class="qrStatus === 'expired' ? 'opacity-20' : ''"
                                            />
                                            <span
                                                v-if="qrStatus === 'expired'"
                                                class="absolute inset-0 grid place-items-center"
                                            >
                                                <span
                                                    class="t-callout rounded-sm bg-background/90 px-2 py-1 text-foreground"
                                                >
                                                    已过期
                                                </span>
                                            </span>
                                        </template>
                                    </div>
                                    <p
                                        class="qr-hint t-callout"
                                        :class="
                                            qrStatus === 'scanned'
                                                ? 'text-foreground'
                                                : 'text-muted-foreground'
                                        "
                                        aria-live="polite"
                                    >
                                        {{ qrHint }}
                                    </p>
                                </template>
                            </div>

                            <!-- Cookie -->
                            <div v-else>
                                <p class="t-headline text-foreground">网易云音乐 Cookie</p>
                                <AppInput
                                    v-model="cookieInput"
                                    class="mt-2"
                                    type="password"
                                    :disabled="busy"
                                    placeholder="粘贴包含 MUSIC_U 的 Cookie"
                                    clearable
                                    aria-label="网易云音乐 Cookie"
                                >
                                    <template #icon>
                                        <KeyRound :size="13" class="text-subtle" />
                                    </template>
                                </AppInput>
                                <p class="mt-2 t-callout text-muted-foreground">
                                    在浏览器登录 music.163.com，从开发者工具复制完整 Cookie。
                                </p>
                                <p class="mt-3 flex items-center gap-1.5 t-callout text-subtle">
                                    <ShieldCheck :size="12" :stroke-width="1.8" />
                                    Cookie 仅保存在本机
                                </p>
                            </div>
                        </div>
                    </div>

                    <p
                        class="mt-2 min-h-4 t-callout"
                        :class="error ? 'text-destructive' : ''"
                        role="alert"
                    >
                        {{ error }}
                    </p>

                    <div v-if="!hasCookie" class="mt-2 flex items-center gap-2">
                        <AppCheckbox v-model="agreed" label="同意隐私政策" />
                        <button
                            type="button"
                            class="t-callout text-left text-muted-foreground transition-colors hover:text-foreground"
                            @click="agreed = !agreed"
                        >
                            我已阅读并同意《隐私政策》与《免责声明》
                        </button>
                    </div>

                    <AppButton
                        type="submit"
                        variant="primary"
                        size="lg"
                        block
                        class="mt-3"
                        :loading="busy || qrBusy"
                        :disabled="primaryDisabled"
                    >
                        {{ primaryLabel }}
                    </AppButton>
                </form>
            </main>

            <footer class="flex justify-center pt-4">
                <AppButton variant="plain" size="sm" @click="enterApp">
                    跳过，先随便听听
                </AppButton>
            </footer>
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

.form-body {
    position: relative;
    display: grid;
    place-items: center;
    min-height: 176px;
}

.form-body-inner {
    display: flex;
    flex-direction: column;
    justify-content: center;
    width: 100%;
}

.qr {
    display: flex;
    flex-direction: column;
    align-items: center;
}

.qr-hint {
    margin-top: 8px;
}

.signed {
    display: flex;
    align-items: center;
    gap: 12px;
}

/* 错误态沿用 AppEmpty，但收紧纵向留白以适配 176px 的表单舞台 */
.qr-empty {
    padding-top: 0;
    padding-bottom: 0;
}
</style>
