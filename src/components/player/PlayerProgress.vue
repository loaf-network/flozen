<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { formatTime, player, seek } from "@/lib/player"
import { trackKey } from "@/lib/providers"
import PlayerSlider from "./PlayerSlider.vue"

// 单独订阅播放时钟，进度变化不让整排控制按钮和弹窗重新渲染。
const preview = ref<number | null>(null)
const duration = computed(() => player.duration)
const displayTime = computed(() =>
    preview.value === null ? player.currentTime : preview.value * duration.value,
)
const ratio = computed(() => (duration.value > 0 ? displayTime.value / duration.value : 0))
function commit(value: number) {
    if (duration.value > 0) seek(value * duration.value)
    preview.value = null
}

const currentKey = computed(() => (player.currentSong ? trackKey(player.currentSong) : ""))

watch(
    () => currentKey.value,
    () => (preview.value = null),
)
</script>

<template>
    <div class="progress-row flex items-center gap-2.5">
        <span class="t-callout min-w-10 shrink-0 text-right tabular-nums">{{
            formatTime(displayTime)
        }}</span>
        <PlayerSlider
            :key="currentKey"
            :model-value="ratio"
            class="flex-1"
            label="播放进度"
            :value-text="`${formatTime(displayTime)} / ${formatTime(duration)}`"
            :step="duration > 0 ? 5 / duration : 0"
            :disabled="!player.currentSong || duration <= 0"
            @update:model-value="preview = $event"
            @commit="commit"
            @cancel="preview = null"
        />
        <span class="t-callout min-w-10 shrink-0 tabular-nums">{{ formatTime(duration) }}</span>
    </div>
</template>

<style scoped>
.progress-row {
    color: var(--media-fg-2);
}
</style>
