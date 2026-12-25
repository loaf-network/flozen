<script setup lang="ts">
import { computed, onMounted, ref } from "vue"
import { useRouter } from "vue-router"
import { Captions, ChevronLeft, Monitor, TriangleAlert } from "@lucide/vue"
import { toast } from "vue-sonner"
import AppButton from "@/components/kit/AppButton.vue"
import AppCard from "@/components/kit/AppCard.vue"
import AppEmpty from "@/components/kit/AppEmpty.vue"
import AppIconButton from "@/components/kit/AppIconButton.vue"
import AppSegmented from "@/components/kit/AppSegmented.vue"
import AppSwitch from "@/components/kit/AppSwitch.vue"
import AppTag from "@/components/kit/AppTag.vue"
import AppTooltip from "@/components/kit/AppTooltip.vue"
import SettingsGroup from "@/components/settings/SettingsGroup.vue"
import SettingsRow from "@/components/settings/SettingsRow.vue"
import { loadConfig, saveConfig, type TaskbarLyricsPosition } from "@/lib/store"
import { isTaskbarLyricsPlatformSupported, refreshTaskbarLyrics } from "@/lib/taskbarLyrics"

const router = useRouter()

const loading = ref(true)
const failed = ref(false)
const supported = ref(false)
const enabled = ref(false)
const position = ref<TaskbarLyricsPosition>("right")
const width = ref(420)
const saving = ref(false)

const positionOptions = [
    { value: "left", label: "左侧" },
    { value: "center", label: "居中" },
    { value: "right", label: "右侧" },
]

const widthPresets = [320, 420, 520]
const widthOptions = [
    { value: "320", label: "较窄" },
    { value: "420", label: "标准" },
    { value: "520", label: "较宽" },
]

const widthValue = computed(() => {
    let nearest = widthPresets[1]
    let minDiff = Infinity
    for (const preset of widthPresets) {
        const diff = Math.abs(preset - width.value)
        if (diff < minDiff) {
            minDiff = diff
            nearest = preset
        }
    }
    return String(nearest)
})

async function load() {
    loading.value = true
    failed.value = false
    try {
        supported.value = await isTaskbarLyricsPlatformSupported()
        const config = await loadConfig()
        enabled.value = Boolean(config.taskbarLyrics)
        position.value =
            config.taskbarLyricsPosition === "left" ||
            config.taskbarLyricsPosition === "center" ||
            config.taskbarLyricsPosition === "right"
                ? config.taskbarLyricsPosition
                : "right"
        const widthNumber = Number(config.taskbarLyricsWidth)
        width.value = Number.isFinite(widthNumber)
            ? Math.min(900, Math.max(240, Math.round(widthNumber)))
            : 420
    } catch {
        failed.value = true
        toast.error("读取任务栏歌词设置失败。")
    } finally {
        loading.value = false
    }
}

onMounted(load)

function back() {
    router.push("/app/settings")
}

async function save(patch: {
    enabled?: boolean
    position?: TaskbarLyricsPosition
    width?: number
}) {
    if (saving.value) return
    saving.value = true
    const previous = {
        enabled: enabled.value,
        position: position.value,
        width: width.value,
    }
    if (patch.enabled !== undefined) enabled.value = patch.enabled
    if (patch.position !== undefined) position.value = patch.position
    if (patch.width !== undefined) width.value = patch.width
    try {
        if (patch.enabled !== undefined) await saveConfig("taskbarLyrics", patch.enabled)
        if (patch.position !== undefined) await saveConfig("taskbarLyricsPosition", patch.position)
        if (patch.width !== undefined) await saveConfig("taskbarLyricsWidth", patch.width)
        await refreshTaskbarLyrics()
    } catch {
        enabled.value = previous.enabled
        position.value = previous.position
        width.value = previous.width
        toast.error("保存任务栏歌词设置失败，请稍后重试。")
    } finally {
        saving.value = false
    }
}

function onToggle(value: boolean) {
    void save({ enabled: value })
}

function onPosition(value: string) {
    if (!enabled.value || saving.value) return
    if (value === "left" || value === "center" || value === "right") {
        void save({ position: value })
    }
}

function onWidth(value: string) {
    if (!enabled.value || saving.value) return
    const parsed = Number(value)
    if (Number.isFinite(parsed)) {
        void save({ width: Math.min(900, Math.max(240, Math.round(parsed))) })
    }
}
</script>

<template>
    <div data-page="settings-taskbar-lyrics" class="page">
        <header class="mb-6 flex items-center gap-2">
            <AppTooltip content="返回设置">
                <AppIconButton label="返回设置" size="md" @click="back">
                    <ChevronLeft :size="16" />
                </AppIconButton>
            </AppTooltip>
            <div class="min-w-0">
                <h1 class="t-title1 text-foreground">任务栏歌词</h1>
                <p class="mt-0.5 text-[12px] leading-4 text-muted-foreground">
                    在 Windows 11 任务栏上显示当前歌词
                </p>
            </div>
        </header>

        <template v-if="loading">
            <SettingsGroup label="任务栏歌词" loading :rows="3" />
        </template>

        <AppCard v-else-if="failed" :padded="false">
            <AppEmpty title="无法读取任务栏歌词设置" description="读取本地配置失败，请稍后重试。">
                <template #icon>
                    <TriangleAlert :size="20" />
                </template>
                <template #action>
                    <AppButton size="sm" @click="load">重试</AppButton>
                </template>
            </AppEmpty>
        </AppCard>

        <template v-else-if="!supported">
            <AppCard :padded="false">
                <AppEmpty
                    title="当前平台暂不支持任务栏歌词"
                    description="任务栏歌词目前仅支持 Windows 11 桌面端，macOS 与 Linux 版本将在后续适配。"
                >
                    <template #icon>
                        <Monitor :size="20" />
                    </template>
                </AppEmpty>
            </AppCard>
        </template>

        <template v-else>
            <SettingsGroup label="任务栏歌词" name="taskbar-lyrics">
                <SettingsRow
                    title="启用任务栏歌词"
                    description="开启后在任务栏空白区域显示当前歌曲歌词，自动跟随任务栏深浅色与显隐。"
                >
                    <template #leading>
                        <span
                            class="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"
                        >
                            <Captions :size="15" />
                        </span>
                    </template>
                    <AppSwitch
                        :model-value="enabled"
                        :disabled="saving"
                        label="启用任务栏歌词"
                        @update:model-value="onToggle"
                    />
                </SettingsRow>
                <SettingsRow
                    title="显示位置"
                    description="优先放置在任务栏对应一侧的空白区域，自动避让开始菜单、应用图标与系统托盘。"
                >
                    <AppSegmented
                        :model-value="position"
                        :options="positionOptions"
                        :disabled="!enabled || saving"
                        aria-label="任务栏歌词显示位置"
                        @update:model-value="onPosition"
                    />
                </SettingsRow>
                <SettingsRow
                    title="显示宽度"
                    description="较长的歌词会自动滚动展示；任务栏空白不足时会自动收窄。"
                >
                    <AppSegmented
                        :model-value="widthValue"
                        :options="widthOptions"
                        :disabled="!enabled || saving"
                        aria-label="任务栏歌词显示宽度"
                        @update:model-value="onWidth"
                    />
                </SettingsRow>
            </SettingsGroup>

            <SettingsGroup label="说明" name="notes">
                <SettingsRow
                    title="Windows 11 任务栏歌词"
                    description="歌词贴合任务栏空白处显示，支持鼠标穿透，点击任务栏不会导致歌词消失或遮挡。"
                >
                    <template #leading>
                        <span
                            class="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"
                        >
                            <Monitor :size="15" />
                        </span>
                    </template>
                    <AppTag>仅 Windows</AppTag>
                </SettingsRow>
            </SettingsGroup>
        </template>
    </div>
</template>
