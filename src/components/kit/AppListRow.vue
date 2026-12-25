<script setup lang="ts">
import { ChevronRight } from "@lucide/vue"

withDefaults(
    defineProps<{
        title: string
        subtitle?: string
        chevron?: boolean
        compact?: boolean
        disabled?: boolean
    }>(),
    { subtitle: undefined, chevron: false, compact: false, disabled: false },
)

const emit = defineEmits<{ click: [] }>()
</script>

<template>
    <button
        type="button"
        :disabled="disabled"
        class="group flex h-13 w-full shrink-0 items-center gap-3 rounded-sm px-3 text-left transition-colors duration-150 hover:bg-accent disabled:pointer-events-none disabled:opacity-40"
        :class="compact ? 'h-9' : 'h-13'"
        @click="emit('click')"
    >
        <slot name="leading" />
        <span class="min-w-0 flex-1">
            <span class="block truncate text-[13px] font-medium text-foreground">{{ title }}</span>
            <span v-if="subtitle" class="mt-0.5 block truncate text-[11px] text-muted-foreground">
                {{ subtitle }}
            </span>
        </span>
        <slot name="trailing" />
        <ChevronRight
            v-if="chevron"
            :size="14"
            class="shrink-0 text-subtle transition-transform duration-150 group-hover:translate-x-0.5"
        />
    </button>
</template>
