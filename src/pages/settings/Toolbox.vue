<script setup lang="ts">
import { computed, onMounted, ref } from "vue"
import { useRouter } from "vue-router"
import {
    ChevronDown,
    ChevronLeft,
    Info,
    LayoutGrid,
    Maximize,
    Minus,
    Monitor,
    Plus,
    Power,
    TriangleAlert,
} from "@lucide/vue"
import { toast } from "vue-sonner"
import AppButton from "@/components/kit/AppButton.vue"
import AppCard from "@/components/kit/AppCard.vue"
import AppEmpty from "@/components/kit/AppEmpty.vue"
import AppIconButton from "@/components/kit/AppIconButton.vue"
import AppInput from "@/components/kit/AppInput.vue"
import AppMenu from "@/components/kit/AppMenu.vue"
import AppSheet from "@/components/kit/AppSheet.vue"
import AppSwitch from "@/components/kit/AppSwitch.vue"
import AppTag from "@/components/kit/AppTag.vue"
import AppTooltip from "@/components/kit/AppTooltip.vue"
import SettingsGroup from "@/components/settings/SettingsGroup.vue"
import SettingsRow from "@/components/settings/SettingsRow.vue"
import { loadConfig, saveConfig } from "@/lib/store"
import { getAutostartEnabled, setAutostartEnabled, syncCloseToTray } from "@/lib/desktop"

const router = useRouter()

const width = ref(800)
const height = ref(600)
const widthText = ref("800")
const heightText = ref("600")
const minWidth = 640
const minHeight = 480
const loading = ref(true)
const errorMessage = ref("")
const applying = ref(false)
const showSizeSheet = ref(false)
const desktopLoaded = ref(false)
const closeToTray = ref(true)
const closeToTrayBusy = ref(false)
const autostart = ref(false)
const autostartBusy = ref(false)

const presets = [
    { label: "640 × 480", w: 640, h: 480 },
    { label: "800 × 600", w: 800, h: 600 },
    { label: "1024 × 768", w: 1024, h: 768 },
    { label: "1280 × 720", w: 1280, h: 720 },
    { label: "1366 × 768", w: 1366, h: 768 },
    { label: "1600 × 900", w: 1600, h: 900 },
    { label: "1920 × 1080", w: 1920, h: 1080 },
]

const presetItems = presets.map((preset, index) => ({
    key: String(index),
    label: preset.label,
}))

const currentSize = computed(() => `${width.value} × ${height.value}`)

onMounted(() => {
    getCurrentSize()
    void loadDesktopSettings()
})

async function loadDesktopSettings() {
    desktopLoaded.value = false
    try {
        const config = await loadConfig()
        closeToTray.value = config.closeToTray
    } catch {
        // 读取失败时保持默认值
    }
    try {
        autostart.value = await getAutostartEnabled()
    } catch {
        autostart.value = false
    } finally {
        desktopLoaded.value = true
    }
}

async function onToggleCloseToTray(value: boolean) {
    if (closeToTrayBusy.value) return
    closeToTrayBusy.value = true
    const previous = closeToTray.value
    closeToTray.value = value
    try {
        await saveConfig("closeToTray", value)
        await syncCloseToTray(value)
        toast.success(value ? "已开启关闭到系统托盘。" : "已关闭关闭到托盘，关闭窗口将退出应用。")
    } catch {
        closeToTray.value = previous
        toast.error("保存托盘设置失败，请稍后重试。")
    } finally {
        closeToTrayBusy.value = false
    }
}

async function onToggleAutostart(value: boolean) {
    if (autostartBusy.value) return
    autostartBusy.value = true
    try {
        await setAutostartEnabled(value)
        autostart.value = value
        toast.success(value ? "已开启开机自动启动。" : "已关闭开机自动启动。")
    } catch {
        toast.error("设置开机自启失败，请稍后重试。")
    } finally {
        autostartBusy.value = false
    }
}

async function getCurrentSize() {
    loading.value = true
    errorMessage.value = ""
    try {
        const { getCurrentWindow } = await import("@tauri-apps/api/window")
        const win = getCurrentWindow()
        const [size, scaleFactor] = await Promise.all([win.outerSize(), win.scaleFactor()])
        const logical = size.toLogical(scaleFactor)
        width.value = Math.round(logical.width)
        height.value = Math.round(logical.height)
        widthText.value = String(width.value)
        heightText.value = String(height.value)
    } catch {
        errorMessage.value = "无法读取当前窗口大小，请确认应用运行在桌面环境中。"
        toast.error("获取窗口大小失败。")
    } finally {
        loading.value = false
    }
}

async function applySize() {
    applying.value = true
    try {
        const { getCurrentWindow } = await import("@tauri-apps/api/window")
        const win = getCurrentWindow()
        const { LogicalSize } = await import("@tauri-apps/api/dpi")
        await win.setSize(new LogicalSize(width.value, height.value))
        toast.success(`窗口已调整为 ${width.value} × ${height.value}。`)
    } catch {
        toast.error("调整窗口大小失败。")
    } finally {
        applying.value = false
    }
}

async function applyPreset(preset: { w: number; h: number }) {
    width.value = preset.w
    height.value = preset.h
    widthText.value = String(preset.w)
    heightText.value = String(preset.h)
    await applySize()
}

function handlePreset(key: string) {
    const preset = presets[Number(key)]
    if (preset) applyPreset(preset)
}

function stepWidth(delta: number) {
    width.value = Math.max(minWidth, width.value + delta)
    widthText.value = String(width.value)
}

function stepHeight(delta: number) {
    height.value = Math.max(minHeight, height.value + delta)
    heightText.value = String(height.value)
}

function openSizeSheet() {
    widthText.value = String(width.value)
    heightText.value = String(height.value)
    showSizeSheet.value = true
}

async function applyFromSheet() {
    const nextWidth = Math.round(Number(widthText.value))
    const nextHeight = Math.round(Number(heightText.value))
    if (
        !Number.isFinite(nextWidth) ||
        !Number.isFinite(nextHeight) ||
        nextWidth <= 0 ||
        nextHeight <= 0
    ) {
        toast.error("请输入有效的窗口尺寸。")
        return
    }
    width.value = Math.max(minWidth, nextWidth)
    height.value = Math.max(minHeight, nextHeight)
    widthText.value = String(width.value)
    heightText.value = String(height.value)
    await applySize()
    showSizeSheet.value = false
}

function back() {
    router.push("/app/settings")
}
</script>

<template>
    <div data-page="settings-toolbox" class="page">
        <header class="mb-6 flex items-center gap-2">
            <AppTooltip content="返回设置">
                <AppIconButton label="返回设置" size="md" @click="back">
                    <ChevronLeft :size="16" />
                </AppIconButton>
            </AppTooltip>
            <div class="min-w-0">
                <h1 class="t-title1 text-foreground">工具箱</h1>
                <p class="mt-0.5 text-[12px] leading-4 text-muted-foreground">
                    窗口尺寸、系统托盘、开机自启与常用分辨率预设
                </p>
            </div>
        </header>

        <template v-if="loading">
            <SettingsGroup label="窗口" loading :rows="2" />
            <SettingsGroup label="系统" loading :rows="2" />
        </template>

        <AppCard v-else-if="errorMessage" :padded="false">
            <AppEmpty title="无法读取窗口信息" :description="errorMessage">
                <template #icon>
                    <TriangleAlert :size="20" />
                </template>
                <template #action>
                    <AppButton size="sm" @click="getCurrentSize">重试</AppButton>
                </template>
            </AppEmpty>
        </AppCard>

        <template v-else>
            <SettingsGroup label="窗口" name="window">
                <SettingsRow
                    title="窗口大小"
                    :description="`当前为 ${currentSize}，最小尺寸 ${minWidth} × ${minHeight}。`"
                >
                    <template #leading>
                        <span
                            class="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"
                        >
                            <Maximize :size="15" />
                        </span>
                    </template>
                    <AppButton variant="secondary" size="sm" @click="openSizeSheet">
                        调整大小
                    </AppButton>
                </SettingsRow>
                <SettingsRow title="预设尺寸" description="选择常用分辨率，窗口会立即调整。">
                    <template #leading>
                        <span
                            class="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"
                        >
                            <LayoutGrid :size="15" />
                        </span>
                    </template>
                    <AppMenu :items="presetItems" :width="160" @select="handlePreset">
                        <template #trigger>
                            <AppButton variant="secondary" size="sm" :loading="applying">
                                选择预设
                                <ChevronDown :size="13" />
                            </AppButton>
                        </template>
                    </AppMenu>
                </SettingsRow>
            </SettingsGroup>

            <SettingsGroup label="系统" name="system">
                <SettingsRow
                    title="关闭时最小化到系统托盘"
                    description="关闭窗口后继续在后台播放，可从托盘图标恢复窗口或退出应用。"
                >
                    <template #leading>
                        <span
                            class="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"
                        >
                            <Monitor :size="15" />
                        </span>
                    </template>
                    <AppSwitch
                        :model-value="closeToTray"
                        :disabled="closeToTrayBusy || !desktopLoaded"
                        label="关闭时最小化到系统托盘"
                        @update:model-value="onToggleCloseToTray"
                    />
                </SettingsRow>
                <SettingsRow title="开机自动启动" description="登录系统后自动启动 Flozen。">
                    <template #leading>
                        <span
                            class="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"
                        >
                            <Power :size="15" />
                        </span>
                    </template>
                    <AppSwitch
                        :model-value="autostart"
                        :disabled="autostartBusy || !desktopLoaded"
                        label="开机自动启动"
                        @update:model-value="onToggleAutostart"
                    />
                </SettingsRow>
            </SettingsGroup>

            <SettingsGroup label="说明" name="notes">
                <SettingsRow
                    title="调整立即生效"
                    description="窗口尺寸会直接写入系统窗口；若当前屏幕较小，过大的尺寸可能超出可视区域。"
                >
                    <template #leading>
                        <span
                            class="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"
                        >
                            <Info :size="15" />
                        </span>
                    </template>
                    <AppTag>即时生效</AppTag>
                </SettingsRow>
            </SettingsGroup>
        </template>

        <AppSheet
            v-model="showSizeSheet"
            title="调整窗口大小"
            description="尺寸单位为逻辑像素，最小 640 × 480。"
            side="center"
            :width="360"
        >
            <div class="space-y-3">
                <div>
                    <p class="mb-2 text-[11px] font-medium text-muted-foreground">宽度</p>
                    <div class="flex items-center gap-2">
                        <AppIconButton label="宽度减少 10 像素" size="sm" @click="stepWidth(-10)">
                            <Minus :size="14" />
                        </AppIconButton>
                        <AppInput
                            v-model="widthText"
                            type="number"
                            class="min-w-0 flex-1"
                            aria-label="窗口宽度（像素）"
                        />
                        <AppIconButton label="宽度增加 10 像素" size="sm" @click="stepWidth(10)">
                            <Plus :size="14" />
                        </AppIconButton>
                    </div>
                </div>
                <div>
                    <p class="mb-2 text-[11px] font-medium text-muted-foreground">高度</p>
                    <div class="flex items-center gap-2">
                        <AppIconButton label="高度减少 10 像素" size="sm" @click="stepHeight(-10)">
                            <Minus :size="14" />
                        </AppIconButton>
                        <AppInput
                            v-model="heightText"
                            type="number"
                            class="min-w-0 flex-1"
                            aria-label="窗口高度（像素）"
                        />
                        <AppIconButton label="高度增加 10 像素" size="sm" @click="stepHeight(10)">
                            <Plus :size="14" />
                        </AppIconButton>
                    </div>
                </div>
            </div>
            <template #footer>
                <AppButton variant="secondary" size="sm" @click="showSizeSheet = false">
                    取消
                </AppButton>
                <AppButton variant="primary" size="sm" :loading="applying" @click="applyFromSheet">
                    应用
                </AppButton>
            </template>
        </AppSheet>
    </div>
</template>
