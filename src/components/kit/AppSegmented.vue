<script setup lang="ts">
import { computed } from "vue"
import type { Component } from "vue"

const props = withDefaults(
    defineProps<{
        options: { value: string; label?: string; icon?: Component }[]
        size?: "sm" | "md"
        disabled?: boolean
    }>(),
    { size: "md", disabled: false },
)

const model = defineModel<string>({ required: true })

const count = computed(() => Math.max(props.options.length, 1))
const index = computed(() => {
    const i = props.options.findIndex((o) => o.value === model.value)
    return i < 0 ? 0 : i
})
const gridColumns = computed(() => `repeat(${count.value}, minmax(0, 1fr))`)

function select(value: string) {
    if (props.disabled) return
    model.value = value
}
</script>

<template>
    <div
        role="tablist"
        class="relative inline-grid rounded-md bg-muted p-0.5"
        :style="{
            gridTemplateColumns: gridColumns,
            width: options.length <= 3 ? 'auto' : '100%',
        }"
    >
        <span
            class="pointer-events-none absolute inset-y-0.5 left-0.5 rounded-[6px] bg-card shadow-1 transition-transform duration-[240ms]"
            :style="{
                width: `calc((100% - 4px) / ${count})`,
                transform: `translateX(${index * 100}%)`,
                transitionTimingFunction: 'var(--ease-out)',
            }"
        />
        <button
            v-for="opt in options"
            :key="opt.value"
            type="button"
            role="tab"
            :aria-selected="opt.value === model"
            :disabled="disabled"
            class="relative z-10 flex min-w-0 items-center justify-center gap-1.5 whitespace-nowrap px-2.5 transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60"
            :class="[
                size === 'sm' ? 'h-6 text-[11px]' : 'h-7 text-[12px]',
                opt.value === model
                    ? 'text-foreground'
                    : 'text-muted-foreground hover:text-foreground',
            ]"
            @click="select(opt.value)"
        >
            <component
                :is="opt.icon"
                v-if="opt.icon"
                :size="13"
                :stroke-width="2"
                aria-hidden="true"
            />
            <span v-if="opt.label">{{ opt.label }}</span>
        </button>
    </div>
</template>
