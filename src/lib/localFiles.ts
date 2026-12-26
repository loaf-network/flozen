import { convertFileSrc, invoke, isTauri } from "@tauri-apps/api/core"

export const LOCAL_MEDIA_PROTOCOL = "flozen-local"

export interface LocalScanEntry {
    path: string
    fileName: string
    format: string
    size: number
    mtimeMs: number
    lyricPath: string | null
    coverPath: string | null
}

export function isTauriEnv(): boolean {
    return isTauri()
}

/** 把已授权的本地文件路径转换成 WebView 可加载的自定义协议地址。 */
export function localFileUrl(path: string): string {
    if (!path) return ""
    if (isTauri()) return convertFileSrc(path, LOCAL_MEDIA_PROTOCOL)
    return ""
}

export async function registerLocalPaths(paths: string[]): Promise<void> {
    if (!isTauri() || paths.length === 0) return
    try {
        await invoke("register_local_paths", { paths })
    } catch {
        /* 单个路径失效不影响其它本地音乐 */
    }
}

/** 打开系统文件/文件夹选择器；取消返回空数组，不支持原生选择器时返回 null。 */
export async function pickLocalMusic(mode: "files" | "folder"): Promise<string[] | null> {
    if (!isTauri()) return null
    try {
        return await invoke<string[]>("pick_local_music", { mode })
    } catch (error) {
        if (String(error).toLowerCase().includes("unsupported")) return null
        throw error
    }
}

export async function pickLocalFile(kind: "cover" | "lyric" | "audio"): Promise<string | null> {
    if (!isTauri()) return null
    try {
        return await invoke<string | null>("pick_local_file", { kind })
    } catch (error) {
        if (String(error).toLowerCase().includes("unsupported")) return null
        throw error
    }
}

export async function scanLocalMusic(paths: string[]): Promise<LocalScanEntry[]> {
    if (!isTauri() || paths.length === 0) return []
    return invoke<LocalScanEntry[]>("scan_local_music", { paths })
}

export async function readLocalBytes(
    path: string,
    offset = 0,
    length = 2 * 1024 * 1024,
): Promise<Uint8Array> {
    const buffer = await invoke<ArrayBuffer>("read_local_bytes", { path, offset, length })
    return new Uint8Array(buffer)
}

function bytesToBase64(bytes: Uint8Array): string {
    const chunkSize = 0x8000
    let binary = ""
    for (let i = 0; i < bytes.length; i += chunkSize) {
        const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length))
        binary += String.fromCharCode(...chunk)
    }
    return btoa(binary)
}

export async function saveLocalCover(key: string, ext: string, bytes: Uint8Array): Promise<string> {
    return invoke<string>("save_local_cover", {
        key,
        ext,
        data: bytesToBase64(bytes),
    })
}
