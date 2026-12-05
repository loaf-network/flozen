<script setup lang="ts">
import { nextTick, ref, watch } from "vue"
import { X } from "@lucide/vue"
import AppIconButton from "./AppIconButton.vue"

const props = withDefaults(
    defineProps<{
        title: string
        description?: string
        side?: "right" | "center"
        width?: number
    }>(),
    { description: undefined, side: "right", width: 380 },
)

const model = defineModel<boolean>({ default: false })

const panel = ref<HTMLElement>()

function close() {
    model.value = false
}

function onKeydown(e: KeyboardEvent) {
    if (e.key === "Escape") {
        e.stopPropagation()
        close()
        return
    }
    if (e.key !== "Tab" || !panel.value) return
    const nodes = panel.value.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])',
    )
    if (nodes.length === 0) return
    const first = nodes[0]
    const last = nodes[nodes.length - 1]
    if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
    }
}

watch(model, async (open) => {
    if (!open) return
    await nextTick()
    panel.value?.focus()
})

void props
</script>

<template>
    <Teleport to="body">
        <Transition name="sheet">
            <div
                v-if="model"
                class="fixed inset-0 z-[400] flex"
                :class="side === 'right' ? 'justify-end' : 'items-center justify-center p-6'"
                @keydown="onKeydown"
            >
                <div class="sheet-mask absolute inset-0 bg-black/30" @click="close" />
                <div
                    ref="panel"
                    role="dialog"
                    aria-modal="true"
                    :aria-label="title"
                    tabindex="-1"
                    class="sheet-panel glass relative flex max-h-full flex-col overflow-hidden shadow-3 outline-none"
                    :class="
                        side === 'right'
                            ? 'h-full rounded-l-xl border-l border-border'
                            : 'rounded-xl border border-border'
                    "
                    :style="{ width: `${width}px`, maxWidth: 'calc(100vw - 48px)' }"
                >
                    <header class="flex items-start gap-3 px-4 pt-4 pb-3">
                        <div class="min-w-0 flex-1">
                            <h2 class="t-title3 text-foreground">{{ title }}</h2>
                            <p
                                v-if="description"
                                class="mt-1 text-[12px] leading-4 text-muted-foreground"
                            >
                                {{ description }}
                            </p>
                        </div>
                        <AppIconButton label="关闭" size="sm" @click="close">
                            <X :size="14" />
                        </AppIconButton>
                    </header>
                    <div class="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
                        <slot />
                    </div>
                    <footer
                        v-if="$slots.footer"
                        class="flex items-center justify-end gap-2 border-t border-border px-4 py-3"
                    >
                        <slot name="footer" />
                    </footer>
                </div>
            </div>
        </Transition>
    </Teleport>
</template>

<style scoped>
.sheet-enter-active,
.sheet-leave-active {
    transition: opacity 240ms var(--ease-out);
}
.sheet-enter-active .sheet-panel,
.sheet-leave-active .sheet-panel {
    transition:
        transform 240ms var(--ease-out),
        opacity 240ms var(--ease-out);
}
.sheet-enter-from,
.sheet-leave-to {
    opacity: 0;
}
.sheet-enter-from .sheet-panel,
.sheet-leave-to .sheet-panel {
    transform: translateX(16px) scale(0.99);
    opacity: 0;
}
</style>
