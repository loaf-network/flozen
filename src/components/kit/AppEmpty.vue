<script setup lang="ts">
withDefaults(
    defineProps<{
        title: string
        description?: string
    }>(),
    { description: undefined },
)
</script>

<template>
    <div class="flex flex-col items-center justify-center px-6 py-14 text-center">
        <div class="mb-3 grid h-12 w-12 place-items-center rounded-xl bg-muted text-subtle">
            <slot name="icon" />
        </div>
        <p class="t-headline text-foreground">{{ title }}</p>
        <p v-if="description" class="mt-1 max-w-72 text-[12px] leading-4 text-muted-foreground">
            {{ description }}
        </p>
        <div v-if="$slots.action" class="mt-4">
            <slot name="action" />
        </div>
    </div>
</template>
