<script setup lang="ts">
import { onMounted, reactive, ref } from "vue"
import { useRouter } from "vue-router"
import { Captions, ChevronLeft, Monitor, RotateCcw, TriangleAlert } from "@lucide/vue"
import { toast } from "vue-sonner"
import AppButton from "@/components/kit/AppButton.vue"
import AppCard from "@/components/kit/AppCard.vue"
import AppEmpty from "@/components/kit/AppEmpty.vue"
import AppIconButton from "@/components/kit/AppIconButton.vue"
import AppInput from "@/components/kit/AppInput.vue"
import AppSegmented from "@/components/kit/AppSegmented.vue"
import AppSwitch from "@/components/kit/AppSwitch.vue"
import AppTag from "@/components/kit/AppTag.vue"
import AppTooltip from "@/components/kit/AppTooltip.vue"
import SettingsGroup from "@/components/settings/SettingsGroup.vue"
import SettingsRow from "@/components/settings/SettingsRow.vue"
import {
    loadConfig,
    saveConfig,
    type TaskbarLyricsAlign,
    type TaskbarLyricsPosition,
    type TaskbarLyricsTextColor,
    type TaskbarLyricsTextStyle,
} from "@/lib/store"
import { isTaskbarLyricsPlatformSupported, refreshTaskbarLyrics } from "@/lib/taskbarLyrics"

const router = useRouter()

const loading = ref(true)
const failed = ref(false)
const supported = ref(false)
const saving = ref(false)

interface TaskbarLyricsForm {
    enabled: boolean
    position: TaskbarLyricsPosition
    width: number
    height: number
    offsetX: number
    offsetY: number
    fontSize: number
    fontWeight: number
    opacity: number
    textStyle: TaskbarLyricsTextStyle
    align: TaskbarLyricsAlign
    showTranslation: boolean
    textColor: TaskbarLyricsTextColor
}

const DEFAULTS: TaskbarLyricsForm = {
    enabled: false,
    position: "right",
    width: 420,
    height: 0,
    offsetX: 0,
    offsetY: 0,
    fontSize: 13,
    fontWeight: 500,
    opacity: 1,
    textStyle: "shadow",
    align: "center",
    showTranslation: true,
    textColor: "auto",
}

const form = reactive<TaskbarLyricsForm>({ ...DEFAULTS })
const drafts = reactive({
    width: "420",
    height: "0",
    offsetX: "0",
    offsetY: "0",
    fontSize: "13",
})

type DraftKey = keyof typeof drafts
const DRAFT_LIMITS: Record<DraftKey, [number, number]> = {
    width: [120, 1200],
    height: [0, 120],
    offsetX: [-2000, 2000],
    offsetY: [-1000, 1000],
    fontSize: [10, 48],
}

const positionOptions = [
    { value: "left", label: "左侧" },
    { value: "center", label: "居中" },
    { value: "right", label: "右侧" },
]

const fontWeightOptions = [
    { value: "400", label: "常规" },
    { value: "500", label: "中等" },
    { value: "600", label: "半粗" },
    { value: "700", label: "粗体" },
]

const opacityOptions = [
    { value: "100", label: "100%" },
    { value: "85", label: "85%" },
    { value: "70", label: "70%" },
    { value: "55", label: "55%" },
]

const textStyleOptions = [
    { value: "shadow", label: "阴影" },
    { value: "outline", label: "描边" },
    { value: "none", label: "无" },
]

const alignOptions = [
    { value: "left", label: "左对齐" },
    { value: "center", label: "居中" },
    { value: "right", label: "右对齐" },
]

const textColorOptions = [
    { value: "auto", label: "跟随主题" },
    { value: "white", label: "白色" },
    { value: "black", label: "黑色" },
]

function normalizeNumber(value: unknown, fallback: number, min: number, max: number): number {
    const parsed = typeof value === "number" ? value : Number(value)
    if (!Number.isFinite(parsed)) return fallback
    return Math.round(Math.min(max, Math.max(min, parsed)))
}

function normalizeOpacity(value: unknown): number {
    const parsed = typeof value === "number" ? value : Number(value)
    if (!Number.isFinite(parsed)) return 1
    return Math.round(Math.min(1, Math.max(0.3, parsed)) * 100) / 100
}

function normalizeTextStyle(value: unknown): TaskbarLyricsTextStyle {
    return value === "outline" || value === "none" ? value : "shadow"
}

function syncDrafts() {
    drafts.width = String(form.width)
    drafts.height = String(form.height)
    drafts.offsetX = String(form.offsetX)
    drafts.offsetY = String(form.offsetY)
    drafts.fontSize = String(form.fontSize)
}

async function load() {
    loading.value = true
    failed.value = false
    try {
        supported.value = await isTaskbarLyricsPlatformSupported()
        const config = await loadConfig()
        form.enabled = Boolean(config.taskbarLyrics)
        form.position =
            config.taskbarLyricsPosition === "left" ||
            config.taskbarLyricsPosition === "center" ||
            config.taskbarLyricsPosition === "right"
                ? config.taskbarLyricsPosition
                : "right"
        form.width = normalizeNumber(config.taskbarLyricsWidth, 420, 120, 1200)
        form.height = normalizeNumber(config.taskbarLyricsHeight, 0, 0, 120)
        form.offsetX = normalizeNumber(config.taskbarLyricsOffsetX, 0, -2000, 2000)
        form.offsetY = normalizeNumber(config.taskbarLyricsOffsetY, 0, -1000, 1000)
        form.fontSize = normalizeNumber(config.taskbarLyricsFontSize, 13, 10, 48)
        form.fontWeight = normalizeNumber(config.taskbarLyricsFontWeight, 500, 300, 800)
        form.opacity = normalizeOpacity(config.taskbarLyricsOpacity)
        form.textStyle = normalizeTextStyle(config.taskbarLyricsTextStyle)
        form.align =
            config.taskbarLyricsAlign === "left" || config.taskbarLyricsAlign === "right"
                ? config.taskbarLyricsAlign
                : "center"
        form.showTranslation = config.taskbarLyricsShowTranslation !== false
        form.textColor =
            config.taskbarLyricsTextColor === "white" || config.taskbarLyricsTextColor === "black"
                ? config.taskbarLyricsTextColor
                : "auto"
        syncDrafts()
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

async function save(patch: Partial<TaskbarLyricsForm>) {
    if (saving.value) return
    saving.value = true
    const previous = { ...form }
    Object.assign(form, patch)
    try {
        if (patch.enabled !== undefined) await saveConfig("taskbarLyrics", patch.enabled)
        if (patch.position !== undefined) await saveConfig("taskbarLyricsPosition", patch.position)
        if (patch.width !== undefined) await saveConfig("taskbarLyricsWidth", patch.width)
        if (patch.height !== undefined) await saveConfig("taskbarLyricsHeight", patch.height)
        if (patch.offsetX !== undefined) await saveConfig("taskbarLyricsOffsetX", patch.offsetX)
        if (patch.offsetY !== undefined) await saveConfig("taskbarLyricsOffsetY", patch.offsetY)
        if (patch.fontSize !== undefined) await saveConfig("taskbarLyricsFontSize", patch.fontSize)
        if (patch.fontWeight !== undefined)
            await saveConfig("taskbarLyricsFontWeight", patch.fontWeight)
        if (patch.opacity !== undefined) await saveConfig("taskbarLyricsOpacity", patch.opacity)
        if (patch.textStyle !== undefined)
            await saveConfig("taskbarLyricsTextStyle", patch.textStyle)
        if (patch.align !== undefined) await saveConfig("taskbarLyricsAlign", patch.align)
        if (patch.showTranslation !== undefined)
            await saveConfig("taskbarLyricsShowTranslation", patch.showTranslation)
        if (patch.textColor !== undefined)
            await saveConfig("taskbarLyricsTextColor", patch.textColor)
        await refreshTaskbarLyrics()
    } catch {
        Object.assign(form, previous)
        syncDrafts()
        toast.error("保存任务栏歌词设置失败，请稍后重试。")
    } finally {
        saving.value = false
    }
}

function onToggle(value: boolean) {
    void save({ enabled: value })
}

function onPosition(value: string) {
    if (!form.enabled || saving.value) return
    if (value === "left" || value === "center" || value === "right") {
        void save({ position: value })
    }
}

function onFontWeight(value: string) {
    if (!form.enabled || saving.value) return
    const parsed = Number(value)
    if (Number.isFinite(parsed)) void save({ fontWeight: parsed })
}

function onOpacity(value: string) {
    if (!form.enabled || saving.value) return
    const parsed = Number(value)
    if (Number.isFinite(parsed)) void save({ opacity: parsed / 100 })
}

function onTextStyle(value: string) {
    if (!form.enabled || saving.value) return
    if (value === "shadow" || value === "outline" || value === "none") {
        void save({ textStyle: value })
    }
}

function onAlign(value: string) {
    if (!form.enabled || saving.value) return
    if (value === "left" || value === "center" || value === "right") {
        void save({ align: value })
    }
}

function onTextColor(value: string) {
    if (!form.enabled || saving.value) return
    if (value === "auto" || value === "white" || value === "black") {
        void save({ textColor: value })
    }
}

function onShowTranslation(value: boolean) {
    if (!form.enabled || saving.value) return
    void save({ showTranslation: value })
}

function commitDraft(key: DraftKey) {
    if (!form.enabled || saving.value) return
    const parsed = Number(drafts[key])
    if (!Number.isFinite(parsed)) {
        syncDrafts()
        return
    }
    const [min, max] = DRAFT_LIMITS[key]
    const next = Math.round(Math.min(max, Math.max(min, parsed)))
    drafts[key] = String(next)
    if (next !== form[key]) void save({ [key]: next } as Partial<TaskbarLyricsForm>)
}

function resetStyle() {
    if (saving.value) return
    void save({ ...DEFAULTS, enabled: form.enabled })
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
            <div class="min-w-0 flex-1">
                <h1 class="t-title1 text-foreground">任务栏歌词</h1>
                <p class="mt-0.5 text-[12px] leading-4 text-muted-foreground">
                    在 Windows 11 任务栏上显示当前歌词
                </p>
            </div>
            <AppButton
                variant="ghost"
                size="sm"
                :disabled="!form.enabled || saving"
                @click="resetStyle"
            >
                <template #icon>
                    <RotateCcw :size="13" />
                </template>
                恢复默认样式
            </AppButton>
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
                    description="开启后在任务栏上显示当前歌曲歌词，自动跟随任务栏深浅色与显隐。"
                >
                    <template #leading>
                        <span
                            class="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"
                        >
                            <Captions :size="15" />
                        </span>
                    </template>
                    <AppSwitch
                        :model-value="form.enabled"
                        :disabled="saving"
                        label="启用任务栏歌词"
                        @update:model-value="onToggle"
                    />
                </SettingsRow>
                <SettingsRow
                    title="定位基准"
                    description="选择左 / 中 / 右基准区域，再用下方 X、Y 轴偏移精确定位到任意位置。"
                >
                    <AppSegmented
                        :model-value="form.position"
                        :options="positionOptions"
                        :disabled="!form.enabled || saving"
                        aria-label="任务栏歌词定位基准"
                        @update:model-value="onPosition"
                    />
                </SettingsRow>
            </SettingsGroup>

            <SettingsGroup label="位置与尺寸" name="taskbar-lyrics-layout">
                <SettingsRow
                    title="X 轴偏移"
                    description="负值向左、正值向右（按系统缩放折算）；可跨过图标区域，最终限制在屏幕内。"
                >
                    <div class="flex items-center gap-1.5">
                        <AppInput
                            v-model="drafts.offsetX"
                            type="number"
                            size="sm"
                            aria-label="任务栏歌词 X 轴偏移"
                            class="w-24"
                            :disabled="!form.enabled || saving"
                            @keydown.enter="commitDraft('offsetX')"
                        />
                        <AppButton
                            variant="secondary"
                            size="sm"
                            :disabled="!form.enabled || saving"
                            @click="commitDraft('offsetX')"
                        >
                            应用
                        </AppButton>
                    </div>
                </SettingsRow>
                <SettingsRow
                    title="Y 轴偏移"
                    description="负值向上、正值向下（按系统缩放折算）；可让歌词悬浮在任务栏上方或贴边。"
                >
                    <div class="flex items-center gap-1.5">
                        <AppInput
                            v-model="drafts.offsetY"
                            type="number"
                            size="sm"
                            aria-label="任务栏歌词 Y 轴偏移"
                            class="w-24"
                            :disabled="!form.enabled || saving"
                            @keydown.enter="commitDraft('offsetY')"
                        />
                        <AppButton
                            variant="secondary"
                            size="sm"
                            :disabled="!form.enabled || saving"
                            @click="commitDraft('offsetY')"
                        >
                            应用
                        </AppButton>
                    </div>
                </SettingsRow>
                <SettingsRow
                    title="显示宽度"
                    description="建议值 120–1200 像素，超出会被屏幕宽度限制。"
                >
                    <div class="flex items-center gap-1.5">
                        <AppInput
                            v-model="drafts.width"
                            type="number"
                            size="sm"
                            aria-label="任务栏歌词显示宽度"
                            class="w-24"
                            :disabled="!form.enabled || saving"
                            @keydown.enter="commitDraft('width')"
                        />
                        <AppButton
                            variant="secondary"
                            size="sm"
                            :disabled="!form.enabled || saving"
                            @click="commitDraft('width')"
                        >
                            应用
                        </AppButton>
                    </div>
                </SettingsRow>
                <SettingsRow
                    title="显示高度"
                    description="0 为跟随任务栏高度；16–120 像素可自定义。"
                >
                    <div class="flex items-center gap-1.5">
                        <AppInput
                            v-model="drafts.height"
                            type="number"
                            size="sm"
                            aria-label="任务栏歌词显示高度"
                            class="w-24"
                            :disabled="!form.enabled || saving"
                            @keydown.enter="commitDraft('height')"
                        />
                        <AppButton
                            variant="secondary"
                            size="sm"
                            :disabled="!form.enabled || saving"
                            @click="commitDraft('height')"
                        >
                            应用
                        </AppButton>
                    </div>
                </SettingsRow>
            </SettingsGroup>

            <SettingsGroup label="文字样式" name="taskbar-lyrics-style">
                <SettingsRow
                    title="字体大小"
                    description="歌词字号，译文会按比例同步缩放（10–48 像素）。"
                >
                    <div class="flex items-center gap-1.5">
                        <AppInput
                            v-model="drafts.fontSize"
                            type="number"
                            size="sm"
                            aria-label="任务栏歌词字体大小"
                            class="w-24"
                            :disabled="!form.enabled || saving"
                            @keydown.enter="commitDraft('fontSize')"
                        />
                        <AppButton
                            variant="secondary"
                            size="sm"
                            :disabled="!form.enabled || saving"
                            @click="commitDraft('fontSize')"
                        >
                            应用
                        </AppButton>
                    </div>
                </SettingsRow>
                <SettingsRow title="字体粗细">
                    <AppSegmented
                        :model-value="String(form.fontWeight)"
                        :options="fontWeightOptions"
                        :disabled="!form.enabled || saving"
                        aria-label="任务栏歌词字体粗细"
                        @update:model-value="onFontWeight"
                    />
                </SettingsRow>
                <SettingsRow title="透明度" description="降低不透明度可让歌词更融入任务栏。">
                    <AppSegmented
                        :model-value="String(Math.round(form.opacity * 100))"
                        :options="opacityOptions"
                        :disabled="!form.enabled || saving"
                        aria-label="任务栏歌词透明度"
                        @update:model-value="onOpacity"
                    />
                </SettingsRow>
                <SettingsRow
                    title="文字描边 / 阴影"
                    description="提高歌词在浅色或复杂任务栏背景上的可读性。"
                >
                    <AppSegmented
                        :model-value="form.textStyle"
                        :options="textStyleOptions"
                        :disabled="!form.enabled || saving"
                        aria-label="任务栏歌词文字描边或阴影"
                        @update:model-value="onTextStyle"
                    />
                </SettingsRow>
                <SettingsRow title="文字对齐" description="多行歌词或译文在窗口内的对齐方式。">
                    <AppSegmented
                        :model-value="form.align"
                        :options="alignOptions"
                        :disabled="!form.enabled || saving"
                        aria-label="任务栏歌词文字对齐"
                        @update:model-value="onAlign"
                    />
                </SettingsRow>
                <SettingsRow
                    title="文字颜色"
                    description="默认跟随任务栏深浅色，也可强制白色或黑色。"
                >
                    <AppSegmented
                        :model-value="form.textColor"
                        :options="textColorOptions"
                        :disabled="!form.enabled || saving"
                        aria-label="任务栏歌词文字颜色"
                        @update:model-value="onTextColor"
                    />
                </SettingsRow>
                <SettingsRow title="显示译文" description="有翻译歌词时在原文下方显示译文。">
                    <AppSwitch
                        :model-value="form.showTranslation"
                        :disabled="!form.enabled || saving"
                        label="任务栏歌词显示译文"
                        @update:model-value="onShowTranslation"
                    />
                </SettingsRow>
            </SettingsGroup>

            <SettingsGroup label="说明" name="notes">
                <SettingsRow
                    title="Windows 11 任务栏歌词"
                    description="歌词层支持鼠标穿透，点击任务栏不会导致歌词消失或遮挡；X/Y 轴偏移可任意精确定位，覆盖图标时请自行调整。"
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
