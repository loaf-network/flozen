<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue"
import { useRouter } from "vue-router"
import { toast } from "vue-sonner"
import type { UnlistenFn } from "@tauri-apps/api/event"
import {
    FileMusic,
    FolderOpen,
    LayoutGrid,
    List,
    Play,
    RefreshCw,
    Search,
    SearchX,
    Shuffle,
    Upload,
} from "@lucide/vue"
import PageHeader from "@/components/kit/PageHeader.vue"
import AppButton from "@/components/kit/AppButton.vue"
import AppCard from "@/components/kit/AppCard.vue"
import AppEmpty from "@/components/kit/AppEmpty.vue"
import AppIconButton from "@/components/kit/AppIconButton.vue"
import AppInput from "@/components/kit/AppInput.vue"
import AppSegmented from "@/components/kit/AppSegmented.vue"
import AppSheet from "@/components/kit/AppSheet.vue"
import AppSkeleton from "@/components/kit/AppSkeleton.vue"
import AppSpinner from "@/components/kit/AppSpinner.vue"
import AppTooltip from "@/components/kit/AppTooltip.vue"
import SongRow from "@/components/song/SongRow.vue"
import SongGrid from "@/components/search/SongGrid.vue"
import AddToPlaylistDialog from "@/components/player/AddToPlaylistDialog.vue"
import LocalTrackEditSheet from "@/components/local/LocalTrackEditSheet.vue"
import type { SearchSong } from "@/lib/api"
import { toggleTrackLike } from "@/lib/libraryActions"
import { isTauriEnv, pickLocalMusic } from "@/lib/localFiles"
import { localLiked } from "@/lib/localLibrary"
import {
    formatFileSize,
    getLocalTrack,
    getLocalTrackBySong,
    importBrowserFiles,
    importLocalPaths,
    loadLocalMusic,
    localImportError,
    localImporting,
    localImportProgress,
    localMusicLoaded,
    localTrackTitle,
    localTrackToSearchSong,
    localTracks,
    removeLocalTrack,
    rescanLocalMusic,
    type LocalImportSummary,
} from "@/lib/localMusic"
import {
    removeLocalTrackFromApp,
    syncAllLocalTracksToApp,
    syncLocalTrackToApp,
} from "@/lib/localMusicSync"
import { addToQueue, player, setQueue } from "@/lib/player"
import { trackKey } from "@/lib/providers/identity"
import { shuffleArray } from "@/lib/utils"

const router = useRouter()

const keyword = ref("")
const view = ref("list")
const dragActive = ref(false)
const removing = ref(false)

const editOpen = ref(false)
const editTargetPath = ref("")
const removeOpen = ref(false)
const removeTargetPath = ref("")
const playlistOpen = ref(false)
const playlistTarget = ref<SearchSong | null>(null)

const fileInput = ref<HTMLInputElement>()
const folderInput = ref<HTMLInputElement>()

let unlistenDrag: UnlistenFn | null = null
let dragMounted = true

const viewOptions = [
    { value: "list", label: "列表", icon: List },
    { value: "grid", label: "网格", icon: LayoutGrid },
]

const extraMenuItems = [
    { key: "playlist", label: "加入歌单" },
    { key: "edit", label: "编辑歌曲信息" },
    { key: "remove", label: "从本地音乐移除", danger: true },
]

const tracksWithSongs = computed(() =>
    localTracks.map((track) => ({ track, song: localTrackToSearchSong(track) })),
)

const filteredEntries = computed(() => {
    const query = keyword.value.trim().toLowerCase()
    if (!query) return tracksWithSongs.value
    return tracksWithSongs.value.filter(({ track, song }) => {
        const haystack = [
            song.name,
            ...song.ar.map((artist) => artist.name),
            song.al.name,
            track.fileName,
            track.albumArtist ?? "",
        ]
            .join(" ")
            .toLowerCase()
        return haystack.includes(query)
    })
})

const filteredSongs = computed(() => filteredEntries.value.map((entry) => entry.song))
const likedKeySet = computed(() => new Set(localLiked.map((song) => trackKey(song))))
const likedKeyList = computed(() => [...likedKeySet.value])
const editTarget = computed(() =>
    editTargetPath.value ? (getLocalTrack(editTargetPath.value) ?? null) : null,
)
const removeTarget = computed(() =>
    removeTargetPath.value ? (getLocalTrack(removeTargetPath.value) ?? null) : null,
)
const totalSize = computed(() => localTracks.reduce((sum, track) => sum + (track.size || 0), 0))
const progressPercent = computed(() =>
    localImportProgress.total > 0
        ? Math.min(100, Math.round((localImportProgress.current / localImportProgress.total) * 100))
        : 0,
)

const description = computed(() => {
    if (!localTracks.length) {
        return "导入本地音频文件或文件夹，自动读取元数据、封面与同目录 .lrc 歌词。"
    }
    if (keyword.value.trim()) {
        return `筛选出 ${filteredSongs.value.length} / ${localTracks.length} 首 · ${formatFileSize(totalSize.value)}`
    }
    return `共 ${localTracks.length} 首 · ${formatFileSize(totalSize.value)} · 支持内嵌元数据、封面与同目录 .lrc 歌词`
})

function isLiked(song: SearchSong): boolean {
    return likedKeySet.value.has(trackKey(song))
}

function summarize(summary: LocalImportSummary): string {
    const parts: string[] = []
    if (summary.added) parts.push(`新增 ${summary.added} 首`)
    if (summary.updated) parts.push(`更新 ${summary.updated} 首`)
    if (summary.skipped) parts.push(`跳过 ${summary.skipped} 首`)
    if (summary.failed) parts.push(`失败 ${summary.failed} 首`)
    return `已处理 ${summary.total} 个音频文件${parts.length ? `：${parts.join("，")}` : ""}。`
}

async function runImport(task: () => Promise<LocalImportSummary>) {
    if (localImporting.value) return
    try {
        const summary = await task()
        if (summary.total === 0) {
            toast.info("没有找到可导入的音频文件。")
            return
        }
        await syncAllLocalTracksToApp()
        toast.success(summarize(summary))
    } catch {
        toast.error(localImportError.value || "导入本地音乐失败，请检查文件是否可读。")
    }
}

async function onImportFiles() {
    if (localImporting.value) return
    if (!isTauriEnv()) {
        fileInput.value?.click()
        return
    }
    try {
        const paths = await pickLocalMusic("files")
        if (paths === null) {
            fileInput.value?.click()
            return
        }
        if (paths.length === 0) return
        await runImport(() => importLocalPaths(paths))
    } catch {
        toast.error("导入本地音乐失败，请稍后重试。")
    }
}

async function onImportFolder() {
    if (localImporting.value) return
    if (!isTauriEnv()) {
        folderInput.value?.click()
        return
    }
    try {
        const paths = await pickLocalMusic("folder")
        if (paths === null) {
            folderInput.value?.click()
            return
        }
        if (paths.length === 0) return
        await runImport(() => importLocalPaths(paths))
    } catch {
        toast.error("导入本地音乐文件夹失败，请稍后重试。")
    }
}

async function onFileInputChange(event: Event) {
    const input = event.target as HTMLInputElement
    const files = input.files ? Array.from(input.files) : []
    input.value = ""
    if (files.length === 0) return
    await runImport(() => importBrowserFiles(files))
}

async function onFolderInputChange(event: Event) {
    const input = event.target as HTMLInputElement
    const files = input.files ? Array.from(input.files) : []
    input.value = ""
    if (files.length === 0) return
    await runImport(() => importBrowserFiles(files))
}

async function onRescan() {
    if (localImporting.value || localTracks.length === 0) return
    await runImport(() => rescanLocalMusic())
}

async function handleDropPaths(paths: string[]) {
    await runImport(() => importLocalPaths(paths))
}

function onBrowserDragOver(event: DragEvent) {
    if (isTauriEnv()) return
    if (event.dataTransfer?.types.includes("Files")) dragActive.value = true
}

function onBrowserDragLeave(event: DragEvent) {
    if (isTauriEnv()) return
    const current = event.currentTarget as HTMLElement | null
    const related = event.relatedTarget as Node | null
    if (!current || !related || !current.contains(related)) dragActive.value = false
}

async function onBrowserDrop(event: DragEvent) {
    if (isTauriEnv()) return
    dragActive.value = false
    const files = event.dataTransfer?.files ? Array.from(event.dataTransfer.files) : []
    if (files.length === 0) return
    await runImport(() => importBrowserFiles(files))
}

async function setupTauriDrop() {
    if (!isTauriEnv()) return
    try {
        const { getCurrentWebview } = await import("@tauri-apps/api/webview")
        const unlisten = await getCurrentWebview().onDragDropEvent((event) => {
            const payload = event.payload
            if (payload.type === "enter" || payload.type === "over") {
                dragActive.value = true
                return
            }
            dragActive.value = false
            if (payload.type === "drop" && payload.paths.length > 0) {
                void handleDropPaths(payload.paths)
            }
        })
        if (!dragMounted) {
            unlisten()
            return
        }
        unlistenDrag = unlisten
    } catch {
        /* 拖放监听不可用时忽略 */
    }
}

onMounted(() => {
    void loadLocalMusic()
    void setupTauriDrop()
})

onBeforeUnmount(() => {
    dragMounted = false
    unlistenDrag?.()
    unlistenDrag = null
})

function onPlay(song: SearchSong) {
    const list = filteredSongs.value
    const index = list.findIndex((item) => trackKey(item) === trackKey(song))
    if (index === -1) return
    setQueue(list, index)
    void router.push("/player")
}

function playAll() {
    if (!filteredSongs.value.length) return
    setQueue(filteredSongs.value, 0)
    void router.push("/player")
}

function shuffleAll() {
    if (!filteredSongs.value.length) return
    setQueue(shuffleArray(filteredSongs.value), 0)
    void router.push("/player")
}

async function onLike(song: SearchSong) {
    try {
        const liked = await toggleTrackLike(song)
        toast.success(liked ? "已添加到喜欢的音乐" : "已取消喜欢")
    } catch {
        toast.error("操作失败，请稍后重试。")
    }
}

function openEdit(song: SearchSong) {
    const track = getLocalTrackBySong(song)
    if (!track) return
    editTargetPath.value = track.path
    editOpen.value = true
}

function askRemove(song: SearchSong) {
    const track = getLocalTrackBySong(song)
    if (!track) return
    removeTargetPath.value = track.path
    removeOpen.value = true
}

function openPlaylist(song: SearchSong) {
    playlistTarget.value = song
    playlistOpen.value = true
}

function onMenu(key: string, song: SearchSong) {
    if (key === "play") {
        onPlay(song)
        return
    }
    if (key === "like") {
        void onLike(song)
        return
    }
    if (key === "playlist") {
        openPlaylist(song)
        return
    }
    if (key === "edit") {
        openEdit(song)
        return
    }
    if (key === "remove") {
        askRemove(song)
        return
    }
    if (key === "next") {
        if (!player.currentSong) {
            addToQueue(song)
            toast.success("已加入播放队列")
            return
        }
        if (player.queue.some((item) => trackKey(item) === trackKey(song))) {
            toast.info("该歌曲已在播放队列中")
            return
        }
        player.queue.splice(player.queueIndex + 1, 0, song)
        toast.success("已设为下一首播放")
        return
    }
    if (key === "queue") {
        addToQueue(song)
        toast.success("已加入播放队列")
    }
}

async function onTrackSaved(path: string) {
    try {
        await syncLocalTrackToApp(path)
    } catch {
        toast.error("同步歌曲信息失败，请重新播放该歌曲。")
    }
}

async function confirmRemove() {
    const target = removeTarget.value
    if (!target || removing.value) return
    removing.value = true
    try {
        const ok = await removeLocalTrack(target.path)
        if (!ok) {
            toast.error("移除失败，请稍后重试。")
            return
        }
        removeLocalTrackFromApp(target.path)
        if (editTargetPath.value === target.path) editTargetPath.value = ""
        removeTargetPath.value = ""
        removeOpen.value = false
        toast.success(`已从本地音乐移除「${localTrackTitle(target)}」。`)
    } catch {
        toast.error("移除失败，请稍后重试。")
    } finally {
        removing.value = false
    }
}
</script>

<template>
    <div
        data-page="local-music"
        class="page relative"
        @dragover.prevent="onBrowserDragOver"
        @dragleave.prevent="onBrowserDragLeave"
        @drop.prevent="onBrowserDrop"
    >
        <PageHeader eyebrow="资料库" title="本地音乐" :description="description">
            <template #actions>
                <AppButton
                    variant="secondary"
                    size="sm"
                    :disabled="localImporting"
                    @click="onImportFolder"
                >
                    <template #icon>
                        <FolderOpen :size="14" />
                    </template>
                    导入文件夹
                </AppButton>
                <AppButton
                    variant="primary"
                    size="sm"
                    :disabled="localImporting"
                    @click="onImportFiles"
                >
                    <template #icon>
                        <FileMusic :size="14" />
                    </template>
                    导入文件
                </AppButton>
            </template>
        </PageHeader>

        <div v-if="!localMusicLoaded" role="status" aria-label="正在加载本地音乐" class="space-y-1">
            <div v-for="i in 5" :key="i" class="flex h-12 items-center gap-3 px-2">
                <AppSkeleton rounded="sm" class="h-8 w-8 shrink-0" />
                <div class="min-w-0 flex-1 space-y-1.5">
                    <AppSkeleton rounded="xs" class="h-3 w-2/5" />
                    <AppSkeleton rounded="xs" class="h-2.5 w-1/4" />
                </div>
                <AppSkeleton rounded="xs" class="h-2.5 w-8 shrink-0" />
            </div>
        </div>

        <template v-else>
            <div
                v-if="localImporting"
                class="mb-4 rounded-lg border border-border bg-card p-3 shadow-1"
                role="status"
                aria-live="polite"
            >
                <div class="mb-2 flex items-center gap-2">
                    <AppSpinner :size="14" class="text-primary" />
                    <span class="t-body min-w-0 flex-1 truncate text-foreground">
                        正在读取本地音乐 {{ localImportProgress.current }} /
                        {{ localImportProgress.total }}
                        <span v-if="localImportProgress.fileName" class="text-muted-foreground">
                            · {{ localImportProgress.fileName }}
                        </span>
                    </span>
                    <span class="t-subhead shrink-0 tabular-nums text-muted-foreground">
                        {{ progressPercent }}%
                    </span>
                </div>
                <div
                    class="h-1.5 overflow-hidden rounded-full bg-muted"
                    role="progressbar"
                    aria-label="本地音乐导入进度"
                    :aria-valuenow="progressPercent"
                    aria-valuemin="0"
                    aria-valuemax="100"
                >
                    <div
                        class="h-full rounded-full bg-primary transition-[width] duration-200"
                        :style="{ width: `${progressPercent}%` }"
                    />
                </div>
            </div>

            <section v-if="!localTracks.length" data-section="empty">
                <AppCard :padded="false">
                    <AppEmpty
                        title="还没有本地音乐"
                        description="支持 MP3、FLAC、M4A、AAC、OGG、OPUS、WAV；自动读取歌曲元数据与内嵌封面，并识别同目录 .lrc 歌词与封面图片。也可以直接把文件或文件夹拖到这里。"
                    >
                        <template #icon>
                            <FileMusic :size="20" :stroke-width="1.5" />
                        </template>
                        <template #action>
                            <div class="flex flex-wrap items-center justify-center gap-2">
                                <AppButton
                                    variant="primary"
                                    size="sm"
                                    :disabled="localImporting"
                                    @click="onImportFiles"
                                >
                                    <template #icon>
                                        <FileMusic :size="14" />
                                    </template>
                                    导入文件
                                </AppButton>
                                <AppButton
                                    variant="secondary"
                                    size="sm"
                                    :disabled="localImporting"
                                    @click="onImportFolder"
                                >
                                    <template #icon>
                                        <FolderOpen :size="14" />
                                    </template>
                                    导入文件夹
                                </AppButton>
                            </div>
                        </template>
                    </AppEmpty>
                </AppCard>
            </section>

            <section v-else data-section="library">
                <div class="mb-4 flex flex-wrap items-center gap-2">
                    <div class="flex items-center gap-1.5">
                        <AppButton
                            variant="primary"
                            size="sm"
                            :disabled="!filteredSongs.length"
                            @click="playAll"
                        >
                            <template #icon>
                                <Play :size="13" fill="currentColor" />
                            </template>
                            播放全部
                        </AppButton>
                        <AppButton
                            variant="secondary"
                            size="sm"
                            :disabled="!filteredSongs.length"
                            @click="shuffleAll"
                        >
                            <template #icon>
                                <Shuffle :size="13" />
                            </template>
                            随机播放
                        </AppButton>
                        <AppTooltip content="重新读取标签、封面与歌词">
                            <AppIconButton
                                label="重新扫描本地音乐"
                                size="md"
                                :disabled="localImporting"
                                @click="onRescan"
                            >
                                <RefreshCw :size="14" :class="localImporting && 'animate-spin'" />
                            </AppIconButton>
                        </AppTooltip>
                    </div>

                    <div
                        class="ml-auto flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2"
                    >
                        <AppInput
                            v-model="keyword"
                            size="sm"
                            clearable
                            placeholder="筛选本地歌曲、歌手或专辑"
                            class="w-full min-w-40 max-w-64"
                        >
                            <template #icon>
                                <Search
                                    :size="13"
                                    class="shrink-0 text-subtle"
                                    aria-hidden="true"
                                />
                            </template>
                        </AppInput>
                        <AppSegmented
                            v-model="view"
                            :options="viewOptions"
                            size="sm"
                            aria-label="切换本地音乐视图"
                        />
                    </div>
                </div>

                <AppEmpty
                    v-if="!filteredSongs.length"
                    title="没有找到匹配的本地歌曲"
                    description="换个关键词试试，或清空筛选条件。"
                >
                    <template #icon>
                        <SearchX :size="20" :stroke-width="1.5" />
                    </template>
                    <template #action>
                        <AppButton variant="secondary" size="sm" @click="keyword = ''">
                            清空筛选
                        </AppButton>
                    </template>
                </AppEmpty>

                <template v-else>
                    <div v-if="view === 'grid'" class="stagger">
                        <SongGrid
                            :songs="filteredSongs"
                            :has-more="true"
                            :liked-keys="likedKeyList"
                            :extra-menu-items="extraMenuItems"
                            @play="onPlay"
                            @menu="onMenu"
                        />
                    </div>
                    <div v-else class="-mx-2" :class="{ stagger: filteredSongs.length <= 60 }">
                        <SongRow
                            v-for="(song, index) in filteredSongs"
                            :key="trackKey(song)"
                            :song="song"
                            :index="index"
                            :liked="isLiked(song)"
                            :extra-menu-items="extraMenuItems"
                            show-album
                            @play="onPlay"
                            @like="onLike"
                            @menu="onMenu"
                        />
                    </div>
                </template>
            </section>
        </template>

        <LocalTrackEditSheet v-model:open="editOpen" :track="editTarget" @saved="onTrackSaved" />

        <AppSheet
            v-model="removeOpen"
            title="移除本地音乐"
            :description="
                removeTarget ? `确定从本地音乐库移除「${localTrackTitle(removeTarget)}」吗？` : ''
            "
            side="center"
            :width="360"
        >
            <p class="t-callout text-muted-foreground">
                只会移除 Flozen 本地音乐列表中的记录，不会删除磁盘上的音频文件。
            </p>
            <template #footer>
                <AppButton
                    variant="secondary"
                    size="sm"
                    :disabled="removing"
                    @click="removeOpen = false"
                >
                    取消
                </AppButton>
                <AppButton variant="danger" size="sm" :loading="removing" @click="confirmRemove">
                    移除
                </AppButton>
            </template>
        </AppSheet>

        <AddToPlaylistDialog v-model:open="playlistOpen" :song="playlistTarget" />

        <input
            ref="fileInput"
            type="file"
            multiple
            accept="audio/*,.mp3,.flac,.m4a,.aac,.ogg,.oga,.opus,.wav,.wma,.webm"
            class="hidden"
            tabindex="-1"
            aria-hidden="true"
            @change="onFileInputChange"
        />
        <input
            ref="folderInput"
            type="file"
            webkitdirectory
            multiple
            class="hidden"
            tabindex="-1"
            aria-hidden="true"
            @change="onFolderInputChange"
        />

        <Transition name="drop">
            <div
                v-if="dragActive"
                class="pointer-events-none fixed inset-0 z-[350] grid place-items-center bg-black/30 p-6 backdrop-blur-sm"
            >
                <div
                    class="flex flex-col items-center gap-2 rounded-xl border border-dashed border-primary bg-card px-8 py-6 text-center shadow-2"
                >
                    <Upload :size="26" class="text-primary" aria-hidden="true" />
                    <p class="t-title3 text-foreground">松开以导入本地音乐</p>
                    <p class="t-callout text-muted-foreground">
                        支持音频文件或包含 .lrc 与封面图片的文件夹
                    </p>
                </div>
            </div>
        </Transition>
    </div>
</template>

<style scoped>
.drop-enter-active,
.drop-leave-active {
    transition: opacity var(--dur-2) var(--ease-out);
}

.drop-enter-from,
.drop-leave-to {
    opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
    .drop-enter-active,
    .drop-leave-active {
        transition: none;
    }
}
</style>
