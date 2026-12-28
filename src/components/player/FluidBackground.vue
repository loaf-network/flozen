<script setup lang="ts">
import { ref, watch } from "vue"
import { coverUrl } from "@/lib/covers"
import { player } from "@/lib/player"

withDefaults(defineProps<{ variant?: "page" | "dock" }>(), { variant: "page" })

const blobColors = ref([
    "rgba(30,20,20,0.55)",
    "rgba(20,20,30,0.45)",
    "rgba(25,18,28,0.5)",
    "rgba(18,26,24,0.4)",
])

let sampledCover: string | undefined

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

watch(
    [() => player.currentSong?.al?.picUrl, () => player.currentSong?.providerId],
    ([url, providerId], _, onCleanup) => {
        const sampleUrl = coverUrl(url, 20, providerId)
        if (sampleUrl && sampleUrl !== sampledCover) onCleanup(extractColors(sampleUrl))
    },
    { immediate: true },
)
</script>

<template>
    <div
        :class="['fluid', `fluid--${variant}`, { 'fluid--paused': !player.playing }]"
        aria-hidden="true"
    >
        <div
            v-for="(c, i) in blobColors"
            :key="i"
            :class="['blob', `blob-${i + 1}`]"
            :style="{ background: c }"
        />
    </div>
</template>

<style scoped>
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

/* 播放坞：沿用同一组色团与动画节奏，压成 72px 胶囊的紧凑尺寸。 */
.fluid--dock {
    inset: -60% -5%;
    filter: blur(28px) saturate(1.5);
    opacity: var(--dock-fluid-opacity, 0.42);
    pointer-events: none;
}
.fluid--dock .blob {
    mix-blend-mode: normal;
}
</style>
