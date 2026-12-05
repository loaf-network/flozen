<script setup lang="ts">
withDefaults(
    defineProps<{
        playing?: boolean
        bars?: number
    }>(),
    { playing: true, bars: 4 },
)
</script>

<template>
    <span class="flex h-3 items-end gap-[2px]" aria-hidden="true">
        <span
            v-for="i in bars"
            :key="i"
            class="w-[2px] origin-bottom rounded-full bg-current"
            :style="{
                height: '100%',
                animation: playing
                    ? `eq 900ms ease-in-out ${i * 110}ms infinite alternate`
                    : 'none',
                transform: playing ? undefined : 'scaleY(0.45)',
                opacity: playing ? 1 : 0.7,
            }"
        />
    </span>
</template>

<style scoped>
@keyframes eq {
    from {
        transform: scaleY(0.3);
    }
    to {
        transform: scaleY(1);
    }
}
</style>
