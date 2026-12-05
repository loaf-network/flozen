<script setup lang="ts">
import { CloudOff, RefreshCw } from "@lucide/vue"
import AppButton from "@/components/kit/AppButton.vue"

withDefaults(
    defineProps<{
        title: string
        description?: string
        retryLabel?: string
    }>(),
    {
        description: "检查网络后重试，或稍后再来看看。",
        retryLabel: "重试",
    },
)

const emit = defineEmits<{ retry: [] }>()
</script>

<template>
    <div
        role="alert"
        class="flex flex-col items-center justify-center rounded-lg border border-border bg-card px-6 py-8 text-center"
    >
        <div class="mb-3 grid h-10 w-10 place-items-center rounded-lg bg-muted text-subtle">
            <CloudOff :size="18" :stroke-width="1.5" aria-hidden="true" />
        </div>
        <p class="t-headline text-foreground">{{ title }}</p>
        <p class="mt-1 max-w-72 text-[12px] leading-4 text-muted-foreground">{{ description }}</p>
        <div class="mt-4">
            <AppButton size="sm" variant="secondary" @click="emit('retry')">
                <template #icon>
                    <RefreshCw :size="13" aria-hidden="true" />
                </template>
                {{ retryLabel }}
            </AppButton>
        </div>
    </div>
</template>
