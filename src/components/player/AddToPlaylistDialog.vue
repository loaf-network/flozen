<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { toast } from "vue-sonner"
import { ListPlus, Music, Plus } from "@lucide/vue"
import AppSheet from "@/components/kit/AppSheet.vue"
import AppCover from "@/components/kit/AppCover.vue"
import AppInput from "@/components/kit/AppInput.vue"
import AppButton from "@/components/kit/AppButton.vue"
import AppSpinner from "@/components/kit/AppSpinner.vue"
import AppEmpty from "@/components/kit/AppEmpty.vue"
import AppTag from "@/components/kit/AppTag.vue"
import { getMyPlaylists, addSongToPlaylist, createPlaylistAndAdd } from "@/lib/ncmActions"
import { coverUrl } from "@/lib/covers"
import { musicService, NETEASE_PROVIDER_ID, trackIdForProvider } from "@/lib/providers"
import {
    LOCAL_PROVIDER_ID,
    addSongToLocalPlaylist,
    createLocalPlaylist,
    loadLocalLibrary,
    localPlaylists,
    toLocalPlaylistSimple,
} from "@/lib/localLibrary"
import type { PlaylistSimple, SearchSong } from "@/lib/api"
import { errorText } from "@/lib/utils"

const props = defineProps<{ song: SearchSong | null }>()
const open = defineModel<boolean>("open", { default: false })

const onlinePlaylists = ref<PlaylistSimple[]>([])
const providerNames = ref<Record<string, string>>({})
const ncmAvailable = ref(false)
const ncmError = ref("")
const loading = ref(false)
const newName = ref("")
const creating = ref(false)

const localItems = computed<PlaylistSimple[]>(() => localPlaylists.map(toLocalPlaylistSimple))

const allPlaylists = computed<PlaylistSimple[]>(() => [
    ...localItems.value,
    ...onlinePlaylists.value,
])

watch(open, async (v) => {
    if (!v) return
    loading.value = true
    ncmError.value = ""
    newName.value = ""
    void loadLocalLibrary()
    try {
        const providers = await musicService.providers()
        providerNames.value = Object.fromEntries(
            providers.map((provider) => [provider.id, provider.name]),
        )
        ncmAvailable.value = providers.some((provider) => provider.id === NETEASE_PROVIDER_ID)
        if (!ncmAvailable.value) {
            onlinePlaylists.value = []
            ncmError.value = "需要安装并启用网易云音乐插件"
            return
        }
        onlinePlaylists.value = await getMyPlaylists()
    } catch {
        onlinePlaylists.value = []
        ncmError.value = "请先登录网易云账号"
    } finally {
        loading.value = false
    }
})

function providerBadge(playlist: PlaylistSimple): string {
    const providerId = playlist.providerId?.trim()
    if (!providerId) return ""
    if (providerId === LOCAL_PROVIDER_ID) return "本地"
    if (providerId === NETEASE_PROVIDER_ID) return ""
    return providerNames.value[providerId] ?? providerId
}

/** 获取歌曲在网易云下的曲目 ID：当前网易云歌曲直接取值，未来跨平台同曲可取已匹配来源。 */
function neteaseSongId(song: SearchSong): number | undefined {
    const raw = trackIdForProvider(song, NETEASE_PROVIDER_ID)
    if (raw === undefined) return undefined
    const id = typeof raw === "number" ? raw : Number(raw)
    return Number.isSafeInteger(id) && id > 0 ? id : undefined
}

async function addTo(playlist: PlaylistSimple) {
    if (!props.song) return
    if (playlist.providerId === LOCAL_PROVIDER_ID) {
        const result = addSongToLocalPlaylist(playlist.id, props.song)
        if (result === "duplicate") {
            toast.info("这首歌已在歌单中。")
            return
        }
        if (result === "added") {
            toast.success("已添加到歌单。")
            open.value = false
        }
        return
    }
    const songId = neteaseSongId(props.song)
    if (!songId) {
        toast.error("这首歌暂未匹配到网易云音源，无法加入网易云歌单。")
        return
    }
    try {
        await addSongToPlaylist(playlist.id, songId)
        toast.success("已添加到歌单。")
        open.value = false
    } catch (e) {
        const msg = errorText(e, "")
        if (msg === "not-logged-in") toast.error("请先登录网易云账号。")
        else if (msg && msg !== "add-failed") toast.error(`添加失败：${msg}。`)
        else toast.error("添加失败，请稍后重试。")
    }
}

async function createAndAdd() {
    const name = newName.value.trim()
    if (!name || !props.song) return
    creating.value = true
    try {
        if (!ncmAvailable.value) {
            const created = createLocalPlaylist(name)
            if (!created) return
            addSongToLocalPlaylist(created.id, props.song)
            toast.success(`已创建本地歌单「${name}」并添加歌曲。`)
            open.value = false
            return
        }
        const songId = neteaseSongId(props.song)
        if (!songId) {
            toast.error("这首歌暂未匹配到网易云音源，无法加入网易云歌单。")
            return
        }
        await createPlaylistAndAdd(name, songId)
        toast.success(`已创建歌单「${name}」并添加歌曲。`)
        open.value = false
    } catch (e) {
        const msg = errorText(e, "")
        if (msg === "not-logged-in") toast.error("请先登录网易云账号。")
        else if (msg && msg !== "create-failed") toast.error(`创建失败：${msg}。`)
        else toast.error("创建失败，请稍后重试。")
    } finally {
        creating.value = false
    }
}
</script>

<template>
    <AppSheet
        v-model="open"
        title="加入歌单"
        :description="song ? `将「${song.name}」添加到歌单` : ''"
        side="center"
        :width="480"
    >
        <div class="scroll-area max-h-80 overflow-y-auto pr-1">
            <div v-if="loading" class="grid place-items-center py-10">
                <AppSpinner :size="18" class="text-muted-foreground" />
            </div>

            <template v-else>
                <AppEmpty
                    v-if="!allPlaylists.length"
                    title="暂无歌单"
                    :description="ncmError || '在下方新建一个歌单'"
                >
                    <template #icon>
                        <Music :size="18" />
                    </template>
                </AppEmpty>

                <div v-else class="grid grid-cols-2 gap-2.5">
                    <button
                        v-for="p in allPlaylists"
                        :key="`${p.providerId ?? 'netease'}-${p.id}`"
                        type="button"
                        :title="p.name"
                        :aria-label="`将歌曲添加到歌单「${p.name}」`"
                        class="group flex min-h-16 min-w-0 items-center gap-2.5 rounded-md border border-border bg-muted/50 p-2.5 text-left transition-colors duration-150 hover:bg-accent"
                        @click="addTo(p)"
                    >
                        <AppCover
                            :src="coverUrl(p.coverImgUrl, 80, p.providerId)"
                            :alt="p.name"
                            rounded="sm"
                            :icon-size="18"
                            class="h-10 w-10 shrink-0"
                        />
                        <span class="min-w-0 flex-1">
                            <span
                                class="block truncate text-[13px] leading-[18px] font-medium text-foreground"
                            >
                                {{ p.name }}
                            </span>
                            <span
                                class="mt-1 flex min-w-0 items-center gap-1.5 text-[11px] leading-[14px] text-muted-foreground"
                            >
                                <span class="shrink-0 tabular-nums">{{ p.trackCount }} 首</span>
                                <AppTag v-if="providerBadge(p)">{{ providerBadge(p) }}</AppTag>
                            </span>
                        </span>
                        <ListPlus
                            :size="15"
                            class="shrink-0 text-subtle transition-colors duration-150 group-hover:text-foreground"
                            aria-hidden="true"
                        />
                    </button>
                </div>
            </template>
        </div>

        <template #footer>
            <form class="flex w-full items-center gap-2" @submit.prevent="createAndAdd">
                <AppInput
                    v-model="newName"
                    placeholder="新建歌单名称..."
                    aria-label="新建歌单名称"
                    class="min-w-0 flex-1"
                />
                <AppButton
                    type="submit"
                    size="md"
                    :loading="creating"
                    :disabled="!newName.trim()"
                    class="shrink-0"
                >
                    <template #icon>
                        <Plus :size="14" />
                    </template>
                    新建
                </AppButton>
            </form>
        </template>
    </AppSheet>
</template>
