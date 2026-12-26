<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue"
import { toast } from "vue-sonner"
import {
    Play,
    Pause,
    SkipBack,
    SkipForward,
    Shuffle,
    Repeat,
    Repeat1,
    ListMusic,
    ListPlus,
    Volume1,
    Volume2,
    VolumeX,
    Heart,
    Crown,
    Check,
    Captions,
    Eye,
    EyeOff,
    Minus,
    Plus,
    RotateCcw,
    Search,
} from "@lucide/vue"
import AppIconButton from "@/components/kit/AppIconButton.vue"
import AppButton from "@/components/kit/AppButton.vue"
import AppInput from "@/components/kit/AppInput.vue"
import AppSwitch from "@/components/kit/AppSwitch.vue"
import AppSegmented from "@/components/kit/AppSegmented.vue"
import AppTooltip from "@/components/kit/AppTooltip.vue"
import AppSheet from "@/components/kit/AppSheet.vue"
import PlayerProgress from "./PlayerProgress.vue"
import PlayerSlider from "./PlayerSlider.vue"
import PlayQueuePanel from "./PlayQueuePanel.vue"
import AddToPlaylistDialog from "./AddToPlaylistDialog.vue"
import {
    player,
    toggle,
    next,
    prev,
    setVolume,
    setQuality,
    setLyricOffset,
    searchLyricCandidates,
    useLyricsCandidate,
    restoreDefaultLyrics,
    hasCustomLyrics,
    cyclePlayMode,
    getPlayMode,
    PLAY_MODE_LABEL,
    QUALITY_OPTIONS,
    qualityIndex,
    type QualityOption,
} from "@/lib/player"
import {
    LYRIC_FONT_PRESETS,
    LYRIC_WEIGHT_PRESETS,
    lyricPrefs,
    setLyricPrefs,
} from "@/lib/lyricPrefs"
import type { Track } from "@/lib/providers"
import { trackKey } from "@/lib/providers"
import { isTrackLiked, toggleTrackLike } from "@/lib/libraryActions"
import { getVipLevel, type VipLevel } from "@/lib/ncmActions"

const queueOpen = ref(false)

/** 命令面板的「打开播放队列」通过全局事件唤出队列面板 */
function onOpenQueue() {
    queueOpen.value = true
}
onMounted(() => window.addEventListener("flozen:open-queue", onOpenQueue))
onBeforeUnmount(() => window.removeEventListener("flozen:open-queue", onOpenQueue))

const qualityOpen = ref(false)
const playlistOpen = ref(false)
const lyricSheetOpen = ref(false)
const vipLevel = ref<VipLevel>("none")
const liked = ref(false)
const likePending = ref(false)

const VIP_RANK: Record<VipLevel, number> = { none: 0, vip: 1, svip: 2 }
const vipLabel = computed(() =>
    vipLevel.value === "svip" ? "黑胶 SVIP" : vipLevel.value === "vip" ? "黑胶 VIP" : "非会员",
)
const currentQuality = computed(
    () => QUALITY_OPTIONS[qualityIndex(player.actualQuality)] ?? QUALITY_OPTIONS[0],
)

function qualityAllowed(opt: QualityOption) {
    return !opt.vip || VIP_RANK[vipLevel.value] >= VIP_RANK[opt.vip]
}

// ── 音量 ──
let lastVolume = 0.7
function toggleMute() {
    if (player.volume > 0) {
        lastVolume = player.volume
        setVolume(0)
    } else {
        setVolume(lastVolume || 0.7)
    }
}
function onVolumeWheel(e: WheelEvent) {
    setVolume(player.volume + (e.deltaY > 0 ? -0.05 : 0.05))
}

// ── 播放模式（顺序 → 列表循环 → 单曲循环 → 随机） ──
const playMode = computed(() => getPlayMode())
const playModeLabel = computed(() => PLAY_MODE_LABEL[playMode.value])

// ── 喜欢状态：切歌后丢弃过期结果 ──
watch(
    () => (player.currentSong ? trackKey(player.currentSong) : ""),
    async (key) => {
        const currentSong = player.currentSong
        if (!key || !currentSong) {
            liked.value = false
            return
        }
        const current = key
        try {
            const likedNow = await isTrackLiked(currentSong)
            if (player.currentSong && trackKey(player.currentSong) === current)
                liked.value = likedNow
        } catch {
            // 未登录或接口失败时保持默认未喜欢，不打扰用户
        }
    },
    { immediate: true },
)

async function onLike() {
    const song = player.currentSong
    if (!song || likePending.value) return
    const current = trackKey(song)
    likePending.value = true
    try {
        const nowLiked = await toggleTrackLike(song)
        if (player.currentSong && trackKey(player.currentSong) === current) liked.value = nowLiked
        toast.success(nowLiked ? "已喜欢这首歌。" : "已取消喜欢。")
    } catch {
        toast.error("操作失败，请稍后重试。")
    } finally {
        likePending.value = false
    }
}

// ── 音质 ──
async function openQuality() {
    qualityOpen.value = true
    try {
        vipLevel.value = await getVipLevel(true)
    } catch {
        // 拉取失败时沿用上次结果，未登录会按非会员处理
    }
}

function pickQuality(value: QualityOption["value"]) {
    const opt = QUALITY_OPTIONS.find((o) => o.value === value)
    if (!opt) return
    if (!qualityAllowed(opt)) {
        toast.error(`「${opt.label}」音质需${opt.vip === "svip" ? "黑胶 SVIP" : "黑胶 VIP"}会员。`)
        return
    }
    setQuality(value)
    qualityOpen.value = false
    toast.success(`已切换至${opt.label}音质。`)
}

// ── 歌词偏移（仅当前歌曲） ──
const lyricOffsetText = computed(() => {
    const value = player.lyricOffset
    if (Math.abs(value) < 0.05) return "未校准（0.0 秒）"
    return `${value > 0 ? "+" : ""}${value.toFixed(1)} 秒 · ${value > 0 ? "歌词延后" : "歌词提前"}`
})

function adjustLyricOffset(delta: number) {
    void setLyricOffset(player.lyricOffset + delta).catch(() =>
        toast.error("保存歌词偏移失败，请稍后重试。"),
    )
}

function resetLyricOffset() {
    void setLyricOffset(0).catch(() => toast.error("保存歌词偏移失败，请稍后重试。"))
}

// ── 歌词显示偏好与手动匹配 ──
const lyricKeyword = ref("")
const lyricSearching = ref(false)
const lyricCandidates = ref<Track[]>([])
const lyricApplying = ref("")
const customLyrics = ref(false)
const fontScaleValue = computed(() => String(lyricPrefs.fontScale))
const weightValue = computed(() => String(lyricPrefs.weight))

function currentLyricKeyword(): string {
    const song = player.currentSong
    if (!song) return ""
    const artists = song.ar.map((artist) => artist.name).filter(Boolean)
    return artists.length ? `${song.name} ${artists.join(" ")}` : song.name
}

async function runLyricSearch() {
    const keyword = lyricKeyword.value.trim()
    if (!keyword || lyricSearching.value) return
    lyricSearching.value = true
    try {
        lyricCandidates.value = await searchLyricCandidates(keyword, 8)
    } catch {
        lyricCandidates.value = []
        toast.error("搜索歌词失败，请稍后重试。")
    } finally {
        lyricSearching.value = false
    }
}

async function pickLyric(candidate: Track) {
    const key = `${candidate.providerId}:${String(candidate.id)}`
    if (lyricApplying.value) return
    lyricApplying.value = key
    try {
        const ok = await useLyricsCandidate(candidate)
        if (ok) {
            customLyrics.value = hasCustomLyrics()
            toast.success("已切换歌词。")
        } else {
            toast.error("该歌曲暂无可用歌词。")
        }
    } catch {
        toast.error("加载歌词失败，请稍后重试。")
    } finally {
        lyricApplying.value = ""
    }
}

async function resetLyrics() {
    if (lyricApplying.value) return
    lyricApplying.value = "reset"
    try {
        await restoreDefaultLyrics()
        customLyrics.value = hasCustomLyrics()
        toast.success("已恢复默认歌词。")
    } catch {
        toast.error("恢复默认歌词失败。")
    } finally {
        lyricApplying.value = ""
    }
}

function onPickFont(value: string) {
    void setLyricPrefs({ fontScale: Number(value) }).catch(() => toast.error("保存歌词字号失败。"))
}

function onPickWeight(value: string) {
    void setLyricPrefs({ weight: Number(value) as 500 | 600 | 700 }).catch(() =>
        toast.error("保存歌词粗细失败。"),
    )
}

function onToggleTranslation(value: boolean) {
    void setLyricPrefs({ showTranslation: value }).catch(() => toast.error("保存译文设置失败。"))
}

function onToggleClearBlur(value: boolean) {
    void setLyricPrefs({ clearBlur: value }).catch(() => toast.error("保存歌词模糊设置失败。"))
}

function toggleClearBlur() {
    onToggleClearBlur(!lyricPrefs.clearBlur)
}

watch(lyricSheetOpen, (open) => {
    if (!open) return
    customLyrics.value = hasCustomLyrics()
    lyricKeyword.value = currentLyricKeyword()
    lyricCandidates.value = []
    if (lyricKeyword.value) void runLyricSearch()
})

watch(
    () => (player.currentSong ? trackKey(player.currentSong) : ""),
    () => {
        customLyrics.value = hasCustomLyrics()
        if (lyricSheetOpen.value) {
            lyricKeyword.value = currentLyricKeyword()
            lyricCandidates.value = []
            if (lyricKeyword.value) void runLyricSearch()
        }
    },
)
</script>

<template>
    <div class="controls flex w-full flex-col gap-3">
        <PlayerProgress />

        <!-- 传输控制 -->
        <div class="flex items-center justify-center gap-1">
            <AppTooltip :content="liked ? '取消喜欢' : '喜欢'">
                <AppIconButton
                    :label="liked ? '取消喜欢' : '喜欢'"
                    :disabled="!player.currentSong"
                    class="media-button"
                    :aria-pressed="liked"
                    @click="onLike"
                >
                    <Heart :size="17" :fill="liked ? 'currentColor' : 'none'" />
                </AppIconButton>
            </AppTooltip>

            <AppTooltip content="上一首">
                <AppIconButton label="上一首" size="lg" class="media-button" @click="prev">
                    <SkipBack :size="18" fill="currentColor" />
                </AppIconButton>
            </AppTooltip>

            <AppTooltip :content="player.playing ? '暂停' : '播放'">
                <AppIconButton
                    :label="player.playing ? '暂停' : '播放'"
                    class="play-btn mx-0.5"
                    @click="toggle"
                >
                    <Pause v-if="player.playing" :size="17" fill="currentColor" />
                    <Play v-else :size="17" fill="currentColor" class="ml-0.5" />
                </AppIconButton>
            </AppTooltip>

            <AppTooltip content="下一首">
                <AppIconButton label="下一首" size="lg" class="media-button" @click="next">
                    <SkipForward :size="18" fill="currentColor" />
                </AppIconButton>
            </AppTooltip>

            <AppTooltip :content="`播放模式：${playModeLabel}`">
                <AppIconButton
                    :label="`播放模式：${playModeLabel}（点击切换）`"
                    :active="playMode !== 'sequence'"
                    class="media-button"
                    @click="cyclePlayMode"
                >
                    <Shuffle v-if="playMode === 'shuffle'" :size="16" />
                    <Repeat1 v-else-if="playMode === 'one'" :size="16" />
                    <Repeat v-else :size="16" />
                </AppIconButton>
            </AppTooltip>
        </div>

        <!-- 工具行 -->
        <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex min-w-0 items-center gap-1">
                <AppButton
                    variant="plain"
                    size="sm"
                    aria-haspopup="dialog"
                    :aria-expanded="qualityOpen"
                    :title="`音质：${currentQuality.label} ${currentQuality.desc}`"
                    class="quality-button media-button"
                    @click="openQuality"
                >
                    {{ currentQuality.label }}
                </AppButton>

                <AppTooltip :content="player.volume > 0 ? '静音' : '取消静音'">
                    <AppIconButton
                        :label="player.volume > 0 ? '静音' : '取消静音'"
                        class="media-button"
                        @click="toggleMute"
                    >
                        <VolumeX v-if="player.volume === 0" :size="16" />
                        <Volume1 v-else-if="player.volume < 0.5" :size="16" />
                        <Volume2 v-else :size="16" />
                    </AppIconButton>
                </AppTooltip>

                <PlayerSlider
                    :model-value="player.volume"
                    class="w-20 shrink-0"
                    label="音量"
                    :value-text="`${Math.round(player.volume * 100)}%`"
                    :step="0.05"
                    @update:model-value="setVolume"
                    @wheel.prevent="onVolumeWheel"
                />
            </div>

            <div class="flex items-center gap-1">
                <AppTooltip content="歌词偏移">
                    <AppIconButton
                        label="歌词偏移"
                        :disabled="!player.currentSong"
                        :active="Math.abs(player.lyricOffset) >= 0.05"
                        class="media-button"
                        @click="lyricSheetOpen = true"
                    >
                        <Captions :size="17" />
                    </AppIconButton>
                </AppTooltip>

                <AppTooltip content="加入歌单">
                    <AppIconButton
                        label="加入歌单"
                        :disabled="!player.currentSong"
                        class="media-button"
                        @click="playlistOpen = true"
                    >
                        <ListPlus :size="17" />
                    </AppIconButton>
                </AppTooltip>

                <AppTooltip content="播放队列">
                    <AppIconButton
                        label="播放队列"
                        :active="queueOpen"
                        aria-haspopup="dialog"
                        :aria-expanded="queueOpen"
                        class="media-button"
                        @click="queueOpen = !queueOpen"
                    >
                        <ListMusic :size="17" />
                    </AppIconButton>
                </AppTooltip>

                <AppTooltip :content="lyricPrefs.clearBlur ? '恢复歌词模糊' : '取消歌词模糊'">
                    <AppIconButton
                        :label="lyricPrefs.clearBlur ? '恢复歌词模糊' : '取消歌词模糊'"
                        :disabled="!player.currentSong || !player.lyrics.length"
                        :active="lyricPrefs.clearBlur"
                        class="media-button"
                        @click="toggleClearBlur"
                    >
                        <Eye v-if="lyricPrefs.clearBlur" :size="17" />
                        <EyeOff v-else :size="17" />
                    </AppIconButton>
                </AppTooltip>
            </div>
        </div>

        <PlayQueuePanel v-model:open="queueOpen" />
        <AddToPlaylistDialog v-model:open="playlistOpen" :song="player.currentSong" />

        <AppSheet
            v-model="lyricSheetOpen"
            title="歌词设置"
            :description="
                player.currentSong
                    ? `调整「${player.currentSong.name}」的歌词与显示效果`
                    : '调整当前歌曲的歌词显示'
            "
            side="center"
            :width="420"
        >
            <div class="flex flex-col gap-3">
                <div class="rounded-md border border-border bg-muted/50 px-3 py-3 text-center">
                    <p class="t-title3 tabular-nums text-foreground" aria-live="polite">
                        {{ lyricOffsetText }}
                    </p>
                    <p class="t-callout mt-1 text-muted-foreground">
                        歌词比人声慢时点「提前」，歌词比人声快时点「延后」。
                    </p>
                </div>
                <div class="grid grid-cols-3 gap-2">
                    <AppButton
                        variant="secondary"
                        size="md"
                        :disabled="!player.currentSong"
                        @click="adjustLyricOffset(-0.5)"
                    >
                        <template #icon>
                            <Minus :size="14" />
                        </template>
                        提前 0.5s
                    </AppButton>
                    <AppButton
                        variant="ghost"
                        size="md"
                        :disabled="!player.currentSong || Math.abs(player.lyricOffset) < 0.05"
                        @click="resetLyricOffset"
                    >
                        <template #icon>
                            <RotateCcw :size="13" />
                        </template>
                        重置
                    </AppButton>
                    <AppButton
                        variant="secondary"
                        size="md"
                        :disabled="!player.currentSong"
                        @click="adjustLyricOffset(0.5)"
                    >
                        <template #icon>
                            <Plus :size="14" />
                        </template>
                        延后 0.5s
                    </AppButton>
                </div>
                <p class="t-callout text-muted-foreground">
                    偏移范围 -15 秒至 +15 秒，校准值保存在本机并自动按歌曲记忆。
                </p>

                <div class="border-t border-border pt-3">
                    <p class="t-headline mb-2 text-foreground">显示偏好</p>
                    <div class="flex flex-col gap-2.5">
                        <div class="flex items-center justify-between gap-3">
                            <span class="t-body text-muted-foreground">歌词字号</span>
                            <AppSegmented
                                :model-value="fontScaleValue"
                                :options="LYRIC_FONT_PRESETS"
                                size="sm"
                                aria-label="歌词字号"
                                @update:model-value="onPickFont"
                            />
                        </div>
                        <div class="flex items-center justify-between gap-3">
                            <span class="t-body text-muted-foreground">字体粗细</span>
                            <AppSegmented
                                :model-value="weightValue"
                                :options="LYRIC_WEIGHT_PRESETS"
                                size="sm"
                                aria-label="歌词字体粗细"
                                @update:model-value="onPickWeight"
                            />
                        </div>
                        <div class="flex items-center justify-between gap-3">
                            <span class="t-body text-muted-foreground">显示译文</span>
                            <AppSwitch
                                :model-value="lyricPrefs.showTranslation"
                                label="显示歌词译文"
                                @update:model-value="onToggleTranslation"
                            />
                        </div>
                        <div class="flex items-center justify-between gap-3">
                            <span class="t-body text-muted-foreground">取消歌词模糊</span>
                            <AppSwitch
                                :model-value="lyricPrefs.clearBlur"
                                label="取消歌词模糊"
                                @update:model-value="onToggleClearBlur"
                            />
                        </div>
                    </div>
                </div>

                <div class="border-t border-border pt-3">
                    <div class="mb-2 flex items-center justify-between gap-2">
                        <p class="t-headline text-foreground">手动匹配歌词</p>
                        <AppButton
                            v-if="customLyrics"
                            variant="ghost"
                            size="sm"
                            :disabled="Boolean(lyricApplying)"
                            @click="resetLyrics"
                        >
                            恢复默认
                        </AppButton>
                    </div>
                    <form class="flex items-center gap-2" @submit.prevent="runLyricSearch">
                        <AppInput
                            v-model="lyricKeyword"
                            placeholder="输入歌曲名或歌手搜索歌词"
                            aria-label="搜索歌词关键词"
                            class="min-w-0 flex-1"
                        />
                        <AppButton
                            type="submit"
                            variant="secondary"
                            size="md"
                            :loading="lyricSearching"
                            :disabled="!lyricKeyword.trim()"
                            class="shrink-0"
                        >
                            <template #icon>
                                <Search :size="13" />
                            </template>
                            搜索
                        </AppButton>
                    </form>
                    <div
                        v-if="lyricCandidates.length"
                        class="mt-2 flex max-h-44 flex-col gap-0.5 overflow-y-auto"
                    >
                        <button
                            v-for="candidate in lyricCandidates"
                            :key="`${candidate.providerId}:${String(candidate.id)}`"
                            type="button"
                            class="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left outline-none transition-colors duration-200 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
                            :disabled="Boolean(lyricApplying)"
                            @click="pickLyric(candidate)"
                        >
                            <span class="min-w-0 flex-1">
                                <span class="t-body block truncate text-foreground">
                                    {{ candidate.name }}
                                </span>
                                <span class="t-subhead block truncate text-muted-foreground">
                                    {{
                                        candidate.artists
                                            .map((artist) => artist.name)
                                            .join(" / ") || "未知歌手"
                                    }}
                                    <template v-if="candidate.album?.name">
                                        · {{ candidate.album.name }}
                                    </template>
                                </span>
                            </span>
                            <span
                                v-if="
                                    lyricApplying ===
                                    `${candidate.providerId}:${String(candidate.id)}`
                                "
                                class="t-caption shrink-0 text-muted-foreground"
                            >
                                加载中…
                            </span>
                        </button>
                    </div>
                    <p v-else-if="!lyricSearching" class="t-callout mt-2 text-muted-foreground">
                        搜索并选择一首歌曲的歌词即可覆盖当前歌词显示。
                    </p>
                </div>
            </div>
        </AppSheet>

        <AppSheet
            v-model="qualityOpen"
            title="音质"
            :description="`当前会员：${vipLabel}`"
            side="center"
            :width="420"
        >
            <div class="flex flex-col gap-0.5">
                <button
                    v-for="opt in QUALITY_OPTIONS"
                    :key="opt.value"
                    type="button"
                    class="flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left outline-none transition-colors duration-200 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
                    :class="qualityAllowed(opt) ? '' : 'opacity-60'"
                    @click="pickQuality(opt.value)"
                >
                    <span class="min-w-0 flex-1">
                        <span
                            class="t-headline flex items-center gap-1.5"
                            :class="
                                opt.value === player.actualQuality
                                    ? 'text-primary'
                                    : 'text-foreground'
                            "
                        >
                            {{ opt.label }}
                            <Crown
                                v-if="opt.vip"
                                :size="12"
                                class="text-amber-500"
                                :class="qualityAllowed(opt) ? '' : 'opacity-40'"
                            />
                        </span>
                        <span class="t-subhead mt-0.5 block text-muted-foreground">
                            {{ opt.desc }}
                            <template v-if="opt.vip">
                                · 需{{ opt.vip === "svip" ? "黑胶 SVIP" : "黑胶 VIP" }}
                            </template>
                        </span>
                    </span>
                    <Check
                        v-if="opt.value === player.actualQuality"
                        :size="16"
                        class="shrink-0 text-primary"
                    />
                </button>
            </div>
        </AppSheet>
    </div>
</template>

<style scoped>
.media-button {
    color: var(--media-fg-2);
}
.media-button:hover:not(:disabled),
.media-button[aria-pressed="true"] {
    background: var(--media-hover);
    color: var(--media-fg);
}
.media-button:focus-visible,
.play-btn:focus-visible {
    outline-color: var(--media-fg);
}
.quality-button {
    min-height: 24px;
    border-radius: 999px;
    background: var(--media-hover);
    font-size: 12px;
}
.play-btn {
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: var(--media-fg);
    color: var(--media-bg);
    box-shadow: var(--shadow-1);
}
.play-btn:hover:not(:disabled) {
    background: var(--media-fg-2);
    color: var(--media-bg);
}
</style>
