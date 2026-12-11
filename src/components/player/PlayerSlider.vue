<script setup lang="ts">
import { computed, ref } from "vue"

const props = withDefaults(
    defineProps<{
        modelValue: number
        label: string
        valueText?: string
        step?: number
        disabled?: boolean
    }>(),
    { valueText: undefined, step: 0.05, disabled: false },
)

const emit = defineEmits<{
    "update:modelValue": [value: number]
    commit: [value: number]
    cancel: []
}>()

const root = ref<HTMLDivElement>()
const dragging = ref(false)
let drag: { pointerId: number; rect: DOMRect } | null = null

const ratio = computed(() => clamp01(Number.isFinite(props.modelValue) ? props.modelValue : 0))

function clamp01(value: number) {
    return Math.min(1, Math.max(0, value))
}

function valueAt(clientX: number, rect: DOMRect) {
    return rect.width > 0 ? clamp01((clientX - rect.left) / rect.width) : ratio.value
}

function onPointerDown(e: PointerEvent) {
    const el = root.value
    if (!el || props.disabled || drag || e.button !== 0) return
    e.preventDefault()
    el.focus({ preventScroll: true })
    const rect = el.getBoundingClientRect()
    drag = { pointerId: e.pointerId, rect }
    dragging.value = true
    el.setPointerCapture(e.pointerId)
    emit("update:modelValue", valueAt(e.clientX, rect))
}

function onPointerMove(e: PointerEvent) {
    if (drag?.pointerId !== e.pointerId || props.disabled) return
    // 拖动预览不读布局，释放时重新测量以支持窗口在拖动期间缩放。
    emit("update:modelValue", valueAt(e.clientX, drag.rect))
}

function onPointerUp(e: PointerEvent) {
    if (drag?.pointerId !== e.pointerId) return
    const rect = root.value?.getBoundingClientRect() ?? drag.rect
    endDrag(e.pointerId)
    if (props.disabled) return emit("cancel")
    const value = valueAt(e.clientX, rect)
    emit("update:modelValue", value)
    emit("commit", value)
}

function endDrag(pointerId: number) {
    drag = null
    dragging.value = false
    if (root.value?.hasPointerCapture(pointerId)) root.value.releasePointerCapture(pointerId)
}

function onPointerCancel(e: PointerEvent) {
    if (drag?.pointerId !== e.pointerId) return
    endDrag(e.pointerId)
    emit("cancel")
}

function onKeydown(e: KeyboardEvent) {
    if (props.disabled || drag) return
    let next: number
    switch (e.key) {
        case "ArrowRight":
        case "ArrowUp":
            next = ratio.value + props.step
            break
        case "ArrowLeft":
        case "ArrowDown":
            next = ratio.value - props.step
            break
        case "PageUp":
            next = ratio.value + props.step * 5
            break
        case "PageDown":
            next = ratio.value - props.step * 5
            break
        case "Home":
            next = 0
            break
        case "End":
            next = 1
            break
        default:
            return
    }
    e.preventDefault()
    e.stopPropagation()
    const value = clamp01(next)
    emit("update:modelValue", value)
    emit("commit", value)
}
</script>

<template>
    <div
        ref="root"
        class="ps"
        :class="{ 'ps--disabled': disabled, 'ps--dragging': dragging }"
        :style="{ '--ps-value': ratio }"
        role="slider"
        :tabindex="disabled ? -1 : 0"
        :aria-label="label"
        aria-orientation="horizontal"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="Math.round(ratio * 100)"
        :aria-valuetext="valueText"
        :aria-disabled="disabled || undefined"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerCancel"
        @lostpointercapture="onPointerCancel"
        @keydown="onKeydown"
    >
        <div class="ps-rail" aria-hidden="true">
            <div class="ps-fill" />
            <div class="ps-anchor"><div class="ps-thumb" /></div>
        </div>
    </div>
</template>

<style scoped>
.ps {
    position: relative;
    display: flex;
    min-width: 0;
    height: 24px;
    align-items: center;
    border-radius: var(--radius-xs);
    cursor: pointer;
    touch-action: none;
    user-select: none;
}
.ps:focus-visible {
    outline-color: var(--media-fg);
}
.ps--disabled {
    cursor: default;
    opacity: 0.4;
}
.ps-rail {
    position: relative;
    width: 100%;
    height: 4px;
    border-radius: 999px;
    background: var(--media-rail);
    pointer-events: none;
}
.ps-fill,
.ps-anchor {
    position: absolute;
    inset: 0;
}
.ps-fill {
    border-radius: inherit;
    background: var(--media-fg);
    transform: scaleX(var(--ps-value));
    transform-origin: left;
}
.ps-anchor {
    transform: translateX(calc(var(--ps-value) * 100%));
}
.ps-thumb {
    position: absolute;
    top: 50%;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--media-fg);
    opacity: 0;
    transform: translate(-50%, -50%);
    transition: opacity var(--dur-1) var(--ease-out);
}
.ps:hover:not(.ps--disabled) .ps-thumb,
.ps--dragging .ps-thumb,
.ps:focus-visible .ps-thumb {
    opacity: 1;
}
</style>
