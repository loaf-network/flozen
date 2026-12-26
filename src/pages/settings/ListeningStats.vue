<script setup lang="ts">
import { computed, onMounted, ref } from "vue"
import { useRouter } from "vue-router"
import { ChartColumn, ChevronLeft, Headphones, Trash2, TriangleAlert } from "@lucide/vue"
import { toast } from "vue-sonner"
import AppButton from "@/components/kit/AppButton.vue"
import AppCard from "@/components/kit/AppCard.vue"
import AppCover from "@/components/kit/AppCover.vue"
import AppEmpty from "@/components/kit/AppEmpty.vue"
import AppIconButton from "@/components/kit/AppIconButton.vue"
import AppSheet from "@/components/kit/AppSheet.vue"
import AppSwitch from "@/components/kit/AppSwitch.vue"
import AppTooltip from "@/components/kit/AppTooltip.vue"
import SettingsGroup from "@/components/settings/SettingsGroup.vue"
import SettingsRow from "@/components/settings/SettingsRow.vue"
import { coverUrl } from "@/lib/covers"
import { loadConfig, saveConfig } from "@/lib/store"
import {
    clearListeningStats,
    formatListeningDuration,
    getMonthListeningSeconds,
    getMonthPlayCount,
    getRecentListeningDays,
    getTodayListeningSeconds,
    getTodayPlayCount,
    getTotalListeningSeconds,
    getTotalPlayCount,
    getTrackPlayStats,
    getWeekListeningSeconds,
    getWeekPlayCount,
    refreshListeningStatsSettings,
} from "@/lib/listeningStats"

const router = useRouter()
const loading = ref(true)
const failed = ref(false)
const enabled = ref(true)
const sidebar = ref(true)
const saving = ref(false)
const confirmClear = ref(false)

const stats = computed(() => [
    { label: "今日听歌", seconds: getTodayListeningSeconds(), plays: getTodayPlayCount() },
    { label: "本周", seconds: getWeekListeningSeconds(), plays: getWeekPlayCount() },
    { label: "本月", seconds: getMonthListeningSeconds(), plays: getMonthPlayCount() },
    { label: "累计", seconds: getTotalListeningSeconds(), plays: getTotalPlayCount() },
])

const recentDays = computed(() => getRecentListeningDays(7))
const maxRecentSeconds = computed(() => Math.max(1, ...recentDays.value.map((day) => day.seconds)))
const trackStats = computed(() => getTrackPlayStats(20))

function barWidth(seconds: number): string {
    if (seconds <= 0) return "0%"
    return `${Math.max(4, Math.round((seconds / maxRecentSeconds.value) * 100))}%`
}

async function load() {
    loading.value = true
    failed.value = false
    try {
        const config = await loadConfig()
        enabled.value = config.listeningStatsEnabled !== false
        sidebar.value = config.listeningStatsSidebar !== false
        await refreshListeningStatsSettings()
    } catch {
        failed.value = true
        toast.error("读取听歌统计设置失败。")
    } finally {
        loading.value = false
    }
}

onMounted(load)

function back() {
    router.push("/app/settings")
}

async function toggleEnabled(value: boolean) {
    if (saving.value) return
    saving.value = true
    const previous = enabled.value
    enabled.value = value
    try {
        await saveConfig("listeningStatsEnabled", value)
        await refreshListeningStatsSettings()
    } catch {
        enabled.value = previous
        toast.error("保存听歌统计设置失败，请稍后重试。")
    } finally {
        saving.value = false
    }
}

async function toggleSidebar(value: boolean) {
    if (saving.value) return
    saving.value = true
    const previous = sidebar.value
    sidebar.value = value
    try {
        await saveConfig("listeningStatsSidebar", value)
        await refreshListeningStatsSettings()
    } catch {
        sidebar.value = previous
        toast.error("保存听歌统计设置失败，请稍后重试。")
    } finally {
        saving.value = false
    }
}

async function clearNow() {
    confirmClear.value = false
    try {
        await clearListeningStats()
        toast.success("已清空听歌统计。")
    } catch {
        toast.error("清空听歌统计失败。")
    }
}
</script>

<template>
    <div data-page="settings-listening-stats" class="page">
        <header class="mb-6 flex items-center gap-2">
            <AppTooltip content="返回设置">
                <AppIconButton label="返回设置" size="md" @click="back">
                    <ChevronLeft :size="16" />
                </AppIconButton>
            </AppTooltip>
            <div class="min-w-0">
                <h1 class="t-title1 text-foreground">听歌统计</h1>
                <p class="mt-0.5 text-[12px] leading-4 text-muted-foreground">
                    记录每天实际的听歌时长与播放曲目次数，数据只保存在本机
                </p>
            </div>
        </header>

        <template v-if="loading">
            <SettingsGroup label="听歌统计" loading :rows="2" />
        </template>

        <AppCard v-else-if="failed" :padded="false">
            <AppEmpty title="无法读取听歌统计" description="读取本地配置失败，请稍后重试。">
                <template #icon>
                    <TriangleAlert :size="20" />
                </template>
                <template #action>
                    <AppButton size="sm" @click="load">重试</AppButton>
                </template>
            </AppEmpty>
        </AppCard>

        <template v-else>
            <div class="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <AppCard v-for="item in stats" :key="item.label" class="flex flex-col gap-1">
                    <span class="t-caption text-muted-foreground">{{ item.label }}</span>
                    <span class="t-title2 tabular-nums text-foreground">{{
                        formatListeningDuration(item.seconds)
                    }}</span>
                    <span class="text-[11px] tabular-nums text-subtle">
                        播放曲目 {{ item.plays }} 次
                    </span>
                </AppCard>
            </div>

            <SettingsGroup label="统计设置" name="listening-stats-settings">
                <SettingsRow
                    title="启用听歌统计"
                    description="在歌曲播放时自动累计听歌时长与播放曲目次数；关闭后不再记录新的数据。"
                >
                    <template #leading>
                        <span
                            class="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"
                        >
                            <Headphones :size="15" />
                        </span>
                    </template>
                    <AppSwitch
                        :model-value="enabled"
                        :disabled="saving"
                        label="启用听歌统计"
                        @update:model-value="toggleEnabled"
                    />
                </SettingsRow>
                <SettingsRow
                    title="侧边栏显示今日听歌时间"
                    description="在侧边栏左下角显示当天累计的听歌时长。"
                >
                    <AppSwitch
                        :model-value="sidebar"
                        :disabled="!enabled || saving"
                        label="侧边栏显示今日听歌时间"
                        @update:model-value="toggleSidebar"
                    />
                </SettingsRow>
            </SettingsGroup>

            <SettingsGroup label="最近 7 天" name="listening-stats-recent">
                <div class="flex flex-col gap-2.5 px-3 py-3">
                    <div
                        v-for="day in recentDays"
                        :key="day.key"
                        class="flex items-center gap-3"
                        :title="`${day.key}：${formatListeningDuration(day.seconds)}，播放曲目 ${day.plays} 次`"
                    >
                        <span class="w-10 shrink-0 text-[11px] text-muted-foreground">
                            {{ day.label }}
                        </span>
                        <div class="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
                            <div
                                class="h-full rounded-full bg-primary transition-[width] duration-300"
                                :style="{ width: barWidth(day.seconds) }"
                            />
                        </div>
                        <span
                            class="flex w-16 shrink-0 flex-col items-end text-right text-[11px] leading-4 tabular-nums text-muted-foreground"
                        >
                            <span>{{ formatListeningDuration(day.seconds) }}</span>
                            <span class="text-[10px] text-subtle">{{ day.plays }} 次</span>
                        </span>
                    </div>
                </div>
            </SettingsGroup>

            <SettingsGroup label="歌曲播放次数" name="listening-stats-track-plays">
                <div
                    v-if="!trackStats.length"
                    class="px-3 py-4 text-center text-[12px] text-muted-foreground"
                >
                    还没有播放记录
                </div>
                <div
                    v-for="(item, index) in trackStats"
                    :key="item.key"
                    class="flex items-center gap-3 px-3 py-2"
                >
                    <span class="w-5 shrink-0 text-center text-[11px] tabular-nums text-subtle">
                        {{ index + 1 }}
                    </span>
                    <AppCover
                        :src="coverUrl(item.cover, 60, item.providerId)"
                        :alt="item.name"
                        rounded="sm"
                        :icon-size="14"
                        class="h-8 w-8 shrink-0"
                    />
                    <div class="min-w-0 flex-1">
                        <p class="truncate text-[13px] leading-[17px] font-medium text-foreground">
                            {{ item.name }}
                        </p>
                        <p class="mt-0.5 truncate text-[11px] leading-4 text-muted-foreground">
                            {{ item.artists || "未知歌手" }}
                        </p>
                    </div>
                    <span class="shrink-0 text-[12px] font-medium tabular-nums text-foreground">
                        {{ item.count }} 次
                    </span>
                </div>
            </SettingsGroup>

            <SettingsGroup label="数据" name="listening-stats-data">
                <SettingsRow
                    title="清空听歌统计"
                    description="删除本机保存的全部听歌时长与播放曲目记录，无法恢复。"
                >
                    <template #leading>
                        <span
                            class="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"
                        >
                            <Trash2 :size="15" />
                        </span>
                    </template>
                    <AppButton variant="danger" size="sm" @click="confirmClear = true">
                        清空统计
                    </AppButton>
                </SettingsRow>
            </SettingsGroup>

            <SettingsGroup label="说明" name="listening-stats-notes">
                <SettingsRow
                    title="统计口径"
                    description="按播放中的实际时长累计，暂停或停止播放时不计时；每开始播放一首曲目计 1 次；每 10 秒左右自动写入本机，不会上传。"
                >
                    <template #leading>
                        <span
                            class="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"
                        >
                            <ChartColumn :size="15" />
                        </span>
                    </template>
                </SettingsRow>
            </SettingsGroup>
        </template>

        <AppSheet
            v-model="confirmClear"
            title="清空听歌统计"
            description="将删除本机保存的全部听歌时长与播放曲目记录，且无法恢复。"
            side="center"
            :width="380"
        >
            <div class="flex justify-end gap-2">
                <AppButton variant="ghost" size="md" @click="confirmClear = false">取消</AppButton>
                <AppButton variant="danger" size="md" @click="clearNow">确认清空</AppButton>
            </div>
        </AppSheet>
    </div>
</template>
