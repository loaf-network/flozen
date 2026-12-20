<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, useId, watch } from "vue"

type TooltipSide = "top" | "bottom" | "left" | "right"

const props = withDefaults(
    defineProps<{
        content: string
        side?: TooltipSide
        disabled?: boolean
    }>(),
    { side: "bottom", disabled: false },
)

const tooltipId = `app-tooltip-${useId()}`

const triggerEl = ref<HTMLElement | null>(null)
const tipEl = ref<HTMLElement | null>(null)
const visible = ref(false)
const position = ref({ x: 0, y: 0 })

// 与触发器之间的间距 / 距离视口边缘的安全距离
const GAP = 6
const EDGE = 8
const SHOW_DELAY = 380

let showTimer: ReturnType<typeof setTimeout> | null = null
let describedEl: HTMLElement | null = null
let hovered = false
let focused = false

function clearShowTimer() {
    if (showTimer) {
        clearTimeout(showTimer)
        showTimer = null
    }
}

function opposite(side: TooltipSide): TooltipSide {
    switch (side) {
        case "top":
            return "bottom"
        case "bottom":
            return "top"
        case "left":
            return "right"
        default:
            return "left"
    }
}

function updatePosition() {
    const trigger = triggerEl.value?.getBoundingClientRect()
    const tip = tipEl.value?.getBoundingClientRect()
    if (!trigger || !tip) return

    const vw = document.documentElement.clientWidth
    const vh = document.documentElement.clientHeight
    const space: Record<TooltipSide, number> = {
        top: trigger.top,
        bottom: vh - trigger.bottom,
        left: trigger.left,
        right: vw - trigger.right,
    }

    // 空间不足时自动翻转到对侧，避免贴边被裁切
    let side = props.side
    const needed = side === "top" || side === "bottom" ? tip.height : tip.width
    if (space[side] < needed + GAP) {
        const alt = opposite(side)
        if (space[alt] > space[side]) side = alt
    }

    let x = 0
    let y = 0
    if (side === "top") {
        x = trigger.left + trigger.width / 2 - tip.width / 2
        y = trigger.top - tip.height - GAP
    } else if (side === "bottom") {
        x = trigger.left + trigger.width / 2 - tip.width / 2
        y = trigger.bottom + GAP
    } else if (side === "left") {
        x = trigger.left - tip.width - GAP
        y = trigger.top + trigger.height / 2 - tip.height / 2
    } else {
        x = trigger.right + GAP
        y = trigger.top + trigger.height / 2 - tip.height / 2
    }

    // 沿主轴方向限制在视口内，长文案也不会溢出屏幕
    x = Math.min(Math.max(x, EDGE), Math.max(vw - tip.width - EDGE, EDGE))
    y = Math.min(Math.max(y, EDGE), Math.max(vh - tip.height - EDGE, EDGE))

    position.value = { x: Math.round(x), y: Math.round(y) }
}

function bindPositionListeners() {
    window.addEventListener("scroll", updatePosition, true)
    window.addEventListener("resize", updatePosition, { passive: true })
}

function unbindPositionListeners() {
    window.removeEventListener("scroll", updatePosition, true)
    window.removeEventListener("resize", updatePosition)
}

function show() {
    if (visible.value) return
    visible.value = true
    void nextTick(() => {
        updatePosition()
        bindPositionListeners()
    })
}

function hide() {
    clearShowTimer()
    if (!visible.value) return
    visible.value = false
    unbindPositionListeners()
    if (describedEl) {
        describedEl.removeAttribute("aria-describedby")
        describedEl = null
    }
}

function scheduleShow() {
    clearShowTimer()
    showTimer = setTimeout(() => {
        showTimer = null
        show()
    }, SHOW_DELAY)
}

function maybeHide() {
    if (!hovered && !focused) hide()
}

function onMouseEnter() {
    if (props.disabled) return
    hovered = true
    scheduleShow()
}

function onMouseLeave() {
    hovered = false
    maybeHide()
}

function onFocusIn(event: FocusEvent) {
    if (props.disabled) return
    focused = true
    const target = event.target
    if (target instanceof HTMLElement) {
        describedEl = target
        target.setAttribute("aria-describedby", tooltipId)
    }
    scheduleShow()
}

function onFocusOut(event: FocusEvent) {
    focused = false
    const next = event.relatedTarget
    if (!(next instanceof Node) || !triggerEl.value?.contains(next)) {
        if (describedEl) {
            describedEl.removeAttribute("aria-describedby")
            describedEl = null
        }
    }
    maybeHide()
}

watch(
    () => props.content,
    () => {
        if (visible.value) void nextTick(updatePosition)
    },
)

watch(
    () => props.disabled,
    (disabled) => {
        if (!disabled) return
        hovered = false
        focused = false
        hide()
    },
)

onBeforeUnmount(() => {
    clearShowTimer()
    unbindPositionListeners()
    if (describedEl) describedEl.removeAttribute("aria-describedby")
})
</script>

<template>
    <span
        ref="triggerEl"
        class="inline-flex"
        @mouseenter="onMouseEnter"
        @mouseleave="onMouseLeave"
        @focusin="onFocusIn"
        @focusout="onFocusOut"
    >
        <slot />
        <Teleport to="body">
            <Transition name="app-tooltip">
                <span
                    v-if="visible"
                    :id="tooltipId"
                    ref="tipEl"
                    role="tooltip"
                    class="pointer-events-none fixed z-[700] whitespace-nowrap rounded-sm bg-foreground px-1.5 py-1 text-[11px] font-medium text-background shadow-2"
                    :style="{ left: `${position.x}px`, top: `${position.y}px` }"
                >
                    {{ content }}
                </span>
            </Transition>
        </Teleport>
    </span>
</template>

<style scoped>
.app-tooltip-enter-active,
.app-tooltip-leave-active {
    transition: opacity 150ms cubic-bezier(0.32, 0.72, 0, 1);
}

.app-tooltip-enter-from,
.app-tooltip-leave-to {
    opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
    .app-tooltip-enter-active,
    .app-tooltip-leave-active {
        transition: none;
    }
}
</style>
