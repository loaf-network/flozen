import { reactive } from "vue"
import type { SearchSong } from "./api"
import { loadConfig, saveConfig } from "./store"

// 搜索页状态单例：路由切换（组件卸载/重建）后保留搜索结果，
// 重新进入搜索页时可直接接续上次的关键词、结果与分页位置
export interface SearchState {
    query: string
    results: SearchSong[]
    suggests: SearchSong[]
    searched: boolean
    offset: number
    hasMore: boolean
    scrollTop: number
}

export const searchState = reactive<SearchState>({
    query: "",
    results: [],
    suggests: [],
    searched: false,
    offset: 0,
    hasMore: true,
    scrollTop: 0,
})

export const MAX_SEARCH_HISTORY = 12

/** 最近搜索关键词（本地持久化，不随账号跨设备同步）。 */
export const searchHistory = reactive<string[]>([])
let historyLoaded = false
let historyLoading: Promise<void> | null = null

export function loadSearchHistory(): Promise<void> {
    if (historyLoaded) return Promise.resolve()
    if (historyLoading) return historyLoading
    historyLoading = (async () => {
        try {
            const config = await loadConfig()
            const raw = Array.isArray(config.searchHistory) ? config.searchHistory : []
            const next: string[] = []
            for (const item of raw) {
                const keyword = typeof item === "string" ? item.trim() : ""
                if (!keyword || next.includes(keyword)) continue
                next.push(keyword)
                if (next.length >= MAX_SEARCH_HISTORY) break
            }
            searchHistory.splice(0, searchHistory.length, ...next)
            historyLoaded = true
        } catch {
            // 非 Tauri 预览环境读取失败时保持空列表，下次进入搜索页再试
        } finally {
            historyLoading = null
        }
    })()
    return historyLoading
}

function persistSearchHistory() {
    void saveConfig("searchHistory", [...searchHistory]).catch(() => {
        // 保存失败不影响当前搜索
    })
}

export function recordSearchHistory(keyword: string) {
    const value = keyword.trim()
    if (!value) return
    const index = searchHistory.indexOf(value)
    if (index !== -1) searchHistory.splice(index, 1)
    searchHistory.unshift(value)
    if (searchHistory.length > MAX_SEARCH_HISTORY) searchHistory.length = MAX_SEARCH_HISTORY
    persistSearchHistory()
}

export function removeSearchHistory(keyword: string) {
    const index = searchHistory.indexOf(keyword)
    if (index === -1) return
    searchHistory.splice(index, 1)
    persistSearchHistory()
}

export function clearSearchHistory() {
    if (!searchHistory.length) return
    searchHistory.splice(0, searchHistory.length)
    persistSearchHistory()
}
