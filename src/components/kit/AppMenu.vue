<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue"
import { useEventListener } from "@vueuse/core"
import type { CSSProperties, Component } from "vue"

export interface MenuItem {
    key: string
    label: string
    icon?: Component
    danger?: boolean
    disabled?: boolean
}

const props = withDefaults(
    defineProps<{
        items: MenuItem[]
        align?: "left" | "right"
        width?: number
        label?: string
    }>(),
    { align: "right", width: 168, label: "更多操作" },
)

const emit = defineEmits<{ select: [key: string] }>()

const VIEWPORT_MARGIN = 8
const TRIGGER_GAP = 4

const open = ref(false)
const root = ref<HTMLElement>()
const triggerRef = ref<HTMLElement>()
const menuRef = ref<HTMLElement>()
const nativeTrigger = ref<HTMLElement | null>(null)
const hasNativeTrigger = computed(() => nativeTrigger.value !== null)

const positioned = ref(false)
const menuPosition = ref({ left: 0, top: 0, maxHeight: 0, placedAbove: false })

const menuStyle = computed<CSSProperties>(() => ({
    position: "fixed",
    left: `${menuPosition.value.left}px`,
    top: `${menuPosition.value.top}px`,
    width: `${props.width}px`,
    maxHeight: `${menuPosition.value.maxHeight}px`,
    overflowY: "auto",
    visibility: positioned.value ? "visible" : "hidden",
    transformOrigin: `${menuPosition.value.placedAbove ? "bottom" : "top"} ${
        props.align === "right" ? "right" : "left"
    }`,
}))

const FOCUSABLE_TRIGGER = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'

onMounted(() => {
    const candidate = triggerRef.value?.querySelector<HTMLElement>(FOCUSABLE_TRIGGER)
    if (!candidate || candidate === triggerRef.value) return
    nativeTrigger.value = candidate
    candidate.setAttribute("aria-haspopup", "menu")
    candidate.setAttribute("aria-expanded", String(open.value))
})

watch(open, (value) => {
    nativeTrigger.value?.setAttribute("aria-expanded", String(value))
    if (value) addPositionListeners()
    else removePositionListeners()
})

watch(
    () => [props.width, props.align] as const,
    () => {
        if (open.value) void nextTick(updateMenuPosition)
    },
)

useEventListener(
    document,
    "pointerdown",
    (e: PointerEvent) => {
        if (!open.value) return
        const target = e.target as Node
        if (root.value?.contains(target) || menuRef.value?.contains(target)) return
        closeMenu(false)
    },
    { capture: true },
)

useEventListener(window, "keydown", (e: KeyboardEvent) => {
    if (!open.value || e.key !== "Escape") return
    e.preventDefault()
    closeMenu(true)
})

onBeforeUnmount(() => removePositionListeners())

function menuItems(): HTMLElement[] {
    return Array.from(
        menuRef.value?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? [],
    )
}

function focusItem(index: number) {
    const items = menuItems()
    if (items.length === 0) return
    const normalized = ((index % items.length) + items.length) % items.length
    items[normalized]?.focus()
}

function getTrigger(): HTMLElement | null {
    return nativeTrigger.value ?? triggerRef.value ?? null
}

function updateMenuPosition() {
    const trigger = getTrigger()
    const menu = menuRef.value
    if (!trigger || !menu) return

    // 先解除 max-height 限制，测量菜单的完整高度
    const previousMaxHeight = menu.style.maxHeight
    menu.style.maxHeight = "none"
    const menuHeight = menu.offsetHeight
    menu.style.maxHeight = previousMaxHeight

    const rect = trigger.getBoundingClientRect()
    const viewportWidth = window.innerWidth
    const viewportHeight = window.innerHeight
    const menuWidth = props.width

    let left = props.align === "right" ? rect.right - menuWidth : rect.left
    const maxLeft = Math.max(VIEWPORT_MARGIN, viewportWidth - menuWidth - VIEWPORT_MARGIN)
    left = Math.min(Math.max(left, VIEWPORT_MARGIN), maxLeft)

    const spaceBelow = viewportHeight - rect.bottom - TRIGGER_GAP - VIEWPORT_MARGIN
    const spaceAbove = rect.top - TRIGGER_GAP - VIEWPORT_MARGIN
    const placedAbove = spaceBelow < menuHeight + VIEWPORT_MARGIN && spaceAbove > spaceBelow
    const maxHeight = Math.max(0, spaceBelow, spaceAbove)
    const visibleHeight = Math.min(menuHeight, maxHeight)

    menuPosition.value = {
        left,
        top: placedAbove
            ? Math.max(VIEWPORT_MARGIN, rect.top - visibleHeight - TRIGGER_GAP)
            : rect.bottom + TRIGGER_GAP,
        maxHeight,
        placedAbove,
    }
}

function onWindowScroll(event: Event) {
    // 菜单自身滚动时不需要跟随 trigger 重新定位
    if (menuRef.value?.contains(event.target as Node)) return
    updateMenuPosition()
}

function addPositionListeners() {
    window.addEventListener("scroll", onWindowScroll, true)
    window.addEventListener("resize", updateMenuPosition)
}

function removePositionListeners() {
    window.removeEventListener("scroll", onWindowScroll, true)
    window.removeEventListener("resize", updateMenuPosition)
}

function closeMenu(restoreFocus: boolean) {
    if (!open.value) return
    open.value = false
    if (restoreFocus) {
        void nextTick(() => getTrigger()?.focus())
    }
}

async function openMenu() {
    if (open.value) {
        focusItem(0)
        return
    }
    positioned.value = false
    open.value = true
    await nextTick()
    updateMenuPosition()
    positioned.value = true
    await nextTick()
    focusItem(0)
}

function toggle() {
    if (open.value) closeMenu(false)
    else void openMenu()
}

function choose(item: MenuItem) {
    if (item.disabled) return
    closeMenu(true)
    emit("select", item.key)
}

function moveFocusAfterTrigger(backward: boolean) {
    const trigger = getTrigger()
    if (!trigger) return
    const focusables = Array.from(
        document.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
    ).filter(
        (el) => el === trigger || (el.getClientRects().length > 0 && !menuRef.value?.contains(el)),
    )
    const index = focusables.indexOf(trigger)
    const next = focusables[index + (backward ? -1 : 1)]
    if (next) next.focus()
    else trigger.focus()
}

function onTriggerKeydown(e: KeyboardEvent) {
    if (e.key === "ArrowDown") {
        e.preventDefault()
        e.stopPropagation()
        void openMenu()
        return
    }
    if (hasNativeTrigger.value) return
    if (e.key === "Enter" || e.key === " " || e.key === "Spacebar") {
        e.preventDefault()
        e.stopPropagation()
        toggle()
    }
}

function onMenuKeydown(e: KeyboardEvent) {
    const items = menuItems()
    const index = items.indexOf(document.activeElement as HTMLElement)
    switch (e.key) {
        case "ArrowDown":
            e.preventDefault()
            e.stopPropagation()
            focusItem(index + 1)
            break
        case "ArrowUp":
            e.preventDefault()
            e.stopPropagation()
            focusItem(index <= 0 ? items.length - 1 : index - 1)
            break
        case "Home":
            e.preventDefault()
            e.stopPropagation()
            focusItem(0)
            break
        case "End":
            e.preventDefault()
            e.stopPropagation()
            focusItem(items.length - 1)
            break
        case "Escape":
            e.preventDefault()
            e.stopPropagation()
            closeMenu(true)
            break
        case "Tab":
            e.preventDefault()
            e.stopPropagation()
            closeMenu(false)
            moveFocusAfterTrigger(e.shiftKey)
            break
        default:
            break
    }
}

defineExpose({ close: () => closeMenu(false), openMenu })
void props
</script>

<template>
    <div ref="root" class="relative">
        <div
            ref="triggerRef"
            :role="hasNativeTrigger ? undefined : 'button'"
            :tabindex="hasNativeTrigger ? undefined : 0"
            :aria-haspopup="hasNativeTrigger ? undefined : 'menu'"
            :aria-expanded="hasNativeTrigger ? undefined : open"
            :aria-label="hasNativeTrigger ? undefined : label"
            @click="toggle"
            @keydown="onTriggerKeydown"
        >
            <slot name="trigger" :open="open" />
        </div>
        <Teleport to="body">
            <Transition name="menu">
                <div
                    v-if="open"
                    ref="menuRef"
                    role="menu"
                    class="glass z-50 rounded-lg border border-border p-1 shadow-2"
                    :style="menuStyle"
                    @keydown="onMenuKeydown"
                >
                    <button
                        v-for="item in items"
                        :key="item.key"
                        type="button"
                        role="menuitem"
                        tabindex="-1"
                        :disabled="item.disabled"
                        class="flex h-7 w-full items-center gap-2 rounded-sm px-2 text-left text-[12px] transition-colors duration-100 disabled:opacity-40"
                        :class="
                            item.danger
                                ? 'text-destructive hover:bg-destructive/10'
                                : 'text-foreground hover:bg-accent'
                        "
                        @click.stop="choose(item)"
                    >
                        <component :is="item.icon" v-if="item.icon" :size="13" />
                        <span class="truncate">{{ item.label }}</span>
                    </button>
                </div>
            </Transition>
        </Teleport>
    </div>
</template>

<style scoped>
.menu-enter-active,
.menu-leave-active {
    transition:
        opacity 140ms var(--ease-out),
        transform 140ms var(--ease-out);
    transform-origin: top right;
}
.menu-enter-from,
.menu-leave-to {
    opacity: 0;
    transform: scale(0.96) translateY(-2px);
}
</style>
