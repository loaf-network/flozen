export type PluginRuntime = "node" | "web"

export type PluginIsolation = "shared" | "worker" | "process" | "web"

export interface PluginAccountInfo {
    title: string
    description?: string
}

export interface PluginInfo {
    id: string
    name: string
    version: string
    apiVersion: number
    runtime: PluginRuntime
    isolation: PluginIsolation
    entry: string
    description?: string
    author?: string
    capabilities: string[]
    account?: PluginAccountInfo
    enabled: boolean
    status: "loaded" | "disabled" | "ready" | "error"
    error?: string
}

export interface PluginListResult {
    plugins: PluginInfo[]
    userDirectory: string
}
