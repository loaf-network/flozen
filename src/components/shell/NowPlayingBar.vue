<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue"
import { useRouter } from "vue-router"
import {
    Heart,
    ListMusic,
    Maximize2,
    Pause,
    Play,
    Repeat,
    Repeat1,
    Shuffle,
    SkipBack,
    SkipForward,
    Volume1,
    Volume2,
    VolumeX,
} from "@lucide/vue"
import AppCover from "@/components/kit/AppCover.vue"
import AppEqualizer from "@/components/kit/AppEqualizer.vue"
import AppIconButton from "@/components/kit/AppIconButton.vue"
import FluidBackground from "@/components/player/FluidBackground.vue"
import PlayQueuePanel from "@/components/player/PlayQueuePanel.vue"
import PlayerSlider from "@/components/player/PlayerSlider.vue"
import { useVisualMotion } from "@/components/player/visualMotion"
import { isTrackLiked, toggleTrackLike } from "@/lib/libraryActions"
import { coverUrl, trackCover } from "@/lib/covers"
import { trackKey } from "@/lib/providers"
import {
    cyclePlayMode,
    formatTime,
    getPlayMode,
    next,
    PLAY_MODE_LABEL,
    player,
    prev,
    seek,
    setVolume,
    toggle,
} from "@/lib/player"
import { loadConfig, onConfigChange } from "@/lib/store"
import { toast } from "vue-sonner"

const router = useRouter()

const queueOpen = ref(false)
const preview = ref<number | null>(null)
const motion = useVisualMotion()
const dockFluidBg = ref(false)
const dockFluidVisible = computed(() => dockFluidBg.value && motion.value)
let stopDockFluidConfig: (() => void) | undefined

/** 命令面板的「打开播放队列」通过全局事件唤出队列面板 */
function onOpenQueue() {
    queueOpen.value = true
}
onMounted(() => {
    window.addEventListener("flozen:open-queue", onOpenQueue)
    void loadConfig()
        .then((cfg) => (dockFluidBg.value = cfg.dockFluidBg))
        .catch(() => (dockFluidBg.value = true))
    stopDockFluidConfig = onConfigChange("dockFluidBg", (value) => {
        dockFluidBg.value = value
    })
})
onBeforeUnmount(() => {
    window.removeEventListener("flozen:open-queue", onOpenQueue)
    stopDockFluidConfig?.()
})

const song = computed(() => player.currentSong)
const cover = computed(() => trackCover(song.value, 120))
const artists = computed(() => song.value?.ar.map((a) => a.name).join(" / ") ?? "")
const duration = computed(() => player.duration)
const displayTime = computed(() =>
    preview.value === null ? player.currentTime : preview.value * duration.value,
)
const progress = computed(() =>
    duration.value > 0 ? Math.min(1, Math.max(0, displayTime.value / duration.value)) : 0,
)
const progressText = computed(
    () => `${formatTime(displayTime.value)} / ${formatTime(duration.value)}`,
)

// ── 播放坞底色：从封面提取柔和色相，只做极淡染色 ──
function toHsl(r: number, g: number, b: number): [number, number, number] {
    const rr = r / 255
    const gg = g / 255
    const bb = b / 255
    const max = Math.max(rr, gg, bb)
    const min = Math.min(rr, gg, bb)
    const l = (max + min) / 2
    if (max === min) return [0, 0, l]
    const d = max - min
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    let h: number
    if (max === rr) h = (gg - bb) / d + (gg < bb ? 6 : 0)
    else if (max === gg) h = (bb - rr) / d + 2
    else h = (rr - gg) / d + 4
    return [h / 6, s, l]
}

const dockTint = ref("")

watch(
    () => song.value?.al.picUrl,
    (url, _, onCleanup) => {
        dockTint.value = ""
        if (!url) return
        const img = new Image()
        img.crossOrigin = "anonymous"
        img.onload = () => {
            const canvas = document.createElement("canvas")
            canvas.width = 12
            canvas.height = 12
            const ctx = canvas.getContext("2d")
            if (!ctx) return
            ctx.drawImage(img, 0, 0, 12, 12)
            let data: Uint8ClampedArray
            try {
                data = ctx.getImageData(0, 0, 12, 12).data
            } catch {
                return
            }
            let x = 0
            let y = 0
            let weight = 0
            let sat = 0
            let count = 0
            for (let i = 0; i < data.length; i += 4) {
                if (data[i + 3] < 128) continue
                const [h, s] = toHsl(data[i], data[i + 1], data[i + 2])
                const w = s * s
                if (w > 0) {
                    const angle = h * Math.PI * 2
                    x += Math.cos(angle) * w
                    y += Math.sin(angle) * w
                    weight += w
                }
                sat += s
                count++
            }
            if (!weight || !count) return
            const hue = (((Math.atan2(y, x) / (Math.PI * 2)) % 1) + 1) % 1
            const saturation = Math.min(0.68, Math.max(0.05, (sat / count) * 1.9))
            dockTint.value = `hsl(${Math.round(hue * 360)} ${Math.round(saturation * 100)}% 55%)`
        }
        img.src = coverUrl(url, 24, song.value?.providerId)
        onCleanup(() => {
            img.onload = null
        })
    },
    { immediate: true },
)

const playMode = computed(() => getPlayMode())
const playModeLabel = computed(() => PLAY_MODE_LABEL[playMode.value])

// ── 喜欢状态：切歌后丢弃过期结果 ──
const liked = ref(false)
const likePending = ref(false)

watch(
    () => (player.currentSong ? trackKey(player.currentSong) : ""),
    async (key) => {
        const songNow = player.currentSong
        if (!key || !songNow) {
            liked.value = false
            return
        }
        const current = key
        try {
            const likedNow = await isTrackLiked(songNow)
            if (player.currentSong && trackKey(player.currentSong) === current)
                liked.value = likedNow
        } catch {
            // 未登录或接口失败时保持默认未喜欢，不打扰用户
        }
    },
    { immediate: true },
)

async function onLike() {
    const current = player.currentSong
    if (!current || likePending.value) return
    const currentKey = trackKey(current)
    likePending.value = true
    try {
        const nowLiked = await toggleTrackLike(current)
        if (player.currentSong && trackKey(player.currentSong) === currentKey)
            liked.value = nowLiked
        toast.success(nowLiked ? "已喜欢这首歌。" : "已取消喜欢。")
    } catch {
        toast.error("操作失败，请稍后重试。")
    } finally {
        likePending.value = false
    }
}

watch(
    () => (player.currentSong ? trackKey(player.currentSong) : ""),
    () => {
        preview.value = null
    },
)

function commitProgress(value: number) {
    if (duration.value > 0) seek(value * duration.value)
    preview.value = null
}

function openPlayer() {
    void router.push("/player")
}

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
</script>

<template>
    <footer
        v-if="song"
        class="now-playing"
        :style="{ '--dock-tint': dockTint || undefined }"
        aria-label="正在播放"
    >
        <div v-if="dockFluidVisible" class="dock-fluid-clip" aria-hidden="true">
            <FluidBackground variant="dock" />
        </div>
        <div class="now-playing-inner">
            <button
                type="button"
                class="now-track"
                :aria-label="`正在播放 ${song.name}，打开播放页`"
                @click="openPlayer"
            >
                <AppCover :src="cover" alt="" rounded="md" class="now-cover" />
                <span class="now-meta">
                    <span class="now-title-row">
                        <AppEqualizer :playing="player.playing" :bars="3" class="now-eq" />
                        <span class="now-title">{{ song.name }}</span>
                    </span>
                    <span class="now-artist">{{ artists }}</span>
                </span>
            </button>

            <div class="now-center">
                <div class="now-controls" role="group" aria-label="播放控制">
                    <AppIconButton
                        :label="liked ? '取消喜欢' : '喜欢'"
                        :active="liked"
                        :disabled="likePending"
                        size="sm"
                        class="now-ctl now-like"
                        @click="onLike"
                    >
                        <Heart :size="16" :fill="liked ? 'currentColor' : 'none'" />
                    </AppIconButton>
                    <AppIconButton label="上一首" size="sm" class="now-ctl now-skip" @click="prev">
                        <SkipBack :size="18" fill="currentColor" />
                    </AppIconButton>
                    <AppIconButton
                        :label="player.playing ? '暂停' : '播放'"
                        size="md"
                        class="now-play"
                        @click="toggle"
                    >
                        <Pause v-if="player.playing" :size="16" fill="currentColor" />
                        <Play v-else :size="16" fill="currentColor" class="now-play-glyph" />
                    </AppIconButton>
                    <AppIconButton label="下一首" size="sm" class="now-ctl now-skip" @click="next">
                        <SkipForward :size="18" fill="currentColor" />
                    </AppIconButton>
                    <AppIconButton
                        :label="`播放模式：${playModeLabel}（点击切换）`"
                        :active="playMode !== 'sequence'"
                        size="sm"
                        class="now-ctl"
                        @click="cyclePlayMode"
                    >
                        <Shuffle v-if="playMode === 'shuffle'" :size="15" />
                        <Repeat1 v-else-if="playMode === 'one'" :size="15" />
                        <Repeat v-else :size="15" />
                    </AppIconButton>
                </div>

                <div class="now-timeline">
                    <span class="now-time">{{ formatTime(displayTime) }}</span>
                    <PlayerSlider
                        :key="trackKey(song)"
                        :model-value="progress"
                        class="now-slider"
                        label="播放进度"
                        :value-text="progressText"
                        :step="duration > 0 ? 5 / duration : 0"
                        :disabled="duration <= 0"
                        @update:model-value="preview = $event"
                        @commit="commitProgress"
                        @cancel="preview = null"
                    />
                    <span class="now-time">{{ formatTime(duration) }}</span>
                </div>
            </div>

            <div class="now-end">
                <div class="now-volume" @wheel.prevent="onVolumeWheel">
                    <AppIconButton
                        :label="player.volume > 0 ? '静音' : '取消静音'"
                        size="sm"
                        class="now-ctl"
                        @click="toggleMute"
                    >
                        <VolumeX v-if="player.volume === 0" :size="16" />
                        <Volume1 v-else-if="player.volume < 0.5" :size="16" />
                        <Volume2 v-else :size="16" />
                    </AppIconButton>
                    <div class="now-volume-pop" role="group" aria-label="音量">
                        <PlayerSlider
                            :model-value="player.volume"
                            class="now-volume-slider"
                            label="音量"
                            :value-text="`${Math.round(player.volume * 100)}%`"
                            :step="0.05"
                            @update:model-value="setVolume"
                        />
                    </div>
                </div>
                <AppIconButton
                    label="播放队列"
                    :active="queueOpen"
                    aria-haspopup="dialog"
                    :aria-expanded="queueOpen"
                    size="sm"
                    class="now-ctl now-queue"
                    @click="queueOpen = !queueOpen"
                >
                    <ListMusic :size="16" />
                </AppIconButton>
                <AppIconButton
                    label="打开完整播放页"
                    size="sm"
                    class="now-ctl now-expand"
                    @click="openPlayer"
                >
                    <Maximize2 :size="15" />
                </AppIconButton>
            </div>
        </div>
    </footer>
    <PlayQueuePanel v-model:open="queueOpen" />
</template>

<style scoped>
.now-playing {
    --dock-fg: var(--fg);
    --dock-fg-2: var(--fg-2);
    --dock-hover: var(--sep-strong);
    --dock-rail: var(--sep-strong);
    --dock-bg: color-mix(in oklab, var(--dock-tint, oklch(0.62 0.04 60)) 10%, oklch(1 0 0 / 0.88));
    --dock-edge: oklch(0.2 0.01 60 / 0.08);
    --dock-sheen: oklch(1 0 0 / 0.36);
    --dock-fluid-opacity: 0.42;
    --dock-shadow:
        0 18px 40px -22px oklch(0.25 0.03 60 / 0.24), 0 6px 16px -8px oklch(0.25 0.03 60 / 0.14),
        0 1px 2px oklch(0.25 0.03 60 / 0.08);
    position: absolute;
    right: 0;
    bottom: 14px;
    left: 0;
    z-index: 20;
    width: min(calc(100% - 32px), 720px);
    height: 72px;
    margin-inline: auto;
    border-radius: 20px;
    background: linear-gradient(180deg, var(--dock-sheen), transparent 46%), var(--dock-bg);
    -webkit-backdrop-filter: blur(24px) saturate(1.25);
    backdrop-filter: blur(24px) saturate(1.25);
    box-shadow: var(--dock-shadow);
    color: var(--dock-fg);
    animation: now-playing-in var(--dur-4) var(--ease-spring) both;
}

/* 深色主题下使用更深的染色与白色前景 */
.dark .now-playing {
    --dock-fg: var(--media-fg);
    --dock-fg-2: var(--media-fg-2);
    --dock-hover: var(--media-hover);
    --dock-rail: var(--media-rail);
    --dock-bg: color-mix(
        in oklab,
        var(--dock-tint, oklch(0.55 0.04 60)) 24%,
        oklch(0.13 0.004 60 / 0.9)
    );
    --dock-edge: oklch(1 0 0 / 0.1);
    --dock-sheen: oklch(1 0 0 / 0.1);
    --dock-fluid-opacity: 0.55;
    --dock-shadow:
        0 24px 48px -20px oklch(0 0 0 / 0.55), 0 8px 18px -8px oklch(0 0 0 / 0.35),
        0 1px 2px oklch(0 0 0 / 0.2);
}

/* 1px 内描边与顶部细高光，让浮层有干净的轮廓 */
.now-playing::after {
    position: absolute;
    inset: 0;
    z-index: 1;
    border-radius: inherit;
    box-shadow:
        inset 0 0 0 1px var(--dock-edge),
        inset 0 1px 0 var(--dock-sheen);
    content: "";
    pointer-events: none;
}

.dock-fluid-clip {
    position: absolute;
    inset: 0;
    z-index: 0;
    overflow: hidden;
    border-radius: inherit;
    pointer-events: none;
}

@keyframes now-playing-in {
    from {
        transform: translateY(18px);
    }
    to {
        transform: translateY(0);
    }
}

.now-playing-inner {
    position: relative;
    z-index: 2;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(280px, 340px) minmax(0, 1fr);
    align-items: center;
    column-gap: 16px;
    height: 100%;
    padding: 6px 14px 6px 10px;
}

.now-track {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    max-width: 100%;
    justify-self: start;
    padding: 4px 10px 4px 4px;
    border-radius: 12px;
    color: var(--dock-fg);
    text-align: left;
    transition: background-color var(--dur-1) var(--ease-out);
}

.now-track:hover {
    background: var(--dock-hover);
}

.now-cover {
    width: 44px;
    height: 44px;
    flex-shrink: 0;
    box-shadow: 0 2px 8px -2px oklch(0 0 0 / 0.35);
}

.now-meta {
    display: flex;
    flex: 1;
    flex-direction: column;
    justify-content: center;
    gap: 1px;
    min-width: 0;
}

.now-title-row {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
}

.now-eq {
    flex-shrink: 0;
    height: 12px;
    color: var(--dock-fg);
}

/* 无音频电平时也保持像「均衡器」而不是三个点 */
.now-eq :deep(.eq-bar) {
    transform: scaleY(0.5);
}
.now-eq :deep(.eq-bar:nth-child(2)) {
    transform: scaleY(0.85);
}
.now-eq :deep(.eq-bar:nth-child(3)) {
    transform: scaleY(0.65);
}

.now-title,
.now-artist {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.now-title {
    color: var(--dock-fg);
    font-size: 14px;
    font-weight: 600;
    line-height: 1.3;
    letter-spacing: -0.01em;
}

.now-artist {
    color: var(--dock-fg-2);
    font-size: 12px;
    line-height: 1.35;
}

.now-center {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 0;
    min-width: 0;
}

.now-controls {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    height: 36px;
}

.now-ctl {
    width: 28px;
    height: 28px;
    border-radius: var(--radius-sm);
    color: var(--dock-fg-2);
}

.now-ctl:hover:not(:disabled) {
    background: var(--dock-hover);
    color: var(--dock-fg);
}

.now-ctl[aria-pressed="true"] {
    background: var(--dock-hover);
    color: var(--dock-fg);
}

.now-skip {
    width: 28px;
    height: 28px;
    color: var(--dock-fg);
}

.now-play {
    width: 36px;
    height: 36px;
    margin: 0 4px;
    border-radius: 50%;
    background: var(--dock-fg);
    color: var(--bg);
    box-shadow: var(--shadow-1);
    transition:
        transform var(--dur-1) var(--ease-out),
        opacity var(--dur-1) var(--ease-out);
}

.now-play:hover:not(:disabled) {
    background: var(--dock-fg-2);
    color: var(--bg);
}

.now-play:active:not(:disabled) {
    transform: scale(0.94);
}

.now-play-glyph {
    margin-left: 2px;
}

.now-timeline {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
}

.now-time {
    flex-shrink: 0;
    min-width: 2.4ch;
    color: var(--dock-fg-2);
    font-size: 12px;
    line-height: 1;
    font-variant-numeric: tabular-nums;
}

.now-time:last-child {
    text-align: right;
}

.now-slider,
.now-volume-slider {
    flex: 1;
    min-width: 0;
    --media-fg: var(--dock-fg);
    --media-rail: var(--dock-rail);
}

.now-slider :deep(.ps-rail) {
    height: 4px;
    transition: height var(--dur-1) var(--ease-out);
}

.now-slider:hover :deep(.ps-rail) {
    height: 6px;
}

.now-end {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 2px;
    min-width: 0;
}

.now-volume {
    position: relative;
    display: flex;
    align-items: center;
}

.now-volume-pop {
    position: absolute;
    right: -4px;
    bottom: calc(100% + 12px);
    width: 128px;
    padding: 8px 12px;
    border: 1px solid var(--sep-strong);
    border-radius: 12px;
    background: var(--surface);
    box-shadow: var(--shadow-2);
    opacity: 0;
    pointer-events: none;
    transform: translateY(4px);
    transition:
        opacity var(--dur-2) var(--ease-out),
        transform var(--dur-2) var(--ease-out);
}

.now-volume:hover .now-volume-pop,
.now-volume:focus-within .now-volume-pop {
    opacity: 1;
    pointer-events: auto;
    transform: translateY(0);
}

/* 容器查询以 .app-main-shell 宽度为准；播放坞宽 = min(100% - 32px, 720px) */
@container player-bar (max-width: 780px) {
    .now-playing-inner {
        grid-template-columns: minmax(0, 1fr) minmax(240px, 300px) minmax(0, 1fr);
        column-gap: 12px;
        padding: 6px 12px 6px 10px;
    }
}

@container player-bar (max-width: 700px) {
    .now-playing-inner {
        grid-template-columns: minmax(0, 1fr) minmax(200px, 280px) minmax(0, 1fr);
        column-gap: 10px;
        padding: 6px 10px 6px 8px;
    }

    .now-artist {
        display: none;
    }
}

@container player-bar (max-width: 600px) {
    .now-playing-inner {
        grid-template-columns: minmax(0, 1fr) minmax(200px, 260px) auto;
    }

    .now-volume,
    .now-time {
        display: none;
    }
}

@container player-bar (max-width: 460px) {
    .now-track,
    .now-queue,
    .now-expand {
        display: none;
    }

    .now-playing-inner {
        grid-template-columns: minmax(0, 1fr) minmax(180px, 240px) auto;
    }
}

@media (prefers-reduced-transparency: reduce) {
    .now-playing,
    .dark .now-playing {
        --dock-bg: var(--surface);
        -webkit-backdrop-filter: none;
        backdrop-filter: none;
    }
}

html[data-glass="off"] .now-playing,
html[data-glass="off"] .dark .now-playing {
    --dock-bg: var(--surface);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
}

@media (prefers-reduced-motion: reduce) {
    .now-playing {
        animation: none;
    }

    .now-volume-pop {
        transition: none;
    }
}
</style>
