import { load } from "@tauri-apps/plugin-store"
import { readonly, ref, shallowRef } from "vue"

/**
 * 插件账号是插件自己的数据，不属于 Flozen 全局配置。账号界面通过宿主 API
 * 读写它；核心应用只读取需要的那部分（例如网易云兼容接口需要 Cookie）。
 */
export interface PluginAccount {
    displayName: string
    profile?: Record<string, unknown>
    credentials: Record<string, string>
    updatedAt: string
}

export interface PluginAccountInput {
    displayName?: string
    profile?: Record<string, unknown>
    credentials?: Record<string, string>
}

const ACCOUNTS_KEY = "accounts"
const MAX_PROFILE_BYTES = 128 * 1024
const MAX_CREDENTIAL_BYTES = 64 * 1024

const accounts = shallowRef<Record<string, PluginAccount>>({})
const ready = ref(false)
let storePromise: ReturnType<typeof load> | undefined
let loading: Promise<Record<string, PluginAccount>> | undefined
let writes: Promise<void> = Promise.resolve()

export const pluginAccounts = readonly(accounts)
export const pluginAccountsReady = readonly(ready)

function getStore() {
    return (storePromise ??= load("flozen-plugin-accounts.json", { autoSave: false }).catch(
        (error) => {
            storePromise = undefined
            throw error
        },
    ))
}

function normalizeAccount(value: unknown): PluginAccount | null {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null
    const record = value as Record<string, unknown>
    const credentials: Record<string, string> = {}
    if (record.credentials && typeof record.credentials === "object") {
        for (const [key, entry] of Object.entries(record.credentials)) {
            if (typeof entry !== "string" || key.length > 128) continue
            if (new TextEncoder().encode(entry).length > MAX_CREDENTIAL_BYTES) continue
            credentials[key] = entry
        }
    }
    let profile: Record<string, unknown> | undefined
    if (record.profile && typeof record.profile === "object" && !Array.isArray(record.profile)) {
        const serialized = JSON.stringify(record.profile)
        if (serialized.length <= MAX_PROFILE_BYTES) {
            profile = record.profile as Record<string, unknown>
        }
    }
    const profileName =
        typeof profile?.nickname === "string" && profile.nickname.trim()
            ? profile.nickname.trim()
            : typeof profile?.name === "string"
              ? profile.name.trim()
              : ""
    const displayName =
        typeof record.displayName === "string" && record.displayName.trim()
            ? record.displayName.trim()
            : profileName
    return {
        displayName: displayName || "已登录",
        profile,
        credentials,
        updatedAt:
            typeof record.updatedAt === "string" && record.updatedAt
                ? record.updatedAt
                : new Date().toISOString(),
    }
}

export async function loadPluginAccounts(force = false): Promise<Record<string, PluginAccount>> {
    if (!force && loading) return loading
    if (!force && ready.value) return accounts.value
    loading = (async () => {
        const store = await getStore()
        const raw = await store.get<Record<string, unknown>>(ACCOUNTS_KEY)
        const next: Record<string, PluginAccount> = {}
        if (raw && typeof raw === "object" && !Array.isArray(raw)) {
            for (const [pluginId, value] of Object.entries(raw)) {
                const account = normalizeAccount(value)
                if (account) next[pluginId] = account
            }
        }
        accounts.value = next
        ready.value = true
        return next
    })().finally(() => {
        loading = undefined
    })
    return loading
}

export function getPluginAccount(pluginId: string): PluginAccount | undefined {
    return accounts.value[pluginId]
}

function enqueueWrite<T>(write: () => Promise<T>): Promise<T> {
    const next = writes.then(write)
    writes = next.then(
        () => undefined,
        () => undefined,
    )
    return next
}

export function savePluginAccount(
    pluginId: string,
    input: PluginAccountInput,
): Promise<PluginAccount> {
    if (!pluginId) return Promise.reject(new Error("插件 ID 无效"))
    return enqueueWrite(async () => {
        await loadPluginAccounts()
        const account = normalizeAccount({ ...input, updatedAt: new Date().toISOString() })
        if (!account) throw new Error("账号数据无效")
        const next = { ...accounts.value, [pluginId]: account }
        const store = await getStore()
        await store.set(ACCOUNTS_KEY, next)
        await store.save()
        accounts.value = next
        return account
    })
}

export function clearPluginAccount(pluginId: string): Promise<void> {
    return enqueueWrite(async () => {
        await loadPluginAccounts()
        if (!(pluginId in accounts.value)) return
        const next = { ...accounts.value }
        delete next[pluginId]
        const store = await getStore()
        await store.set(ACCOUNTS_KEY, next)
        await store.save()
        accounts.value = next
    })
}
