import type { NcmRecommendedPlaylist } from "@/lib/api/ncm"

export type RecommendationAudience = "pending" | "guest" | "account"

export interface RecommendationState {
    status: "loading" | "ready" | "empty" | "error" | "unavailable"
    playlists: readonly NcmRecommendedPlaylist[]
}
