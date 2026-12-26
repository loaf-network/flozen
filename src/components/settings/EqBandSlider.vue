<script setup lang="ts">
import { computed, ref } from "vue"
import { EQ_GAIN_MAX, EQ_GAIN_MIN } from "@/lib/audioFx"

const TRACK_HEIGHT = 112
const RAIL_PADDING = 4
const USABLE_HEIGHT = TRACK_HEIGHT - RAIL_PADDING * 2

const props = withDefaults(
    defineProps<{
        modelValue: number
        label: string
        title?: string
        disabled?: boolean
    }>(),
    { title: undefined, disabled: false },
)

const emit = defineEmits<{
    "update:modelValue": [value: number]
    commit: [value: number]
}>()

const track = ref<HTMLDivElement>()
const dragging = ref(false)
let dragPointer: number | null = null

const value = computed(() => {
    const raw = Number(props.modelValue)
    if (!Number.isFinite(raw)) return 0
    return Math.min(EQ_GAIN_MAX, Math.max(EQ_GAIN_MIN, raw))
})

const percent = computed(() => (value.value - EQ_GAIN_MIN) / (EQ_GAIN_MAX - EQ_GAIN_MIN))
const pointY = computed(() => RAIL_PADDING + (1 - percent.value) * USABLE_HEIGHT)
const zeroY = TRACK_HEIGHT / 2
const fillTop = computed(() => Math.min(zeroY, pointY.value))
const fillHeight = computed(() => Math.abs(zeroY - pointY.value))
const valueLabel = computed(() => {
    const rounded = Math.round(value.value * 10) / 10
    if (rounded > 0) return `+${rounded}`
    return String(rounded)
})

function quantize(raw: number) {
    const clamped = Math.min(EQ_GAIN_MAX, Math.max(EQ_GAIN_MIN, raw))
    return Math.round(clamped * 2) / 2
}

function valueAt(clientY: number, rect: DOMRect) {
    const ratioFromTop = Math.min(
        1,
        Math.max(0, (clientY - rect.top - RAIL_PADDING) / USABLE_HEIGHT),
    )
    const pct = 1 - ratioFromTop
    return quantize(EQ_GAIN_MIN + pct * (EQ_GAIN_MAX - EQ_GAIN_MIN))
}

function onPointerDown(e: PointerEvent) {
    const el = track.value
    if (!el || props.disabled || dragPointer !== null || e.button !== 0) return
    e.preventDefault()
    el.focus({ preventScroll: true })
    dragPointer = e.pointerId
    dragging.value = true
    el.setPointerCapture(e.pointerId)
    emit("update:modelValue", valueAt(e.clientY, el.getBoundingClientRect()))
}

function onPointerMove(e: PointerEvent) {
    if (dragPointer !== e.pointerId || props.disabled) return
    const el = track.value
    if (!el) return
    emit("update:modelValue", valueAt(e.clientY, el.getBoundingClientRect()))
}

function onPointerUp(e: PointerEvent) {
    if (dragPointer !== e.pointerId) return
    const el = track.value
    if (el && el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
    dragPointer = null
    dragging.value = false
    if (props.disabled || !el) return
    const next = valueAt(e.clientY, el.getBoundingClientRect())
    emit("update:modelValue", next)
    emit("commit", next)
}

function onPointerCancel(e: PointerEvent) {
    if (dragPointer !== e.pointerId) return
    dragPointer = null
    dragging.value = false
}

function onDoubleClick() {
    if (props.disabled) return
    emit("update:modelValue", 0)
    emit("commit", 0)
}

function onKeydown(e: KeyboardEvent) {
    if (props.disabled) return
    let next: number
    switch (e.key) {
        case "ArrowUp":
        case "ArrowRight":
            next = value.value + 0.5
            break
        case "ArrowDown":
        case "ArrowLeft":
            next = value.value - 0.5
            break
        case "PageUp":
            next = value.value + 2
            break
        case "PageDown":
            next = value.value - 2
            break
        case "Home":
            next = EQ_GAIN_MIN
            break
        case "End":
            next = EQ_GAIN_MAX
            break
        default:
            return
    }
    e.preventDefault()
    e.stopPropagation()
    const quantized = quantize(next)
    emit("update:modelValue", quantized)
    emit("commit", quantized)
}
</script>

<template>
    <div class="eq-band" :class="{ 'eq-band--disabled': disabled }">
        <span class="eq-band__value">{{ valueLabel }}</span>
        <div
            ref="track"
            class="eq-track"
            :class="{ 'eq-track--dragging': dragging }"
            :style="{ height: `${TRACK_HEIGHT}px` }"
            role="slider"
            :tabindex="disabled ? -1 : 0"
            :aria-label="title ?? label"
            aria-orientation="vertical"
            :aria-valuemin="EQ_GAIN_MIN"
            :aria-valuemax="EQ_GAIN_MAX"
            :aria-valuenow="value"
            :aria-valuetext="`${valueLabel} dB`"
            :aria-disabled="disabled || undefined"
            @pointerdown="onPointerDown"
            @pointermove="onPointerMove"
            @pointerup="onPointerUp"
            @pointercancel="onPointerCancel"
            @lostpointercapture="onPointerCancel"
            @dblclick="onDoubleClick"
            @keydown="onKeydown"
        >
            <div class="eq-rail" aria-hidden="true" />
            <div class="eq-zero" aria-hidden="true" />
            <div
                class="eq-fill"
                aria-hidden="true"
                :style="{ top: `${fillTop}px`, height: `${fillHeight}px` }"
            />
            <div class="eq-thumb" aria-hidden="true" :style="{ top: `${pointY}px` }" />
        </div>
        <span class="eq-band__label">{{ label }}</span>
    </div>
</template>

<style scoped>
.eq-band {
    display: flex;
    min-width: 34px;
    flex: 1 1 0;
    flex-direction: column;
    align-items: center;
    gap: 5px;
    user-select: none;
}
.eq-band--disabled {
    opacity: 0.5;
}
.eq-band__value {
    font-size: 10px;
    line-height: 13px;
    color: var(--fg-2);
    font-variant-numeric: tabular-nums;
}
.eq-band__label {
    font-size: 10px;
    line-height: 13px;
    color: var(--fg-3);
    white-space: nowrap;
}
.eq-track {
    position: relative;
    width: 24px;
    border-radius: var(--radius-xs);
    cursor: pointer;
    touch-action: none;
}
.eq-track:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
}
.eq-rail {
    position: absolute;
    top: 4px;
    bottom: 4px;
    left: 50%;
    width: 4px;
    transform: translateX(-50%);
    border-radius: 999px;
    background: color-mix(in oklab, var(--fg) 14%, transparent);
    pointer-events: none;
}
.eq-zero {
    position: absolute;
    top: 50%;
    left: 50%;
    width: 12px;
    height: 1px;
    transform: translate(-50%, -50%);
    background: var(--sep-strong);
    pointer-events: none;
}
.eq-fill {
    position: absolute;
    left: 50%;
    width: 4px;
    transform: translateX(-50%);
    border-radius: 999px;
    background: var(--accent);
    pointer-events: none;
}
.eq-thumb {
    position: absolute;
    left: 50%;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--surface);
    border: 2px solid var(--accent);
    box-shadow: var(--shadow-1);
    transform: translate(-50%, -50%);
    pointer-events: none;
    transition:
        transform 90ms var(--ease-out),
        box-shadow 90ms var(--ease-out);
}
.eq-track:hover .eq-thumb,
.eq-track--dragging .eq-thumb {
    transform: translate(-50%, -50%) scale(1.12);
}
</style>
