<script setup lang="ts">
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
        role="switch"
        :aria-checked="model"
        :aria-label="label"
        :disabled="disabled"
        class="relative h-4 w-7 shrink-0 rounded-full transition-colors duration-200 disabled:opacity-40"
        :class="model ? 'bg-primary' : 'bg-foreground/20'"
        @click="model = !model"
    >
        <span
            class="absolute top-0.5 left-0.5 h-3 w-3 rounded-full bg-white shadow-sm transition-transform duration-200"
            :class="model ? 'translate-x-3' : ''"
        />
    </button>
</template>
