<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from "vue"
import { Loader2, TriangleAlert } from "@lucide/vue"
import { toast } from "vue-sonner"
import AppSheet from "@/components/kit/AppSheet.vue"
import { callPlugin, readPluginAccountUi } from "@/lib/plugins"
import { errorText } from "@/lib/utils"
import type { PluginInfo } from "@/lib/plugins"
import {
    clearPluginAccount,
    getPluginAccount,
    savePluginAccount,
    type PluginAccount,
    type PluginAccountInput,
} from "@/lib/plugins/accounts"

interface PluginAccountApi {
    readonly plugin: Readonly<PluginInfo>
    readonly container: HTMLElement
    readonly account: PluginAccount | null
    call<T = unknown>(action: string, params?: Record<string, unknown>): Promise<T>
    saveAccount(input: PluginAccountInput): Promise<PluginAccount>
    clearAccount(): Promise<void>
    notify(message: string): void
}

interface AccountUiModule {
    setup?: (api: PluginAccountApi) => unknown
    default?: ((api: PluginAccountApi) => unknown) | { setup?: (api: PluginAccountApi) => unknown }
}

const props = defineProps<{ plugin: PluginInfo | null }>()
const open = defineModel<boolean>({ default: false })

const container = ref<HTMLElement>()
const loading = ref(false)
const error = ref("")
let dispose: (() => void) | undefined
let generation = 0

function cleanup() {
    generation += 1
    try {
        dispose?.()
    } catch {
        // 插件清理失败不应阻止关闭弹窗。
    }
    dispose = undefined
    container.value?.replaceChildren()
}

/** 离场动画可能被快速重开打断，只有仍处于关闭状态时才清空插件 DOM。 */
function cleanupAfterLeave() {
    if (!open.value) cleanup()
}

async function mount() {
    cleanup()
    const plugin = props.plugin
    if (!plugin?.account) {
        loading.value = false
        error.value = ""
        return
    }
    const current = ++generation
    loading.value = true
    error.value = ""
    try {
        // AppSheet 用 v-if 渲染面板：打开瞬间容器还没挂载，必须先等 DOM 更新再取 ref。
        await nextTick()
        if (current !== generation || !container.value) return
        const source = await readPluginAccountUi(plugin.id)
        if (!source.trim()) throw new Error("插件账号界面为空")
        if (current !== generation || !container.value) return
        const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }))
        let module: AccountUiModule
        try {
            module = (await import(/* @vite-ignore */ url)) as AccountUiModule
        } finally {
            URL.revokeObjectURL(url)
        }
        if (current !== generation || !container.value) return
        const setup =
            typeof module.setup === "function"
                ? module.setup
                : typeof module.default === "function"
                  ? module.default
                  : module.default && typeof module.default.setup === "function"
                    ? module.default.setup
                    : null
        if (!setup) throw new Error("账号界面必须导出 setup(api)")
        const target = container.value
        const api: PluginAccountApi = {
            plugin: Object.freeze({ ...plugin }),
            container: target,
            account: getPluginAccount(plugin.id) ?? null,
            call: <T = unknown,>(action: string, params: Record<string, unknown> = {}) =>
                callPlugin<T>(plugin.id, action, params),
            saveAccount: async (input) => {
                const account = await savePluginAccount(plugin.id, input)
                toast.success("账号信息已保存。")
                return account
            },
            clearAccount: async () => {
                await clearPluginAccount(plugin.id)
                toast.success("已退出账号。")
            },
            notify: (message) => toast(message),
        }
        const result = await setup(api)
        if (typeof result === "function") dispose = result as () => void
    } catch (reason) {
        if (current === generation) {
            error.value = errorText(reason, "账号界面加载失败。")
        }
    } finally {
        if (current === generation) loading.value = false
    }
}

watch(
    () => [open.value, props.plugin?.id] as const,
    ([visible]) => {
        if (visible) void mount()
        // 关闭时保留插件 DOM，等 AppSheet 的离场动画结束后再清理，避免弹窗闪一下。
    },
    { flush: "post" },
)

onBeforeUnmount(cleanup)
</script>

<template>
    <AppSheet
        v-model="open"
        :title="plugin?.account?.title || '插件账号'"
        :description="plugin?.account?.description"
        side="center"
        :width="460"
        @after-leave="cleanupAfterLeave"
    >
        <div
            v-if="loading"
            class="flex items-center justify-center gap-2 py-10 text-muted-foreground"
        >
            <Loader2 :size="16" class="animate-spin" />
            <span class="text-[13px]">正在加载账号界面…</span>
        </div>
        <div
            v-else-if="error"
            class="flex flex-col items-center gap-2 py-10 text-center text-muted-foreground"
        >
            <TriangleAlert :size="20" />
            <p class="text-[13px]">{{ error }}</p>
        </div>
        <div ref="container" class="plugin-account-ui" />
    </AppSheet>
</template>
