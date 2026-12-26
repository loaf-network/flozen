<script setup lang="ts">
import { nextTick, ref, watch } from "vue"
import { X, Trash2, GripVertical, Music } from "@lucide/vue"
import {
    player,
    playFromQueue,
    removeFromQueue,
    clearQueue,
    moveQueueItem,
    formatTime,
} from "@/lib/player"
import { trackCover } from "@/lib/covers"
import { trackKey } from "@/lib/providers"

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ "update:open": [v: boolean] }>()
const panelEl = ref<HTMLElement>()
const listEl = ref<HTMLElement>()
const closeEl = ref<HTMLButtonElement>()
let returnFocus: HTMLElement | null = null

watch(
    () => props.open,
    async (open) => {
        if (!open) {
            const trigger = returnFocus
            returnFocus = null
            await nextTick()
            if (!props.open) trigger?.focus({ preventScroll: true })
            return
        }
        const focused = document.activeElement
        returnFocus = focused instanceof HTMLElement ? focused : null
        await nextTick()
        if (props.open) closeEl.value?.focus({ preventScroll: true })
    },
)

const dragFrom = ref<number | null>(null)
const dragOver = ref<number | null>(null)

function onDragStart(i: number) {
    dragFrom.value = i
}
function onDragOver(e: DragEvent, i: number) {
    e.preventDefault()
    dragOver.value = i
}
function onDrop(i: number) {
    if (dragFrom.value !== null && dragFrom.value !== i) {
        moveQueueItem(dragFrom.value, i)
    }
    dragFrom.value = null
    dragOver.value = null
}
function onDragEnd() {
    dragFrom.value = null
    dragOver.value = null
}
function close() {
    emit("update:open", false)
}

function onKeydown(e: KeyboardEvent) {
    if (e.key === "Escape") {
        e.preventDefault()
        e.stopPropagation()
        close()
        return
    }
    if (e.key !== "Tab") return
    const first = panelEl.value?.querySelector<HTMLButtonElement>("button:not(:disabled)")
    const last = listEl.value?.lastElementChild?.querySelector<HTMLElement>(".rm") ?? closeEl.value
    if (e.shiftKey && e.target === first) {
        e.preventDefault()
        last?.focus()
    } else if (!e.shiftKey && e.target === last) {
        e.preventDefault()
        first?.focus()
    }
}

async function removeAt(index: number) {
    removeFromQueue(index)
    await nextTick()
    const row = listEl.value?.children[Math.min(index, player.queue.length - 1)]
    const target = row?.querySelector<HTMLElement>(".queue-play") ?? closeEl.value
    target?.focus()
}
</script>

<template>
    <Teleport to="body">
        <Transition name="queue">
            <div v-if="open" class="queue-overlay" @click="close">
                <div
                    ref="panelEl"
                    class="queue-panel"
                    role="dialog"
                    aria-modal="true"
                    aria-label="播放队列"
                    @click.stop
                    @keydown="onKeydown"
                >
                    <header class="queue-header">
                        <div>
                            <h3 class="queue-title">播放列表</h3>
                            <p class="queue-count">{{ player.queue.length }} 首</p>
                        </div>
                        <div class="header-actions">
                            <button
                                class="header-btn"
                                :disabled="!player.queue.length"
                                @click="clearQueue"
                            >
                                <Trash2 :size="15" />
                                <span>清空</span>
                            </button>
                            <button
                                ref="closeEl"
                                type="button"
                                class="header-btn icon-only"
                                aria-label="关闭播放队列"
                                @click="close"
                            >
                                <X :size="18" />
                            </button>
                        </div>
                    </header>

                    <div ref="listEl" class="queue-list scroll-area">
                        <div v-if="!player.queue.length" class="empty">
                            <Music :size="40" :stroke-width="1" />
                            <p>播放列表为空</p>
                        </div>
                        <div
                            v-for="(song, i) in player.queue"
                            :key="trackKey(song)"
                            :class="[
                                'queue-item',
                                i === player.queueIndex && 'queue-item--active',
                                dragOver === i && dragFrom !== i && 'queue-item--drag',
                            ]"
                            draggable="true"
                            @dragstart="onDragStart(i)"
                            @dragover="onDragOver($event, i)"
                            @drop="onDrop(i)"
                            @dragend="onDragEnd"
                        >
                            <GripVertical :size="14" class="grip" aria-hidden="true" />
                            <button
                                type="button"
                                class="queue-play"
                                :aria-current="i === player.queueIndex ? 'true' : undefined"
                                @click="playFromQueue(i)"
                            >
                                <img
                                    v-if="song.al.picUrl"
                                    :src="trackCover(song, 80)"
                                    alt=""
                                    loading="lazy"
                                    decoding="async"
                                    referrerpolicy="no-referrer"
                                    class="cover"
                                />
                                <span v-else class="cover cover--empty" aria-hidden="true">
                                    <Music :size="16" />
                                </span>
                                <span class="meta">
                                    <span class="name">{{ song.name }}</span>
                                    <span class="artist">{{
                                        song.ar.map((a) => a.name).join(" / ")
                                    }}</span>
                                </span>
                                <span class="dur">{{ formatTime(song.dt / 1000) }}</span>
                            </button>
                            <button
                                type="button"
                                class="rm"
                                :aria-label="`移除 ${song.name}`"
                                @click="removeAt(i)"
                            >
                                <X :size="14" />
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </Transition>
    </Teleport>
</template>

<style scoped>
.queue-overlay {
    position: fixed;
    inset: 0;
    z-index: 410;
    display: flex;
    justify-content: flex-end;
    background: var(--scrim);
}
.queue-panel {
    display: flex;
    flex-direction: column;
    width: min(380px, 90vw);
    height: 100%;
    background: var(--surface);
    color: var(--fg);
    border-left: 1px solid var(--sep);
    box-shadow: var(--shadow-3);
}
.queue-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-shrink: 0;
    padding: 16px 20px;
    border-bottom: 1px solid var(--sep);
}
.queue-title {
    font-size: 15px;
    font-weight: 600;
}
.queue-count,
.artist,
.dur {
    color: var(--fg-2);
    font-size: 12px;
}
.header-actions,
.header-btn,
.rm {
    display: flex;
    align-items: center;
    gap: 4px;
}
.header-btn,
.rm {
    min-height: 28px;
    padding-inline: 8px;
    justify-content: center;
    border-radius: var(--radius-sm);
    color: var(--fg-2);
    font-size: 12px;
}
.header-btn:hover:not(:disabled),
.rm:hover {
    background: var(--surface-hover);
    color: var(--fg);
}
.header-btn:disabled {
    opacity: 0.4;
}
.header-btn.icon-only,
.rm {
    width: 28px;
    flex-shrink: 0;
    padding: 0;
}
.queue-list {
    flex: 1;
    min-height: 0;
    padding: 8px;
}
.empty {
    display: grid;
    align-content: center;
    justify-items: center;
    gap: 10px;
    height: 100%;
    color: var(--fg-2);
}
.queue-item {
    display: flex;
    align-items: center;
    gap: 4px;
    min-height: 52px;
    padding: 4px 6px;
    border-radius: var(--radius-md);
    content-visibility: auto;
    contain-intrinsic-block-size: auto 44px;
}
.queue-item:hover {
    background: var(--surface-hover);
}
.queue-item--active {
    background: var(--accent-soft);
}
.queue-item--active .name {
    color: var(--accent);
}
.queue-item--drag {
    box-shadow: inset 0 2px 0 var(--accent);
}
.grip {
    color: var(--fg-2);
    flex-shrink: 0;
    cursor: grab;
}
.queue-play {
    display: flex;
    align-items: center;
    flex: 1;
    gap: 8px;
    min-width: 0;
    min-height: 44px;
    padding: 4px;
    border-radius: var(--radius-sm);
    text-align: start;
}
.queue-play:focus-visible,
.rm:focus-visible {
    outline-offset: -2px;
}
.cover {
    width: 36px;
    height: 36px;
    flex-shrink: 0;
    border-radius: var(--radius-sm);
    object-fit: cover;
}
.cover--empty {
    display: grid;
    place-items: center;
    background: var(--surface-2);
    color: var(--fg-2);
}
.meta {
    display: block;
    flex: 1;
    min-width: 0;
}
.name,
.artist {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.name {
    font-size: 13px;
    font-weight: 600;
}
.dur {
    font-variant-numeric: tabular-nums;
    flex-shrink: 0;
}
.queue-enter-active,
.queue-leave-active {
    transition: opacity var(--dur-2) var(--ease-out);
}
.queue-leave-active {
    pointer-events: none;
}
.queue-enter-active .queue-panel,
.queue-leave-active .queue-panel {
    transition: transform var(--dur-2) var(--ease-out);
}
.queue-enter-from,
.queue-leave-to {
    opacity: 0;
}
.queue-enter-from .queue-panel,
.queue-leave-to .queue-panel {
    transform: translateX(12px);
}
</style>
