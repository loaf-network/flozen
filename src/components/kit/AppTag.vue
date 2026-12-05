<script setup lang="ts">
withDefaults(
    defineProps<{
        tone?: "neutral" | "accent"
    }>(),
    { tone: "neutral" },
)
</script>

<template>
    <span
        class="inline-flex h-[18px] shrink-0 items-center rounded-full px-1.5 text-[10px] font-semibold tracking-wide"
        :class="tone === 'accent' ? 'bg-primary/12 text-primary' : 'bg-muted text-muted-foreground'"
    >
        <slot />
    </span>
</template>
