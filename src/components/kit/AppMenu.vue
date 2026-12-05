<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue"
import { onClickOutside, useEventListener } from "@vueuse/core"
import type { Component } from "vue"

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

const open = ref(false)
const root = ref<HTMLElement>()
const triggerRef = ref<HTMLElement>()
const menuRef = ref<HTMLElement>()
const nativeTrigger = ref<HTMLElement | null>(null)
const hasNativeTrigger = computed(() => nativeTrigger.value !== null)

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
})

onClickOutside(root, () => closeMenu(false))

useEventListener(window, "keydown", (e: KeyboardEvent) => {
    if (!open.value || e.key !== "Escape") return
    e.preventDefault()
    closeMenu(true)
})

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

function closeMenu(restoreFocus: boolean) {
    if (!open.value) return
    open.value = false
    if (restoreFocus) {
        void nextTick(() => getTrigger()?.focus())
    }
}

function openMenu() {
    if (open.value) {
        focusItem(0)
        return
    }
    open.value = true
    void nextTick(() => focusItem(0))
}

function toggle() {
    if (open.value) closeMenu(false)
    else openMenu()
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
        openMenu()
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
        <Transition name="menu">
            <div
                v-if="open"
                ref="menuRef"
                role="menu"
                class="glass absolute top-full z-50 mt-1 rounded-lg border border-border p-1 shadow-2"
                :class="align === 'right' ? 'right-0' : 'left-0'"
                :style="{ width: `${width}px` }"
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
