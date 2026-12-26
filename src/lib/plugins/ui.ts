import { shallowRef } from "vue"
import { toast } from "vue-sonner"
import type { PluginInfo } from "./types"
import { listPlugins, readPluginUi } from "./manager"
import { onPlayerEvent as subscribePlayerEvent, type PlayerEvent } from "./events"
import { errorText } from "../utils"

export interface WebPluginSettingsSection {
    key: string
    pluginId: string
    id: string
    title: string
    description?: string
    mount: (element: HTMLElement) => void | (() => void) | Promise<void | (() => void)>
}

export interface WebPluginCommand {
    key: string
    pluginId: string
    id: string
    title: string
    description?: string
    run: () => void | Promise<void>
}

export interface WebPluginApi {
    readonly plugin: Readonly<PluginInfo>
    registerSettingsSection(options: {
        id: string
        title: string
        description?: string
        mount: (element: HTMLElement) => void | (() => void) | Promise<void | (() => void)>
    }): void
    registerCommand(options: {
        id: string
        title: string
        description?: string
        run: () => void | Promise<void>
    }): void
    onPlayerEvent(listener: (event: PlayerEvent) => void): () => void
    applyCss(css: string): () => void
    notify(message: string): void
    route(): string
}

interface WebPluginModule {
    setup?: (api: WebPluginApi) => unknown
    default?: ((api: WebPluginApi) => unknown) | { setup?: (api: WebPluginApi) => unknown }
}

type Cleanup = () => void

class WebUiManager {
    readonly plugins = shallowRef<PluginInfo[]>([])
    readonly sections = shallowRef<WebPluginSettingsSection[]>([])
    readonly commands = shallowRef<WebPluginCommand[]>([])
    readonly errors = shallowRef<Record<string, string>>({})

    private disposers = new Map<string, Cleanup[]>()
    private signature = ""

    /** 加载所有启用的 web 插件。force 用于插件重载后清掉旧模块与旧注册项。 */
    async refresh(force = false): Promise<void> {
        let list
        try {
            list = await listPlugins()
        } catch (error) {
            console.warn("[Flozen] 读取界面插件失败", error)
            return
        }
        const webPlugins = list.plugins.filter(
            (plugin) => plugin.runtime === "web" && plugin.enabled && plugin.status !== "error",
        )
        const signature = webPlugins
            .map((plugin) => `${plugin.id}@${plugin.version}:${plugin.entry}`)
            .join("|")
        this.plugins.value = list.plugins.filter((plugin) => plugin.runtime === "web")
        if (!force && signature === this.signature) return

        this.disposeAll()
        this.signature = signature
        const errors: Record<string, string> = {}

        for (const plugin of webPlugins) {
            try {
                await this.load(plugin)
            } catch (error) {
                this.disposePlugin(plugin.id)
                errors[plugin.id] = errorText(error, "界面插件加载失败")
                console.warn(`[Flozen] 界面插件 ${plugin.id} 加载失败`, error)
            }
        }
        this.errors.value = errors
    }

    private disposePlugin(pluginId: string) {
        const cleanups = this.disposers.get(pluginId)
        if (cleanups) {
            for (const cleanup of cleanups) {
                try {
                    cleanup()
                } catch (error) {
                    console.warn(`[Flozen] 界面插件 ${pluginId} 清理失败`, error)
                }
            }
            this.disposers.delete(pluginId)
        }
        this.sections.value = this.sections.value.filter((section) => section.pluginId !== pluginId)
        this.commands.value = this.commands.value.filter((command) => command.pluginId !== pluginId)
        document.querySelectorAll("style[data-plugin]").forEach((style) => {
            if ((style as HTMLElement).dataset.plugin === pluginId) style.remove()
        })
    }

    private async load(plugin: PluginInfo): Promise<void> {
        const source = await readPluginUi(plugin.id)
        if (!source.trim()) throw new Error("插件入口源码为空")
        const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }))
        let module: WebPluginModule
        try {
            module = (await import(/* @vite-ignore */ url)) as WebPluginModule
        } finally {
            URL.revokeObjectURL(url)
        }
        const setup =
            typeof module.setup === "function"
                ? module.setup
                : typeof module.default === "function"
                  ? module.default
                  : module.default && typeof module.default.setup === "function"
                    ? module.default.setup
                    : null
        if (!setup) throw new Error("入口必须导出 setup(api) 或 default(api)")

        const cleanups: Cleanup[] = []
        this.disposers.set(plugin.id, cleanups)
        const api = this.createApi(plugin, cleanups)
        const result = await setup(api)
        if (typeof result === "function") cleanups.push(result as Cleanup)
    }

    private createApi(plugin: PluginInfo, cleanups: Cleanup[]): WebPluginApi {
        return {
            plugin: Object.freeze({ ...plugin }),
            registerSettingsSection: (options) => {
                if (!options?.id || !options.title || typeof options.mount !== "function") return
                const section: WebPluginSettingsSection = {
                    key: `${plugin.id}:${options.id}`,
                    pluginId: plugin.id,
                    id: options.id,
                    title: options.title,
                    description: options.description,
                    mount: options.mount,
                }
                this.sections.value = [...this.sections.value, section]
            },
            registerCommand: (options) => {
                if (!options?.id || !options.title || typeof options.run !== "function") return
                const command: WebPluginCommand = {
                    key: `${plugin.id}:${options.id}`,
                    pluginId: plugin.id,
                    id: options.id,
                    title: options.title,
                    description: options.description,
                    run: options.run,
                }
                this.commands.value = [...this.commands.value, command]
            },
            onPlayerEvent: (listener) => {
                const off = subscribePlayerEvent(listener)
                cleanups.push(off)
                return off
            },
            applyCss: (css) => {
                const style = document.createElement("style")
                style.dataset.plugin = plugin.id
                style.textContent = css
                document.head.appendChild(style)
                const cleanup = () => style.remove()
                cleanups.push(cleanup)
                return cleanup
            },
            notify: (message) => toast(message),
            route: () => location.hash.replace(/^#/, "") || "/",
        }
    }

    private disposeAll() {
        for (const cleanups of this.disposers.values()) {
            for (const cleanup of cleanups) {
                try {
                    cleanup()
                } catch (error) {
                    console.warn("[Flozen] 界面插件清理失败", error)
                }
            }
        }
        this.disposers.clear()
        this.sections.value = []
        this.commands.value = []
        document.querySelectorAll("style[data-plugin]").forEach((style) => style.remove())
    }
}

export const webUiManager = new WebUiManager()
