<script setup lang="ts">
import { onMounted, ref } from "vue"
import { useRouter } from "vue-router"
import {
    ChartColumn,
    Info,
    Palette,
    Captions,
    Puzzle,
    Shield,
    SlidersHorizontal,
    TriangleAlert,
    User,
    Wrench,
} from "@lucide/vue"
import { toast } from "vue-sonner"
import PageHeader from "@/components/kit/PageHeader.vue"
import AppCard from "@/components/kit/AppCard.vue"
import AppListRow from "@/components/kit/AppListRow.vue"
import AppEmpty from "@/components/kit/AppEmpty.vue"
import AppButton from "@/components/kit/AppButton.vue"
import SettingsGroup from "@/components/settings/SettingsGroup.vue"
import { loadConfig, loadTheme, type ThemeMode } from "@/lib/store"
import { formatListeningDuration, getTodayListeningSeconds } from "@/lib/listeningStats"
import pkg from "../../package.json"

const router = useRouter()

const THEME_LABEL: Record<ThemeMode, string> = {
    light: "亮色",
    dark: "暗色",
    auto: "跟随系统",
}

const version = pkg.version
const loading = ref(true)
const failed = ref(false)
const themeLabel = ref("")
const agreed = ref(false)

async function load() {
    loading.value = true
    failed.value = false
    try {
        const [config, mode] = await Promise.all([loadConfig(), loadTheme()])
        themeLabel.value = THEME_LABEL[mode]
        agreed.value = config.onboarded
    } catch {
        failed.value = true
        toast.error("读取设置失败，请稍后重试。")
    } finally {
        loading.value = false
    }
}

onMounted(load)

function go(path: string) {
    router.push(path)
}
</script>

<template>
    <div data-page="settings" class="page">
        <PageHeader title="设置" description="管理账号、外观、隐私与应用信息。" />

        <template v-if="loading">
            <SettingsGroup label="账号" loading :rows="2" />
            <SettingsGroup label="个性化" loading :rows="2" />
            <SettingsGroup label="隐私" loading :rows="1" />
            <SettingsGroup label="关于" loading :rows="1" />
        </template>

        <AppCard v-else-if="failed" :padded="false">
            <AppEmpty title="无法读取设置" description="读取本地配置失败，请稍后重试。">
                <template #icon><TriangleAlert :size="20" /></template>
                <template #action>
                    <AppButton size="sm" @click="load">重试</AppButton>
                </template>
            </AppEmpty>
        </AppCard>

        <template v-else>
            <SettingsGroup label="账号" name="account">
                <AppListRow
                    title="Loaf Network 账号"
                    subtitle="头像、昵称与云端同步"
                    chevron
                    @click="go('/app/settings/loaf')"
                >
                    <template #leading>
                        <span class="grid h-7 w-7 place-items-center rounded-md bg-muted">
                            <User :size="15" class="text-muted-foreground" aria-hidden="true" />
                        </span>
                    </template>
                </AppListRow>
            </SettingsGroup>

            <SettingsGroup label="个性化" name="personalization">
                <AppListRow
                    title="外观"
                    subtitle="主题、强调色、材质与动效"
                    chevron
                    @click="go('/app/settings/appearance')"
                >
                    <template #leading>
                        <span class="grid h-7 w-7 place-items-center rounded-md bg-muted">
                            <Palette :size="15" class="text-muted-foreground" aria-hidden="true" />
                        </span>
                    </template>
                    <template #trailing>
                        <span class="text-[12px] text-muted-foreground">{{ themeLabel }}</span>
                    </template>
                </AppListRow>
                <AppListRow
                    title="音频与音效"
                    subtitle="均衡器、输出设备与交叉淡入淡出"
                    chevron
                    @click="go('/app/settings/audio')"
                >
                    <template #leading>
                        <span
                            class="grid h-7 w-7 place-items-center rounded-md bg-muted text-muted-foreground"
                        >
                            <SlidersHorizontal :size="15" aria-hidden="true" />
                        </span>
                    </template>
                </AppListRow>
                <AppListRow
                    title="听歌统计"
                    subtitle="今日听歌时长与最近趋势"
                    chevron
                    @click="go('/app/settings/listening-stats')"
                >
                    <template #leading>
                        <span
                            class="grid h-7 w-7 place-items-center rounded-md bg-muted text-muted-foreground"
                        >
                            <ChartColumn :size="15" aria-hidden="true" />
                        </span>
                    </template>
                    <template #trailing>
                        <span class="text-[12px] text-muted-foreground">
                            今日 {{ formatListeningDuration(getTodayListeningSeconds()) }}
                        </span>
                    </template>
                </AppListRow>
                <AppListRow
                    title="任务栏歌词"
                    subtitle="在 Windows 11 任务栏上显示当前歌词"
                    chevron
                    @click="go('/app/settings/taskbar-lyrics')"
                >
                    <template #leading>
                        <span
                            class="grid h-7 w-7 place-items-center rounded-md bg-muted text-muted-foreground"
                        >
                            <Captions :size="15" class="text-muted-foreground" aria-hidden="true" />
                        </span>
                    </template>
                </AppListRow>
                <AppListRow
                    title="工具箱"
                    subtitle="窗口控制与实用工具"
                    chevron
                    @click="go('/app/settings/toolbox')"
                >
                    <template #leading>
                        <span class="grid h-7 w-7 place-items-center rounded-md bg-muted">
                            <Wrench :size="15" class="text-muted-foreground" aria-hidden="true" />
                        </span>
                    </template>
                </AppListRow>
                <AppListRow
                    title="插件"
                    subtitle="音乐 Provider 与界面扩展"
                    chevron
                    @click="go('/app/settings/plugins')"
                >
                    <template #leading>
                        <span class="grid h-7 w-7 place-items-center rounded-md bg-muted">
                            <Puzzle :size="15" class="text-muted-foreground" aria-hidden="true" />
                        </span>
                    </template>
                </AppListRow>
            </SettingsGroup>

            <SettingsGroup label="隐私" name="privacy">
                <AppListRow
                    title="隐私"
                    subtitle="信息收集、网络标识与数据共享"
                    chevron
                    @click="go('/app/settings/privacy')"
                >
                    <template #leading>
                        <span class="grid h-7 w-7 place-items-center rounded-md bg-muted">
                            <Shield :size="15" class="text-muted-foreground" aria-hidden="true" />
                        </span>
                    </template>
                    <template #trailing>
                        <span class="text-[12px] text-muted-foreground">
                            {{ agreed ? "已同意" : "未同意" }}
                        </span>
                    </template>
                </AppListRow>
            </SettingsGroup>

            <SettingsGroup label="关于" name="about">
                <AppListRow
                    title="关于 Flozen"
                    subtitle="版本信息与开源许可"
                    chevron
                    @click="go('/app/settings/about')"
                >
                    <template #leading>
                        <span class="grid h-7 w-7 place-items-center rounded-md bg-muted">
                            <Info :size="15" class="text-muted-foreground" aria-hidden="true" />
                        </span>
                    </template>
                    <template #trailing>
                        <span class="text-[12px] text-muted-foreground">v{{ version }}</span>
                    </template>
                </AppListRow>
            </SettingsGroup>
        </template>
    </div>
</template>
