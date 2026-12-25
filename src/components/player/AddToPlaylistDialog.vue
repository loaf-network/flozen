<script setup lang="ts">
import { ref, watch } from "vue"
import { toast } from "vue-sonner"
import { ListPlus, Music, Plus } from "@lucide/vue"
import AppSheet from "@/components/kit/AppSheet.vue"
import AppListRow from "@/components/kit/AppListRow.vue"
import AppCover from "@/components/kit/AppCover.vue"
import AppInput from "@/components/kit/AppInput.vue"
import AppButton from "@/components/kit/AppButton.vue"
import AppSpinner from "@/components/kit/AppSpinner.vue"
import AppEmpty from "@/components/kit/AppEmpty.vue"
import { getMyPlaylists, addSongToPlaylist, createPlaylistAndAdd } from "@/lib/ncmActions"
import { musicService, NETEASE_PROVIDER_ID } from "@/lib/providers"
import type { PlaylistSimple, SearchSong } from "@/lib/api"

const props = defineProps<{ song: SearchSong | null }>()
const open = defineModel<boolean>("open", { default: false })

const playlists = ref<PlaylistSimple[]>([])
const loading = ref(false)
const error = ref("")
const newName = ref("")
const creating = ref(false)

watch(open, async (v) => {
    if (!v) return
    loading.value = true
    error.value = ""
    newName.value = ""
    try {
        const providers = await musicService.providers()
        if (!providers.some((provider) => provider.id === NETEASE_PROVIDER_ID)) {
            playlists.value = []
            error.value = "需要安装并启用网易云音乐插件"
            return
        }
        playlists.value = await getMyPlaylists()
    } catch {
        error.value = "请先登录网易云账号"
    } finally {
        loading.value = false
    }
})

async function addTo(pid: number) {
    if (!props.song) return
    try {
        await addSongToPlaylist(pid, props.song.id)
        toast.success("已添加到歌单。")
        open.value = false
    } catch (e) {
        const msg = e instanceof Error ? e.message : ""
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
        await createPlaylistAndAdd(name, props.song.id)
        toast.success(`已创建歌单「${name}」并添加歌曲。`)
        open.value = false
    } catch (e) {
        const msg = e instanceof Error ? e.message : ""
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
        :width="420"
    >
        <div class="scroll-area flex max-h-72 flex-col gap-3 overflow-y-auto">
            <div v-if="loading" class="grid place-items-center py-10">
                <AppSpinner :size="18" class="text-muted-foreground" />
            </div>

            <p v-else-if="error" class="t-callout py-8 text-center text-muted-foreground">
                {{ error }}
            </p>

            <template v-else>
                <AppEmpty
                    v-if="!playlists.length"
                    title="暂无歌单"
                    description="在下方新建一个歌单"
                >
                    <template #icon>
                        <Music :size="18" />
                    </template>
                </AppEmpty>

                <AppListRow
                    v-for="p in playlists"
                    :key="p.id"
                    :title="p.name"
                    :subtitle="`${p.trackCount} 首`"
                    @click="addTo(p.id)"
                >
                    <template #leading>
                        <AppCover
                            :src="p.coverImgUrl ? `${p.coverImgUrl}?param=80y80` : null"
                            :alt="p.name"
                            rounded="sm"
                            :icon-size="16"
                            class="h-9 w-9 shrink-0"
                        />
                    </template>
                    <template #trailing>
                        <ListPlus :size="15" class="shrink-0 text-subtle" />
                    </template>
                </AppListRow>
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
