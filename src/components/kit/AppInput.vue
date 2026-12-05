<script setup lang="ts">
import { X } from "@lucide/vue"
import { cn } from "@/lib/utils"

withDefaults(
    defineProps<{
        placeholder?: string
        type?: string
        autofocus?: boolean
        clearable?: boolean
        size?: "sm" | "md"
        ariaLabel?: string
        maxlength?: number
        disabled?: boolean
    }>(),
    {
        placeholder: "",
        type: "text",
        autofocus: false,
        clearable: false,
        size: "md",
        disabled: false,
    },
)

const model = defineModel<string>({ default: "" })
</script>

<template>
    <label
        :class="
            cn(
                'group flex items-center gap-2 rounded-md border border-transparent bg-muted px-2.5',
                'transition-[background-color,border-color,box-shadow] duration-150',
                'focus-within:border-primary/40 focus-within:bg-card focus-within:shadow-1',
                'has-[input:disabled]:opacity-50',
                size === 'sm' ? 'h-7' : 'h-8',
            )
        "
    >
        <slot name="icon" />
        <input
            v-model="model"
            :type="type"
            :placeholder="placeholder"
            :autofocus="autofocus"
            :aria-label="ariaLabel || placeholder"
            :maxlength="maxlength"
            :disabled="disabled"
            class="min-w-0 flex-1 bg-transparent text-[13px] text-foreground outline-none placeholder:text-subtle"
            spellcheck="false"
        />
        <button
            v-if="clearable && model"
            type="button"
            aria-label="清除"
            class="press grid h-4 w-4 place-items-center rounded-full bg-foreground/15 text-background hover:bg-foreground/25"
            @click="model = ''"
        >
            <X :size="10" :stroke-width="3" />
        </button>
        <slot name="trailing" />
    </label>
</template>
