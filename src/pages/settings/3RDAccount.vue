<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue"
import { useRouter } from "vue-router"
import { ChevronLeft, LogOut, Music, QrCode, RefreshCw, ShieldCheck, UserRound } from "@lucide/vue"
import { toast } from "vue-sonner"
import AppButton from "@/components/kit/AppButton.vue"
import AppEmpty from "@/components/kit/AppEmpty.vue"
import AppIconButton from "@/components/kit/AppIconButton.vue"
import AppInput from "@/components/kit/AppInput.vue"
import AppSheet from "@/components/kit/AppSheet.vue"
import AppSkeleton from "@/components/kit/AppSkeleton.vue"
import AppSpinner from "@/components/kit/AppSpinner.vue"
import AppTag from "@/components/kit/AppTag.vue"
import AppTooltip from "@/components/kit/AppTooltip.vue"
import SettingsGroup from "@/components/settings/SettingsGroup.vue"
import SettingsRow from "@/components/settings/SettingsRow.vue"
import { getVipLevel, type VipLevel } from "@/lib/ncmActions"
import { refreshNcmSession, signInNcm } from "@/lib/ncmSession"
import { loadConfig, ncmSession, saveNcmSession } from "@/lib/store"
import { useNcmQr } from "@/lib/useNcmQr"

const router = useRouter()
const user = computed(() => ncmSession.profile)
const cookieInput = ref("")
const loading = ref(true)
const errorMessage = ref("")
const vipLevel = ref<VipLevel>("none")
const vipLoading = ref(false)
const cookieLoading = ref(false)
const showQr = ref(false)
const showLogoutConfirm = ref(false)
const loggingOut = ref(false)
let alive = true
let vipRequest = 0

const {
    image: qrImg,
    status: qrStatus,
    hint: qrText,
    start: startQr,
    stop: stopQr,
} = useNcmQr(async (cookie, current) => {
    const profile = await signInNcm(cookie, current)
    if (!current()) return
    if (!profile) throw new Error("无效的登录状态")
    showQr.value = false
    toast.success(`已登录 ${profile.nickname}`)
})

const vipLabel = computed(() => {
    if (vipLevel.value === "svip") return "黑胶 SVIP"
    if (vipLevel.value === "vip") return "黑胶 VIP"
    if ((user.value?.vipType ?? 0) > 0) return "VIP"
    return "普通用户"
})

onMounted(async () => {
    const config = await loadConfig().catch(() => null)
    loading.value = false
    if (!config) {
        errorMessage.value = "读取账号配置失败，请重试。"
        return
    }
    // 已缓存的登录信息可立即显示；缺少资料时才主动恢复会话。
    if (config.ncmCookie && !config.ncmProfile) {
        void refreshNcmSession(config.ncmCookie).catch(() => {})
    }
})

onBeforeUnmount(() => {
    alive = false
    vipRequest++
})

watch(
    showQr,
    (open) => {
        if (!open) stopQr()
    },
    { flush: "sync" },
)

watch(
    [() => ncmSession.cookie, () => user.value?.userId],
    async ([cookie, uid]) => {
        const request = ++vipRequest
        vipLevel.value = "none"
        vipLoading.value = Boolean(cookie && uid)
        if (!cookie || !uid) return
        const level = await getVipLevel().catch(() => "none" as const)
        if (request === vipRequest) {
            vipLevel.value = level
            vipLoading.value = false
        }
    },
    { immediate: true },
)

async function loginWithCookie() {
    if (cookieLoading.value || showQr.value || loggingOut.value) return
    const cookie = cookieInput.value.trim()
    if (!cookie) {
        errorMessage.value = "请填写网易云音乐 Cookie。"
        return
    }
    cookieLoading.value = true
    errorMessage.value = ""
    try {
        const profile = await signInNcm(cookie, () => alive)
        if (!alive) return
        if (!profile) {
            errorMessage.value = "Cookie 无效或已过期，请重新获取。"
            return
        }
        cookieInput.value = ""
        toast.success(`已登录 ${profile.nickname}`)
    } catch {
        if (alive) errorMessage.value = "暂时无法验证 Cookie，请稍后重试。"
    } finally {
        cookieLoading.value = false
    }
}

function openQrLogin() {
    if (cookieLoading.value || loggingOut.value) return
    errorMessage.value = ""
    showQr.value = true
    void startQr()
}

async function logout() {
    if (loggingOut.value) return
    loggingOut.value = true
    try {
        await saveNcmSession("", null)
        cookieInput.value = ""
        errorMessage.value = ""
        showLogoutConfirm.value = false
        toast.success("已退出网易云音乐账号。")
    } catch {
        toast.error("无法清除本地登录状态，请重试。")
    } finally {
        loggingOut.value = false
    }
}

function back() {
    router.push("/app/settings")
}
</script>

<template>
    <div data-page="settings-ncm" class="page">
        <header class="mb-6 flex items-center gap-3">
            <AppTooltip content="返回设置">
                <AppIconButton label="返回设置" size="md" @click="back">
                    <ChevronLeft :size="16" />
                </AppIconButton>
            </AppTooltip>
            <div class="min-w-0">
                <h1 class="t-title1 text-foreground">网易云音乐账号</h1>
                <p class="mt-0.5 text-[12px] leading-4 text-muted-foreground">
                    管理网易云音乐账号、登录状态与会员信息
                </p>
            </div>
        </header>

        <template v-if="loading">
            <SettingsGroup label="账号" loading :rows="2" />
            <SettingsGroup label="登录方式" loading :rows="2" />
        </template>

        <template v-else>
            <SettingsGroup label="账号" name="account">
                <template v-if="user">
                    <SettingsRow
                        :title="user.nickname || '网易云音乐用户'"
                        :description="`UID: ${user.userId}`"
                    >
                        <template #leading>
                            <img
                                v-if="user.avatarUrl"
                                :src="user.avatarUrl"
                                alt=""
                                referrerpolicy="no-referrer"
                                class="h-8 w-8 shrink-0 rounded-full object-cover"
                            />
                            <span
                                v-else
                                class="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground"
                            >
                                <UserRound :size="16" />
                            </span>
                        </template>
                        <AppTag tone="accent">已登录</AppTag>
                    </SettingsRow>
                    <SettingsRow title="会员状态" description="网易云音乐会员权益与音质相关信息。">
                        <template #leading>
                            <span
                                class="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"
                            >
                                <ShieldCheck :size="15" />
                            </span>
                        </template>
                        <AppSpinner v-if="vipLoading" :size="12" />
                        <AppTag :tone="vipLevel === 'none' ? 'neutral' : 'accent'">
                            {{ vipLabel }}
                        </AppTag>
                    </SettingsRow>
                    <SettingsRow title="退出登录" description="清除本机保存的 Cookie 与账号信息。">
                        <template #leading>
                            <span
                                class="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"
                            >
                                <LogOut :size="15" />
                            </span>
                        </template>
                        <AppButton
                            variant="danger"
                            size="sm"
                            :disabled="cookieLoading || loggingOut"
                            @click="showLogoutConfirm = true"
                        >
                            退出登录
                        </AppButton>
                    </SettingsRow>
                </template>
                <template v-else>
                    <AppEmpty
                        title="尚未登录网易云音乐"
                        description="使用 Cookie 或扫码登录后，可查看账号信息与会员状态。"
                    >
                        <template #icon>
                            <Music :size="20" />
                        </template>
                    </AppEmpty>
                </template>
            </SettingsGroup>

            <SettingsGroup label="登录方式" name="login">
                <SettingsRow
                    title="扫码登录"
                    description="使用网易云音乐 App 扫描二维码，授权后自动登录。"
                >
                    <template #leading>
                        <span
                            class="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"
                        >
                            <QrCode :size="15" />
                        </span>
                    </template>
                    <AppButton
                        variant="secondary"
                        size="sm"
                        :disabled="cookieLoading"
                        @click="openQrLogin"
                    >
                        扫码登录
                    </AppButton>
                </SettingsRow>
                <SettingsRow
                    stacked
                    title="Cookie 登录"
                    description="Cookie 保存在本机，仅用于访问网易云音乐账号功能。"
                >
                    <div class="w-full">
                        <p
                            v-if="errorMessage"
                            class="mb-2 text-[12px] leading-4 text-destructive"
                            role="alert"
                        >
                            {{ errorMessage }}
                        </p>
                        <div class="flex items-start gap-2">
                            <AppInput
                                v-model="cookieInput"
                                class="min-w-0 flex-1"
                                type="password"
                                :disabled="cookieLoading"
                                placeholder="MUSIC_U=...; __csrf=..."
                                aria-label="网易云音乐 Cookie"
                                @keydown.enter="loginWithCookie"
                            />
                            <AppButton
                                variant="primary"
                                size="md"
                                :loading="cookieLoading"
                                @click="loginWithCookie"
                            >
                                登录
                            </AppButton>
                        </div>
                        <p class="mt-2 text-[11px] leading-4 text-subtle">
                            获取方式：在浏览器登录 music.163.com，于开发者工具中复制请求头里的
                            Cookie。
                        </p>
                    </div>
                </SettingsRow>
            </SettingsGroup>
        </template>

        <AppSheet
            v-model="showQr"
            title="网易云音乐登录"
            description="使用网易云音乐 App 扫描二维码"
            side="center"
            :width="320"
        >
            <div class="flex flex-col items-center gap-3 py-2">
                <div
                    class="flex h-44 w-44 items-center justify-center overflow-hidden rounded-md border border-border bg-card"
                >
                    <div v-if="qrStatus === 'loading'" class="h-full w-full p-2">
                        <AppSkeleton rounded="md" class="h-full w-full" />
                    </div>
                    <img
                        v-else-if="qrImg && qrStatus !== 'error'"
                        :src="qrImg"
                        alt="网易云音乐登录二维码"
                        class="h-full w-full object-contain"
                        :class="qrStatus === 'expired' && 'opacity-25'"
                    />
                    <QrCode v-else :size="32" :stroke-width="1" class="text-muted-foreground" />
                </div>
                <p class="text-[12px] leading-4 text-muted-foreground" aria-live="polite">
                    {{ qrText }}
                </p>
                <AppButton
                    v-if="qrStatus === 'expired' || qrStatus === 'error'"
                    variant="secondary"
                    size="sm"
                    @click="openQrLogin"
                >
                    <template #icon>
                        <RefreshCw :size="13" />
                    </template>
                    重新生成
                </AppButton>
            </div>
        </AppSheet>

        <AppSheet
            v-model="showLogoutConfirm"
            title="退出网易云音乐账号？"
            description="退出后将清除本机保存的 Cookie 与账号信息。"
            side="center"
            :width="340"
        >
            <p class="text-[12px] leading-5 text-muted-foreground">
                歌单与账号数据保存在网易云音乐云端，不会受到影响。退出后需重新登录才能使用需要账号的功能。
            </p>
            <template #footer>
                <AppButton variant="secondary" size="sm" @click="showLogoutConfirm = false">
                    取消
                </AppButton>
                <AppButton variant="danger" size="sm" :loading="loggingOut" @click="logout">
                    退出登录
                </AppButton>
            </template>
        </AppSheet>
    </div>
</template>
