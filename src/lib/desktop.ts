import { invoke, isTauri } from "@tauri-apps/api/core"

/** 把「关闭窗口时最小化到托盘」同步到 Rust 侧的窗口事件拦截。 */
export async function syncCloseToTray(enabled: boolean): Promise<void> {
    if (!isTauri()) return
    await invoke("set_close_to_tray", { enabled })
}

export async function getAutostartEnabled(): Promise<boolean> {
    if (!isTauri()) return false
    return invoke<boolean>("get_autostart_enabled")
}

export async function setAutostartEnabled(enabled: boolean): Promise<void> {
    if (!isTauri()) throw new Error("仅桌面应用可用")
    await invoke("set_autostart_enabled", { enabled })
}

/** 同步当前歌曲与播放状态到托盘菜单。 */
export async function setTrayState(state: {
    title?: string
    artist?: string
    playing: boolean
}): Promise<void> {
    if (!isTauri()) return
    await invoke("set_tray_state", {
        title: state.title ?? null,
        artist: state.artist ?? null,
        playing: state.playing,
    })
}
