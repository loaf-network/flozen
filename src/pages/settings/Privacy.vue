<script setup lang="ts">
import { onMounted, ref } from "vue"
import { useRouter } from "vue-router"
import { Activity, ChevronLeft, Globe, HardDrive, TriangleAlert } from "@lucide/vue"
import { toast } from "vue-sonner"
import AppButton from "@/components/kit/AppButton.vue"
import AppCard from "@/components/kit/AppCard.vue"
import AppCheckbox from "@/components/kit/AppCheckbox.vue"
import AppEmpty from "@/components/kit/AppEmpty.vue"
import AppIconButton from "@/components/kit/AppIconButton.vue"
import AppInput from "@/components/kit/AppInput.vue"
import AppTag from "@/components/kit/AppTag.vue"
import AppTooltip from "@/components/kit/AppTooltip.vue"
import SettingsGroup from "@/components/settings/SettingsGroup.vue"
import SettingsRow from "@/components/settings/SettingsRow.vue"
import { loadConfig, saveConfig } from "@/lib/store"
import { getRealIP } from "@/lib/api/request"

const router = useRouter()

const loading = ref(true)
const failed = ref(false)
const agreed = ref(false)
const realIP = ref("")
const savingIP = ref(false)
const fetchingIP = ref(false)

async function load() {
    loading.value = true
    failed.value = false
    try {
        const config = await loadConfig()
        agreed.value = config.onboarded
        realIP.value = config.realIP ?? ""
    } catch {
        failed.value = true
        toast.error("读取隐私设置失败，请稍后重试。")
    } finally {
        loading.value = false
    }
}

onMounted(load)

function back() {
    router.push("/app/settings")
}

async function saveRealIP() {
    if (savingIP.value) return
    savingIP.value = true
    try {
        const value = realIP.value.trim()
        await saveConfig("realIP", value)
        realIP.value = value
        toast.success(value ? "已设置 realIP。" : "已清除 realIP，下次请求将自动获取。")
    } catch {
        toast.error("保存 realIP 失败，请稍后重试。")
    } finally {
        savingIP.value = false
    }
}

async function fetchRealIP() {
    if (fetchingIP.value) return
    fetchingIP.value = true
    try {
        const ip = await getRealIP(true)
        realIP.value = ip || ""
        toast.success(ip ? `已获取到公网 IP：${ip}。` : "获取公网 IP 失败，请检查网络后重试。")
    } catch {
        toast.error("获取公网 IP 失败，请检查网络后重试。")
    } finally {
        fetchingIP.value = false
    }
}
</script>

<template>
    <div data-page="settings-privacy" class="page">
        <header class="mb-6 flex items-center gap-2">
            <AppTooltip content="返回设置">
                <AppIconButton label="返回设置" size="md" @click="back">
                    <ChevronLeft :size="16" />
                </AppIconButton>
            </AppTooltip>
            <div class="min-w-0">
                <h1 class="t-title1 text-foreground">隐私</h1>
                <p class="mt-0.5 text-[12px] leading-4 text-muted-foreground">
                    了解 Flozen 如何处理你的数据
                </p>
            </div>
        </header>

        <template v-if="loading">
            <SettingsGroup label="协议" loading :rows="1" />
            <SettingsGroup label="数据" loading :rows="2" />
            <SettingsGroup label="网络" loading :rows="2" />
        </template>

        <AppCard v-else-if="failed" :padded="false">
            <AppEmpty title="无法读取隐私设置" description="读取本地配置失败，请稍后重试。">
                <template #icon><TriangleAlert :size="20" /></template>
                <template #action>
                    <AppButton size="sm" @click="load">重试</AppButton>
                </template>
            </AppEmpty>
        </AppCard>

        <template v-else>
            <SettingsGroup label="协议" name="policy">
                <SettingsRow
                    title="隐私政策与免责声明"
                    description="已阅读并同意《Loaf Network 隐私政策》与《Flozen 免责声明》"
                >
                    <template #leading>
                        <AppCheckbox :model-value="agreed" disabled label="隐私政策同意状态" />
                    </template>
                    <AppTag :tone="agreed ? 'accent' : 'neutral'">
                        {{ agreed ? "已同意" : "未同意" }}
                    </AppTag>
                </SettingsRow>
            </SettingsGroup>

            <SettingsGroup label="数据" name="data">
                <SettingsRow
                    title="本地存储"
                    description="设置、播放记录与登录状态保存在本机。登录凭据仅用于请求网易云的账号服务。"
                >
                    <template #leading>
                        <span class="grid h-7 w-7 place-items-center rounded-md bg-muted">
                            <HardDrive
                                :size="15"
                                class="text-muted-foreground"
                                aria-hidden="true"
                            />
                        </span>
                    </template>
                    <AppTag>仅本机</AppTag>
                </SettingsRow>
                <SettingsRow
                    title="使用统计"
                    description="Flozen 不收集使用统计、崩溃报告或设备标识。"
                >
                    <template #leading>
                        <span class="grid h-7 w-7 place-items-center rounded-md bg-muted">
                            <Activity :size="15" class="text-muted-foreground" aria-hidden="true" />
                        </span>
                    </template>
                    <AppTag>不收集</AppTag>
                </SettingsRow>
            </SettingsGroup>

            <SettingsGroup label="网络" name="network">
                <SettingsRow
                    title="网络标识（realIP）"
                    description="仅请求远程接口时附加的公网 IP，自动获取使用国内接口。本地网易云进程不使用此设置；留空保存即恢复自动获取。"
                    stacked
                >
                    <div class="flex items-center gap-2">
                        <AppInput
                            v-model="realIP"
                            class="flex-1"
                            placeholder="例如：1.2.3.4"
                            clearable
                            aria-label="网络标识 IP 地址"
                            @keyup.enter="saveRealIP"
                        />
                        <AppButton
                            variant="secondary"
                            size="sm"
                            :loading="fetchingIP"
                            @click="fetchRealIP"
                        >
                            自动获取
                        </AppButton>
                        <AppButton
                            variant="primary"
                            size="sm"
                            :loading="savingIP"
                            @click="saveRealIP"
                        >
                            保存
                        </AppButton>
                    </div>
                </SettingsRow>
                <SettingsRow
                    title="第三方接口"
                    description="仅在与网易云音乐通信时携带上述标识，用于平台风控校验。"
                >
                    <template #leading>
                        <span class="grid h-7 w-7 place-items-center rounded-md bg-muted">
                            <Globe :size="15" class="text-muted-foreground" aria-hidden="true" />
                        </span>
                    </template>
                    <AppTag>必要</AppTag>
                </SettingsRow>
            </SettingsGroup>
        </template>
    </div>
</template>
