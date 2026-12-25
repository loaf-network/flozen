import { computed, shallowRef, watch } from "vue"
import { ncmRecommendedPlaylists, type NcmRecommendedPlaylist } from "@/lib/api/ncm"
import { post } from "@/lib/api/request"
import { musicService, NETEASE_PROVIDER_ID } from "@/lib/providers"
import { ncmSession } from "@/lib/store"
import type { RecommendationAudience, RecommendationState } from "./types"

const LIMIT = 7 // 一张主推 + 六张卡片，不重复渲染首张歌单。
const CACHE_TTL = 5 * 60_000
const LOADING: RecommendationState = { status: "loading", playlists: [] }

type Session =
    { audience: "pending" | "guest" } | { audience: "account"; userId: number; cookie: string }

const session = computed<Session>((previous) => {
    const { ready, cookie, profile } = ncmSession
    const current: Session = !ready
        ? { audience: "pending" }
        : cookie && profile?.userId
          ? { audience: "account", cookie, userId: profile.userId }
          : { audience: "guest" }
    if (previous?.audience === current.audience) {
        if (current.audience !== "account") return previous
        if (
            previous.audience === "account" &&
            previous.userId === current.userId &&
            previous.cookie === current.cookie
        ) {
            return previous
        }
    }
    return current
})

const audience = computed<RecommendationAudience>(() => session.value.audience)
const snapshot = shallowRef<RecommendationState>(LOADING)
const busy = shallowRef(false)
let revision = 0
let validUntil = 0

// 只保留当前会话的内存结果。即使首页不在屏幕上，退出、换号和换凭据也同步失效。
watch(
    session,
    () => {
        revision += 1
        validUntil = 0
        snapshot.value = LOADING
        busy.value = false
    },
    { flush: "sync" },
)

async function loadGuestPlaylists(): Promise<NcmRecommendedPlaylist[]> {
    const res = await post<{
        code: number
        result?: { id: number; name: string; picUrl?: string; playCount?: number }[]
    }>("/personalized", { limit: String(LIMIT) })
    if (res.code !== 200 || !Array.isArray(res.result)) throw new Error("未能获取公开推荐歌单")
    return res.result.filter(Boolean).map(({ id, name, picUrl, playCount }) => ({
        id,
        name,
        cover: picUrl,
        playCount,
    }))
}

async function load(force = false) {
    const current = session.value
    if (
        current.audience === "pending" ||
        busy.value ||
        (!force && performance.now() < validUntil)
    ) {
        return
    }
    const startedAt = revision
    busy.value = true
    if (snapshot.value.status !== "ready") snapshot.value = LOADING
    try {
        const providers = await musicService.providers()
        if (revision !== startedAt) return
        if (!providers.some((provider) => provider.id === NETEASE_PROVIDER_ID)) {
            validUntil = performance.now() + CACHE_TTL
            snapshot.value = { status: "unavailable", playlists: [] }
            return
        }
        const result =
            current.audience === "account"
                ? await ncmRecommendedPlaylists(current.cookie)
                : await loadGuestPlaylists()
        if (revision !== startedAt) return
        const playlists: NcmRecommendedPlaylist[] = []
        const seen = new Set<number>()
        for (const item of result) {
            if (!Number.isSafeInteger(item.id) || item.id <= 0 || typeof item.name !== "string")
                continue
            const name = item.name.trim()
            if (!name || seen.has(item.id)) continue
            seen.add(item.id)
            playlists.push({ ...item, name })
            if (playlists.length === LIMIT) break
        }
        validUntil = performance.now() + CACHE_TTL
        snapshot.value = { status: playlists.length ? "ready" : "empty", playlists }
    } catch {
        if (revision !== startedAt) return
        validUntil = 0
        snapshot.value = { status: "error", playlists: [] }
    } finally {
        if (revision === startedAt) busy.value = false
    }
}

export function useHomeRecommendations() {
    watch(session, () => void load(), { immediate: true })
    return { audience, snapshot, busy, refresh: () => void load(true) }
}
