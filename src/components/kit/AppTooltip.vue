<script setup lang="ts">
import { computed } from "vue"

const props = withDefaults(
    defineProps<{
        content: string
        side?: "top" | "bottom" | "left" | "right"
    }>(),
    { side: "bottom" },
)

const position = computed(() => {
    switch (props.side) {
        case "top":
            return "bottom-full left-1/2 mb-1.5 -translate-x-1/2"
        case "left":
            return "right-full top-1/2 mr-1.5 -translate-y-1/2"
        case "right":
            return "left-full top-1/2 ml-1.5 -translate-y-1/2"
        default:
            return "top-full left-1/2 mt-1.5 -translate-x-1/2"
    }
})
</script>

<template>
    <span class="group/tt relative inline-flex">
        <slot />
        <span
            role="tooltip"
            class="pointer-events-none absolute z-50 whitespace-nowrap rounded-sm bg-foreground px-1.5 py-1 text-[11px] font-medium text-background opacity-0 shadow-2 transition-opacity duration-150 group-hover/tt:opacity-100 group-focus-within/tt:opacity-100"
            :class="position"
            style="transition-delay: 380ms"
        >
            {{ content }}
        </span>
    </span>
</template>
