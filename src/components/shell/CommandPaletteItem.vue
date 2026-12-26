<script setup lang="ts">
import { CornerDownLeft } from "@lucide/vue"
import AppCover from "@/components/kit/AppCover.vue"
import type { PaletteOption } from "./commandPaletteData"

defineProps<{
    option: PaletteOption
    index: number
    active: boolean
}>()

const emit = defineEmits<{
    hover: [index: number]
    select: [option: PaletteOption]
}>()
</script>

<template>
    <button
        :id="`cmdk-opt-${index}`"
        :data-cmd="option.cmd"
        :data-cmd-index="index"
        :data-kind="option.kind"
        type="button"
        role="option"
        :aria-selected="active"
        tabindex="-1"
        class="cmdk-item"
        :class="{ 'is-cursor': active }"
        @mousemove="emit('hover', index)"
        @focus="emit('hover', index)"
        @mousedown.prevent
        @click="emit('select', option)"
    >
        <AppCover
            v-if="option.kind === 'song'"
            :src="option.cover"
            :alt="option.coverAlt ?? ''"
            rounded="xs"
            class="cmdk-cover"
        />
        <span v-else class="cmdk-glyph">
            <span
                v-if="option.swatch"
                class="cmdk-swatch"
                :style="{ background: option.swatch }"
                aria-hidden="true"
            />
            <component v-else :is="option.icon" :size="16" :stroke-width="1.7" aria-hidden="true" />
        </span>

        <span class="cmdk-item-main">
            <span class="cmdk-item-title">{{ option.title }}</span>
            <span v-if="option.subtitle" class="cmdk-item-sub">
                {{ option.subtitle }}
            </span>
        </span>

        <span v-if="option.active" class="cmdk-current">当前</span>
        <CornerDownLeft
            v-if="active"
            :size="13"
            :stroke-width="1.7"
            class="shrink-0 text-subtle"
            aria-hidden="true"
        />
    </button>
</template>

<style scoped>
.cmdk-item {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 36px;
    padding: 4px 8px;
    border-radius: 8px;
    text-align: left;
    color: var(--fg);
    transition:
        background-color var(--dur-1) var(--ease-out),
        box-shadow var(--dur-1) var(--ease-out);
}

.cmdk-item:hover:not(.is-cursor) {
    background: var(--surface-hover);
}

.cmdk-item.is-cursor {
    background: var(--accent-soft);
    box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--accent) 30%, transparent);
}

.cmdk-cover {
    width: 28px;
    height: 28px;
    flex-shrink: 0;
    border-radius: 7px;
}

.cmdk-glyph {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    flex-shrink: 0;
    color: var(--fg-2);
}

.cmdk-swatch {
    width: 13px;
    height: 13px;
    border-radius: 999px;
    box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--fg) 18%, transparent);
}

.cmdk-item-main {
    display: flex;
    min-width: 0;
    flex: 1;
    align-items: baseline;
    gap: 8px;
}

.cmdk-item-title,
.cmdk-item-sub {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.cmdk-item-title {
    flex-shrink: 0;
    max-width: 100%;
    font-size: 13px;
    font-weight: 500;
    line-height: 18px;
    color: var(--fg);
}

.cmdk-item-sub {
    min-width: 0;
    flex: 1;
    font-size: 12px;
    line-height: 18px;
    color: var(--fg-3);
}

.cmdk-item.is-cursor .cmdk-item-sub {
    color: var(--fg-2);
}

.cmdk-current {
    display: inline-flex;
    align-items: center;
    height: 18px;
    flex-shrink: 0;
    padding: 0 6px;
    border-radius: 5px;
    background: var(--accent-soft);
    color: var(--accent);
    font-size: 11px;
    font-weight: 500;
    line-height: 1;
}

.cmdk-item.is-cursor .cmdk-current {
    background: color-mix(in oklab, var(--accent) 18%, transparent);
}
</style>
