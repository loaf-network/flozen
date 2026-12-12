<script setup lang="ts">
import { nextTick, ref, watch } from "vue"
import { X } from "@lucide/vue"
import AppIconButton from "./AppIconButton.vue"

/** 记录打开前的焦点，关闭时还回原处，保证键盘/读屏用户不会丢失上下文。 */
let restoreFocus: HTMLElement | null = null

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
const emit = defineEmits<{ "after-leave": [] }>()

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
    if (open) {
        restoreFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
        await nextTick()
        panel.value?.focus({ preventScroll: true })
        return
    }
    const target = restoreFocus
    restoreFocus = null
    await nextTick()
    target?.focus({ preventScroll: true })
})

void props
</script>

<template>
    <Teleport to="body">
        <Transition name="sheet" @after-leave="emit('after-leave')">
            <div
                v-if="model"
                class="sheet-layer fixed inset-0 z-[400] flex"
                :class="[
                    side === 'right' ? 'justify-end' : 'items-center justify-center p-6',
                    side === 'right' ? 'sheet-layer--right' : 'sheet-layer--center',
                ]"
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
                    :class="[
                        side === 'right'
                            ? 'sheet-panel--right h-full rounded-l-xl border-l border-border'
                            : 'sheet-panel--center rounded-xl border border-border',
                    ]"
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
/* 遮罩先淡入，面板随后以极短位移落定；退出更快，避免拖住操作。 */
.sheet-layer {
    will-change: opacity;
}
.sheet-panel {
    transform: translate3d(0, 0, 0) scale(1);
    transform-origin: center;
    backface-visibility: hidden;
}
.sheet-enter-active {
    transition: opacity 220ms var(--ease-out);
}
.sheet-leave-active {
    pointer-events: none;
    transition: opacity 160ms var(--ease-out);
}
.sheet-enter-active .sheet-panel {
    will-change: transform, opacity;
    transition:
        transform 300ms var(--ease-out),
        opacity 180ms var(--ease-out);
}
.sheet-leave-active .sheet-panel {
    will-change: transform, opacity;
    transition:
        transform 180ms var(--ease-out),
        opacity 140ms var(--ease-out);
}
.sheet-enter-from,
.sheet-leave-to {
    opacity: 0;
}
.sheet-enter-from .sheet-panel,
.sheet-leave-to .sheet-panel {
    opacity: 0;
}
.sheet-enter-from .sheet-panel--center {
    transform: translate3d(0, 12px, 0) scale(0.965);
}
.sheet-leave-to .sheet-panel--center {
    transform: translate3d(0, 6px, 0) scale(0.985);
}
.sheet-enter-from .sheet-panel--right {
    transform: translate3d(24px, 0, 0);
}
.sheet-leave-to .sheet-panel--right {
    transform: translate3d(16px, 0, 0);
}
.sheet-layer--right .sheet-panel {
    transform-origin: right center;
}
</style>
