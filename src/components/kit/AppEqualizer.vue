<script setup lang="ts">
import { onBeforeUnmount, onMounted, watch } from "vue"
import { getAudioLevels } from "@/lib/player"

const props = withDefaults(
    defineProps<{
        playing?: boolean
        bars?: number
    }>(),
    { playing: true, bars: 4 },
)

const barEls: Array<HTMLElement | null> = []
const levels: number[] = []
let raf = 0
let disposed = false

function setBarEl(index: number, el: unknown) {
    barEls[index] = el instanceof HTMLElement ? el : null
}

// 没有分析数据时的静态低幅度高度（按条错开，保持静止，不恢复随机 CSS 动画）
function restingHeight(index: number): number {
    return 0.18 + ((index * 5) % 7) / 70
}

function paint(values: number[], live: boolean) {
    const count = Math.min(props.bars, barEls.length)
    for (let i = 0; i < count; i++) {
        const el = barEls[i]
        if (!el) continue
        el.style.transition = live
            ? "none"
            : "transform 240ms cubic-bezier(0.32, 0.72, 0, 1), opacity 240ms ease"
        el.style.transform = `scaleY(${Math.max(0.06, Math.min(1, values[i] ?? 0)).toFixed(3)})`
        el.style.opacity = live ? "1" : "0.7"
    }
}

function tick() {
    if (disposed || !props.playing) {
        raf = 0
        return
    }
    const target = getAudioLevels(props.bars)
    // 没有有效分析数据（尚未就绪 / 跨域受限 / 静音）时维持低幅度静止形态，
    // 不把条压成 0，避免出现一排“全零死条”。
    const hasData = target.some((value) => value > 0.01)
    for (let i = 0; i < props.bars; i++) {
        const current = levels[i] ?? restingHeight(i)
        const goal = hasData ? (target[i] ?? 0) : restingHeight(i)
        // 上升快、回落慢，形成接近 Apple Music 的弹性起伏
        const ease = goal > current ? 0.5 : 0.18
        levels[i] = current + (goal - current) * ease
    }
    paint(levels, true)
    raf = requestAnimationFrame(tick)
}

function stopLoop() {
    if (raf) cancelAnimationFrame(raf)
    raf = 0
}

function settleToRest() {
    for (let i = 0; i < props.bars; i++) levels[i] = restingHeight(i)
    paint(levels, false)
}

function startLoop() {
    stopLoop()
    if (disposed || !props.playing) return
    if (levels.length !== props.bars) {
        levels.length = 0
        for (let i = 0; i < props.bars; i++) levels[i] = restingHeight(i)
    }
    paint(levels, true)
    raf = requestAnimationFrame(tick)
}

watch(
    () => props.playing,
    (playing) => {
        if (playing) {
            startLoop()
        } else {
            // 暂停：停止 rAF，用 CSS 过渡让每根条平滑落下
            stopLoop()
            settleToRest()
        }
    },
)

watch(
    () => props.bars,
    () => {
        stopLoop()
        levels.length = 0
        settleToRest()
        if (props.playing) raf = requestAnimationFrame(startLoop)
    },
    { flush: "post" },
)

onMounted(() => {
    settleToRest()
    if (props.playing) startLoop()
})

onBeforeUnmount(() => {
    disposed = true
    stopLoop()
})
</script>

<template>
    <span class="flex h-3 items-end gap-[2px]" aria-hidden="true">
        <span
            v-for="i in bars"
            :key="i"
            :ref="(el) => setBarEl(i - 1, el)"
            class="eq-bar w-[2px] origin-bottom rounded-full bg-current"
        />
    </span>
</template>

<style scoped>
.eq-bar {
    height: 100%;
    transform: scaleY(0.32);
    opacity: 0.7;
    will-change: transform;
    backface-visibility: hidden;
}
</style>
