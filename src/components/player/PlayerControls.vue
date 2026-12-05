<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { toast } from "vue-sonner"
import {
    Play,
    Pause,
    SkipBack,
    SkipForward,
    Shuffle,
    Repeat,
    Repeat1,
    ListMusic,
    ListPlus,
    Volume1,
    Volume2,
    VolumeX,
    Heart,
    Crown,
    Check,
} from "@lucide/vue"
import AppIconButton from "@/components/kit/AppIconButton.vue"
import AppButton from "@/components/kit/AppButton.vue"
import AppTooltip from "@/components/kit/AppTooltip.vue"
import AppSheet from "@/components/kit/AppSheet.vue"
import PlayerSlider from "./PlayerSlider.vue"
import PlayQueuePanel from "./PlayQueuePanel.vue"
import AddToPlaylistDialog from "./AddToPlaylistDialog.vue"
import {
    player,
    toggle,
    next,
    prev,
    seek,
    setVolume,
    setQuality,
    toggleShuffle,
    toggleRepeat,
    formatTime,
    QUALITY_OPTIONS,
    qualityIndex,
    type QualityOption,
} from "@/lib/player"
import { getVipLevel, isSongLiked, toggleLike, type VipLevel } from "@/lib/ncmActions"

const queueOpen = ref(false)
const qualityOpen = ref(false)
const playlistOpen = ref(false)
const vipLevel = ref<VipLevel>("none")
const liked = ref(false)
const likePending = ref(false)

const VIP_RANK: Record<VipLevel, number> = { none: 0, vip: 1, svip: 2 }
const vipLabel = computed(() =>
    vipLevel.value === "svip" ? "黑胶 SVIP" : vipLevel.value === "vip" ? "黑胶 VIP" : "非会员",
)
const currentQuality = computed(
    () => QUALITY_OPTIONS[qualityIndex(player.actualQuality)] ?? QUALITY_OPTIONS[0],
)

function qualityAllowed(opt: QualityOption) {
    return !opt.vip || VIP_RANK[vipLevel.value] >= VIP_RANK[opt.vip]
}

// ── 进度：拖动时本地预览，松手后才真正 seek，避免高频写 audio ──
const progressPreview = ref<number | null>(null)
const duration = computed(() =>
    Number.isFinite(player.duration) && player.duration > 0 ? player.duration : 0,
)
const progressRatio = computed({
    get() {
        if (progressPreview.value !== null) return progressPreview.value
        if (!duration.value) return 0
        return Math.min(1, Math.max(0, player.currentTime / duration.value))
    },
    set(v: number) {
        progressPreview.value = v
    },
})
const displayTime = computed(() =>
    progressPreview.value !== null ? progressPreview.value * duration.value : player.currentTime,
)

function onProgressCommit(v: number) {
    if (duration.value > 0) seek(v * duration.value)
    progressPreview.value = null
}

// ── 音量 ──
let lastVolume = 0.7
function toggleMute() {
    if (player.volume > 0) {
        lastVolume = player.volume
        setVolume(0)
    } else {
        setVolume(lastVolume || 0.7)
    }
}
function onVolumeWheel(e: WheelEvent) {
    setVolume(player.volume + (e.deltaY > 0 ? -0.05 : 0.05))
}

// ── 循环模式 ──
const repeatLabel = computed(() => {
    if (player.repeatMode === "one") return "单曲循环"
    if (player.repeatMode === "all") return "列表循环"
    return "循环关闭"
})

// ── 喜欢状态：切歌后丢弃过期结果 ──
watch(
    () => player.currentSong?.id,
    async (id) => {
        if (!id) {
            liked.value = false
            return
        }
        const current = id
        try {
            const likedNow = await isSongLiked(id)
            if (player.currentSong?.id === current) liked.value = likedNow
        } catch {
            // 未登录或接口失败时保持默认未喜欢，不打扰用户
        }
    },
    { immediate: true },
)

async function onLike() {
    const song = player.currentSong
    if (!song || likePending.value) return
    const id = song.id
    likePending.value = true
    try {
        const nowLiked = await toggleLike(song)
        if (player.currentSong?.id === id) liked.value = nowLiked
        toast.success(nowLiked ? "已喜欢这首歌。" : "已取消喜欢。")
    } catch {
        toast.error("操作失败，请确认已登录网易云账号。")
    } finally {
        likePending.value = false
    }
}

// ── 音质 ──
async function openQuality() {
    qualityOpen.value = true
    try {
        vipLevel.value = await getVipLevel(true)
    } catch {
        // 拉取失败时沿用上次结果，未登录会按非会员处理
    }
}

function pickQuality(value: QualityOption["value"]) {
    const opt = QUALITY_OPTIONS.find((o) => o.value === value)
    if (!opt) return
    if (!qualityAllowed(opt)) {
        toast.error(`「${opt.label}」音质需${opt.vip === "svip" ? "黑胶 SVIP" : "黑胶 VIP"}会员。`)
        return
    }
    setQuality(value)
    qualityOpen.value = false
    toast.success(`已切换至${opt.label}音质。`)
}
</script>

<template>
    <div class="controls flex w-full flex-col gap-3">
        <!-- 进度 -->
        <div class="flex items-center gap-2.5">
            <span class="t-caption min-w-10 shrink-0 text-right tabular-nums text-white/40">
                {{ formatTime(displayTime) }}
            </span>
            <PlayerSlider
                v-model="progressRatio"
                class="min-w-0 flex-1"
                label="播放进度"
                :value-text="`${formatTime(displayTime)} / ${formatTime(duration)}`"
                :step="0.005"
                :disabled="!player.currentSong || duration <= 0"
                @commit="onProgressCommit"
            />
            <span class="t-caption min-w-10 shrink-0 tabular-nums text-white/40">
                {{ formatTime(duration) }}
            </span>
        </div>

        <!-- 传输控制 -->
        <div class="flex items-center justify-center gap-1">
            <AppTooltip :content="player.shuffle ? '随机播放：开' : '随机播放：关'">
                <AppIconButton
                    :label="player.shuffle ? '关闭随机播放' : '开启随机播放'"
                    :active="player.shuffle"
                    :class="
                        player.shuffle
                            ? 'text-primary!'
                            : 'text-white/60! hover:bg-white/10! hover:text-white!'
                    "
                    @click="toggleShuffle"
                >
                    <Shuffle :size="16" />
                </AppIconButton>
            </AppTooltip>

            <AppTooltip content="上一首">
                <AppIconButton
                    label="上一首"
                    size="lg"
                    class="text-white/75! hover:bg-white/10! hover:text-white!"
                    @click="prev"
                >
                    <SkipBack :size="18" fill="currentColor" />
                </AppIconButton>
            </AppTooltip>

            <AppTooltip :content="player.playing ? '暂停' : '播放'">
                <AppIconButton
                    :label="player.playing ? '暂停' : '播放'"
                    class="play-btn mx-0.5 h-9! w-9! rounded-full! bg-white! text-black! hover:bg-white! hover:text-black!"
                    @click="toggle"
                >
                    <Pause v-if="player.playing" :size="17" fill="currentColor" />
                    <Play v-else :size="17" fill="currentColor" class="ml-0.5" />
                </AppIconButton>
            </AppTooltip>

            <AppTooltip content="下一首">
                <AppIconButton
                    label="下一首"
                    size="lg"
                    class="text-white/75! hover:bg-white/10! hover:text-white!"
                    @click="next"
                >
                    <SkipForward :size="18" fill="currentColor" />
                </AppIconButton>
            </AppTooltip>

            <AppTooltip :content="`循环：${repeatLabel}`">
                <AppIconButton
                    :label="`循环模式：${repeatLabel}`"
                    :active="player.repeatMode !== 'none'"
                    :class="
                        player.repeatMode !== 'none'
                            ? 'text-primary!'
                            : 'text-white/60! hover:bg-white/10! hover:text-white!'
                    "
                    @click="toggleRepeat"
                >
                    <Repeat1 v-if="player.repeatMode === 'one'" :size="16" />
                    <Repeat v-else :size="16" />
                </AppIconButton>
            </AppTooltip>
        </div>

        <!-- 工具行 -->
        <div class="flex items-center justify-between gap-2">
            <div class="flex min-w-0 items-center gap-1">
                <AppButton
                    variant="plain"
                    size="sm"
                    aria-haspopup="dialog"
                    :aria-expanded="qualityOpen"
                    :title="`音质：${currentQuality.label} ${currentQuality.desc}`"
                    class="h-6! rounded-full! bg-white/10! px-2.5! text-[10px]! font-medium! text-white/60! hover:bg-white/14! hover:text-white!"
                    @click="openQuality"
                >
                    {{ currentQuality.label }}
                </AppButton>

                <AppTooltip :content="player.volume > 0 ? '静音' : '取消静音'">
                    <AppIconButton
                        :label="player.volume > 0 ? '静音' : '取消静音'"
                        class="text-white/60! hover:bg-white/10! hover:text-white!"
                        @click="toggleMute"
                    >
                        <VolumeX v-if="player.volume === 0" :size="16" />
                        <Volume1 v-else-if="player.volume < 0.5" :size="16" />
                        <Volume2 v-else :size="16" />
                    </AppIconButton>
                </AppTooltip>

                <PlayerSlider
                    :model-value="player.volume"
                    class="w-20 shrink-0"
                    label="音量"
                    :value-text="`${Math.round(player.volume * 100)}%`"
                    :step="0.05"
                    @update:model-value="setVolume"
                    @wheel.prevent="onVolumeWheel"
                />
            </div>

            <div class="flex items-center gap-1">
                <AppTooltip :content="liked ? '取消喜欢' : '喜欢'">
                    <AppIconButton
                        :label="liked ? '取消喜欢' : '喜欢'"
                        :disabled="!player.currentSong"
                        :class="
                            liked
                                ? 'text-primary!'
                                : 'text-white/60! hover:bg-white/10! hover:text-white!'
                        "
                        @click="onLike"
                    >
                        <Heart :size="17" :fill="liked ? 'currentColor' : 'none'" />
                    </AppIconButton>
                </AppTooltip>

                <AppTooltip content="加入歌单">
                    <AppIconButton
                        label="加入歌单"
                        :disabled="!player.currentSong"
                        class="text-white/60! hover:bg-white/10! hover:text-white!"
                        @click="playlistOpen = true"
                    >
                        <ListPlus :size="17" />
                    </AppIconButton>
                </AppTooltip>

                <AppTooltip content="播放队列">
                    <AppIconButton
                        label="播放队列"
                        :active="queueOpen"
                        :class="
                            queueOpen
                                ? 'text-primary!'
                                : 'text-white/60! hover:bg-white/10! hover:text-white!'
                        "
                        @click="queueOpen = !queueOpen"
                    >
                        <ListMusic :size="17" />
                    </AppIconButton>
                </AppTooltip>
            </div>
        </div>

        <PlayQueuePanel v-model:open="queueOpen" />
        <AddToPlaylistDialog v-model:open="playlistOpen" :song="player.currentSong" />

        <AppSheet
            v-model="qualityOpen"
            title="音质"
            :description="`当前会员：${vipLabel}`"
            side="center"
            :width="420"
        >
            <div class="flex flex-col gap-0.5">
                <button
                    v-for="opt in QUALITY_OPTIONS"
                    :key="opt.value"
                    type="button"
                    class="flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left outline-none transition-colors duration-200 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
                    :class="qualityAllowed(opt) ? '' : 'opacity-60'"
                    @click="pickQuality(opt.value)"
                >
                    <span class="min-w-0 flex-1">
                        <span
                            class="t-headline flex items-center gap-1.5"
                            :class="
                                opt.value === player.actualQuality
                                    ? 'text-primary'
                                    : 'text-foreground'
                            "
                        >
                            {{ opt.label }}
                            <Crown
                                v-if="opt.vip"
                                :size="12"
                                class="text-amber-500"
                                :class="qualityAllowed(opt) ? '' : 'opacity-40'"
                            />
                        </span>
                        <span class="t-subhead mt-0.5 block text-muted-foreground">
                            {{ opt.desc }}
                            <template v-if="opt.vip">
                                · 需{{ opt.vip === "svip" ? "黑胶 SVIP" : "黑胶 VIP" }}
                            </template>
                        </span>
                    </span>
                    <Check
                        v-if="opt.value === player.actualQuality"
                        :size="16"
                        class="shrink-0 text-primary"
                    />
                </button>
            </div>
        </AppSheet>
    </div>
</template>

<style scoped>
.controls :deep(.press) {
    transition-timing-function: cubic-bezier(0.32, 0.72, 0, 1);
}

.play-btn {
    box-shadow:
        0 1px 1px rgba(0, 0, 0, 0.12),
        0 6px 18px rgba(0, 0, 0, 0.28);
}
</style>
