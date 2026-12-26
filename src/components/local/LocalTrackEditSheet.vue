<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { toast } from "vue-sonner"
import { Captions, FileMusic, ImagePlus, RotateCcw, Trash2 } from "@lucide/vue"
import AppButton from "@/components/kit/AppButton.vue"
import AppCover from "@/components/kit/AppCover.vue"
import AppIconButton from "@/components/kit/AppIconButton.vue"
import AppInput from "@/components/kit/AppInput.vue"
import AppSheet from "@/components/kit/AppSheet.vue"
import AppSpinner from "@/components/kit/AppSpinner.vue"
import AppTag from "@/components/kit/AppTag.vue"
import AppTooltip from "@/components/kit/AppTooltip.vue"
import { isTauriEnv, localFileUrl, pickLocalFile, readLocalBytes } from "@/lib/localFiles"
import {
    formatFileSize,
    getDefaultLocalTrackLyrics,
    localTrackDefaultCoverUrl,
    localTrackDefaultLyricSource,
    resetLocalTrackOverrides,
    updateLocalTrack,
    type LocalTrack,
    type LocalTrackOverrides,
} from "@/lib/localMusic"
import { decodeTextBytes } from "@/lib/localTags"

const props = defineProps<{ track: LocalTrack | null }>()
const open = defineModel<boolean>("open", { default: false })
const emit = defineEmits<{ saved: [path: string] }>()

const title = ref("")
const artistsText = ref("")
const album = ref("")
const lyricsDraft = ref("")
const defaultLyrics = ref("")
const lyricFileName = ref("")
const coverPathDraft = ref("")
const coverUrlDraft = ref("")
const loadingLyrics = ref(false)
const saving = ref(false)
const resetting = ref(false)
const pickingCover = ref(false)
const pickingLyric = ref(false)

const coverInput = ref<HTMLInputElement>()
const lyricInput = ref<HTMLInputElement>()
let initSeq = 0

const coverPreview = computed(() => {
    if (coverUrlDraft.value) return coverUrlDraft.value
    if (coverPathDraft.value) return localFileUrl(coverPathDraft.value)
    return props.track ? localTrackDefaultCoverUrl(props.track) : ""
})

const hasCustomCoverDraft = computed(() => Boolean(coverPathDraft.value || coverUrlDraft.value))
const hasCustomLyricDraft = computed(
    () => lyricsDraft.value !== defaultLyrics.value || Boolean(lyricFileName.value),
)
const hasOverrides = computed(() => {
    const overrides = props.track?.overrides
    if (!overrides) return false
    return Object.keys(overrides).some(
        (key) => overrides[key as keyof LocalTrackOverrides] !== undefined,
    )
})

const defaultSource = computed(() => {
    const track = props.track
    if (!track) return ""
    const source = localTrackDefaultLyricSource(track)
    if (source === "file") return "同目录 .lrc"
    if (source === "embedded") return "内嵌歌词"
    return "无歌词"
})

const lyricSourceLabel = computed(() => {
    if (hasCustomLyricDraft.value) {
        return lyricFileName.value ? `自定义 · ${lyricFileName.value}` : "自定义"
    }
    return defaultSource.value
})

const displayTitle = computed(() => props.track?.fileName ?? "本地歌曲")

const metaText = computed(() => {
    const track = props.track
    if (!track) return ""
    return `${(track.format || "音频").toUpperCase()} · ${formatFileSize(track.size)}`
})

const detailItems = computed(() => {
    const track = props.track
    if (!track) return []
    const items: { label: string; value: string }[] = [
        { label: "格式", value: (track.format || "未知").toUpperCase() },
        { label: "时长", value: formatDuration(track.durationMs) },
        { label: "码率", value: track.bitrateKbps ? `${track.bitrateKbps} kbps` : "未知" },
        {
            label: "采样率",
            value: track.sampleRateHz
                ? `${(track.sampleRateHz / 1000).toFixed(1).replace(/\.0$/, "")} kHz`
                : "未知",
        },
        { label: "文件大小", value: formatFileSize(track.size) },
    ]
    if (track.trackNumber !== undefined) {
        items.push({ label: "音轨", value: String(track.trackNumber) })
    }
    if (track.year) items.push({ label: "年份", value: track.year })
    if (track.genre) items.push({ label: "流派", value: track.genre })
    if (track.albumArtist) items.push({ label: "专辑歌手", value: track.albumArtist })
    return items
})

function formatDuration(ms: number): string {
    const total = Math.max(0, Math.round((ms || 0) / 1000))
    const minutes = Math.floor(total / 60)
    const seconds = total % 60
    return `${minutes}:${String(seconds).padStart(2, "0")}`
}

function applyTrackDrafts(track: LocalTrack) {
    title.value = track.overrides.title ?? track.title
    artistsText.value = (track.overrides.artists ?? track.artists).join(" / ")
    album.value = track.overrides.album ?? track.album
    coverPathDraft.value = track.overrides.coverPath ?? ""
    coverUrlDraft.value = track.overrides.coverUrl ?? ""
    lyricFileName.value = track.overrides.lyricName ?? ""
}

async function initSheet() {
    const track = props.track
    const seq = ++initSeq
    if (!track) return
    applyTrackDrafts(track)
    lyricsDraft.value = track.overrides.lyrics ?? ""
    defaultLyrics.value = ""
    loadingLyrics.value = true
    try {
        const text = await getDefaultLocalTrackLyrics(track)
        if (seq !== initSeq) return
        defaultLyrics.value = text
        lyricsDraft.value = track.overrides.lyrics !== undefined ? track.overrides.lyrics : text
    } catch {
        if (seq !== initSeq) return
        defaultLyrics.value = ""
        lyricsDraft.value = track.overrides.lyrics ?? ""
    } finally {
        if (seq === initSeq) loadingLyrics.value = false
    }
}

watch([open, () => props.track?.path], ([isOpen]) => {
    if (isOpen) void initSheet()
    else initSeq++
})

async function chooseCover() {
    if (!props.track || pickingCover.value) return
    if (!isTauriEnv()) {
        coverInput.value?.click()
        return
    }
    pickingCover.value = true
    try {
        const picked = await pickLocalFile("cover").catch(() => null)
        if (picked) {
            coverPathDraft.value = picked
            coverUrlDraft.value = ""
        }
    } finally {
        pickingCover.value = false
    }
}

function discardDraftCoverUrl(url: string) {
    if (url.startsWith("blob:") && url !== props.track?.overrides.coverUrl) {
        URL.revokeObjectURL(url)
    }
}

function onCoverInputChange(event: Event) {
    const input = event.target as HTMLInputElement
    const file = input.files?.[0]
    input.value = ""
    if (!file) return
    discardDraftCoverUrl(coverUrlDraft.value)
    coverPathDraft.value = ""
    coverUrlDraft.value = URL.createObjectURL(file)
}

function resetCoverDraft() {
    discardDraftCoverUrl(coverUrlDraft.value)
    coverPathDraft.value = ""
    coverUrlDraft.value = ""
}

async function chooseLyric() {
    if (!props.track || pickingLyric.value) return
    if (!isTauriEnv()) {
        lyricInput.value?.click()
        return
    }
    pickingLyric.value = true
    try {
        const picked = await pickLocalFile("lyric").catch(() => null)
        if (picked) {
            const bytes = await readLocalBytes(picked, 0, 2 * 1024 * 1024)
            lyricsDraft.value = decodeTextBytes(bytes)
            lyricFileName.value = picked.split(/[\\/]/).pop() ?? "自定义歌词"
        }
    } catch {
        toast.error("读取歌词文件失败，请稍后重试。")
    } finally {
        pickingLyric.value = false
    }
}

async function onLyricInputChange(event: Event) {
    const input = event.target as HTMLInputElement
    const file = input.files?.[0]
    input.value = ""
    if (!file) return
    try {
        lyricsDraft.value = await file.text()
        lyricFileName.value = file.name
    } catch {
        toast.error("读取歌词文件失败，请稍后重试。")
    }
}

function resetLyricDraft() {
    lyricsDraft.value = defaultLyrics.value
    lyricFileName.value = ""
}

function clearLyricDraft() {
    lyricsDraft.value = ""
    lyricFileName.value = ""
}

async function save() {
    const current = props.track
    if (!current || saving.value) return
    saving.value = true
    try {
        const overrides: LocalTrackOverrides = {}
        const nextTitle = title.value.trim()
        if (nextTitle && nextTitle !== current.title.trim()) overrides.title = nextTitle
        const nextArtists = artistsText.value
            .split(/\s*[/／;；、]\s*/)
            .map((name) => name.trim())
            .filter(Boolean)
        const baseArtists = current.artists.map((name) => name.trim()).filter(Boolean)
        if (nextArtists.join("\n") !== baseArtists.join("\n") && nextArtists.length > 0) {
            overrides.artists = nextArtists
        }
        const nextAlbum = album.value.trim()
        if (nextAlbum !== current.album.trim()) overrides.album = nextAlbum
        if (coverPathDraft.value) overrides.coverPath = coverPathDraft.value
        if (coverUrlDraft.value) overrides.coverUrl = coverUrlDraft.value
        if (lyricsDraft.value !== defaultLyrics.value) {
            overrides.lyrics = lyricsDraft.value
            if (lyricFileName.value.trim()) overrides.lyricName = lyricFileName.value.trim()
        }
        const updated = await updateLocalTrack(current.path, overrides)
        if (!updated) {
            toast.error("保存失败，请稍后重试。")
            return
        }
        emit("saved", current.path)
        toast.success("已保存本地歌曲信息。")
        open.value = false
    } catch {
        toast.error("保存失败，请稍后重试。")
    } finally {
        saving.value = false
    }
}

async function resetAll() {
    const current = props.track
    if (!current || resetting.value) return
    resetting.value = true
    try {
        const updated = await resetLocalTrackOverrides(current.path)
        if (!updated) return
        emit("saved", current.path)
        toast.success("已恢复为文件自带元数据。")
        await initSheet()
    } catch {
        toast.error("恢复失败，请稍后重试。")
    } finally {
        resetting.value = false
    }
}
</script>

<template>
    <AppSheet
        v-model="open"
        title="编辑本地歌曲"
        :description="`${displayTitle} · ${metaText}；修改仅保存在本地音乐库，不会改动音频文件。`"
        side="center"
        :width="520"
    >
        <div v-if="track" class="flex flex-col gap-4">
            <div class="flex items-start gap-4">
                <div class="flex shrink-0 flex-col items-center gap-2">
                    <AppCover
                        :src="coverPreview"
                        :alt="title || track.fileName"
                        rounded="lg"
                        :icon-size="26"
                        class="h-20 w-20 shadow-1"
                    />
                    <div class="flex items-center gap-1">
                        <AppButton
                            variant="secondary"
                            size="sm"
                            :loading="pickingCover"
                            @click="chooseCover"
                        >
                            <template #icon>
                                <ImagePlus :size="13" />
                            </template>
                            选择封面
                        </AppButton>
                        <AppTooltip v-if="hasCustomCoverDraft" content="恢复文件封面">
                            <AppIconButton label="恢复文件封面" size="sm" @click="resetCoverDraft">
                                <RotateCcw :size="13" />
                            </AppIconButton>
                        </AppTooltip>
                    </div>
                </div>

                <div class="flex min-w-0 flex-1 flex-col gap-2.5">
                    <label class="flex flex-col gap-1">
                        <span class="t-subhead text-muted-foreground">歌曲标题</span>
                        <AppInput v-model="title" placeholder="歌曲标题" clearable />
                    </label>
                    <label class="flex flex-col gap-1">
                        <span class="t-subhead text-muted-foreground">歌手</span>
                        <AppInput
                            v-model="artistsText"
                            placeholder="歌手（多个用 / 分隔）"
                            clearable
                        />
                    </label>
                    <label class="flex flex-col gap-1">
                        <span class="t-subhead text-muted-foreground">专辑</span>
                        <AppInput v-model="album" placeholder="专辑名称" clearable />
                    </label>
                </div>
            </div>

            <div class="rounded-md border border-border bg-muted/50 px-3 py-2.5">
                <div class="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3">
                    <div v-for="item in detailItems" :key="item.label" class="min-w-0">
                        <span class="t-caption block text-subtle">{{ item.label }}</span>
                        <span class="t-callout block truncate text-foreground" :title="item.value">
                            {{ item.value }}
                        </span>
                    </div>
                </div>
                <p
                    class="mt-2 flex items-center gap-1 border-t border-border pt-2 text-[11px] leading-4 text-muted-foreground"
                    :title="track.path"
                >
                    <FileMusic :size="12" class="shrink-0 text-subtle" aria-hidden="true" />
                    <span class="truncate select-all">{{ track.path }}</span>
                </p>
            </div>

            <div class="border-t border-border pt-3">
                <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-2">
                        <p class="t-headline text-foreground">本地歌词</p>
                        <AppTag>{{ lyricSourceLabel }}</AppTag>
                    </div>
                    <div class="flex items-center gap-1">
                        <AppButton
                            variant="secondary"
                            size="sm"
                            :loading="pickingLyric"
                            @click="chooseLyric"
                        >
                            <template #icon>
                                <Captions :size="13" />
                            </template>
                            选择 .lrc
                        </AppButton>
                        <AppTooltip v-if="hasCustomLyricDraft" content="恢复文件歌词">
                            <AppIconButton label="恢复文件歌词" size="sm" @click="resetLyricDraft">
                                <RotateCcw :size="13" />
                            </AppIconButton>
                        </AppTooltip>
                        <AppTooltip v-if="lyricsDraft" content="清空歌词">
                            <AppIconButton label="清空歌词" size="sm" @click="clearLyricDraft">
                                <Trash2 :size="13" />
                            </AppIconButton>
                        </AppTooltip>
                    </div>
                </div>

                <div
                    v-if="loadingLyrics"
                    class="flex h-36 items-center justify-center rounded-md border border-border bg-muted"
                >
                    <AppSpinner :size="16" class="text-muted-foreground" />
                </div>
                <textarea
                    v-else
                    v-model="lyricsDraft"
                    class="block h-36 w-full resize-y rounded-md border border-border bg-muted px-3 py-2 font-mono text-[12px] leading-[18px] text-foreground transition-colors duration-200 ease-out placeholder:text-subtle focus:border-primary/40 focus:bg-card"
                    spellcheck="false"
                    aria-label="本地歌词文本"
                    placeholder="[00:12.00]支持标准 LRC 时间标签，粘贴歌词或选择 .lrc 文件…"
                />
                <p class="t-callout mt-1.5 text-muted-foreground">
                    歌词会按歌曲保存在本地音乐库中，播放页、任务栏歌词会自动同步显示。
                </p>
            </div>
        </div>

        <template #footer>
            <AppButton
                v-if="hasOverrides"
                variant="ghost"
                size="sm"
                class="mr-auto"
                :loading="resetting"
                :disabled="saving || resetting"
                @click="resetAll"
            >
                <template #icon>
                    <RotateCcw :size="13" />
                </template>
                恢复文件元数据
            </AppButton>
            <AppButton
                variant="secondary"
                size="sm"
                :disabled="saving || resetting"
                @click="open = false"
            >
                取消
            </AppButton>
            <AppButton
                variant="primary"
                size="sm"
                :loading="saving"
                :disabled="resetting"
                @click="save"
            >
                保存
            </AppButton>
        </template>

        <input
            ref="coverInput"
            type="file"
            accept="image/*"
            class="hidden"
            tabindex="-1"
            aria-hidden="true"
            @change="onCoverInputChange"
        />
        <input
            ref="lyricInput"
            type="file"
            accept=".lrc,.txt,text/plain"
            class="hidden"
            tabindex="-1"
            aria-hidden="true"
            @change="onLyricInputChange"
        />
    </AppSheet>
</template>
