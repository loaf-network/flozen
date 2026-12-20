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
import PlayQueuePanel from "@/components/player/PlayQueuePanel.vue"
import PlayerSlider from "@/components/player/PlayerSlider.vue"
import { isSongLiked, toggleLike } from "@/lib/ncmActions"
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
import { toast } from "vue-sonner"

const router = useRouter()

const queueOpen = ref(false)
const preview = ref<number | null>(null)

/** 命令面板的「打开播放队列」通过全局事件唤出队列面板 */
function onOpenQueue() {
    queueOpen.value = true
}
onMounted(() => window.addEventListener("flozen:open-queue", onOpenQueue))
onBeforeUnmount(() => window.removeEventListener("flozen:open-queue", onOpenQueue))

const song = computed(() => player.currentSong)
const cover = computed(() => (song.value ? `${song.value.al.picUrl}?param=120y120` : ""))
const ambientCover = computed(() => (song.value ? `${song.value.al.picUrl}?param=400y400` : ""))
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

const playMode = computed(() => getPlayMode())
const playModeLabel = computed(() => PLAY_MODE_LABEL[playMode.value])

// ── 喜欢状态：切歌后丢弃过期结果 ──
const liked = ref(false)
const likePending = ref(false)

watch(
    () => player.currentSong?.id,
    async (id) => {
        if (!id) {
            liked.value = false
            return
        }
        const current = id
        try {
            const likedNow = await isSongLiked(id)
            if (player.currentSong?.id === current) liked.value = likedNow
        } catch {
            // 未登录或接口失败时保持默认未喜欢，不打扰用户
        }
    },
    { immediate: true },
)

async function onLike() {
    const current = player.currentSong
    if (!current || likePending.value) return
    const id = current.id
    likePending.value = true
    try {
        const nowLiked = await toggleLike(current)
        if (player.currentSong?.id === id) liked.value = nowLiked
        toast.success(nowLiked ? "已喜欢这首歌。" : "已取消喜欢。")
    } catch {
        toast.error("操作失败，请确认已登录网易云账号。")
    } finally {
        likePending.value = false
    }
}

// ── 封面明暗：决定播放坞用浅色还是深色玻璃 ──
const darkCover = ref(false)
const coverTint = ref("")
let toneSource = ""

function sampleCoverTone(url: string) {
    const img = new Image()
    img.crossOrigin = "anonymous"
    img.onload = () => {
        if (toneSource !== url) return
        try {
            const canvas = document.createElement("canvas")
            canvas.width = 8
            canvas.height = 8
            const ctx = canvas.getContext("2d")
            if (!ctx) return
            ctx.drawImage(img, 0, 0, 8, 8)
            const data = ctx.getImageData(0, 0, 8, 8).data
            let r = 0
            let g = 0
            let b = 0
            for (let i = 0; i < data.length; i += 4) {
                r += data[i]
                g += data[i + 1]
                b += data[i + 2]
            }
            const count = data.length / 4
            const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / (count * 255)
            darkCover.value = lum < 0.42
            coverTint.value = `rgb(${Math.round(r / count)} ${Math.round(g / count)} ${Math.round(b / count)})`
        } catch {
            darkCover.value = false
            coverTint.value = ""
        }
    }
    img.onerror = () => {
        if (toneSource === url) {
            darkCover.value = false
            coverTint.value = ""
        }
    }
    toneSource = url
    img.src = `${url}?param=20y20`
}

watch(
    () => song.value?.al.picUrl,
    (url) => {
        if (!url) {
            toneSource = ""
            darkCover.value = false
            coverTint.value = ""
            return
        }
        sampleCoverTone(url)
    },
    { immediate: true },
)

watch(
    () => player.currentSong?.id,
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
        :class="{ 'now-playing--dark': darkCover }"
        :style="coverTint ? { '--dock-tint': coverTint } : undefined"
        aria-label="正在播放"
    >
        <div v-if="ambientCover" class="now-ambient" aria-hidden="true">
            <img class="now-ambient-img" :src="ambientCover" alt="" draggable="false" />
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
                        :key="song.id"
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
    --dock-bg: oklch(0.985 0.002 60 / 0.44);
    --dock-edge: oklch(0.2 0.01 60 / 0.12);
    --dock-highlight: oklch(1 0 0 / 0.9);
    --dock-hover: color-mix(in oklab, var(--fg) 9%, transparent);
    --dock-shadow:
        0 24px 48px -20px oklch(0.2 0.02 60 / 0.4), 0 8px 18px -8px oklch(0.2 0.02 60 / 0.2),
        0 1px 2px oklch(0.2 0.02 60 / 0.08);
    --dock-fg: var(--fg);
    --dock-fg-2: var(--fg-2);
    --media-fg: var(--dock-fg);
    --media-fg-2: var(--dock-fg-2);
    --media-rail: color-mix(in oklab, var(--dock-fg) 15%, transparent);
    position: absolute;
    right: 0;
    bottom: 14px;
    left: 0;
    z-index: 20;
    width: min(calc(100% - 32px), 720px);
    height: 72px;
    margin-inline: auto;
    border-radius: 20px;
    background: var(--dock-bg);
    -webkit-backdrop-filter: blur(28px) saturate(2);
    backdrop-filter: blur(28px) saturate(2);
    box-shadow: var(--dock-shadow);
    color: var(--dock-fg);
    animation: now-playing-in var(--dur-4) var(--ease-spring) both;
}

.dark .now-playing {
    --dock-bg: oklch(0.21 0.006 60 / 0.42);
    --dock-edge: oklch(1 0 0 / 0.16);
    --dock-highlight: oklch(1 0 0 / 0.26);
    --dock-hover: color-mix(in oklab, var(--fg) 11%, transparent);
    --dock-shadow:
        0 28px 56px -20px oklch(0 0 0 / 0.72), 0 10px 22px -10px oklch(0 0 0 / 0.5),
        0 1px 2px oklch(0 0 0 / 0.4);
}

/* 深色封面：切换为深色玻璃 + 浅色文字，避免白色玻璃叠成灰紫色 */
.now-playing--dark {
    --dock-bg: oklch(0.17 0.008 60 / 0.44);
    --dock-edge: oklch(1 0 0 / 0.18);
    --dock-highlight: oklch(1 0 0 / 0.32);
    --dock-hover: oklch(1 0 0 / 0.12);
    --dock-shadow:
        0 28px 56px -20px oklch(0 0 0 / 0.6), 0 10px 22px -10px oklch(0 0 0 / 0.42),
        0 1px 2px oklch(0 0 0 / 0.32);
    --dock-fg: oklch(0.985 0.002 60);
    --dock-fg-2: oklch(0.84 0.006 60);
    --media-rail: oklch(1 0 0 / 0.24);
}

/* 内高光 + 1px 描边，让玻璃有质感（不再叠加强调色光晕） */
.now-playing::before {
    position: absolute;
    inset: 0;
    z-index: 1;
    border-radius: inherit;
    background:
        radial-gradient(
            120% 150% at 10% -30%,
            color-mix(in oklab, var(--dock-tint, transparent) 26%, transparent),
            transparent 62%
        ),
        linear-gradient(112deg, oklch(1 0 0 / 0.2) 0%, oklch(1 0 0 / 0.03) 30%, transparent 48%),
        linear-gradient(180deg, oklch(1 0 0 / 0.16) 0%, transparent 44%);
    box-shadow:
        inset 0 1px 0 var(--dock-highlight),
        inset 0 0 0 1px var(--dock-edge),
        inset 0 -16px 28px -24px oklch(0 0 0 / 0.35);
    content: "";
    pointer-events: none;
}

/* 细颗粒磨砂质感 */
.now-playing::after {
    position: absolute;
    inset: 0;
    z-index: 1;
    border-radius: inherit;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
    background-size: 160px 160px;
    mix-blend-mode: overlay;
    opacity: 0.14;
    content: "";
    pointer-events: none;
}

.now-playing--dark::after {
    opacity: 0.1;
}

/* 当前歌曲封面作为低透明度环境底色，模糊后只留氛围色 */
.now-ambient {
    position: absolute;
    inset: 0;
    z-index: 0;
    overflow: hidden;
    border-radius: inherit;
    pointer-events: none;
}

.now-ambient-img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    filter: blur(28px) saturate(1.75);
    opacity: 0.42;
    transform: scale(1.24);
}

.dark .now-ambient-img,
.now-playing--dark .now-ambient-img {
    opacity: 0.55;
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
    color: var(--accent);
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
    background: var(--accent-soft);
    color: var(--accent);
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
    background: var(--accent);
    color: var(--accent-fg);
    box-shadow: 0 4px 12px -4px color-mix(in oklab, var(--accent) 65%, transparent);
    transition:
        transform var(--dur-1) var(--ease-out),
        opacity var(--dur-1) var(--ease-out);
}

.now-play:hover:not(:disabled) {
    background: var(--accent);
    color: var(--accent-fg);
    opacity: 0.88;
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

.now-slider {
    --media-fg: var(--accent);
    --media-rail: color-mix(in oklab, var(--dock-fg) 15%, transparent);
    flex: 1;
    min-width: 0;
}

.now-slider :deep(.ps-rail) {
    height: 4px;
    transition: height var(--dur-1) var(--ease-out);
}

.now-slider:hover :deep(.ps-rail) {
    height: 6px;
}

.now-slider :deep(.ps-thumb) {
    width: 10px;
    height: 10px;
    background: var(--accent);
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

/* 无透明/关闭玻璃时回退为实色浮层 */
@media (prefers-reduced-transparency: reduce) {
    .now-playing {
        --dock-fg: var(--fg);
        --dock-fg-2: var(--fg-2);
        --dock-hover: color-mix(in oklab, var(--fg) 9%, transparent);
        --media-rail: color-mix(in oklab, var(--fg) 15%, transparent);
        background: var(--surface);
        -webkit-backdrop-filter: none;
        backdrop-filter: none;
    }

    .now-playing::before {
        display: none;
    }

    .now-playing::after {
        display: none;
    }

    .now-ambient {
        display: none;
    }
}

html[data-glass="off"] .now-playing {
    --dock-fg: var(--fg);
    --dock-fg-2: var(--fg-2);
    --dock-hover: color-mix(in oklab, var(--fg) 9%, transparent);
    --media-rail: color-mix(in oklab, var(--fg) 15%, transparent);
    background: var(--surface);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
}

html[data-glass="off"] .now-playing::before {
    display: none;
}

html[data-glass="off"] .now-playing::after {
    display: none;
}

html[data-glass="off"] .now-ambient {
    display: none;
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
