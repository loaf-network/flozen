<script setup lang="ts">
withDefaults(
    defineProps<{
        title: string
        action?: string
    }>(),
    { action: undefined },
)

const emit = defineEmits<{ action: [] }>()
</script>

<template>
    <div class="mb-3 flex items-baseline justify-between gap-3">
        <h2 class="t-title2 text-foreground">{{ title }}</h2>
        <button
            v-if="action"
            type="button"
            class="text-[12px] font-medium text-muted-foreground transition-colors duration-150 hover:text-primary"
            @click="emit('action')"
        >
            {{ action }}
        </button>
        <slot name="trailing" />
    </div>
</template>
