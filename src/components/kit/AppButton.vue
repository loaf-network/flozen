<script setup lang="ts">
import { computed } from "vue"
import { Loader2 } from "@lucide/vue"
import { cn } from "@/lib/utils"

const props = withDefaults(
    defineProps<{
        variant?: "primary" | "secondary" | "ghost" | "plain" | "danger"
        size?: "sm" | "md" | "lg"
        loading?: boolean
        disabled?: boolean
        type?: "button" | "submit" | "reset"
        block?: boolean
    }>(),
    {
        variant: "secondary",
        size: "md",
        loading: false,
        disabled: false,
        type: "button",
        block: false,
    },
)

const VARIANT: Record<string, string> = {
    primary: "bg-primary text-primary-foreground shadow-1 hover:brightness-[1.07]",
    secondary: "bg-card text-foreground border border-border shadow-1 hover:bg-accent",
    ghost: "text-foreground hover:bg-accent",
    plain: "text-muted-foreground hover:bg-accent hover:text-foreground",
    danger: "bg-destructive text-destructive-foreground hover:brightness-[1.07]",
}

const SIZE: Record<string, string> = {
    sm: "h-7 px-2.5 gap-1 text-[12px] rounded-sm",
    md: "h-8 px-3 gap-1.5 text-[13px] rounded-md",
    lg: "h-9 px-4 gap-2 text-[13px] rounded-md",
}

const classes = computed(() => [
    "press inline-flex select-none items-center justify-center whitespace-nowrap font-medium",
    "disabled:pointer-events-none disabled:opacity-40",
    VARIANT[props.variant],
    SIZE[props.size],
    props.block && "w-full",
])
</script>

<template>
    <button :type="type" :disabled="disabled || loading" :class="cn(classes)">
        <Loader2 v-if="loading" :size="14" class="animate-spin" aria-hidden="true" />
        <slot v-else name="icon" />
        <slot />
    </button>
</template>
