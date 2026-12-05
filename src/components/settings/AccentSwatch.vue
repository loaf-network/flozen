<script setup lang="ts">
const props = defineProps<{
    label: string
    color: string
    selected?: boolean
}>()

const emit = defineEmits<{ select: [] }>()
</script>

<template>
    <button
        type="button"
        role="radio"
        :aria-checked="props.selected ? 'true' : 'false'"
        :aria-label="props.label"
        class="relative grid h-8 w-8 place-items-center rounded-full transition-colors duration-200 ease-out hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
        @click="emit('select')"
    >
        <span
            class="h-4 w-4 rounded-full"
            :style="{ background: props.color }"
            aria-hidden="true"
        />
        <span
            v-if="props.selected"
            class="pointer-events-none absolute inset-1 rounded-full ring-2 ring-foreground/70"
            aria-hidden="true"
        />
    </button>
</template>
