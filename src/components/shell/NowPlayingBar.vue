<script setup lang="ts">
import { computed } from "vue"
import { useRouter } from "vue-router"
import {
    Maximize2,
    Pause,
    Play,
    Repeat,
    Repeat1,
    Shuffle,
    SkipBack,
    SkipForward,
} from "@lucide/vue"
import AppCover from "@/components/kit/AppCover.vue"
import AppIconButton from "@/components/kit/AppIconButton.vue"
import { next, player, prev, toggle, toggleRepeat, toggleShuffle } from "@/lib/player"

const router = useRouter()

const song = computed(() => player.currentSong)
const cover = computed(() => (song.value ? `${song.value.al.picUrl}?param=120y120` : ""))
const artists = computed(() => song.value?.ar.map((a) => a.name).join(" / ") ?? "")
const progress = computed(() => {
    if (player.duration <= 0) return 0
    return Math.min(1, Math.max(0, player.currentTime / player.duration))
})
const progressPercent = computed(() => Math.round(progress.value * 100))

const shuffleLabel = computed(() =>
    player.shuffle ? "随机播放：开启，点击关闭" : "随机播放：关闭，点击开启",
)
const repeatLabel = computed(() => {
    if (player.repeatMode === "one") return "单曲循环"
    if (player.repeatMode === "all") return "列表循环"
    return "循环关闭"
})

function openPlayer() {
    void router.push("/player")
}
</script>

<template>
    <footer v-if="song" class="now-playing glass" aria-label="正在播放">
        <div class="now-playing-inner">
            <button
                type="button"
                class="now-track"
                :aria-label="`正在播放 ${song.name}，打开播放页`"
                @click="openPlayer"
            >
                <AppCover :src="cover" alt="" rounded="lg" class="now-cover" />
                <span class="now-meta">
                    <span class="now-title">{{ song.name }}</span>
                    <span class="now-artist">{{ artists }}</span>
                </span>
            </button>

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
                    <Pause v-if="player.playing" :size="18" fill="currentColor" />
                    <Play v-else :size="18" fill="currentColor" class="now-play-glyph" />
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

            <div class="now-end">
                <AppIconButton label="打开完整播放页" size="sm" class="now-ctl" @click="openPlayer">
                    <Maximize2 :size="15" />
                </AppIconButton>
            </div>
        </div>
        <div
            class="now-progress"
            role="progressbar"
            aria-label="播放进度"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-valuenow="progressPercent"
        >
            <span class="now-progress-fill" :style="{ transform: `scaleX(${progress})` }" />
        </div>
    </footer>
</template>

<style scoped>
.now-playing {
    --media-fg: var(--fg);
    --media-fg-2: var(--fg-2);
    --media-rail: color-mix(in oklab, var(--fg) 16%, transparent);
    position: absolute;
    bottom: 16px;
    left: 50%;
    z-index: 300;
    width: min(760px, calc(100vw - 32px));
    overflow: hidden;
    border: 1px solid color-mix(in oklab, var(--fg) 10%, transparent);
    border-radius: 999px;
    box-shadow: var(--shadow-3);
    transform: translateX(-50%);
}

.now-playing-inner {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    align-items: center;
    gap: 10px;
    min-height: 56px;
    padding: 6px 10px 7px 8px;
}

.now-track {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    padding: 3px 10px 3px 3px;
    border-radius: 999px;
    color: var(--fg);
    text-align: left;
    transition: background-color var(--dur-1) var(--ease-out);
}

.now-track:hover {
    background: color-mix(in oklab, var(--fg) 6%, transparent);
}

.now-cover {
    width: 42px;
    height: 42px;
    flex-shrink: 0;
    box-shadow: var(--shadow-1);
}

.now-meta {
    display: flex;
    flex: 1;
    flex-direction: column;
    justify-content: center;
    gap: 1px;
    min-width: 0;
}

.now-title,
.now-artist {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.now-title {
    font-size: 13px;
    font-weight: 600;
    line-height: 1.3;
    letter-spacing: -0.01em;
}

.now-artist {
    font-size: 11px;
    line-height: 1.3;
    color: var(--fg-2);
}

.now-controls {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 2px;
}

.now-ctl {
    width: 30px;
    height: 30px;
    border-radius: 999px;
    color: var(--fg-2);
}

.now-ctl:hover:not(:disabled) {
    background: color-mix(in oklab, var(--fg) 8%, transparent);
    color: var(--fg);
}

.now-ctl[aria-pressed="true"] {
    background: color-mix(in oklab, var(--accent) 12%, transparent);
    color: var(--accent);
}

.now-skip {
    width: 32px;
    height: 32px;
}

.now-play {
    width: 38px;
    height: 38px;
    margin: 0 3px;
    border-radius: 50%;
    background: var(--fg);
    color: var(--surface);
    box-shadow: var(--shadow-1);
}

.now-play:hover:not(:disabled) {
    background: var(--fg);
    color: var(--surface);
    opacity: 0.82;
}

.now-play-glyph {
    margin-left: 2px;
}

.now-end {
    display: flex;
    justify-content: flex-end;
    padding-right: 2px;
}

.now-progress {
    position: absolute;
    right: 22px;
    bottom: 0;
    left: 22px;
    height: 2px;
    overflow: hidden;
    border-radius: 2px;
    background: color-mix(in oklab, var(--fg) 12%, transparent);
    pointer-events: none;
}

.now-progress-fill {
    display: block;
    width: 100%;
    height: 100%;
    background: color-mix(in oklab, var(--fg) 62%, transparent);
    transform-origin: left center;
    transition: transform var(--dur-2) linear;
}

@media (max-width: 700px) {
    .now-playing {
        bottom: 12px;
        width: calc(100vw - 20px);
    }

    .now-playing-inner {
        gap: 2px;
        padding: 5px 7px 6px 5px;
    }

    .now-cover {
        width: 36px;
        height: 36px;
    }

    .now-ctl,
    .now-skip {
        width: 28px;
        height: 28px;
    }

    .now-play {
        width: 36px;
        height: 36px;
    }

    .now-artist {
        display: none;
    }
}

@media (max-width: 540px) {
    .now-meta,
    .now-end {
        display: none;
    }
}

@media (prefers-reduced-motion: reduce) {
    .now-track,
    .now-progress-fill {
        transition: none;
    }
}
</style>
