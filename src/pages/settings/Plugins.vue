<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue"
import { useRouter } from "vue-router"
import { ChevronLeft, Loader2, PanelsTopLeft, Puzzle, RefreshCw, TriangleAlert } from "@lucide/vue"
import { toast } from "vue-sonner"
import AppButton from "@/components/kit/AppButton.vue"
import AppCard from "@/components/kit/AppCard.vue"
import AppEmpty from "@/components/kit/AppEmpty.vue"
import AppIconButton from "@/components/kit/AppIconButton.vue"
import AppSkeleton from "@/components/kit/AppSkeleton.vue"
import AppSwitch from "@/components/kit/AppSwitch.vue"
import AppTag from "@/components/kit/AppTag.vue"
import AppTooltip from "@/components/kit/AppTooltip.vue"
import SettingsGroup from "@/components/settings/SettingsGroup.vue"
import WebPluginSettings from "@/components/settings/WebPluginSettings.vue"
import {
    isolationLabel,
    listPlugins,
    reloadPlugin,
    runtimeLabel,
    setPluginEnabled,
    webUiManager,
} from "@/lib/plugins"
import type { PluginInfo, PluginListResult } from "@/lib/plugins"
import { musicService } from "@/lib/providers"

const router = useRouter()

type BusyAction = "toggle" | "reload"

const loading = ref(true)
const refreshing = ref(false)
const failed = ref(false)
const plugins = ref<PluginInfo[]>([])
const userDirectory = ref("")
const busyState = reactive<Record<string, BusyAction | undefined>>({})

const builtinPlugins = computed(() => plugins.value.filter((plugin) => plugin.builtin))
const userPlugins = computed(() => plugins.value.filter((plugin) => !plugin.builtin))
const activeCount = computed(() => plugins.value.filter((plugin) => plugin.enabled).length)

const STATUS_LABEL: Record<PluginInfo["status"], string> = {
    loaded: "运行中",
    disabled: "已禁用",
    ready: "就绪",
    error: "错误",
}

const STATUS_TONE: Record<PluginInfo["status"], "neutral" | "accent"> = {
    loaded: "neutral",
    disabled: "neutral",
    ready: "neutral",
    error: "accent",
}

function isBusy(pluginId: string): boolean {
    return Boolean(busyState[pluginId])
}

/** 内置 netease 插件不允许禁用 */
function isLocked(plugin: PluginInfo): boolean {
    return plugin.builtin && plugin.id === "netease"
}

function applyResult(result: PluginListResult) {
    plugins.value = result.plugins
    userDirectory.value = result.userDirectory
}

async function load() {
    loading.value = true
    failed.value = false
    try {
        const result = await listPlugins()
        applyResult(result)
    } catch {
        failed.value = true
        toast.error("读取插件列表失败，请稍后重试。")
    } finally {
        loading.value = false
    }
}

onMounted(load)

async function refreshList() {
    if (refreshing.value || loading.value) return
    refreshing.value = true
    try {
        await load()
        if (failed.value) {
            toast.error("刷新插件列表失败，请稍后重试。")
            return
        }
        await webUiManager.refresh(true)
        toast.success("插件列表已刷新。")
    } finally {
        refreshing.value = false
    }
}

function back() {
    router.push("/app/settings")
}

async function togglePlugin(plugin: PluginInfo, enabled: boolean) {
    if (isBusy(plugin.id)) return
    busyState[plugin.id] = "toggle"
    try {
        const result = await setPluginEnabled(plugin.id, enabled)
        applyResult(result)
        void musicService.refresh()
        void webUiManager.refresh(true)
        toast.success(enabled ? `已启用「${plugin.name}」。` : `已禁用「${plugin.name}」。`)
    } catch {
        toast.error(`切换「${plugin.name}」状态失败，请稍后重试。`)
    } finally {
        delete busyState[plugin.id]
    }
}

async function reload(plugin: PluginInfo) {
    if (isBusy(plugin.id)) return
    busyState[plugin.id] = "reload"
    try {
        const result = await reloadPlugin(plugin.id)
        applyResult(result)
        void musicService.refresh()
        void webUiManager.refresh(true)
        toast.success(`已重新加载「${plugin.name}」。`)
    } catch {
        toast.error(`重新加载「${plugin.name}」失败，请稍后重试。`)
    } finally {
        delete busyState[plugin.id]
    }
}
</script>

<template>
    <div data-page="settings-plugins" class="page">
        <header class="mb-6 flex items-center gap-2">
            <AppTooltip content="返回设置">
                <AppIconButton label="返回设置" size="md" @click="back">
                    <ChevronLeft :size="16" />
                </AppIconButton>
            </AppTooltip>
            <div class="min-w-0 flex-1">
                <div class="flex min-w-0 items-center gap-2">
                    <h1 class="t-title1 truncate text-foreground">插件</h1>
                    <AppTag v-if="!loading && !failed" tone="accent">
                        {{ activeCount }} 个已启用
                    </AppTag>
                </div>
                <p class="mt-0.5 text-[12px] leading-4 text-muted-foreground">
                    管理音乐 Provider 与界面扩展
                </p>
            </div>
            <AppTooltip content="刷新插件列表">
                <AppIconButton
                    label="刷新插件列表"
                    size="md"
                    :disabled="loading || refreshing"
                    @click="refreshList"
                >
                    <RefreshCw :size="16" :class="refreshing ? 'animate-spin' : ''" />
                </AppIconButton>
            </AppTooltip>
        </header>

        <template v-if="loading">
            <SettingsGroup label="内置插件" loading :rows="2" />
            <SettingsGroup label="用户插件" loading :rows="2" />
            <section class="section">
                <h2 class="t-subhead mb-3 text-muted-foreground">用户插件目录</h2>
                <AppCard :padded="false">
                    <div class="px-4 py-3.5">
                        <AppSkeleton rounded="xs" class="h-3 w-2/3" />
                        <AppSkeleton rounded="md" class="mt-2.5 h-7 w-full" />
                    </div>
                </AppCard>
            </section>
        </template>

        <AppCard v-else-if="failed" :padded="false">
            <AppEmpty title="无法读取插件列表" description="读取插件信息失败，请稍后重试。">
                <template #icon><TriangleAlert :size="20" /></template>
                <template #action>
                    <AppButton size="sm" @click="load">重试</AppButton>
                </template>
            </AppEmpty>
        </AppCard>

        <template v-else>
            <section v-if="!plugins.length" class="section" data-section="empty">
                <AppCard :padded="false">
                    <AppEmpty
                        title="暂无插件"
                        description="将插件文件夹放入下方目录，每个插件包含 plugin.json，重载后生效。"
                    >
                        <template #icon><Puzzle :size="20" /></template>
                    </AppEmpty>
                </AppCard>
            </section>

            <SettingsGroup v-if="builtinPlugins.length" label="内置插件" name="builtin-plugins">
                <div
                    v-for="plugin in builtinPlugins"
                    :key="plugin.id"
                    class="flex gap-3 px-3 py-3"
                    :data-plugin-id="plugin.id"
                >
                    <span
                        class="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"
                    >
                        <PanelsTopLeft
                            v-if="plugin.runtime === 'web'"
                            :size="16"
                            aria-hidden="true"
                        />
                        <Puzzle v-else :size="16" aria-hidden="true" />
                    </span>
                    <div class="min-w-0 flex-1">
                        <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                            <p class="t-headline truncate text-foreground">{{ plugin.name }}</p>
                            <span class="text-[11px] leading-4 text-subtle tabular-nums">
                                v{{ plugin.version }}
                            </span>
                            <AppTag v-if="plugin.builtin">内置</AppTag>
                            <AppTag :tone="STATUS_TONE[plugin.status]">
                                {{ STATUS_LABEL[plugin.status] }}
                            </AppTag>
                            <AppTag>
                                {{ runtimeLabel(plugin.runtime) }} ·
                                {{ isolationLabel(plugin.isolation) }}
                            </AppTag>
                        </div>
                        <p
                            v-if="plugin.description"
                            class="mt-1 text-[11px] leading-4 text-muted-foreground"
                        >
                            {{ plugin.description }}
                        </p>
                        <p
                            v-if="plugin.status === 'error'"
                            class="mt-1 text-[11px] leading-4 text-destructive"
                        >
                            {{ plugin.error || "插件加载失败。" }}
                        </p>
                    </div>
                    <div class="flex shrink-0 items-center gap-1.5">
                        <Loader2
                            v-if="busyState[plugin.id] === 'toggle'"
                            :size="13"
                            class="animate-spin text-muted-foreground"
                            aria-label="正在处理"
                        />
                        <AppTooltip content="重新加载">
                            <AppIconButton
                                label="重新加载"
                                size="sm"
                                :disabled="isBusy(plugin.id)"
                                @click="reload(plugin)"
                            >
                                <RefreshCw
                                    :size="14"
                                    :class="busyState[plugin.id] === 'reload' ? 'animate-spin' : ''"
                                />
                            </AppIconButton>
                        </AppTooltip>
                        <AppTooltip :content="isLocked(plugin) ? '内置插件不可禁用' : '启用插件'">
                            <AppSwitch
                                :model-value="plugin.enabled"
                                :disabled="isLocked(plugin) || isBusy(plugin.id)"
                                :label="`启用 ${plugin.name}`"
                                @update:model-value="
                                    (value: boolean) => togglePlugin(plugin, value)
                                "
                            />
                        </AppTooltip>
                    </div>
                </div>
            </SettingsGroup>

            <SettingsGroup v-if="userPlugins.length" label="用户插件" name="user-plugins">
                <div
                    v-for="plugin in userPlugins"
                    :key="plugin.id"
                    class="flex gap-3 px-3 py-3"
                    :data-plugin-id="plugin.id"
                >
                    <span
                        class="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground"
                    >
                        <PanelsTopLeft
                            v-if="plugin.runtime === 'web'"
                            :size="16"
                            aria-hidden="true"
                        />
                        <Puzzle v-else :size="16" aria-hidden="true" />
                    </span>
                    <div class="min-w-0 flex-1">
                        <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                            <p class="t-headline truncate text-foreground">{{ plugin.name }}</p>
                            <span class="text-[11px] leading-4 text-subtle tabular-nums">
                                v{{ plugin.version }}
                            </span>
                            <AppTag v-if="plugin.builtin">内置</AppTag>
                            <AppTag :tone="STATUS_TONE[plugin.status]">
                                {{ STATUS_LABEL[plugin.status] }}
                            </AppTag>
                            <AppTag>
                                {{ runtimeLabel(plugin.runtime) }} ·
                                {{ isolationLabel(plugin.isolation) }}
                            </AppTag>
                        </div>
                        <p
                            v-if="plugin.description"
                            class="mt-1 text-[11px] leading-4 text-muted-foreground"
                        >
                            {{ plugin.description }}
                        </p>
                        <p
                            v-if="plugin.status === 'error'"
                            class="mt-1 text-[11px] leading-4 text-destructive"
                        >
                            {{ plugin.error || "插件加载失败。" }}
                        </p>
                    </div>
                    <div class="flex shrink-0 items-center gap-1.5">
                        <Loader2
                            v-if="busyState[plugin.id] === 'toggle'"
                            :size="13"
                            class="animate-spin text-muted-foreground"
                            aria-label="正在处理"
                        />
                        <AppTooltip content="重新加载">
                            <AppIconButton
                                label="重新加载"
                                size="sm"
                                :disabled="isBusy(plugin.id)"
                                @click="reload(plugin)"
                            >
                                <RefreshCw
                                    :size="14"
                                    :class="busyState[plugin.id] === 'reload' ? 'animate-spin' : ''"
                                />
                            </AppIconButton>
                        </AppTooltip>
                        <AppTooltip :content="isLocked(plugin) ? '内置插件不可禁用' : '启用插件'">
                            <AppSwitch
                                :model-value="plugin.enabled"
                                :disabled="isLocked(plugin) || isBusy(plugin.id)"
                                :label="`启用 ${plugin.name}`"
                                @update:model-value="
                                    (value: boolean) => togglePlugin(plugin, value)
                                "
                            />
                        </AppTooltip>
                    </div>
                </div>
            </SettingsGroup>

            <section class="section" data-section="user-directory">
                <h2 class="t-subhead mb-3 text-muted-foreground">用户插件目录</h2>
                <AppCard :padded="false">
                    <div class="px-4 py-3.5">
                        <p class="text-[12px] leading-4 text-muted-foreground">
                            将插件文件夹放入此目录，每个插件包含 plugin.json，重载后生效。
                        </p>
                        <code
                            class="mt-2.5 block select-all break-all rounded-md border border-border bg-muted px-3 py-2 font-mono text-[11px] leading-4 text-foreground"
                        >
                            {{ userDirectory || "浏览器预览中不可用" }}
                        </code>
                    </div>
                </AppCard>
            </section>

            <WebPluginSettings />
        </template>
    </div>
</template>
