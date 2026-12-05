<script setup lang="ts">
withDefaults(
    defineProps<{
        rounded?: "xs" | "sm" | "md" | "lg" | "xl" | "full"
    }>(),
    { rounded: "md" },
)

const RADIUS: Record<string, string> = {
    xs: "rounded-xs",
    sm: "rounded-sm",
    md: "rounded-md",
    lg: "rounded-lg",
    xl: "rounded-xl",
    full: "rounded-full",
}
</script>

<template>
    <div class="skeleton" :class="RADIUS[rounded]" aria-hidden="true" />
</template>
