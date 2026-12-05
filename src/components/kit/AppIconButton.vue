<script setup lang="ts">
import { computed } from "vue"
import { cn } from "@/lib/utils"

const props = withDefaults(
    defineProps<{
        size?: "xs" | "sm" | "md" | "lg"
        active?: boolean
        disabled?: boolean
        label: string
        type?: "button" | "submit"
    }>(),
    { size: "md", active: false, disabled: false, type: "button" },
)

const SIZE: Record<string, string> = {
    xs: "h-5 w-5 rounded-xs",
    sm: "h-6 w-6 rounded-sm",
    md: "h-7 w-7 rounded-sm",
    lg: "h-8 w-8 rounded-md",
}

const classes = computed(() => [
    "press inline-flex shrink-0 items-center justify-center",
    "text-muted-foreground hover:bg-accent hover:text-foreground",
    "disabled:pointer-events-none disabled:opacity-30",
    props.active && "bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary",
    SIZE[props.size],
])
</script>

<template>
    <button
        :type="type"
        :aria-label="label"
        :title="label"
        :disabled="disabled"
        :aria-pressed="active || undefined"
        :class="cn(classes)"
    >
        <slot />
    </button>
</template>
