<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue"
import { emit, listen, type UnlistenFn } from "@tauri-apps/api/event"
import type { TaskbarLyricsPayload } from "@/lib/taskbarLyrics"

const active = ref(false)
const playing = ref(false)
const text = ref("")
const translation = ref("")
const themeLight = ref(false)
const overflowing = ref(false)
const marqueeDistance = ref(0)
const marqueeDuration = ref(8)

const rootEl = ref<HTMLElement>()
const wrapEl = ref<HTMLElement>()
const textEl = ref<HTMLElement>()

let unlisten: UnlistenFn | null = null
let resizeObserver: ResizeObserver | null = null
let disposed = false

function measure() {
    const wrap = wrapEl.value
    const inner = textEl.value
    if (!wrap || !inner) {
        overflowing.value = false
        marqueeDistance.value = 0
        return
    }
    const available = wrap.clientWidth
    const needed = inner.scrollWidth
    if (available > 0 && needed > available + 2) {
        overflowing.value = true
        marqueeDistance.value = needed - available + 4
        marqueeDuration.value = Math.min(16, Math.max(4, (needed - available) / 28))
    } else {
        overflowing.value = false
        marqueeDistance.value = 0
    }
}

watch([text, translation, active], async () => {
    await nextTick()
    measure()
})

onMounted(async () => {
    try {
        unlisten = await listen<TaskbarLyricsPayload>("flozen:taskbar-lyrics-state", (event) => {
            const payload = event.payload
            active.value = Boolean(payload.active)
            playing.value = Boolean(payload.playing)
            text.value = payload.text ?? ""
            translation.value = payload.translation ?? ""
            themeLight.value = Boolean(payload.themeLight)
        })
    } catch {
        // 非 Tauri 环境或事件不可用时保持空白
    }
    if (rootEl.value) {
        resizeObserver = new ResizeObserver(() => measure())
        resizeObserver.observe(rootEl.value)
    }
    if (!disposed) void emit("flozen:taskbar-lyrics-ready").catch(() => {})
})

onBeforeUnmount(() => {
    disposed = true
    unlisten?.()
    resizeObserver?.disconnect()
})
</script>

<template>
    <div
        ref="rootEl"
        class="lyrics-root"
        :class="{
            'lyrics-root--light': themeLight,
            'lyrics-root--idle': !playing,
        }"
        aria-live="off"
    >
        <div v-if="active && text" class="lyrics-content">
            <div ref="wrapEl" class="lyrics-line" :class="{ 'is-overflow': overflowing }">
                <span
                    :key="text"
                    ref="textEl"
                    class="lyrics-text"
                    :class="{ 'is-overflow': overflowing }"
                    :style="
                        overflowing
                            ? {
                                  '--marquee-distance': `-${marqueeDistance}px`,
                                  '--marquee-duration': `${marqueeDuration}s`,
                              }
                            : undefined
                    "
                >
                    {{ text }}
                </span>
            </div>
            <span v-if="translation" class="lyrics-translation">{{ translation }}</span>
        </div>
    </div>
</template>

<style scoped>
.lyrics-root {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    padding: 0 12px;
    overflow: hidden;
    color: rgb(255 255 255 / 0.94);
    font-family:
        -apple-system, "Segoe UI Variable Text", "Segoe UI", "MiSans", "PingFang SC",
        "Microsoft YaHei UI", "Microsoft YaHei", sans-serif;
    text-shadow:
        0 1px 2px rgb(0 0 0 / 0.55),
        0 0 6px rgb(0 0 0 / 0.25);
    user-select: none;
    pointer-events: none;
    transition:
        color 0.2s ease,
        opacity 0.2s ease;
}

.lyrics-root--light {
    color: rgb(24 24 27 / 0.92);
    text-shadow: 0 1px 1px rgb(255 255 255 / 0.55);
}

.lyrics-root--idle {
    opacity: 0.68;
}

.lyrics-content {
    display: flex;
    min-width: 0;
    max-width: 100%;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1px;
}

.lyrics-line {
    max-width: 100%;
    overflow: hidden;
    white-space: nowrap;
}

.lyrics-line.is-overflow {
    -webkit-mask-image: linear-gradient(
        90deg,
        transparent,
        #000 10px,
        #000 calc(100% - 10px),
        transparent
    );
    mask-image: linear-gradient(90deg, transparent, #000 10px, #000 calc(100% - 10px), transparent);
}

.lyrics-text {
    display: inline-block;
    font-size: 13px;
    font-weight: 500;
    line-height: 1.3;
    letter-spacing: 0.01em;
    white-space: nowrap;
}

.lyrics-text.is-overflow {
    animation: taskbar-marquee var(--marquee-duration, 8s) linear infinite alternate;
    will-change: transform;
}

.lyrics-translation {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 10.5px;
    line-height: 1.25;
    opacity: 0.85;
}

@keyframes taskbar-marquee {
    0%,
    12% {
        transform: translateX(0);
    }
    88%,
    100% {
        transform: translateX(var(--marquee-distance, 0px));
    }
}

@media (prefers-reduced-motion: reduce) {
    .lyrics-text.is-overflow {
        animation: none;
    }

    .lyrics-root {
        transition: none;
    }
}
</style>
