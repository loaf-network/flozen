<script setup lang="ts">
import { computed } from "vue"
import type { Component } from "vue"

const props = withDefaults(
    defineProps<{
        options: { value: string; label?: string; icon?: Component }[]
        size?: "sm" | "md"
    }>(),
    { size: "md" },
)

const model = defineModel<string>({ required: true })

const index = computed(() => {
    const i = props.options.findIndex((o) => o.value === model.value)
    return i < 0 ? 0 : i
})
</script>

<template>
    <div
        role="tablist"
        class="relative flex rounded-md bg-muted p-0.5"
        :style="{ width: options.length <= 3 ? 'auto' : '100%' }"
    >
        <span
            class="absolute inset-y-0.5 left-0.5 rounded-[6px] bg-card shadow-1 transition-transform duration-[240ms]"
            :style="{
                width: `calc((100% - 4px) / ${options.length})`,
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
            class="relative z-10 flex flex-1 items-center justify-center gap-1.5 px-2.5 transition-colors duration-150"
            :class="[
                size === 'sm' ? 'h-6 text-[11px]' : 'h-7 text-[12px]',
                opt.value === model
                    ? 'text-foreground'
                    : 'text-muted-foreground hover:text-foreground',
            ]"
            @click="model = opt.value"
        >
            <component :is="opt.icon" v-if="opt.icon" :size="13" :stroke-width="2" />
            <span v-if="opt.label" class="whitespace-nowrap">{{ opt.label }}</span>
        </button>
    </div>
</template>
