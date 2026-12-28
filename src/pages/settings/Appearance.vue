<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue"
import { useRouter } from "vue-router"
import { ChevronLeft, TriangleAlert } from "@lucide/vue"
import { toast } from "vue-sonner"
import AppCard from "@/components/kit/AppCard.vue"
import AppButton from "@/components/kit/AppButton.vue"
import AppEmpty from "@/components/kit/AppEmpty.vue"
import AppIconButton from "@/components/kit/AppIconButton.vue"
import AppSegmented from "@/components/kit/AppSegmented.vue"
import AppSheet from "@/components/kit/AppSheet.vue"
import AppSkeleton from "@/components/kit/AppSkeleton.vue"
import AppSwitch from "@/components/kit/AppSwitch.vue"
import AppTooltip from "@/components/kit/AppTooltip.vue"
import SettingsGroup from "@/components/settings/SettingsGroup.vue"
import SettingsRow from "@/components/settings/SettingsRow.vue"
import AccentSwatch from "@/components/settings/AccentSwatch.vue"
import {
    ACCENTS,
    loadAppearance,
    loadConfig,
    saveConfig,
    setAccent,
    setCustomCss,
    saveCustomJs,
    setDensity,
    setGlass,
    setMotion,
    setTheme,
    type AccentId,
    type Density,
    type ThemeMode,
} from "@/lib/store"
import { listGpus, getGpuPreference, setGpuPreference, type GpuInfo } from "@/lib/gpu"

const router = useRouter()

const loading = ref(true)
const failed = ref(false)

const themeMode = ref<ThemeMode>("auto")
const accent = ref<AccentId>("flozen")
const glass = ref(true)
const motion = ref(true)
const density = ref<Density>("comfortable")
const fluidBg = ref(true)
const dockFluidBg = ref(true)

const gpus = ref<GpuInfo[]>([])
const useDiscrete = ref(false)
const detecting = ref(true)
const discreteGpu = computed(() => gpus.value.find((g) => g.discrete))
const gpuDescription = computed(() => {
    if (detecting.value) return "正在检测显卡…"
    if (discreteGpu.value) return `检测到 ${discreteGpu.value.name}，重启应用后生效`
    return "未检测到独立显卡，将使用核显渲染"
})

const cssDraft = ref("")
const jsDraft = ref("")
const savedCss = ref("")
const savedJs = ref("")
const savingCss = ref(false)
const savingJs = ref(false)
const jsTrusted = ref(false)
const showJsConfirm = ref(false)

const isDark = ref(document.documentElement.classList.contains("dark"))

const accents = computed(() =>
    (Object.entries(ACCENTS) as [AccentId, (typeof ACCENTS)[AccentId]][]).map(([id, value]) => ({
        id,
        ...value,
    })),
)

const themeOptions = [
    { value: "light", label: "亮色" },
    { value: "dark", label: "暗色" },
    { value: "auto", label: "跟随系统" },
]

const densityOptions = [
    { value: "comfortable", label: "舒适" },
    { value: "compact", label: "紧凑" },
]

function back() {
    router.push("/app/settings")
}

/* —— 自定义样式：保存（由 store 负责注入与缓存） —— */

async function saveCss() {
    if (savingCss.value) return
    const value = cssDraft.value
    if (value === savedCss.value) return
    savingCss.value = true
    try {
        await setCustomCss(value)
        savedCss.value = value
        toast.success(value.trim() ? "自定义 CSS 已保存并生效。" : "已清除自定义 CSS。")
    } catch {
        toast.error("保存自定义 CSS 失败，请稍后重试。")
    } finally {
        savingCss.value = false
    }
}

async function commitJs(value: string) {
    if (savingJs.value) return
    savingJs.value = true
    const trusted = Boolean(value.trim())
    try {
        await saveCustomJs(value, trusted)
        savedJs.value = value
        jsTrusted.value = trusted
        showJsConfirm.value = false
        toast.success(trusted ? "自定义 JavaScript 已保存并启用。" : "已清除自定义 JavaScript。")
    } catch {
        toast.error("保存自定义 JavaScript 失败，请稍后重试。")
    } finally {
        savingJs.value = false
    }
}

function saveJs() {
    if (savingJs.value) return
    const value = jsDraft.value
    const empty = !value.trim()
    if (value === savedJs.value && (empty ? !jsTrusted.value : jsTrusted.value)) return
    if (empty) {
        void commitJs("")
        return
    }
    showJsConfirm.value = true
}

function confirmJs() {
    void commitJs(jsDraft.value)
}

function resetCss() {
    if (!cssDraft.value && !savedCss.value) {
        toast.info("当前已是默认样式。")
        return
    }
    cssDraft.value = ""
    void saveCss()
}

function resetJs() {
    if (!jsDraft.value && !savedJs.value) {
        toast.info("当前没有自定义脚本。")
        return
    }
    jsDraft.value = ""
    void commitJs("")
}

/** 焦点仍在当前区块内时（例如点击「应用」）不触发自动保存，避免重复写入 */
function onBlockFocusOut(event: FocusEvent) {
    const next = event.relatedTarget
    if (next instanceof Node && (event.currentTarget as HTMLElement).contains(next)) return
    void saveCss()
}

function onJsBlockFocusOut(event: FocusEvent) {
    const next = event.relatedTarget
    if (next instanceof Node && (event.currentTarget as HTMLElement).contains(next)) return
    if (!jsDraft.value.trim() && (savedJs.value || jsTrusted.value)) void commitJs("")
}

/* —— 外观选项 —— */

function chooseTheme(value: string) {
    const mode = value as ThemeMode
    if (mode === themeMode.value) return
    themeMode.value = mode
    setTheme(mode).catch(() => toast.error("主题保存失败，请稍后重试。"))
}

function chooseAccent(id: AccentId) {
    if (id === accent.value) return
    accent.value = id
    setAccent(id).catch(() => toast.error("强调色保存失败，请稍后重试。"))
}

function onToggleGlass(value: boolean) {
    glass.value = value
    setGlass(value).catch(() => toast.error("材质设置保存失败。"))
}

function onToggleMotion(value: boolean) {
    motion.value = value
    setMotion(value).catch(() => toast.error("动效设置保存失败。"))
}

function chooseDensity(value: string) {
    const next: Density = value === "compact" ? "compact" : "comfortable"
    if (next === density.value) return
    density.value = next
    setDensity(next).catch(() => toast.error("密度设置保存失败。"))
}

function onToggleFluid(value: boolean) {
    fluidBg.value = value
    saveConfig("fluidBg", value).catch(() => toast.error("背景设置保存失败。"))
}

function onToggleDockFluid(value: boolean) {
    dockFluidBg.value = value
    saveConfig("dockFluidBg", value).catch(() => toast.error("播放坞背景设置保存失败。"))
}

async function onToggleDiscrete(value: boolean) {
    if (value && !discreteGpu.value) {
        useDiscrete.value = false
        toast.warning("未检测到独立显卡，将继续使用核显渲染。")
        return
    }
    try {
        await setGpuPreference(value ? 2 : 0)
        useDiscrete.value = value
        toast.success(
            value
                ? `已启用独显渲染（${discreteGpu.value!.name}），重启应用后生效。`
                : "已恢复系统默认显卡调度，重启应用后生效。",
        )
    } catch {
        toast.error("设置显卡偏好失败。")
    }
}

/* —— 加载 —— */

async function detectGpu() {
    try {
        const [list, pref] = await Promise.all([listGpus(), getGpuPreference()])
        gpus.value = list
        useDiscrete.value = pref === 2
    } catch {
        gpus.value = []
    } finally {
        detecting.value = false
    }
}

async function load() {
    loading.value = true
    failed.value = false
    try {
        const [appearance, config] = await Promise.all([loadAppearance(), loadConfig()])
        accent.value = appearance.accent
        glass.value = appearance.glass
        motion.value = appearance.motion
        density.value = appearance.density
        themeMode.value = config.theme
        fluidBg.value = config.fluidBg
        dockFluidBg.value = config.dockFluidBg
        cssDraft.value = appearance.customCss
        savedCss.value = appearance.customCss
        jsDraft.value = appearance.customJs
        savedJs.value = appearance.customJs
        jsTrusted.value = appearance.customJsTrusted
    } catch {
        failed.value = true
        toast.error("读取外观设置失败，请稍后重试。")
        return
    } finally {
        loading.value = false
    }
    void detectGpu()
}

let themeObserver: MutationObserver | undefined

/** 命令面板修改外观设置后同步本页本地面板状态 */
function onAppearanceSync(event: Event) {
    const detail = (event as CustomEvent).detail as
        | {
              theme?: ThemeMode
              accent?: AccentId
              glass?: boolean
              motion?: boolean
              density?: Density
          }
        | undefined
    if (!detail) return
    if (detail.theme) themeMode.value = detail.theme
    if (detail.accent) accent.value = detail.accent
    if (typeof detail.glass === "boolean") glass.value = detail.glass
    if (typeof detail.motion === "boolean") motion.value = detail.motion
    if (detail.density) density.value = detail.density
}

onMounted(() => {
    window.addEventListener("flozen:appearance-sync", onAppearanceSync)
    themeObserver = new MutationObserver(() => {
        isDark.value = document.documentElement.classList.contains("dark")
    })
    themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["class"],
    })
    void load()
})

onBeforeUnmount(() => {
    window.removeEventListener("flozen:appearance-sync", onAppearanceSync)
    themeObserver?.disconnect()
})
</script>

<template>
    <div data-page="settings-appearance" class="page">
        <header class="mb-6 flex items-center gap-2">
            <AppTooltip content="返回设置">
                <AppIconButton label="返回设置" size="md" @click="back">
                    <ChevronLeft :size="16" />
                </AppIconButton>
            </AppTooltip>
            <div class="min-w-0">
                <h1 class="t-title1 text-foreground">外观</h1>
                <p class="mt-0.5 text-[12px] leading-4 text-muted-foreground">
                    主题、强调色、材质与自定义样式
                </p>
            </div>
        </header>

        <template v-if="loading">
            <SettingsGroup label="主题" loading :rows="1" />
            <SettingsGroup label="强调色" loading :rows="1" />
            <SettingsGroup label="材质" loading :rows="1" />
            <SettingsGroup label="动效" loading :rows="1" />
            <SettingsGroup label="密度" loading :rows="1" />
            <SettingsGroup label="播放" loading :rows="2" />
            <SettingsGroup label="渲染" loading :rows="1" />
            <section class="section">
                <h2 class="t-subhead mb-2 text-muted-foreground">自定义样式</h2>
                <AppCard :padded="false">
                    <div class="px-4 py-3.5">
                        <AppSkeleton rounded="xs" class="h-3 w-1/3" />
                        <AppSkeleton rounded="md" class="mt-3 h-24 w-full" />
                        <AppSkeleton rounded="xs" class="mt-3 h-3 w-1/4" />
                        <AppSkeleton rounded="md" class="mt-3 h-20 w-full" />
                    </div>
                </AppCard>
            </section>
        </template>

        <AppCard v-else-if="failed" :padded="false">
            <AppEmpty title="无法读取外观设置" description="读取本地配置失败，请稍后重试。">
                <template #icon><TriangleAlert :size="20" /></template>
                <template #action>
                    <AppButton size="sm" @click="load">重试</AppButton>
                </template>
            </AppEmpty>
        </AppCard>

        <template v-else>
            <SettingsGroup label="主题" name="theme">
                <SettingsRow title="外观模式" description="跟随系统时，随系统深浅色自动切换">
                    <AppSegmented
                        :model-value="themeMode"
                        :options="themeOptions"
                        aria-label="外观模式"
                        @update:model-value="chooseTheme"
                    />
                </SettingsRow>
            </SettingsGroup>

            <SettingsGroup label="强调色" name="accent">
                <SettingsRow title="强调色" description="用于主操作、选中状态与播放进度">
                    <div class="flex items-center gap-0.5" role="radiogroup" aria-label="强调色">
                        <AccentSwatch
                            v-for="item in accents"
                            :key="item.id"
                            :label="item.label"
                            :color="isDark ? item.dark : item.light"
                            :selected="accent === item.id"
                            @select="chooseAccent(item.id)"
                        />
                    </div>
                </SettingsRow>
            </SettingsGroup>

            <SettingsGroup label="材质" name="material">
                <SettingsRow
                    title="液态玻璃"
                    description="标题栏与浮层使用半透明材质；关闭可提升低端设备性能"
                >
                    <AppSwitch
                        :model-value="glass"
                        label="液态玻璃"
                        @update:model-value="onToggleGlass"
                    />
                </SettingsRow>
            </SettingsGroup>

            <SettingsGroup label="动效" name="motion">
                <SettingsRow
                    title="界面动效"
                    description="页面切换与列表进入动画；关闭后内容立即呈现"
                >
                    <AppSwitch
                        :model-value="motion"
                        label="界面动效"
                        @update:model-value="onToggleMotion"
                    />
                </SettingsRow>
            </SettingsGroup>

            <SettingsGroup label="密度" name="density">
                <SettingsRow title="信息密度" description="紧凑模式减少留白，一屏显示更多内容">
                    <AppSegmented
                        :model-value="density"
                        :options="densityOptions"
                        aria-label="信息密度"
                        @update:model-value="chooseDensity"
                    />
                </SettingsRow>
            </SettingsGroup>

            <SettingsGroup label="播放" name="playback">
                <SettingsRow
                    title="液体流动背景"
                    description="随封面取色的动态色团；关闭后使用静态模糊背景，可降低显卡占用"
                >
                    <AppSwitch
                        :model-value="fluidBg"
                        label="液体流动背景"
                        @update:model-value="onToggleFluid"
                    />
                </SettingsRow>
                <SettingsRow
                    title="播放坞液体背景"
                    description="在底部播放坞同步显示随封面取色的液态流动背景；关闭可降低显卡占用"
                >
                    <AppSwitch
                        :model-value="dockFluidBg"
                        label="播放坞液体背景"
                        @update:model-value="onToggleDockFluid"
                    />
                </SettingsRow>
            </SettingsGroup>

            <SettingsGroup v-if="detecting || gpus.length" label="渲染" name="render">
                <SettingsRow title="独立显卡渲染" :description="gpuDescription">
                    <AppSwitch
                        :model-value="useDiscrete"
                        :disabled="detecting"
                        label="独立显卡渲染"
                        @update:model-value="onToggleDiscrete"
                    />
                </SettingsRow>
            </SettingsGroup>

            <section class="section" data-section="custom">
                <h2 class="t-subhead mb-2 text-muted-foreground">自定义样式</h2>
                <AppCard :padded="false" class="overflow-hidden">
                    <div class="px-4 py-3.5" @focusout="onBlockFocusOut">
                        <div class="flex items-start justify-between gap-3">
                            <div class="min-w-0">
                                <p class="t-headline text-foreground">自定义 CSS</p>
                                <p class="mt-1 text-[11px] leading-4 text-muted-foreground">
                                    覆盖 --accent、--bg 等变量，或用 data-page
                                    选择器微调单页；失焦后自动保存并生效。
                                </p>
                            </div>
                            <div class="flex shrink-0 items-center gap-2">
                                <AppButton
                                    variant="ghost"
                                    size="sm"
                                    aria-label="恢复默认 CSS"
                                    @click="resetCss"
                                >
                                    恢复默认
                                </AppButton>
                                <AppButton
                                    variant="primary"
                                    size="sm"
                                    :loading="savingCss"
                                    @click="saveCss"
                                >
                                    应用
                                </AppButton>
                            </div>
                        </div>
                        <textarea
                            v-model="cssDraft"
                            class="mt-3 block h-24 w-full resize-y rounded-md border border-border bg-muted px-3 py-2 font-mono text-[12px] leading-[18px] text-foreground transition-colors duration-200 ease-out placeholder:text-subtle focus:border-primary/40 focus:bg-card"
                            spellcheck="false"
                            aria-label="自定义 CSS"
                            placeholder=".t-display { letter-spacing: -0.02em }"
                        />
                    </div>

                    <div class="border-t border-border px-4 py-3.5" @focusout="onJsBlockFocusOut">
                        <div class="flex items-start justify-between gap-3">
                            <div class="min-w-0">
                                <p class="t-headline text-foreground">自定义 JavaScript</p>
                                <p
                                    class="mt-1 flex items-start gap-1.5 text-[11px] leading-4 text-muted-foreground"
                                >
                                    <TriangleAlert
                                        :size="12"
                                        class="mt-0.5 shrink-0 text-destructive"
                                        aria-hidden="true"
                                    />
                                    <span>
                                        脚本以应用权限运行，可读取页面与本地配置；错误脚本可能导致界面异常，请只粘贴你信任的代码。
                                        <template v-if="savedJs && !jsTrusted">
                                            <br />已保存的脚本尚未确认信任，点击「应用」并确认后才会运行。
                                        </template>
                                    </span>
                                </p>
                            </div>
                            <div class="flex shrink-0 items-center gap-2">
                                <AppButton
                                    variant="ghost"
                                    size="sm"
                                    aria-label="恢复默认 JavaScript"
                                    @click="resetJs"
                                >
                                    恢复默认
                                </AppButton>
                                <AppButton
                                    variant="primary"
                                    size="sm"
                                    :loading="savingJs"
                                    @click="saveJs"
                                >
                                    应用
                                </AppButton>
                            </div>
                        </div>
                        <textarea
                            v-model="jsDraft"
                            class="mt-3 block h-20 w-full resize-y rounded-md border border-border bg-muted px-3 py-2 font-mono text-[12px] leading-[18px] text-foreground transition-colors duration-200 ease-out placeholder:text-subtle focus:border-primary/40 focus:bg-card"
                            spellcheck="false"
                            aria-label="自定义 JavaScript"
                            placeholder='console.log("Flozen 自定义脚本已加载")'
                        />
                    </div>
                </AppCard>
            </section>
        </template>

        <AppSheet
            v-model="showJsConfirm"
            title="信任并启用自定义 JavaScript？"
            description="脚本将以应用权限运行，可读取页面、网络与本地配置，并可能影响界面或数据。"
            side="center"
            :width="400"
        >
            <pre
                class="max-h-36 overflow-auto rounded-md border border-border bg-muted px-3 py-2 font-mono text-[11px] leading-4 break-all whitespace-pre-wrap text-muted-foreground"
                >{{ jsDraft.trim().slice(0, 480)
                }}{{ jsDraft.trim().length > 480 ? "…" : "" }}</pre>
            <template #footer>
                <AppButton variant="secondary" size="sm" @click="showJsConfirm = false">
                    取消
                </AppButton>
                <AppButton variant="danger" size="sm" :loading="savingJs" @click="confirmJs">
                    信任并启用
                </AppButton>
            </template>
        </AppSheet>
    </div>
</template>
