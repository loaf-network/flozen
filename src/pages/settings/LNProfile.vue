<script setup lang="ts">
import { onMounted, ref } from "vue"
import { useRouter } from "vue-router"
import { ChevronLeft, ExternalLink, LogIn, LogOut, TriangleAlert } from "@lucide/vue"
import { openUrl } from "@tauri-apps/plugin-opener"
import { toast } from "vue-sonner"
import AppButton from "@/components/kit/AppButton.vue"
import AppCard from "@/components/kit/AppCard.vue"
import AppEmpty from "@/components/kit/AppEmpty.vue"
import AppIconButton from "@/components/kit/AppIconButton.vue"
import AppListRow from "@/components/kit/AppListRow.vue"
import AppTag from "@/components/kit/AppTag.vue"
import AppTooltip from "@/components/kit/AppTooltip.vue"
import SettingsGroup from "@/components/settings/SettingsGroup.vue"
import SettingsRow from "@/components/settings/SettingsRow.vue"
import { loadConfig } from "@/lib/store"

const router = useRouter()

const loading = ref(true)
const failed = ref(false)

onMounted(loadAccount)

async function loadAccount() {
    loading.value = true
    failed.value = false
    try {
        // 账号状态与其他设置一起存放在本地配置中，读取失败时给出可重试的错误态
        await loadConfig()
    } catch {
        failed.value = true
        toast.error("读取 Loaf Network 账号配置失败。")
    } finally {
        loading.value = false
    }
}

function back() {
    router.push("/app/settings")
}

async function visitSite() {
    try {
        await openUrl("https://loaf.network")
    } catch {
        const opened = window.open("https://loaf.network", "_blank", "noopener,noreferrer")
        if (!opened) toast.error("无法打开链接，请稍后重试。")
    }
}
</script>

<template>
    <div data-page="settings-loaf" class="page">
        <header class="mb-6 flex items-center gap-2">
            <AppTooltip content="返回设置">
                <AppIconButton label="返回设置" size="md" @click="back">
                    <ChevronLeft :size="16" />
                </AppIconButton>
            </AppTooltip>
            <div class="min-w-0">
                <h1 class="t-title1 text-foreground">Loaf Network 账号</h1>
                <p class="mt-0.5 text-[12px] leading-4 text-muted-foreground">
                    管理 Loaf Network 账号与云端服务
                </p>
            </div>
        </header>

        <template v-if="loading">
            <SettingsGroup label="账号" loading :rows="2" />
            <SettingsGroup label="关于 Loaf Network" loading :rows="2" />
        </template>

        <AppCard v-else-if="failed" :padded="false">
            <AppEmpty title="无法读取账号信息" description="读取本地账号配置失败，请稍后重试。">
                <template #icon>
                    <TriangleAlert :size="20" />
                </template>
                <template #action>
                    <AppButton size="sm" @click="loadAccount">重试</AppButton>
                </template>
            </AppEmpty>
        </AppCard>

        <template v-else>
            <SettingsGroup label="账号" name="account">
                <AppEmpty
                    title="尚未登录 Loaf Network"
                    description="登录后可同步头像、昵称与云端偏好。Loaf Network 账号服务尚未开放，敬请期待。"
                >
                    <template #icon>
                        <span class="text-[15px] font-semibold text-primary">L</span>
                    </template>
                    <template #action>
                        <div class="flex items-center gap-2">
                            <AppButton variant="primary" size="sm" disabled>
                                <template #icon>
                                    <LogIn :size="13" />
                                </template>
                                登录
                            </AppButton>
                            <AppButton variant="ghost" size="sm" disabled>
                                <template #icon>
                                    <LogOut :size="13" />
                                </template>
                                退出登录
                            </AppButton>
                        </div>
                    </template>
                </AppEmpty>
            </SettingsGroup>

            <SettingsGroup label="关于 Loaf Network" name="about">
                <SettingsRow title="Loaf Network" description="面向创作者的下一代网络服务">
                    <template #leading>
                        <span class="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-muted">
                            <span class="text-[13px] font-semibold text-primary">L</span>
                        </span>
                    </template>
                    <AppTag>未登录</AppTag>
                </SettingsRow>
                <AppListRow
                    title="访问 loaf.network"
                    subtitle="了解 Loaf Network 的更多服务"
                    chevron
                    @click="visitSite"
                >
                    <template #leading>
                        <span
                            class="grid h-7 w-7 place-items-center rounded-md bg-muted text-muted-foreground"
                        >
                            <ExternalLink :size="15" />
                        </span>
                    </template>
                </AppListRow>
            </SettingsGroup>

            <AppCard :padded="false" class="mt-6">
                <p class="px-3 py-2 text-[11px] leading-4 text-subtle">
                    Loaf Network 账号与网易云音乐账号相互独立，本页仅管理 Loaf Network 相关服务。
                </p>
            </AppCard>
        </template>
    </div>
</template>
