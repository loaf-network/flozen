<script setup lang="ts">
import { computed, onMounted, ref } from "vue"
import { useRouter } from "vue-router"
import { ChevronLeft, Download, ExternalLink, Globe, MessageSquare, Scale, Star } from "@lucide/vue"
import { getVersion } from "@tauri-apps/api/app"
import { openUrl } from "@tauri-apps/plugin-opener"
import { toast } from "vue-sonner"
import AppButton from "@/components/kit/AppButton.vue"
import AppCard from "@/components/kit/AppCard.vue"
import AppIconButton from "@/components/kit/AppIconButton.vue"
import AppListRow from "@/components/kit/AppListRow.vue"
import AppSheet from "@/components/kit/AppSheet.vue"
import AppSkeleton from "@/components/kit/AppSkeleton.vue"
import AppTag from "@/components/kit/AppTag.vue"
import AppTooltip from "@/components/kit/AppTooltip.vue"
import SettingsGroup from "@/components/settings/SettingsGroup.vue"
import SettingsRow from "@/components/settings/SettingsRow.vue"
import { compareVersions } from "@/lib/version"
import pkg from "../../../package.json"
import ncmWorkerPkg from "../../../src-tauri/ncm-worker/package.json"
import licenseText from "../../../LICENSE?raw"

const router = useRouter()
const version = ref(pkg.version)
const ncmApiVersion = ncmWorkerPkg.dependencies["@mf-creations/neteasecloudmusicapi"]
const loading = ref(true)
const checking = ref(false)
const latestVersion = ref("")
const hasUpdate = ref(false)
const showLicense = ref(false)
const year = new Date().getFullYear()

onMounted(loadVersion)

async function loadVersion() {
    try {
        // 优先读取安装包的真实版本，浏览器预览或读取失败时回退到 package.json
        const appVersion = await getVersion()
        if (appVersion) version.value = appVersion
    } catch {
        /* 回退到 package.json 中的构建版本号 */
    } finally {
        loading.value = false
    }
}

const updateDescription = computed(() => {
    if (hasUpdate.value && latestVersion.value) {
        return `发现新版本 v${latestVersion.value}，当前 v${version.value}。`
    }
    if (latestVersion.value) return "当前已是最新版本。"
    return "从 GitHub Releases 获取最新版本。"
})

const links = [
    {
        label: "官方网站",
        subtitle: "flozen.loaf.network",
        url: "https://flozen.loaf.network",
        icon: Globe,
    },
    { label: "Loaf Network", subtitle: "loaf.network", url: "https://loaf.network", icon: Star },
    {
        label: "GitHub 仓库",
        subtitle: "github.com/loaf-network/flozen",
        url: "https://github.com/loaf-network/flozen",
        icon: ExternalLink,
    },
    {
        label: "问题反馈",
        subtitle: "github.com/loaf-network/flozen/issues",
        url: "https://github.com/loaf-network/flozen/issues",
        icon: MessageSquare,
    },
]

async function checkUpdate() {
    checking.value = true
    hasUpdate.value = false
    latestVersion.value = ""
    try {
        const res = await fetch("https://api.github.com/repos/loaf-network/flozen/releases/latest")
        if (!res.ok) throw new Error(res.statusText)
        const data = (await res.json()) as { tag_name?: string }
        const tag = (data.tag_name ?? "").replace(/^v/, "")
        latestVersion.value = tag
        // 按 major.minor.patch 逐段做数值比较，只有线上版本严格大于本地版本才提示更新
        // 这样本地跑 dev 构建（版本号比线上新）时不会误报「发现新版本」
        hasUpdate.value = compareVersions(tag, version.value) > 0
        if (hasUpdate.value) {
            toast.success(`发现新版本 v${tag}，点击下载。`)
        } else {
            toast.success("当前已是最新版本。")
        }
    } catch {
        toast.error("检查更新失败，请稍后重试。")
    } finally {
        checking.value = false
    }
}

async function openLink(url: string) {
    try {
        await openUrl(url)
    } catch {
        const opened = window.open(url, "_blank", "noopener,noreferrer")
        if (!opened) toast.error("无法打开链接，请稍后重试。")
    }
}

function downloadLatest() {
    openLink("https://github.com/loaf-network/flozen/releases/latest")
}

function back() {
    router.push("/app/settings")
}
</script>

<template>
    <div data-page="settings-about" class="page">
        <header class="mb-6 flex items-center gap-2">
            <AppTooltip content="返回设置">
                <AppIconButton label="返回设置" size="md" @click="back">
                    <ChevronLeft :size="16" />
                </AppIconButton>
            </AppTooltip>
            <div class="min-w-0">
                <h1 class="t-title1 text-foreground">关于</h1>
                <p class="mt-0.5 text-[12px] leading-4 text-muted-foreground">
                    版本信息、开源许可与项目链接
                </p>
            </div>
        </header>

        <template v-if="loading">
            <AppCard class="mb-6">
                <div class="flex items-center gap-4">
                    <AppSkeleton rounded="lg" class="h-14 w-14 shrink-0" />
                    <div class="flex-1 space-y-2">
                        <AppSkeleton rounded="xs" class="h-4 w-1/3" />
                        <AppSkeleton rounded="xs" class="h-3 w-1/2" />
                        <AppSkeleton rounded="xs" class="h-3 w-24" />
                    </div>
                </div>
            </AppCard>
            <SettingsGroup label="版本" loading :rows="3" />
            <SettingsGroup label="项目" loading :rows="4" />
            <SettingsGroup label="开源许可" loading :rows="1" />
        </template>

        <template v-else>
            <AppCard class="mb-6">
                <div class="flex items-center gap-4">
                    <img
                        src="/logo.svg"
                        alt="Flozen 应用图标"
                        class="h-14 w-14 shrink-0 rounded-xl border border-border bg-muted p-2"
                    />
                    <div class="min-w-0 flex-1">
                        <h2 class="t-title2 text-foreground">Flozen</h2>
                        <p class="mt-0.5 text-[12px] leading-4 text-muted-foreground">
                            网易云音乐桌面客户端
                        </p>
                        <div class="mt-2 flex items-center gap-2">
                            <span
                                class="rounded-sm bg-muted px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground"
                            >
                                v{{ version }}
                            </span>
                            <AppTag>GPL-3.0</AppTag>
                        </div>
                    </div>
                </div>
            </AppCard>

            <SettingsGroup label="版本" name="version">
                <SettingsRow
                    title="当前版本"
                    description="安装包版本号；读取失败时回退到 package.json。"
                >
                    <span class="font-mono text-[12px] tabular-nums text-muted-foreground">
                        v{{ version }}
                    </span>
                </SettingsRow>
                <SettingsRow
                    title="内置 NCM API 版本"
                    description="桌面版随应用打包的网易云音乐接口组件。"
                >
                    <span class="font-mono text-[12px] tabular-nums text-muted-foreground">
                        v{{ ncmApiVersion }}
                    </span>
                </SettingsRow>
                <SettingsRow title="检查更新" :description="updateDescription">
                    <AppButton v-if="hasUpdate" variant="primary" size="sm" @click="downloadLatest">
                        <template #icon>
                            <Download :size="13" />
                        </template>
                        下载
                    </AppButton>
                    <AppButton
                        variant="secondary"
                        size="sm"
                        :loading="checking"
                        @click="checkUpdate"
                    >
                        {{ hasUpdate ? "重新检查" : "检查更新" }}
                    </AppButton>
                </SettingsRow>
            </SettingsGroup>

            <SettingsGroup label="项目" name="links">
                <AppListRow
                    v-for="link in links"
                    :key="link.label"
                    :title="link.label"
                    :subtitle="link.subtitle"
                    chevron
                    @click="openLink(link.url)"
                >
                    <template #leading>
                        <span
                            class="grid h-7 w-7 place-items-center rounded-md bg-muted text-muted-foreground"
                        >
                            <component :is="link.icon" :size="15" />
                        </span>
                    </template>
                </AppListRow>
            </SettingsGroup>

            <SettingsGroup label="开源许可" name="license">
                <AppListRow
                    title="GNU General Public License v3.0"
                    subtitle="查看完整的开源许可文本"
                    chevron
                    @click="showLicense = true"
                >
                    <template #leading>
                        <span
                            class="grid h-7 w-7 place-items-center rounded-md bg-muted text-muted-foreground"
                        >
                            <Scale :size="15" />
                        </span>
                    </template>
                </AppListRow>
            </SettingsGroup>

            <p class="mt-8 text-center text-[11px] leading-4 text-subtle">
                © {{ year }} Loaf Network · Flozen 以 GPL-3.0 许可开源
            </p>
        </template>

        <AppSheet
            v-model="showLicense"
            title="GNU General Public License v3.0"
            description="Flozen 以 GPL-3.0 许可发布，以下是完整许可文本。"
            side="center"
            :width="640"
        >
            <pre
                class="whitespace-pre-wrap break-words font-mono text-[11px] leading-[1.6] text-muted-foreground"
                >{{ licenseText }}</pre>
        </AppSheet>
    </div>
</template>
