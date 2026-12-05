<script setup lang="ts">
withDefaults(
    defineProps<{
        interactive?: boolean
        padded?: boolean
    }>(),
    { interactive: false, padded: true },
)
</script>

<template>
    <div
        class="rounded-lg border border-border bg-card shadow-1"
        :class="[padded && 'p-4', interactive && 'press cursor-pointer hover:bg-accent']"
    >
        <slot />
    </div>
</template>
