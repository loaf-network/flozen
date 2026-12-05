<script setup lang="ts">
import { ref, watch } from "vue"
import { Music } from "@lucide/vue"

const props = withDefaults(
    defineProps<{
        src?: string | null
        alt?: string
        rounded?: "xs" | "sm" | "md" | "lg" | "xl" | "full"
        iconSize?: number
    }>(),
    { src: null, alt: "", rounded: "md", iconSize: 18 },
)

const loaded = ref(false)
const failed = ref(false)

watch(
    () => props.src,
    () => {
        loaded.value = false
        failed.value = false
    },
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
    <div class="relative overflow-hidden bg-muted" :class="RADIUS[rounded]">
        <img
            v-if="src && !failed"
            :src="src"
            :alt="alt"
            loading="lazy"
            decoding="async"
            referrerpolicy="no-referrer"
            class="h-full w-full object-cover transition-opacity duration-300"
            :class="loaded ? 'opacity-100' : 'opacity-0'"
            @load="loaded = true"
            @error="failed = true"
        />
        <div
            v-if="!src || failed || !loaded"
            class="absolute inset-0 grid place-items-center text-subtle"
            :class="src && !failed ? 'opacity-100' : ''"
        >
            <Music :size="iconSize" :stroke-width="1.5" aria-hidden="true" />
        </div>
    </div>
</template>
