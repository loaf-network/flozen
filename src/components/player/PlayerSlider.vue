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
}>()

const root = ref<HTMLDivElement | null>(null)
const dragging = ref(false)

const percent = computed(() => {
    const v = Number.isFinite(props.modelValue) ? props.modelValue : 0
    return Math.min(100, Math.max(0, v * 100))
})
const ariaNow = computed(() => Math.round(percent.value))

function clamp01(v: number) {
    return Math.min(1, Math.max(0, v))
}

function snap(v: number) {
    const s = props.step
    if (!s) return clamp01(v)
    return clamp01(Math.round(clamp01(v) / s) * s)
}

function valueAt(clientX: number) {
    const el = root.value
    if (!el) return 0
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0) return 0
    return clamp01((clientX - rect.left) / rect.width)
}

function onPointerDown(e: PointerEvent) {
    if (props.disabled || e.button !== 0) return
    e.preventDefault()
    root.value?.focus({ preventScroll: true })
    dragging.value = true
    root.value?.setPointerCapture(e.pointerId)
    emit("update:modelValue", snap(valueAt(e.clientX)))
}

function onPointerMove(e: PointerEvent) {
    if (!dragging.value) return
    emit("update:modelValue", snap(valueAt(e.clientX)))
}

function onPointerUp(e: PointerEvent) {
    if (!dragging.value) return
    dragging.value = false
    const v = snap(valueAt(e.clientX))
    emit("update:modelValue", v)
    emit("commit", v)
    if (root.value?.hasPointerCapture(e.pointerId)) root.value.releasePointerCapture(e.pointerId)
}

function onPointerCancel(e: PointerEvent) {
    if (!dragging.value) return
    dragging.value = false
    emit("commit", snap(props.modelValue))
    if (root.value?.hasPointerCapture(e.pointerId)) root.value.releasePointerCapture(e.pointerId)
}

function onKeydown(e: KeyboardEvent) {
    if (props.disabled) return
    const s = props.step || 0.05
    let next: number
    switch (e.key) {
        case "ArrowRight":
        case "ArrowUp":
            next = snap(props.modelValue + s)
            break
        case "ArrowLeft":
        case "ArrowDown":
            next = snap(props.modelValue - s)
            break
        case "PageUp":
            next = snap(props.modelValue + s * 5)
            break
        case "PageDown":
            next = snap(props.modelValue - s * 5)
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
    // 播放页全局键盘监听同样处理左右方向键，这里阻止冒泡避免二次跳转
    e.stopPropagation()
    emit("update:modelValue", next)
    emit("commit", next)
}
</script>

<template>
    <div
        ref="root"
        class="ps"
        :class="{ 'ps--disabled': disabled, 'ps--dragging': dragging }"
        role="slider"
        :tabindex="disabled ? -1 : 0"
        :aria-label="label"
        aria-orientation="horizontal"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="ariaNow"
        :aria-valuetext="valueText"
        :aria-disabled="disabled || undefined"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerCancel"
        @keydown="onKeydown"
    >
        <div class="ps-rail">
            <div class="ps-fill" :style="{ width: `${percent}%` }" />
            <div class="ps-thumb" :style="{ left: `${percent}%` }" />
        </div>
    </div>
</template>

<style scoped>
.ps {
    --ps-ease: cubic-bezier(0.32, 0.72, 0, 1);
    position: relative;
    display: flex;
    width: 100%;
    height: 18px;
    align-items: center;
    cursor: pointer;
    touch-action: none;
    outline: none;
    user-select: none;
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
    background: rgba(255, 255, 255, 0.18);
    transition: background-color 160ms var(--ps-ease);
}

.ps:hover .ps-rail,
.ps--dragging .ps-rail {
    background: rgba(255, 255, 255, 0.26);
}

.ps-fill {
    position: absolute;
    inset: 0 auto 0 0;
    border-radius: inherit;
    background: rgba(255, 255, 255, 0.9);
    transition: background-color 160ms var(--ps-ease);
}

.ps:hover .ps-fill,
.ps--dragging .ps-fill {
    background: rgba(255, 255, 255, 1);
}

.ps-thumb {
    position: absolute;
    top: 50%;
    width: 10px;
    height: 10px;
    margin: -5px 0 0 -5px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 1);
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
    opacity: 0;
    pointer-events: none;
    transform: scale(0.5);
    transition:
        opacity 160ms var(--ps-ease),
        transform 160ms var(--ps-ease);
}

.ps:hover .ps-thumb,
.ps--dragging .ps-thumb,
.ps:focus-visible .ps-thumb {
    opacity: 1;
    transform: scale(1);
}

.ps:focus-visible .ps-rail {
    box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.18);
}
</style>
