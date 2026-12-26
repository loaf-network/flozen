<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue"
import { useRouter } from "vue-router"
import {
    AudioLines,
    ChevronDown,
    ChevronLeft,
    Info,
    RefreshCw,
    SlidersHorizontal,
    Speaker,
    TriangleAlert,
} from "@lucide/vue"
import { toast } from "vue-sonner"
import AppButton from "@/components/kit/AppButton.vue"
import AppCard from "@/components/kit/AppCard.vue"
import AppEmpty from "@/components/kit/AppEmpty.vue"
import AppIconButton from "@/components/kit/AppIconButton.vue"
import AppMenu from "@/components/kit/AppMenu.vue"
import AppSegmented from "@/components/kit/AppSegmented.vue"
import AppSheet from "@/components/kit/AppSheet.vue"
import AppSwitch from "@/components/kit/AppSwitch.vue"
import AppTag from "@/components/kit/AppTag.vue"
import AppTooltip from "@/components/kit/AppTooltip.vue"
import EqBandSlider from "@/components/settings/EqBandSlider.vue"
import SettingsGroup from "@/components/settings/SettingsGroup.vue"
import SettingsRow from "@/components/settings/SettingsRow.vue"
import {
    EQ_BAND_FREQUENCIES,
    EQ_BAND_LABELS,
    EQ_PRESETS,
    equalizer,
    hydrateEqualizer,
    listAudioOutputDevices,
    onOutputDeviceChange,
    resetEqualizer,
    setEqualizerBand,
    setEqualizerEnabled,
    setEqualizerPreamp,
    setEqualizerPreset,
    type AudioOutputDevice,
} from "@/lib/audioFx"
import { applyCrossfadeSeconds, setAudioOutputDevice } from "@/lib/player"
import { loadConfig, saveConfig, type EqualizerPresetId } from "@/lib/store"

const router = useRouter()

const loading = ref(true)
const failed = ref(false)
const outputDevices = ref<AudioOutputDevice[]>([])
const deviceId = ref("default")
const deviceRefreshing = ref(false)
const crossfadeSeconds = ref(0)
const eqSheetOpen = ref(false)

const presetItems = EQ_PRESETS.map((preset) => ({ key: preset.id, label: preset.label }))

const crossfadeOptions = [
    { value: "0", label: "关闭" },
    { value: "4", label: "4 秒" },
    { value: "8", label: "8 秒" },
    { value: "12", label: "12 秒" },
]

const presetLabel = computed(
    () => EQ_PRESETS.find((preset) => preset.id === equalizer.preset)?.label ?? "平直",
)

const deviceItems = computed(() =>
    outputDevices.value.map((device) => ({
        key: device.deviceId,
        label: device.isDefault ? `${device.label}` : device.label,
    })),
)

const currentDeviceLabel = computed(() => {
    const found = outputDevices.value.find((device) => device.deviceId === deviceId.value)
    if (found) return found.label
    return deviceId.value === "default" ? "系统默认设备" : "已保存的设备（当前不可用）"
})

const crossfadeValue = computed(() => String(crossfadeSeconds.value))

let removeDeviceListener: (() => void) | null = null

function normalizeCrossfade(value: unknown) {
    const parsed = typeof value === "number" ? value : Number(value)
    if (!Number.isFinite(parsed)) return 0
    return Math.min(15, Math.max(0, Math.round(parsed)))
}

async function refreshDevices(showToast = false) {
    if (deviceRefreshing.value) return
    deviceRefreshing.value = true
    try {
        const list = await listAudioOutputDevices()
        outputDevices.value = list
        if (showToast) toast.success("已刷新音频输出设备列表。")
    } catch {
        outputDevices.value = [{ deviceId: "default", label: "系统默认设备", isDefault: true }]
        if (showToast) toast.error("读取音频输出设备失败。")
    } finally {
        deviceRefreshing.value = false
    }
}

async function load() {
    loading.value = true
    failed.value = false
    try {
        const config = await loadConfig()
        crossfadeSeconds.value = normalizeCrossfade(config.crossfadeSeconds)
        applyCrossfadeSeconds(crossfadeSeconds.value)
        deviceId.value =
            typeof config.audioOutputDeviceId === "string" && config.audioOutputDeviceId
                ? config.audioOutputDeviceId
                : "default"
        hydrateEqualizer({
            enabled: config.equalizerEnabled,
            preset: config.equalizerPreset,
            bands: config.equalizerBands,
            preamp: config.equalizerPreamp,
        })
    } catch {
        failed.value = true
        toast.error("读取音频设置失败，请稍后重试。")
    } finally {
        loading.value = false
    }
    void refreshDevices()
}

onMounted(() => {
    void load()
    removeDeviceListener = onOutputDeviceChange(() => {
        void refreshDevices()
    })
})

onBeforeUnmount(() => {
    removeDeviceListener?.()
    removeDeviceListener = null
})

function back() {
    router.push("/app/settings")
}

async function onToggleEq(value: boolean) {
    const previous = equalizer.enabled
    setEqualizerEnabled(value)
    try {
        await saveConfig("equalizerEnabled", value)
    } catch {
        setEqualizerEnabled(previous)
        toast.error("保存均衡器设置失败，请稍后重试。")
    }
}

async function persistEqualizer() {
    try {
        await saveConfig("equalizerPreset", equalizer.preset)
        await saveConfig("equalizerBands", [...equalizer.bands])
        await saveConfig("equalizerPreamp", equalizer.preamp)
    } catch {
        toast.error("保存均衡器设置失败，请稍后重试。")
    }
}

async function onSelectPreset(key: string) {
    const next = key as EqualizerPresetId
    const previousPreset = equalizer.preset
    const previousBands = [...equalizer.bands]
    setEqualizerPreset(next)
    try {
        await saveConfig("equalizerPreset", equalizer.preset)
        await saveConfig("equalizerBands", [...equalizer.bands])
    } catch {
        hydrateEqualizer({
            enabled: equalizer.enabled,
            preset: previousPreset,
            bands: previousBands,
            preamp: equalizer.preamp,
        })
        toast.error("保存均衡器预设失败，请稍后重试。")
    }
}

function onBandInput(index: number, value: number) {
    setEqualizerBand(index, value)
}

function onBandCommit(index: number, value: number) {
    setEqualizerBand(index, value)
    void persistEqualizer()
}

function onPreampInput(value: number) {
    setEqualizerPreamp(value)
}

function onPreampCommit(value: number) {
    setEqualizerPreamp(value)
    void persistEqualizer()
}

function resetEq() {
    resetEqualizer()
    void persistEqualizer()
}

async function onSelectDevice(key: string) {
    if (key === deviceId.value) return
    const previous = deviceId.value
    deviceId.value = key
    try {
        await setAudioOutputDevice(key)
        await saveConfig("audioOutputDeviceId", key)
        const label =
            outputDevices.value.find((device) => device.deviceId === key)?.label ?? "所选设备"
        toast.success(`已切换到 ${label}。`)
    } catch {
        deviceId.value = previous
        void setAudioOutputDevice(previous).catch(() => {})
        toast.error("切换音频输出设备失败，可能不支持或设备已断开。")
    }
}

async function onCrossfade(value: string) {
    const seconds = normalizeCrossfade(value)
    if (seconds === crossfadeSeconds.value) return
    const previous = crossfadeSeconds.value
    crossfadeSeconds.value = seconds
    applyCrossfadeSeconds(seconds)
    try {
        await saveConfig("crossfadeSeconds", seconds)
    } catch {
        crossfadeSeconds.value = previous
        applyCrossfadeSeconds(previous)
        toast.error("保存交叉淡入淡出设置失败，请稍后重试。")
    }
}
</script>

<template>
    <div data-page="settings-audio" class="page">
        <header class="mb-6 flex items-center gap-2">
            <AppTooltip content="返回设置">
                <AppIconButton label="返回设置" size="md" @click="back">
                    <ChevronLeft :size="16" />
                </AppIconButton>
            </AppTooltip>
            <div class="min-w-0">
                <h1 class="t-title1 text-foreground">音频与音效</h1>
                <p class="mt-0.5 text-[12px] leading-4 text-muted-foreground">
                    均衡器、音频输出设备与交叉淡入淡出
                </p>
            </div>
        </header>

        <template v-if="loading">
            <SettingsGroup label="均衡器" loading :rows="3" />
            <SettingsGroup label="输出设备" loading :rows="1" />
            <SettingsGroup label="播放" loading :rows="1" />
        </template>

        <AppCard v-else-if="failed" :padded="false">
            <AppEmpty title="无法读取音频设置" description="读取本地配置失败，请稍后重试。">
                <template #icon>
                    <TriangleAlert :size="20" />
                </template>
                <template #action>
                    <AppButton size="sm" @click="load">重试</AppButton>
                </template>
            </AppEmpty>
        </AppCard>

        <template v-else>
            <SettingsGroup label="均衡器" name="equalizer">
                <SettingsRow
                    title="启用均衡器"
                    description="通过 10 段均衡器实时调整频响，关闭时保持原始音质。"
                >
                    <template #leading>
                        <span
                            class="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"
                        >
                            <SlidersHorizontal :size="15" />
                        </span>
                    </template>
                    <AppSwitch
                        :model-value="equalizer.enabled"
                        label="启用均衡器"
                        @update:model-value="onToggleEq"
                    />
                </SettingsRow>
                <SettingsRow
                    title="音效预设"
                    :description="`当前预设：${presetLabel}。选择预设会覆盖 10 段增益。`"
                >
                    <AppMenu :items="presetItems" :width="160" @select="onSelectPreset">
                        <template #trigger>
                            <AppButton variant="secondary" size="sm">
                                {{ presetLabel }}
                                <ChevronDown :size="13" />
                            </AppButton>
                        </template>
                    </AppMenu>
                </SettingsRow>
                <SettingsRow
                    title="自定义调节"
                    description="精确调整各频段与前置增益，调整后预设自动变为「自定义」。"
                >
                    <AppButton variant="secondary" size="sm" @click="eqSheetOpen = true">
                        调节均衡器
                    </AppButton>
                </SettingsRow>
            </SettingsGroup>

            <SettingsGroup label="输出设备" name="output">
                <SettingsRow
                    title="音频输出设备"
                    description="选择音乐播放的扬声器或耳机；设备连接变化时会自动刷新列表。"
                >
                    <template #leading>
                        <span
                            class="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"
                        >
                            <Speaker :size="15" />
                        </span>
                    </template>
                    <AppTooltip content="刷新设备列表">
                        <AppIconButton
                            label="刷新音频输出设备列表"
                            size="sm"
                            :disabled="deviceRefreshing"
                            @click="refreshDevices(true)"
                        >
                            <RefreshCw :size="14" />
                        </AppIconButton>
                    </AppTooltip>
                    <AppMenu :items="deviceItems" :width="240" @select="onSelectDevice">
                        <template #trigger>
                            <AppButton variant="secondary" size="sm">
                                <span class="max-w-44 truncate">{{ currentDeviceLabel }}</span>
                                <ChevronDown :size="13" />
                            </AppButton>
                        </template>
                    </AppMenu>
                </SettingsRow>
            </SettingsGroup>

            <SettingsGroup label="播放" name="playback">
                <SettingsRow
                    title="交叉淡入淡出"
                    description="切歌前提前淡入下一首并淡出当前歌曲；单曲循环与队列末尾不生效。"
                >
                    <template #leading>
                        <span
                            class="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"
                        >
                            <AudioLines :size="15" />
                        </span>
                    </template>
                    <AppSegmented
                        :model-value="crossfadeValue"
                        :options="crossfadeOptions"
                        aria-label="交叉淡入淡出时长"
                        @update:model-value="onCrossfade"
                    />
                </SettingsRow>
            </SettingsGroup>

            <SettingsGroup label="说明" name="notes">
                <SettingsRow
                    title="音频处理"
                    description="均衡器与交叉淡入淡出会即时生效；不支持跨域的音源会自动旁路均衡器以保证正常出声。"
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
            v-model="eqSheetOpen"
            title="均衡器"
            description="拖动频段实时预览，双击频段可归零；调整后预设会变为「自定义」。"
            side="center"
            :width="560"
        >
            <div class="space-y-4">
                <div class="flex items-center justify-between gap-3">
                    <p class="text-[12px] leading-4 text-muted-foreground">
                        前置增益与 10 段频率增益范围均为 -12 至 +12 dB。
                    </p>
                    <AppButton variant="ghost" size="sm" @click="resetEq">恢复平直</AppButton>
                </div>
                <div class="flex items-end justify-center gap-1 overflow-x-auto px-1 pt-1 pb-2">
                    <EqBandSlider
                        :model-value="equalizer.preamp"
                        label="PRE"
                        title="前置增益"
                        @update:model-value="onPreampInput"
                        @commit="onPreampCommit"
                    />
                    <div class="mx-1 mb-5 h-20 w-px shrink-0 bg-border" aria-hidden="true" />
                    <EqBandSlider
                        v-for="(frequency, index) in EQ_BAND_FREQUENCIES"
                        :key="frequency"
                        :model-value="equalizer.bands[index] ?? 0"
                        :label="EQ_BAND_LABELS[index]"
                        :title="`${frequency} Hz`"
                        @update:model-value="onBandInput(index, $event)"
                        @commit="onBandCommit(index, $event)"
                    />
                </div>
                <div
                    class="flex items-center justify-center gap-2 text-[11px] text-muted-foreground"
                >
                    <AudioLines :size="13" aria-hidden="true" />
                    <span>频段从左到右：31 Hz – 16 kHz</span>
                </div>
            </div>
            <template #footer>
                <AppButton variant="secondary" size="sm" @click="resetEq">重置</AppButton>
                <AppButton variant="primary" size="sm" @click="eqSheetOpen = false">
                    完成
                </AppButton>
            </template>
        </AppSheet>
    </div>
</template>
