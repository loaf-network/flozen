<script setup lang="ts">
import AppCard from "@/components/kit/AppCard.vue"
import AppSkeleton from "@/components/kit/AppSkeleton.vue"

withDefaults(
    defineProps<{
        label: string
        name?: string
        loading?: boolean
        rows?: number
    }>(),
    { name: undefined, loading: false, rows: 2 },
)
</script>

<template>
    <section class="section" :data-section="name" :aria-busy="loading || undefined">
        <h2 class="t-subhead mb-2 px-1 text-muted-foreground">{{ label }}</h2>
        <AppCard :padded="false" class="overflow-hidden">
            <div v-if="loading" class="divide-y divide-border py-1" aria-hidden="true">
                <div v-for="i in rows" :key="i" class="flex h-11 items-center gap-3 px-3">
                    <AppSkeleton rounded="md" class="h-7 w-7 shrink-0" />
                    <div class="min-w-0 flex-1 space-y-1.5">
                        <AppSkeleton rounded="xs" class="h-3 w-1/3" />
                        <AppSkeleton rounded="xs" class="h-2.5 w-1/2" />
                    </div>
                </div>
            </div>
            <div v-else class="divide-y divide-border py-1">
                <slot />
            </div>
        </AppCard>
    </section>
</template>
