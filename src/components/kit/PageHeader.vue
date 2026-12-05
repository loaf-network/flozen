<script setup lang="ts">
withDefaults(
    defineProps<{
        title: string
        eyebrow?: string
        description?: string
    }>(),
    { eyebrow: undefined, description: undefined },
)
</script>

<template>
    <header class="mb-6 flex items-end gap-4">
        <div class="min-w-0 flex-1">
            <p v-if="eyebrow" class="t-subhead mb-1.5 uppercase tracking-[0.08em] text-primary">
                {{ eyebrow }}
            </p>
            <h1 class="t-display truncate text-foreground">{{ title }}</h1>
            <p
                v-if="description"
                class="mt-1.5 max-w-2xl text-[13px] leading-[18px] text-muted-foreground"
            >
                {{ description }}
            </p>
        </div>
        <div v-if="$slots.actions" class="flex shrink-0 items-center gap-2 pb-1">
            <slot name="actions" />
        </div>
    </header>
</template>
