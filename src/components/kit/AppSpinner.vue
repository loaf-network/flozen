<script setup lang="ts">
withDefaults(
    defineProps<{
        size?: number
    }>(),
    { size: 16 },
)
</script>

<template>
    <span
        class="inline-block shrink-0 animate-spin rounded-full border-2"
        :style="{
            width: `${size}px`,
            height: `${size}px`,
            animationDuration: '0.9s',
            borderColor: 'color-mix(in oklab, currentColor 22%, transparent)',
            borderTopColor: 'currentColor',
        }"
        role="status"
        aria-label="加载中"
    />
</template>
