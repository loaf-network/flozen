<script setup lang="ts">
withDefaults(
    defineProps<{
        title: string
        description?: string
        /** 控件换行放到说明文字下方，用于输入框等较宽的内容 */
        stacked?: boolean
    }>(),
    { description: undefined, stacked: false },
)
</script>

<template>
    <div class="px-3" :class="stacked ? 'py-3' : 'py-2'">
        <div class="flex gap-3" :class="stacked ? 'items-start' : 'items-center'">
            <slot name="leading" />
            <div class="min-w-0 flex-1">
                <div :class="!stacked && 'flex min-h-7 items-center gap-3'">
                    <div class="min-w-0 flex-1">
                        <p class="text-[13px] leading-[17px] font-medium text-foreground">
                            {{ title }}
                        </p>
                        <p
                            v-if="description"
                            class="mt-0.5 text-[11px] leading-4 text-muted-foreground"
                        >
                            {{ description }}
                        </p>
                    </div>
                    <div v-if="!stacked" class="flex shrink-0 items-center gap-2">
                        <slot />
                    </div>
                </div>
                <div v-if="stacked" class="mt-2.5">
                    <slot />
                </div>
            </div>
        </div>
    </div>
</template>
