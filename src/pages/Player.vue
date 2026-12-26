<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue"
import { Eye, EyeOff, Music } from "@lucide/vue"
import { toast } from "vue-sonner"
import { player, seek, seekRelative, toggle } from "@/lib/player"
import { coverUrl, trackCover } from "@/lib/covers"
import { loadConfig } from "@/lib/store"
import { loadLyricPrefs, lyricPrefs, setLyricPrefs } from "@/lib/lyricPrefs"
import AppIconButton from "@/components/kit/AppIconButton.vue"
import AppTooltip from "@/components/kit/AppTooltip.vue"
import PlayerControls from "@/components/player/PlayerControls.vue"
import { useVisualMotion } from "@/components/player/visualMotion"

const motion = useVisualMotion()
const fluidBg = ref(false)
const fluidVisible = computed(() => fluidBg.value && motion.value)
const lyricsEl = ref<HTMLDivElement>()
const userScrolling = ref(false)
const blobColors = ref([
    "rgba(30,20,20,0.55)",
    "rgba(20,20,30,0.45)",
    "rgba(25,18,28,0.5)",
    "rgba(18,26,24,0.4)",
])
let returnTimer: ReturnType<typeof setTimeout> | null = null

const allLines = computed(() => player.lyrics)
const currentIdx = computed(() => player.currentLyricIndex)
const hasTranslations = computed(
    () => lyricPrefs.showTranslation && player.lyrics.some((line) => line.translation),
)
const hasWordLyrics = computed(() => player.lyrics.some((line) => line.words?.length))
const lyricStyle = computed(() => ({
    "--lyric-scale": String(lyricPrefs.fontScale),
    "--lyric-weight": String(lyricPrefs.weight),
    "--lyric-active-weight": String(Math.min(800, lyricPrefs.weight + 100)),
}))
const wordClock = ref(0)
let wordTimer: ReturnType<typeof setInterval> | null = null

function updateWordClock() {
    const time = player.audio.currentTime
    wordClock.value = (Number.isFinite(time) ? time : player.currentTime) + player.lyricOffset
}

function syncWordTimer() {
    const shouldRun = player.playing && hasWordLyrics.value
    if (shouldRun && wordTimer === null) {
        updateWordClock()
        wordTimer = setInterval(updateWordClock, 80)
    } else if (!shouldRun && wordTimer !== null) {
        clearInterval(wordTimer)
        wordTimer = null
        updateWordClock()
    }
}

function isWordSung(time: number): boolean {
    return wordClock.value >= time
}

function autoScroll(smooth = true) {
    if (userScrolling.value || document.hidden) return
    const container = lyricsEl.value
    if (!container || container.querySelector(":focus-visible")) return
    const line = container.querySelector<HTMLElement>(".l--active")
    if (!line) return
    // 只移动歌词滚动区，避免连带滚动页面和标题栏。
    const top = line.offsetTop - (container.clientHeight - line.offsetHeight) / 2
    container.scrollTo({ top, behavior: smooth && motion.value ? "smooth" : "instant" })
}

function onKeydown(e: KeyboardEvent) {
    if (e.defaultPrevented || e.isComposing || e.altKey || e.metaKey || e.ctrlKey) return
    if (
        e.target instanceof Element &&
        e.target.closest(
            "input, textarea, select, button, a, [contenteditable], [role=slider], [role=dialog]",
        )
    )
        return
    if (e.code === "Space") {
        e.preventDefault()
        if (!e.repeat) void toggle()
    } else if (e.code === "ArrowLeft" || e.code === "ArrowRight") {
        e.preventDefault()
        seekRelative(e.code === "ArrowLeft" ? -5 : 5)
    }
}

onMounted(() => {
    void loadConfig()
        .then((cfg) => (fluidBg.value = cfg.fluidBg))
        .catch(() => (fluidBg.value = true))
    void loadLyricPrefs()
    syncWordTimer()
    autoScroll(false)
    window.addEventListener("keydown", onKeydown)
})

onBeforeUnmount(() => {
    window.removeEventListener("keydown", onKeydown)
    if (returnTimer !== null) clearTimeout(returnTimer)
    if (wordTimer !== null) clearInterval(wordTimer)
})

watch([currentIdx, allLines, userScrolling], () => autoScroll(), { flush: "post" })
watch(motion, () => autoScroll(false), { flush: "post" })
watch([() => player.playing, hasWordLyrics, () => player.lyricOffset], syncWordTimer, {
    flush: "post",
})

// 只监听用户意图：自动滚动产生的 scroll 事件不会抢占后续歌词跟随。
function onScrollIntent() {
    if (!allLines.value.length) return
    userScrolling.value = true
    if (returnTimer !== null) clearTimeout(returnTimer)
    returnTimer = setTimeout(() => {
        returnTimer = null
        userScrolling.value = false
    }, 2000)
}

function onClickLine(time: number) {
    if (returnTimer !== null) clearTimeout(returnTimer)
    returnTimer = null
    userScrolling.value = false
    const previous = currentIdx.value
    seek(Math.max(0, time - player.lyricOffset))
    if (currentIdx.value === previous) autoScroll()
}

function toggleLyricsBlur() {
    void setLyricPrefs({ clearBlur: !lyricPrefs.clearBlur }).catch(() =>
        toast.error("保存歌词模糊设置失败，请稍后重试。"),
    )
}

// ── 取色：四象限采样用于液体流动色团 ──
function extractColors(url: string) {
    const img = new Image()
    img.crossOrigin = "anonymous"
    img.onload = () => {
        const canvas = document.createElement("canvas")
        canvas.width = 8
        canvas.height = 8
        const ctx = canvas.getContext("2d")
        if (!ctx) return
        ctx.drawImage(img, 0, 0, 8, 8)
        const d = ctx.getImageData(0, 0, 8, 8).data

        const alphas = [0.65, 0.55, 0.6, 0.5]
        const colors: string[] = []
        for (let q = 0; q < 4; q++) {
            const ox = (q % 2) * 4
            const oy = Math.floor(q / 2) * 4
            let r = 0,
                g = 0,
                b = 0
            for (let y = 0; y < 4; y++) {
                for (let x = 0; x < 4; x++) {
                    const i = ((oy + y) * 8 + ox + x) * 4
                    r += d[i]
                    g += d[i + 1]
                    b += d[i + 2]
                }
            }
            r /= 16
            g /= 16
            b /= 16
            // 亮度归一化：最亮通道拉到 165，避免深色封面色团不可见
            const k = 165 / Math.max(r, g, b, 1)
            colors.push(
                `rgba(${Math.round(r * k)},${Math.round(g * k)},${Math.round(b * k)},${alphas[q]})`,
            )
        }
        blobColors.value = colors
        sampledCover = url
    }
    img.src = url
    return () => (img.onload = null)
}

let sampledCover: string | undefined
watch(
    [() => player.currentSong?.al?.picUrl, () => player.currentSong?.providerId, fluidVisible],
    ([url, providerId, visible], _, onCleanup) => {
        const sampleUrl = coverUrl(url, 20, providerId)
        if (sampleUrl && visible && sampleUrl !== sampledCover) onCleanup(extractColors(sampleUrl))
    },
    { immediate: true },
)

const artists = computed(() => player.currentSong?.ar?.map((a) => a.name).join(" / ") ?? "")
const album = computed(() => player.currentSong?.al?.name ?? "")
</script>

<template>
    <div class="root" :style="lyricStyle">
        <!-- 背景 -->
        <div
            class="bg-cover"
            :style="{
                backgroundImage: player.currentSong?.al?.picUrl
                    ? `url(${trackCover(player.currentSong, 400)})`
                    : undefined,
            }"
        />
        <div v-if="fluidVisible" class="fluid" :class="{ 'fluid--paused': !player.playing }">
            <div
                v-for="(c, i) in blobColors"
                :key="i"
                :class="['blob', `blob-${i + 1}`]"
                :style="{ background: c }"
            />
        </div>
        <div class="bg-overlay" />

        <!-- 左列 -->
        <div class="left">
            <div v-if="player.currentSong?.al?.picUrl" class="cover">
                <img
                    :src="trackCover(player.currentSong, 600)"
                    alt=""
                    referrerpolicy="no-referrer"
                />
            </div>
            <div v-else class="cover cover--empty">
                <Music :size="72" :stroke-width="1" />
            </div>
            <div v-if="player.currentSong" class="info">
                <p class="name">{{ player.currentSong.name }}</p>
                <p class="artist">{{ artists }}</p>
                <p v-if="album" class="album">{{ album }}</p>
            </div>
            <div v-else class="info">
                <p class="name">未在播放</p>
                <p class="artist">从搜索或歌单挑一首歌开始吧</p>
            </div>
            <div class="ctrl">
                <PlayerControls />
            </div>
        </div>

        <!-- 右列 -->
        <section class="right" aria-label="歌词">
            <div v-if="allLines.length" class="lyrics-tools">
                <AppTooltip
                    :content="lyricPrefs.clearBlur ? '恢复歌词模糊' : '取消歌词模糊'"
                    side="left"
                >
                    <AppIconButton
                        :label="lyricPrefs.clearBlur ? '恢复歌词模糊' : '取消歌词模糊'"
                        :active="lyricPrefs.clearBlur"
                        size="md"
                        class="lyrics-tool-btn"
                        @click="toggleLyricsBlur"
                    >
                        <Eye v-if="lyricPrefs.clearBlur" :size="16" />
                        <EyeOff v-else :size="16" />
                    </AppIconButton>
                </AppTooltip>
            </div>
            <div v-if="!allLines.length" class="empty">
                {{ player.loading ? "正在获取歌词…" : "暂无歌词" }}
            </div>
            <div
                v-else
                ref="lyricsEl"
                class="lyrics"
                :class="{
                    'lyrics--translated': hasTranslations,
                    'lyrics--clear': lyricPrefs.clearBlur,
                }"
                @wheel.passive="onScrollIntent"
                @touchmove.passive="onScrollIntent"
                @pointerdown.self="onScrollIntent"
                @keydown="
                    ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(
                        $event.key,
                    ) && onScrollIntent()
                "
            >
                <div class="spacer" />
                <button
                    v-for="(line, lineIndex) in allLines"
                    :key="lineIndex"
                    type="button"
                    class="line"
                    :class="{ 'l--active': !userScrolling && lineIndex === currentIdx }"
                    :aria-current="lineIndex === currentIdx ? 'true' : undefined"
                    @focus="onScrollIntent"
                    @click="onClickLine(line.time)"
                >
                    <span class="line-text">
                        <template v-if="line.words?.length">
                            <span
                                v-for="(word, wordIndex) in line.words"
                                :key="wordIndex"
                                class="lyric-word"
                                :class="{
                                    'is-sung':
                                        !userScrolling &&
                                        lineIndex === currentIdx &&
                                        isWordSung(word.time),
                                }"
                                >{{ word.text }}</span
                            >
                        </template>
                        <template v-else>{{ line.text }}</template>
                    </span>
                    <span
                        v-if="lyricPrefs.showTranslation && line.translation"
                        class="line-translation"
                    >
                        {{ line.translation }}
                    </span>
                </button>
                <div class="spacer" />
            </div>
        </section>
    </div>
</template>

<style scoped>
.root {
    position: absolute;
    inset: calc(-1 * var(--titlebar-h)) 0 0 0;
    z-index: 300;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-rows: minmax(0, 1fr);
    overflow: hidden;
    min-width: 0;
    padding-top: var(--titlebar-h);
    background: var(--media-bg);
    color: var(--media-fg);
}

/* ── 背景 ── */
.bg-cover {
    position: absolute;
    inset: -30px;
    background-size: cover;
    background-position: center;
    filter: blur(60px) brightness(0.35);
    transform: scale(1.1);
    z-index: 0;
}
.fluid {
    position: absolute;
    inset: -15%;
    z-index: 1;
    filter: blur(60px) saturate(1.6);
    animation: fluid-spin 36s linear infinite;
    will-change: transform;
}
.blob {
    position: absolute;
    mix-blend-mode: screen;
    will-change: transform, border-radius;
    animation-timing-function: ease-in-out;
    animation-iteration-count: infinite;
}
.fluid--paused,
.fluid--paused .blob {
    animation-play-state: paused;
}
.blob-1 {
    width: 52%;
    height: 52%;
    top: 4%;
    left: 8%;
    border-radius: 46% 54% 60% 40% / 50% 42% 58% 50%;
    animation-name: blob-a;
    animation-duration: 8s;
}
.blob-2 {
    width: 44%;
    height: 46%;
    bottom: 2%;
    right: 10%;
    border-radius: 58% 42% 44% 56% / 40% 60% 40% 60%;
    animation-name: blob-b;
    animation-duration: 10s;
}
.blob-3 {
    width: 38%;
    height: 40%;
    top: 30%;
    right: 22%;
    border-radius: 40% 60% 55% 45% / 55% 45% 60% 40%;
    animation-name: blob-c;
    animation-duration: 13s;
}
.blob-4 {
    width: 34%;
    height: 36%;
    bottom: 20%;
    left: 18%;
    border-radius: 60% 40% 42% 58% / 45% 55% 42% 58%;
    animation-name: blob-b;
    animation-duration: 15s;
    animation-direction: reverse;
}
@keyframes fluid-spin {
    to {
        transform: rotate(360deg);
    }
}
@keyframes blob-a {
    0%,
    100% {
        transform: translate(0, 0) scale(1);
        border-radius: 46% 54% 60% 40% / 50% 42% 58% 50%;
    }
    33% {
        transform: translate(28%, -20%) scale(1.3);
        border-radius: 62% 38% 36% 64% / 38% 62% 40% 60%;
    }
    66% {
        transform: translate(-18%, 24%) scale(0.78);
        border-radius: 36% 64% 60% 40% / 64% 36% 62% 38%;
    }
}
@keyframes blob-b {
    0%,
    100% {
        transform: translate(0, 0) scale(1);
        border-radius: 58% 42% 44% 56% / 40% 60% 40% 60%;
    }
    33% {
        transform: translate(-26%, 18%) scale(1.28);
        border-radius: 40% 60% 62% 38% / 60% 40% 64% 36%;
    }
    66% {
        transform: translate(22%, -28%) scale(0.75);
        border-radius: 64% 36% 38% 62% / 40% 60% 38% 62%;
    }
}
@keyframes blob-c {
    0%,
    100% {
        transform: translate(0, 0) scale(1) rotate(0deg);
        border-radius: 40% 60% 55% 45% / 55% 45% 60% 40%;
    }
    25% {
        transform: translate(18%, 22%) scale(1.22) rotate(35deg);
        border-radius: 58% 42% 38% 62% / 38% 62% 42% 58%;
    }
    50% {
        transform: translate(-22%, 10%) scale(0.82) rotate(-30deg);
        border-radius: 42% 58% 64% 36% / 62% 38% 56% 44%;
    }
    75% {
        transform: translate(10%, -22%) scale(1.14) rotate(20deg);
        border-radius: 64% 36% 42% 58% / 42% 58% 62% 38%;
    }
}
.bg-overlay {
    position: absolute;
    inset: 0;
    background: rgba(0, 0, 0, 0.18);
    z-index: 2;
}

/* ── 左列 ── */
.left {
    position: relative;
    z-index: 10;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: clamp(8px, 2vh, 24px);
    padding: clamp(8px, 3vh, 24px) clamp(12px, 3vw, 32px);
    grid-row: 1;
    grid-column: 1;
    min-width: 0;
    overflow-x: hidden;
    overflow-y: auto;
    justify-content: safe center;
}
.cover {
    /* 按可视高度预留标题、信息与控制区所需空间，窗口缩放时封面连续缩放不产生滚动条 */
    width: min(100%, 420px, max(96px, calc(100vh - var(--titlebar-h) - 320px)));
    aspect-ratio: 1;
    border-radius: var(--radius-xl);
    overflow: hidden;
    flex-shrink: 0;
    box-shadow: var(--shadow-2);
}
.cover img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
}
.cover--empty {
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--media-hover);
    color: var(--media-fg-2);
}
.info {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    max-width: 100%;
}
.name {
    font-size: clamp(18px, 2.8vw, 28px);
    font-weight: 700;
    color: var(--media-fg);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 100%;
}
.artist,
.album {
    max-width: 100%;
    overflow: hidden;
    color: var(--media-fg-2);
    text-overflow: ellipsis;
    white-space: nowrap;
}
.artist {
    font-size: 15px;
}
.album {
    font-size: 13px;
}
.ctrl {
    width: 100%;
    max-width: 440px;
}

/* ── 右列：聚焦歌词 ── */
.right {
    position: relative;
    z-index: 10;
    grid-row: 1;
    grid-column: 2;
    min-width: 0;
    overflow: hidden;
}
.lyrics-tools {
    position: absolute;
    top: 12px;
    right: 12px;
    z-index: 20;
    display: flex;
    align-items: center;
    gap: 6px;
}
.lyrics-tool-btn {
    border: 1px solid var(--media-hover);
    border-radius: 999px;
    background: color-mix(in srgb, var(--media-bg) 32%, transparent);
    color: var(--media-fg-2);
    transition:
        background-color var(--dur-1) var(--ease-out),
        border-color var(--dur-1) var(--ease-out),
        color var(--dur-1) var(--ease-out);
}
.lyrics-tool-btn:hover:not(:disabled),
.lyrics-tool-btn[aria-pressed="true"] {
    border-color: var(--media-fg-2);
    background: var(--media-hover);
    color: var(--media-fg);
}
.lyrics-tool-btn:focus-visible {
    outline-color: var(--media-fg);
}
.lyrics {
    position: relative;
    height: 100%;
    overflow: hidden auto;
    padding-inline: clamp(12px, 2vw, 24px) clamp(12px, 2vw, 32px);
    overscroll-behavior: contain;
    scrollbar-width: thin;
    scrollbar-color: var(--media-rail) transparent;
    --lyrics-mask: linear-gradient(to bottom, transparent, var(--media-bg) 6% 94%, transparent);
    -webkit-mask-image: var(--lyrics-mask);
    mask-image: var(--lyrics-mask);
}
.spacer {
    height: 50%;
}
.line {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 6px;
    width: 100%;
    min-height: 66px;
    padding: 10px 0;
    color: color-mix(in srgb, var(--media-fg) 42%, transparent);
    text-align: start;
    overflow-wrap: anywhere;
    cursor: pointer;
    /* 保留 Apple Music 式聚焦歌词的模糊基线；聚焦行仅加粗变清晰，不再放大。 */
    filter: blur(5px);
    transition:
        filter 0.42s var(--ease-out),
        color 0.26s var(--ease-out);
}
.lyrics--translated .line {
    /* 原文 + 译文按内容自然撑开，避免固定行高造成空洞。 */
    min-height: 0;
}
.line-text,
.line-translation {
    display: block;
    transition:
        opacity 0.3s var(--ease-out),
        color 0.24s var(--ease-out);
}
.line-text {
    font-size: calc(clamp(20px, 2.75vw, 28px) * var(--lyric-scale, 1));
    font-weight: var(--lyric-weight, 600);
    line-height: 1.55;
    letter-spacing: -0.006em;
    text-wrap: pretty;
}
.lyric-word {
    opacity: 1;
}
.l--active .lyric-word {
    opacity: 0.55;
    transition: opacity 160ms var(--ease-out);
}
.l--active .lyric-word.is-sung {
    opacity: 1;
}
.line-translation {
    max-width: 100%;
    color: color-mix(in srgb, var(--media-fg) 64%, transparent);
    font-size: clamp(14px, 1.45vw, 16px);
    font-weight: 400;
    line-height: 1.55;
    letter-spacing: 0.015em;
    opacity: 0.9;
    text-wrap: pretty;
}
.l--active {
    color: var(--media-fg);
    filter: blur(0px);
}
.l--active .line-text {
    font-weight: var(--lyric-active-weight, 700);
}
.l--active .line-translation {
    color: color-mix(in srgb, var(--media-fg) 78%, transparent);
    opacity: 1;
}
.lyrics--clear .line {
    filter: blur(0px);
}
.lyrics--clear .line:not(.l--active) {
    color: color-mix(in srgb, var(--media-fg) 72%, transparent);
}
.lyrics--clear .line:not(.l--active) .line-translation {
    color: color-mix(in srgb, var(--media-fg) 68%, transparent);
    opacity: 1;
}
@media (hover: hover) {
    /* 悬停歌词区时整列平滑变清晰，保留“可读全列”的既有体验。 */
    .right:hover .line {
        filter: blur(0px);
    }
    .right:hover .line:not(.l--active) {
        color: color-mix(in srgb, var(--media-fg) 70%, transparent);
    }
    .right:hover .line-translation {
        opacity: 1;
    }
    .right:hover .line:not(.l--active) .line-translation {
        color: color-mix(in srgb, var(--media-fg) 68%, transparent);
    }
    .lyrics--clear .line:not(.l--active):hover {
        color: var(--media-fg);
    }
}
.line:focus-visible {
    color: var(--media-fg);
    filter: blur(0px);
    outline-color: var(--media-fg);
    outline-offset: -2px;
}
.empty {
    display: grid;
    height: 100%;
    place-items: center;
    color: var(--media-fg-2);
    font-size: 13px;
}

@media (max-height: 720px) {
    .name {
        font-size: clamp(16px, 2.2vw, 22px);
    }
    .artist {
        font-size: 13px;
    }
    .line {
        min-height: 56px;
        padding: 6px 0;
    }
    .lyrics--translated .line {
        min-height: 0;
    }
    .line-text {
        font-size: calc(clamp(18px, 2.5vw, 24px) * var(--lyric-scale, 1));
    }
    .line-translation {
        font-size: 14px;
    }
}

@media (prefers-reduced-motion: reduce) {
    .line,
    .line-text,
    .line-translation,
    .l--active .lyric-word {
        transition: none;
    }
}

@media (max-width: 559px) {
    .root {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: minmax(0, auto) minmax(80px, 1fr);
    }
    .left {
        max-height: 66vh;
    }
    .cover {
        width: min(32vw, 22vh, 160px);
    }
    .right {
        grid-area: 2 / 1;
    }
}
</style>
