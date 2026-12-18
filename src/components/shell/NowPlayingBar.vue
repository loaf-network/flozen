<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { useRouter } from "vue-router"
import {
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
import AppIconButton from "@/components/kit/AppIconButton.vue"
import PlayQueuePanel from "@/components/player/PlayQueuePanel.vue"
import PlayerSlider from "@/components/player/PlayerSlider.vue"
import {
    formatTime,
    next,
    player,
    prev,
    seek,
    setVolume,
    toggle,
    toggleRepeat,
    toggleShuffle,
} from "@/lib/player"

const router = useRouter()

const queueOpen = ref(false)
const preview = ref<number | null>(null)

const song = computed(() => player.currentSong)
const cover = computed(() => (song.value ? `${song.value.al.picUrl}?param=120y120` : ""))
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

const shuffleLabel = computed(() =>
    player.shuffle ? "随机播放：开启，点击关闭" : "随机播放：关闭，点击开启",
)
const repeatLabel = computed(() => {
    if (player.repeatMode === "one") return "单曲循环"
    if (player.repeatMode === "all") return "列表循环"
    return "循环关闭"
})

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
    <footer v-if="song" class="now-playing" aria-label="正在播放">
        <div class="now-playing-inner">
            <button
                type="button"
                class="now-track"
                :aria-label="`正在播放 ${song.name}，打开播放页`"
                @click="openPlayer"
            >
                <AppCover :src="cover" alt="" rounded="md" class="now-cover" />
                <span class="now-meta">
                    <span class="now-title">{{ song.name }}</span>
                    <span class="now-artist">{{ artists }}</span>
                </span>
            </button>

            <div class="now-center">
                <div class="now-controls" role="group" aria-label="播放控制">
                    <AppIconButton
                        :label="shuffleLabel"
                        :active="player.shuffle"
                        size="sm"
                        class="now-ctl"
                        @click="toggleShuffle"
                    >
                        <Shuffle :size="15" />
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
                        :label="`循环播放：${repeatLabel}（点击切换）`"
                        :active="player.repeatMode !== 'none'"
                        size="sm"
                        class="now-ctl"
                        @click="toggleRepeat"
                    >
                        <Repeat1 v-if="player.repeatMode === 'one'" :size="15" />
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
                <AppIconButton label="打开完整播放页" size="sm" class="now-ctl" @click="openPlayer">
                    <Maximize2 :size="15" />
                </AppIconButton>
            </div>
        </div>
    </footer>
    <PlayQueuePanel v-model:open="queueOpen" />
</template>

<style scoped>
.now-playing {
    --media-fg: var(--fg);
    --media-fg-2: var(--fg-2);
    --media-rail: color-mix(in oklab, var(--fg) 14%, transparent);
    position: relative;
    z-index: 20;
    flex: 0 0 auto;
    color: var(--fg);
    background: var(--bg);
    border-top: 1px solid var(--sep);
    animation: now-playing-in var(--dur-3) var(--ease-out) both;
}

@keyframes now-playing-in {
    from {
        opacity: 0;
        transform: translateY(4px);
    }
    to {
        opacity: 1;
        transform: translateY(0);
    }
}

.now-playing-inner {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(300px, 420px) minmax(0, 1fr);
    align-items: center;
    column-gap: 20px;
    min-height: 72px;
    padding: 6px 20px 6px 16px;
}

.now-track {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    max-width: 100%;
    justify-self: start;
    margin-left: -4px;
    padding: 4px 8px 4px 4px;
    border-radius: var(--radius-md);
    color: var(--fg);
    text-align: left;
    transition: background-color var(--dur-1) var(--ease-out);
}

.now-track:hover {
    background: var(--surface-hover);
}

.now-cover {
    width: 44px;
    height: 44px;
    flex-shrink: 0;
}

.now-meta {
    display: flex;
    flex: 1;
    flex-direction: column;
    justify-content: center;
    gap: 2px;
    min-width: 0;
}

.now-title,
.now-artist {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.now-title {
    color: var(--accent);
    font-size: 15px;
    font-weight: 600;
    line-height: 1.25;
    letter-spacing: -0.01em;
}

.now-artist {
    color: var(--fg-2);
    font-size: 13px;
    line-height: 1.3;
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
    gap: 2px;
    height: 36px;
}

.now-ctl {
    width: 28px;
    height: 28px;
    border-radius: var(--radius-sm);
    color: var(--fg-2);
}

.now-ctl:hover:not(:disabled) {
    background: var(--surface-hover);
    color: var(--fg);
}

.now-ctl[aria-pressed="true"] {
    background: var(--accent-soft);
    color: var(--accent);
}

.now-skip {
    width: 28px;
    height: 28px;
}

.now-play {
    width: 36px;
    height: 36px;
    margin: 0 4px;
    border-radius: 50%;
    background: var(--accent);
    color: var(--accent-fg);
}

.now-play:hover:not(:disabled) {
    background: var(--accent);
    color: var(--accent-fg);
    opacity: 0.82;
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
    color: var(--fg-2);
    font-size: 12px;
    line-height: 1;
    font-variant-numeric: tabular-nums;
}

.now-time:last-child {
    text-align: right;
}

.now-slider {
    --media-fg: var(--accent);
    --media-rail: color-mix(in oklab, var(--fg) 14%, transparent);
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
    width: 120px;
    padding: 6px 10px;
    border: 1px solid var(--sep);
    border-radius: var(--radius-md);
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

@container player-bar (max-width: 760px) {
    .now-playing-inner {
        grid-template-columns: minmax(0, 1fr) minmax(260px, 340px) minmax(0, 1fr);
        column-gap: 12px;
        padding: 6px 16px 6px 12px;
    }

    .now-artist {
        display: none;
    }
}

@container player-bar (max-width: 560px) {
    .now-volume,
    .now-queue {
        display: none;
    }

    .now-playing-inner {
        grid-template-columns: minmax(0, 1fr) minmax(220px, 300px) auto;
    }
}

@container player-bar (max-width: 480px) {
    .now-time {
        display: none;
    }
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
