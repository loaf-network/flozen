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
import { checkQr, createQr, getNcmAccount, getQrKey, type UserProfile } from "@/lib/api"
import { loadConfig, saveConfig } from "@/lib/store"

type QrStatus = "loading" | "waiting" | "scanned" | "expired" | "error"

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
const profile = ref<UserProfile | null>(null)
const savedCookie = ref("")

const qrImg = ref("")
const qrStatus = ref<QrStatus>("loading")

let qrKey = ""
let poller: ReturnType<typeof setInterval> | null = null

const hasCookie = computed(() => savedCookie.value.length > 0)
const qrBusy = computed(
    () => method.value === "qr" && !hasCookie.value && qrStatus.value === "loading",
)
const bodyKey = computed(() => (hasCookie.value ? "signed" : method.value))

const qrHint = computed(() => {
    switch (qrStatus.value) {
        case "loading":
            return "正在生成二维码"
        case "scanned":
            return "已扫码，请在手机上确认"
        case "expired":
            return "二维码已过期"
        default:
            return "使用网易云音乐 App 扫码登录"
    }
})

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
        default:
            return "等待扫码确认"
    }
})

const primaryDisabled = computed(() => {
    if (hasCookie.value) return false
    if (method.value === "cookie") return busy.value
    return qrStatus.value !== "expired" && qrStatus.value !== "error"
})

/* ─── 扫码登录 ─── */
function stopPolling() {
    if (poller) {
        clearInterval(poller)
        poller = null
    }
}

function resetQr() {
    stopPolling()
    qrKey = ""
    qrImg.value = ""
}

async function startQr() {
    resetQr()
    error.value = ""
    qrStatus.value = "loading"
    try {
        const keyRes = await getQrKey()
        if (keyRes.code !== 200 || !keyRes.data?.unikey) throw new Error("qr-key")
        const key = keyRes.data.unikey
        const createRes = await createQr(key)
        if (createRes.code !== 200 || !createRes.data?.qrimg) throw new Error("qr-create")
        // 等待期间用户可能已切换登录方式或登录成功，丢弃过期结果
        if (method.value !== "qr" || hasCookie.value) return
        qrKey = key
        qrImg.value = createRes.data.qrimg
        qrStatus.value = "waiting"
        poller = setInterval(pollQr, 2000)
    } catch {
        if (method.value !== "qr" || hasCookie.value) return
        qrStatus.value = "error"
    }
}

async function pollQr() {
    if (!qrKey) {
        stopPolling()
        return
    }
    try {
        const res = await checkQr(qrKey)
        if (res.code === 803 && res.cookie) {
            stopPolling()
            await finishLogin(res.cookie)
        } else if (res.code === 800) {
            stopPolling()
            qrStatus.value = "expired"
        } else if (res.code === 802) {
            qrStatus.value = "scanned"
        }
    } catch {
        /* 轮询期间的网络抖动忽略，下一轮继续 */
    }
}

async function finishLogin(nextCookie: string) {
    busy.value = true
    error.value = ""
    try {
        const res = await getNcmAccount(nextCookie)
        if (res.code !== 200 || !res.profile) throw new Error("account")
        await saveConfig("ncmCookie", nextCookie)
        await saveConfig("ncmProfile", res.profile)
        savedCookie.value = nextCookie
        profile.value = res.profile
        qrStatus.value = "waiting"
        toast.success(`已登录 ${res.profile.nickname}`)
    } catch {
        qrStatus.value = "expired"
        error.value = "登录校验失败，请刷新二维码后重试。"
    } finally {
        busy.value = false
    }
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
    try {
        const res = await getNcmAccount(value)
        if (res.code !== 200 || !res.profile) {
            error.value = "Cookie 已失效，请在浏览器重新登录后复制。"
            return
        }
        await saveConfig("ncmCookie", value)
        await saveConfig("ncmProfile", res.profile)
        savedCookie.value = value
        profile.value = res.profile
        cookieInput.value = ""
        toast.success(`已登录 ${res.profile.nickname}`)
    } catch {
        error.value = "网络异常，请稍后重试。"
    } finally {
        busy.value = false
    }
}

/* ─── 本地已登录状态 ─── */
async function verifySavedCookie(cookie: string) {
    try {
        const res = await getNcmAccount(cookie)
        if (res.code === 200 && res.profile) {
            profile.value = res.profile
            await saveConfig("ncmProfile", res.profile)
            return
        }
        savedCookie.value = ""
        profile.value = null
        await saveConfig("ncmCookie", "")
        await saveConfig("ncmProfile", null)
        if (method.value === "qr") await startQr()
    } catch {
        /* 网络异常时保留本地登录状态 */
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
        if (qrStatus.value === "expired" || qrStatus.value === "error") void startQr()
        return
    }
    void submitCookie()
}

/* ─── 生命周期 ─── */
onMounted(async () => {
    let stored = ""
    try {
        const config = await loadConfig()
        stored = config.ncmCookie
        if (config.ncmProfile) profile.value = config.ncmProfile
    } catch {
        error.value = "无法读取本地登录状态，可重试或先跳过。"
        void startQr()
        return
    }
    if (stored) {
        savedCookie.value = stored
        void verifySavedCookie(stored)
        return
    }
    void startQr()
})

onBeforeUnmount(stopPolling)

watch(method, (next) => {
    error.value = ""
    if (next === "qr" && !hasCookie.value) void startQr()
    else resetQr()
})

watch(cookieInput, () => {
    if (error.value) error.value = ""
})

watch(agreed, () => {
    if (error.value) error.value = ""
})
</script>

<template>
    <div data-page="landing" class="landing scroll-area">
        <div class="landing-veil" aria-hidden="true"></div>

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
                        <Transition name="fade">
                            <div :key="bodyKey" class="form-body-inner">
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
                                                    :class="
                                                        qrStatus === 'expired' ? 'opacity-20' : ''
                                                    "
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
                        </Transition>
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

/* 唯一装饰：极淡的静态径向光晕 */
.landing-veil {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: radial-gradient(58% 42% at 50% 14%, var(--accent), transparent 70%);
    opacity: 0.05;
}

.landing-inner {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    width: 100%;
    max-width: 420px;
    min-height: 100%;
    margin: 0 auto;
    padding: 24px 0 16px;
    animation: landing-in 240ms var(--ease-out) both;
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

@keyframes landing-in {
    from {
        opacity: 0;
        transform: translateY(4px);
    }
    to {
        opacity: 1;
        transform: none;
    }
}
</style>
