<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue"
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
import { getQrKey, createQr, checkQr, getNcmAccount, ncmLogout, type UserProfile } from "@/lib/api"
import { getVipLevel, type VipLevel } from "@/lib/ncmActions"
import { loadConfig, saveConfig } from "@/lib/store"

const router = useRouter()
const user = ref<UserProfile | null>(null)
const ncmCookie = ref("")
const cookieInput = ref("")
const loading = ref(true)
const errorMessage = ref("")
const vipLevel = ref<VipLevel>("none")
const vipLoading = ref(false)
const cookieLoading = ref(false)
const showQr = ref(false)
const showLogoutConfirm = ref(false)
const qrImg = ref("")
const qrStatus = ref<"loading" | "waiting" | "expired" | "error">("loading")
const qrText = ref("")
let polling: ReturnType<typeof setInterval> | null = null

const vipLabel = computed(() => {
    if (vipLevel.value === "svip") return "黑胶 SVIP"
    if (vipLevel.value === "vip") return "黑胶 VIP"
    if ((user.value?.vipType ?? 0) > 0) return "VIP"
    return "普通用户"
})

onMounted(async () => {
    try {
        const config = await loadConfig()
        ncmCookie.value = config.ncmCookie
        cookieInput.value = config.ncmCookie
        if (config.ncmProfile) user.value = config.ncmProfile
        if (config.ncmCookie) await fetchUser(config.ncmCookie)
    } catch {
        toast.error("读取账号配置失败。")
    } finally {
        loading.value = false
    }
})

onUnmounted(cleanup)

watch(showQr, (open) => {
    if (!open) cleanup()
})

async function fetchUser(cookie: string) {
    try {
        const res = await getNcmAccount(cookie)
        if (res.code === 200 && res.profile) {
            user.value = res.profile
            errorMessage.value = ""
            await saveConfig("ncmProfile", res.profile)
            await refreshVip(false)
        } else if (!user.value) {
            errorMessage.value = "无法获取账号信息，请检查 Cookie 是否有效。"
        }
    } catch {
        if (!user.value) errorMessage.value = "无法获取账号信息，请检查网络连接。"
    }
}

async function refreshVip(force = false) {
    vipLoading.value = true
    try {
        vipLevel.value = await getVipLevel(force)
    } catch {
        /* 保持现有会员状态 */
    } finally {
        vipLoading.value = false
    }
}

async function loginWithCookie() {
    const cookie = cookieInput.value.trim()
    if (!cookie) {
        errorMessage.value = "请填写网易云音乐 Cookie。"
        return
    }
    cookieLoading.value = true
    errorMessage.value = ""
    try {
        const res = await getNcmAccount(cookie)
        if (res.code !== 200 || !res.profile) {
            errorMessage.value = "Cookie 无效或已过期，请重新获取。"
            toast.error("登录失败，请检查 Cookie 是否有效。")
            return
        }
        ncmCookie.value = cookie
        user.value = res.profile
        await saveConfig("ncmCookie", cookie)
        await saveConfig("ncmProfile", res.profile)
        await refreshVip(true)
        toast.success(`已登录为 ${res.profile.nickname}。`)
    } catch {
        errorMessage.value = "网络错误，暂时无法验证 Cookie。"
        toast.error("登录失败，请稍后重试。")
    } finally {
        cookieLoading.value = false
    }
}

async function openQrLogin() {
    showQr.value = true
    qrStatus.value = "loading"
    qrText.value = "正在获取二维码..."
    qrImg.value = ""
    cleanup()
    try {
        const keyRes = await getQrKey()
        if (keyRes.code !== 200 || !keyRes.data?.unikey) {
            qrStatus.value = "error"
            qrText.value = "获取失败"
            return
        }
        const key = keyRes.data.unikey
        const createRes = await createQr(key)
        if (createRes.code !== 200 || !createRes.data?.qrimg) {
            qrStatus.value = "error"
            qrText.value = "生成失败"
            return
        }
        qrImg.value = createRes.data.qrimg
        qrStatus.value = "waiting"
        qrText.value = "请使用网易云音乐 App 扫描二维码"
        polling = setInterval(async () => {
            try {
                const check = await checkQr(key)
                if (check.code === 803 && check.cookie) {
                    cleanup()
                    ncmCookie.value = check.cookie
                    cookieInput.value = check.cookie
                    await saveConfig("ncmCookie", check.cookie)
                    await fetchUser(check.cookie)
                    showQr.value = false
                    toast.success("网易云音乐账号登录成功。")
                } else if (check.code === 800) {
                    cleanup()
                    qrStatus.value = "expired"
                    qrText.value = "二维码已过期"
                } else if (check.code === 802) {
                    qrText.value = "已扫码，请在手机上确认"
                }
            } catch {
                /* 轮询失败时继续等待 */
            }
        }, 2000)
    } catch {
        qrStatus.value = "error"
        qrText.value = "网络错误"
    }
}

async function logout() {
    showLogoutConfirm.value = false
    try {
        await ncmLogout()
    } catch {
        /* 本地退出不依赖接口结果 */
    }
    user.value = null
    ncmCookie.value = ""
    cookieInput.value = ""
    vipLevel.value = "none"
    errorMessage.value = ""
    await saveConfig("ncmCookie", "")
    await saveConfig("ncmProfile", null)
    toast.success("已退出网易云音乐账号。")
}

function cleanup() {
    if (polling) {
        clearInterval(polling)
        polling = null
    }
}

function back() {
    router.push("/app/settings")
}
</script>

<template>
    <div data-page="settings-ncm" class="page">
        <header class="mb-6 flex items-center gap-2">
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
                        <AppButton variant="danger" size="sm" @click="showLogoutConfirm = true">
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
                    <AppButton variant="secondary" size="sm" @click="openQrLogin">
                        扫码登录
                    </AppButton>
                </SettingsRow>
                <SettingsRow
                    stacked
                    title="Cookie 登录"
                    description="粘贴网易云音乐网页版 Cookie，仅保存在本机，不会上传服务器。"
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
                        v-else-if="qrImg"
                        :src="qrImg"
                        alt="网易云音乐登录二维码"
                        class="h-full w-full object-cover"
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
                <AppButton variant="danger" size="sm" @click="logout">退出登录</AppButton>
            </template>
        </AppSheet>
    </div>
</template>
