<script setup lang="ts">
import { ref } from "vue"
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
    }>(),
    { align: "right", width: 168 },
)

const emit = defineEmits<{ select: [key: string] }>()

const open = ref(false)
const root = ref<HTMLElement>()

onClickOutside(root, () => (open.value = false))
useEventListener(window, "keydown", (e: KeyboardEvent) => {
    if (e.key === "Escape") open.value = false
})

function choose(item: MenuItem) {
    if (item.disabled) return
    open.value = false
    emit("select", item.key)
}

defineExpose({ close: () => (open.value = false) })
void props
</script>

<template>
    <div ref="root" class="relative">
        <div @click="open = !open">
            <slot name="trigger" :open="open" />
        </div>
        <Transition name="menu">
            <div
                v-if="open"
                role="menu"
                class="glass absolute top-full z-50 mt-1 rounded-lg border border-border p-1 shadow-2"
                :class="align === 'right' ? 'right-0' : 'left-0'"
                :style="{ width: `${width}px` }"
            >
                <button
                    v-for="item in items"
                    :key="item.key"
                    type="button"
                    role="menuitem"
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
