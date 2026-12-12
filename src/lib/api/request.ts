import { invoke, isTauri } from "@tauri-apps/api/core"
import { loadConfig, saveConfig } from "../store"

const REMOTE_BASE = (
    import.meta.env.VITE_API_NCM_BASE ?? "https://netease-music-ae.loaf.dpdns.org"
).replace(/\/+$/, "")

// 桌面端仅允许无凭据的公开读取切到远端。不重放写请求，也不切换扫码流程。
const PUBLIC_READS = new Set([
    "/personalized",
    "/toplist",
    "/cloudsearch",
    "/search/suggest",
    "/search/hot/detail",
    "/lyric",
    "/song/detail",
    "/song/url/v1",
    "/playlist/detail",
    "/playlist/track/all",
])

interface NcmReply {
    status: number
    body: unknown
    cookie?: string | string[]
}

let cachedIP = ""

// IPv4 严格校验（含 0-255 段范围），避免缓存/解析到非 IP 内容
const IP_RE = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/

// 同步缓存：让首个请求就能带上 realIP，而不必等待任何网络往返
try {
    const saved = localStorage.getItem("flozen-ip")
    if (saved && IP_RE.test(saved)) cachedIP = saved
} catch {
    /* ignore */
}

// 公网 IP 获取源（依次尝试，仅使用国内接口，且均为 JSON 结构）
// 不优先使用国际接口，避免代理/VPN 的出口 IP 被误当作本机 realIP。
const IP_SOURCES = ["https://myip.ipip.net/json", "https://uapis.cn/api/v1/network/myip"]

let ipLoading: Promise<string> | null = null

/**
 * 获取公网 IP。
 * 注意：`post()` **绝不等待** 本函数 —— IP 只用于后端风控参数，
 * 缺失时后端仍可正常响应；等待它会让首个请求被拖慢最多 15 秒。
 */
export async function getRealIP(force = false): Promise<string> {
    if (!force && cachedIP) return cachedIP
    if (ipLoading) return ipLoading // 并发去重：首轮多个请求共享同一次获取
    ipLoading = (async () => {
        try {
            const config = await loadConfig()
            // 复用已缓存 IP，但必须通过格式校验（旧版本可能存入了错误内容）
            if (!force && config.realIP && IP_RE.test(config.realIP)) {
                cachedIP = config.realIP
                return cachedIP
            }
            for (const src of IP_SOURCES) {
                try {
                    const res = await fetch(src, { signal: AbortSignal.timeout(4000) })
                    const data = await res.json()
                    const ip =
                        typeof data === "string"
                            ? data
                            : (data?.ip ?? data?.data?.ip ?? data?.result?.ip ?? "")
                    if (typeof ip === "string" && IP_RE.test(ip)) {
                        cachedIP = ip
                        try {
                            localStorage.setItem("flozen-ip", ip)
                        } catch {
                            /* ignore */
                        }
                        await saveConfig("realIP", cachedIP)
                        return cachedIP
                    }
                } catch {
                    // 尝试下一个数据源
                }
            }
            return ""
        } finally {
            ipLoading = null
        }
    })()
    return ipLoading
}

/** 后台预热 IP，不阻塞调用方 */
export function warmRealIP() {
    if (cachedIP) return
    void getRealIP().catch(() => "")
}

function unwrapBody<T>(body: unknown, cookie?: string | string[]): T {
    // 扫码登录可能把 cookie 放在外层；上层统一从业务响应读取。
    if (cookie && body && typeof body === "object" && !Array.isArray(body) && !("cookie" in body)) {
        const value = Array.isArray(cookie)
            ? cookie
                  .map((entry) => entry.split(";")[0].trim())
                  .filter(Boolean)
                  .join("; ")
            : cookie
        return { ...body, cookie: value } as T
    }
    return body as T
}

async function postRemote<T>(path: string, params: Record<string, string>): Promise<T> {
    if (!REMOTE_BASE) throw new Error("没有配置远程网易云接口")
    if (!cachedIP) warmRealIP()
    const query = new URLSearchParams({ timestamp: String(Date.now()) })
    if (cachedIP) query.set("realIP", cachedIP)
    const url = `${REMOTE_BASE}/${path.replace(/^\/+/, "")}?${query}`
    const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams(params),
        signal: AbortSignal.timeout(15_000),
    })
    if (!response.ok) throw new Error(`HTTP ${response.status} · ${path}`)
    const raw = await response.json()
    // 某些旧远程服务也会返回 {status, body, cookie} 包装。
    if (
        raw &&
        typeof raw === "object" &&
        "status" in raw &&
        raw.body &&
        typeof raw.body === "object"
    ) {
        return unwrapBody<T>(raw.body, raw.cookie)
    }
    return raw as T
}

export async function post<T>(path: string, params: Record<string, string> = {}): Promise<T> {
    if (!isTauri()) return postRemote<T>(path, params)

    let result: NcmReply
    try {
        result = await invoke<NcmReply>("ncm_request", { path, params })
    } catch (error) {
        if (
            error === "remote_only" ||
            ((error === "unavailable" || error === "interrupted") &&
                PUBLIC_READS.has(path) &&
                !params.cookie)
        ) {
            return postRemote<T>(path, params)
        }
        const message =
            error === "busy" ? "本地网易云请求过多，请稍后重试" : `本地网易云请求失败 · ${path}`
        throw Object.assign(new Error(message), { cause: error })
    }

    if (result.status < 200 || result.status >= 300) {
        throw new Error(`HTTP ${result.status} · ${path}`)
    }
    return unwrapBody<T>(result.body, result.cookie)
}
