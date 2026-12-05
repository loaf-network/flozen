<script setup lang="ts">
import { Check } from "@lucide/vue"

withDefaults(
    defineProps<{
        disabled?: boolean
        label?: string
    }>(),
    { disabled: false, label: undefined },
)

const model = defineModel<boolean>({ default: false })
</script>

<template>
    <button
        type="button"
        role="checkbox"
        :aria-checked="model"
        :aria-label="label"
        :disabled="disabled"
        class="press grid h-4 w-4 shrink-0 place-items-center rounded-xs border transition-colors duration-150 disabled:opacity-40"
        :class="
            model ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card'
        "
        @click="model = !model"
    >
        <Check v-if="model" :size="11" :stroke-width="3" />
    </button>
</template>
