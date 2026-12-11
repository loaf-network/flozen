<script setup lang="ts">
import { ref, watch } from "vue"
import { useElementVisibility } from "@vueuse/core"
import { subscribeAudioLevels } from "@/lib/player"
import { useVisualMotion } from "@/components/player/visualMotion"

const props = withDefaults(
    defineProps<{
        playing?: boolean
        bars?: number
    }>(),
    { playing: true, bars: 4 },
)

const root = ref<HTMLElement>()
const visible = useElementVisibility(root)
const motion = useVisualMotion()
const barEls: Array<HTMLElement | null> = []
const heights: string[] = []

function setBarEl(index: number, el: unknown) {
    barEls[index] = el instanceof HTMLElement ? el : null
}

function paint(levels: readonly number[] | null) {
    const hasSignal = levels?.some((value) => value > 0.01)
    for (let i = 0; i < props.bars; i++) {
        const el = barEls[i]
        if (!el) continue
        const height = hasSignal ? `scaleY(${Math.max(0.06, levels?.[i] ?? 0).toFixed(2)})` : ""
        if (heights[i] !== height) {
            heights[i] = height
            el.style.transform = height
        }
    }
}

watch(
    [() => props.playing, () => props.bars, visible, motion],
    ([playing, bars, onScreen, animated], _, onCleanup) => {
        paint(null)
        if (playing && onScreen && animated) {
            onCleanup(subscribeAudioLevels(bars, paint))
        }
    },
    { flush: "post", immediate: true },
)
</script>

<template>
    <span ref="root" class="eq flex h-3 items-end" aria-hidden="true">
        <span
            v-for="i in bars"
            :key="i"
            :ref="(el) => setBarEl(i - 1, el)"
            class="eq-bar origin-bottom rounded-full bg-current"
        />
    </span>
</template>

<style scoped>
.eq {
    gap: 2px;
}
.eq-bar {
    width: 2px;
    height: 100%;
    transform: scaleY(0.24);
    transition: transform var(--dur-1) var(--ease-out);
}
.eq-bar:nth-child(even) {
    transform: scaleY(0.32);
}
</style>
