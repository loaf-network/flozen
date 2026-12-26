<script setup lang="ts">
import {
    ArrowLeft,
    CircleAlert,
    Disc3,
    ListMusic,
    LogIn,
    MoreHorizontal,
    Play,
    Plus,
    RefreshCw,
    Shuffle,
} from "@lucide/vue"
import PageHeader from "@/components/kit/PageHeader.vue"
import SectionHeader from "@/components/kit/SectionHeader.vue"
import AppButton from "@/components/kit/AppButton.vue"
import AppIconButton from "@/components/kit/AppIconButton.vue"
import AppInput from "@/components/kit/AppInput.vue"
import AppSheet from "@/components/kit/AppSheet.vue"
import AppTooltip from "@/components/kit/AppTooltip.vue"
import AppEmpty from "@/components/kit/AppEmpty.vue"
import AppSkeleton from "@/components/kit/AppSkeleton.vue"
import AppCover from "@/components/kit/AppCover.vue"
import AppMenu from "@/components/kit/AppMenu.vue"
import SongRow from "@/components/song/SongRow.vue"
import { usePlaylistDetail } from "./playlist/usePlaylistDetail"

const {
    router,
    isList,
    detailId,
    isLocalDetail,
    loggedIn,
    ncmAvailable,
    playlists,
    listLoading,
    listError,
    playlist,
    songs,
    detailLoading,
    detailError,
    showCreateSheet,
    createLocalPlaylistFlag,
    newPlaylistName,
    creatingPlaylist,
    showDeleteSheet,
    deletingPlaylist,
    coverUrl,
    glowUrl,
    creatorName,
    trackCount,
    totalDuration,
    displayPlaylists,
    isOwnPlaylist,
    isLiked,
    listDescription,
    playlistMenuItems,
    playlistCover,
    formatPlayCount,
    openCreateSheet,
    submitCreatePlaylist,
    confirmDeletePlaylist,
    loadList,
    loadDetail,
    playAll,
    shuffleAll,
    onPlay,
    onLike,
    onSongMenu,
    onPlaylistMenu,
    trackKey,
} = usePlaylistDetail()
</script>
<template>
    <div class="page relative" :data-page="isList ? 'playlists' : 'playlist-detail'">
        <!-- ── 歌单列表 ── -->
        <template v-if="isList">
            <PageHeader eyebrow="资料库" title="歌单" :description="listDescription">
                <template #actions>
                    <AppButton variant="secondary" size="sm" @click="openCreateSheet(true)">
                        <template #icon>
                            <Plus :size="14" />
                        </template>
                        新建本地歌单
                    </AppButton>
                    <AppButton
                        v-if="loggedIn && ncmAvailable"
                        variant="primary"
                        size="sm"
                        @click="openCreateSheet()"
                    >
                        <template #icon>
                            <Plus :size="14" />
                        </template>
                        新建歌单
                    </AppButton>
                    <AppTooltip v-if="loggedIn" content="刷新歌单" side="bottom">
                        <AppIconButton
                            label="刷新歌单"
                            :disabled="listLoading"
                            @click="loadList(true)"
                        >
                            <RefreshCw :size="15" :class="listLoading && 'animate-spin'" />
                        </AppIconButton>
                    </AppTooltip>
                </template>
            </PageHeader>

            <section data-section="playlists" :aria-busy="listLoading">
                <div
                    v-if="listLoading && displayPlaylists.length === 0"
                    role="status"
                    aria-label="正在加载歌单"
                    class="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
                >
                    <div v-for="i in 10" :key="i">
                        <AppSkeleton rounded="lg" class="aspect-square w-full" />
                        <AppSkeleton rounded="xs" class="mt-2 h-3 w-3/4" />
                        <AppSkeleton rounded="xs" class="mt-1 h-2.5 w-1/3" />
                    </div>
                </div>

                <div
                    v-else-if="displayPlaylists.length"
                    class="stagger grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
                >
                    <RouterLink
                        v-for="p in displayPlaylists"
                        :key="`${p.providerId ?? 'netease'}-${p.id}`"
                        :to="`/app/playlists/${p.id}`"
                        class="group block min-w-0 rounded-lg"
                        :aria-label="`打开歌单：${p.name}`"
                    >
                        <AppCover
                            :src="playlistCover(p, 400)"
                            rounded="lg"
                            class="cover-shadow aspect-square w-full transition-opacity duration-200 group-hover:opacity-90"
                        />
                        <p
                            class="mt-2 truncate text-[13px] font-medium text-foreground transition-colors duration-200 group-hover:text-primary"
                        >
                            {{ p.name }}
                        </p>
                        <p class="mt-1 text-[11px] tabular-nums text-muted-foreground">
                            {{ p.trackCount ?? 0 }} 首
                        </p>
                    </RouterLink>
                </div>

                <AppEmpty
                    v-else-if="!ncmAvailable"
                    title="需要网易云音乐插件"
                    description="歌单功能由插件提供，请先安装并启用网易云音乐插件。"
                >
                    <template #icon>
                        <ListMusic :size="20" :stroke-width="1.5" />
                    </template>
                    <template #action>
                        <AppButton variant="primary" @click="router.push('/app/settings/plugins')">
                            打开插件设置
                        </AppButton>
                    </template>
                </AppEmpty>

                <AppEmpty
                    v-else-if="!loggedIn"
                    title="尚未登录"
                    description="登录网易云账号后，这里会显示你的歌单。"
                >
                    <template #icon>
                        <LogIn :size="20" :stroke-width="1.5" />
                    </template>
                    <template #action>
                        <AppButton
                            variant="primary"
                            @click="router.push('/app/settings/plugins?account=netease')"
                        >
                            去登录
                        </AppButton>
                    </template>
                </AppEmpty>

                <AppEmpty
                    v-else-if="listError && playlists.length === 0"
                    title="歌单加载失败"
                    description="请检查网络连接后重试。"
                >
                    <template #icon>
                        <CircleAlert :size="20" :stroke-width="1.5" />
                    </template>
                    <template #action>
                        <AppButton variant="secondary" @click="loadList(true)">重试</AppButton>
                    </template>
                </AppEmpty>

                <AppEmpty
                    v-else
                    title="还没有歌单"
                    description="在网易云音乐中创建歌单后，它会出现在这里。"
                >
                    <template #icon>
                        <ListMusic :size="20" :stroke-width="1.5" />
                    </template>
                    <template #action>
                        <AppButton variant="secondary" @click="loadList(true)">刷新</AppButton>
                    </template>
                </AppEmpty>
            </section>
        </template>

        <!-- ── 歌单详情 ── -->
        <template v-else>
            <div class="mb-1">
                <AppButton
                    variant="plain"
                    size="sm"
                    class="-ml-1"
                    @click="router.push('/app/playlists')"
                >
                    <template #icon>
                        <ArrowLeft :size="14" />
                    </template>
                    全部歌单
                </AppButton>
            </div>

            <div
                v-if="detailLoading && !playlist"
                role="status"
                aria-label="正在加载歌单详情"
                class="mt-2"
            >
                <div class="flex flex-wrap items-end gap-6">
                    <AppSkeleton rounded="xl" class="h-40 w-40 shrink-0" />
                    <div class="min-w-0 flex-1 space-y-3 pb-1">
                        <AppSkeleton rounded="xs" class="h-2.5 w-10" />
                        <AppSkeleton rounded="sm" class="h-8 w-3/5" />
                        <AppSkeleton rounded="xs" class="h-3 w-2/5" />
                        <div class="flex gap-2 pt-1">
                            <AppSkeleton rounded="md" class="h-8 w-24" />
                            <AppSkeleton rounded="md" class="h-8 w-24" />
                            <AppSkeleton rounded="md" class="h-8 w-8" />
                        </div>
                    </div>
                </div>
                <div class="mt-8">
                    <div class="mb-3 flex items-baseline justify-between">
                        <AppSkeleton rounded="xs" class="h-5 w-16" />
                        <AppSkeleton rounded="xs" class="h-2.5 w-8" />
                    </div>
                    <div class="space-y-1">
                        <div v-for="i in 8" :key="i" class="flex h-12 items-center gap-3 px-2">
                            <AppSkeleton rounded="xs" class="h-2.5 w-4 shrink-0" />
                            <AppSkeleton rounded="sm" class="h-8 w-8 shrink-0" />
                            <div class="min-w-0 flex-1 space-y-1.5">
                                <AppSkeleton rounded="xs" class="h-3 w-1/3" />
                                <AppSkeleton rounded="xs" class="h-2.5 w-1/5" />
                            </div>
                            <AppSkeleton rounded="xs" class="h-2.5 w-8 shrink-0" />
                        </div>
                    </div>
                </div>
            </div>

            <AppEmpty
                v-else-if="detailError && !playlist"
                title="歌单加载失败"
                description="请检查网络连接，或稍后重试。"
                class="mt-6"
            >
                <template #icon>
                    <CircleAlert :size="20" :stroke-width="1.5" />
                </template>
                <template #action>
                    <AppButton variant="secondary" @click="loadDetail(detailId, true)">
                        重试
                    </AppButton>
                </template>
            </AppEmpty>

            <AppEmpty
                v-else-if="!ncmAvailable && !isLocalDetail"
                title="需要网易云音乐插件"
                description="歌单功能由插件提供，请先安装并启用网易云音乐插件。"
                class="mt-6"
            >
                <template #icon>
                    <ListMusic :size="20" :stroke-width="1.5" />
                </template>
                <template #action>
                    <AppButton variant="primary" @click="router.push('/app/settings/plugins')">
                        打开插件设置
                    </AppButton>
                </template>
            </AppEmpty>

            <AppEmpty
                v-else-if="!playlist"
                title="未找到该歌单"
                description="它可能已被删除或设为私密。"
            >
                <template #icon>
                    <Disc3 :size="20" :stroke-width="1.5" />
                </template>
                <template #action>
                    <AppButton variant="secondary" @click="router.push('/app/playlists')">
                        返回歌单
                    </AppButton>
                </template>
            </AppEmpty>

            <template v-else>
                <div class="playlist-hero-shell relative mt-2">
                    <section data-section="playlist-hero" class="playlist-hero">
                        <div
                            class="playlist-hero__backdrop"
                            :style="{
                                backgroundImage: glowUrl ? `url('${glowUrl}')` : 'none',
                            }"
                            aria-hidden="true"
                        />
                        <div class="playlist-hero__glass glass">
                            <AppCover
                                :src="coverUrl"
                                :alt="playlist.name"
                                rounded="xl"
                                :icon-size="36"
                                class="playlist-hero__cover"
                            />

                            <div class="playlist-hero__info">
                                <h1 class="playlist-hero__title t-display">
                                    {{ playlist.name }}
                                </h1>
                                <p class="playlist-hero__meta">
                                    <span class="truncate">{{ creatorName }}</span>
                                    <span class="playlist-hero__dot" aria-hidden="true">·</span>
                                    <span class="tabular-nums">
                                        {{ formatPlayCount(playlist.playCount) }} 次播放
                                    </span>
                                    <span class="playlist-hero__dot" aria-hidden="true">·</span>
                                    <span class="tabular-nums">{{ trackCount }} 首</span>
                                    <span class="playlist-hero__dot" aria-hidden="true">·</span>
                                    <span class="tabular-nums">{{ totalDuration }}</span>
                                </p>
                                <div class="playlist-hero__actions">
                                    <AppButton
                                        variant="primary"
                                        :disabled="!songs.length"
                                        @click="playAll"
                                    >
                                        <template #icon>
                                            <Play :size="14" fill="currentColor" />
                                        </template>
                                        播放全部
                                    </AppButton>
                                    <AppButton
                                        variant="secondary"
                                        :disabled="!songs.length"
                                        @click="shuffleAll"
                                    >
                                        <template #icon>
                                            <Shuffle :size="14" />
                                        </template>
                                        随机播放
                                    </AppButton>
                                    <AppMenu
                                        :items="playlistMenuItems"
                                        align="left"
                                        :width="176"
                                        @select="onPlaylistMenu"
                                    >
                                        <template #trigger>
                                            <AppTooltip content="更多操作" side="bottom">
                                                <AppIconButton label="更多歌单操作" size="lg">
                                                    <MoreHorizontal :size="16" />
                                                </AppIconButton>
                                            </AppTooltip>
                                        </template>
                                    </AppMenu>
                                </div>
                            </div>
                        </div>
                    </section>
                </div>

                <section data-section="tracks" class="section relative z-10 mt-8">
                    <SectionHeader title="曲目">
                        <template #trailing>
                            <span class="t-subhead tabular-nums text-subtle">
                                {{ songs.length }} 首
                            </span>
                        </template>
                    </SectionHeader>

                    <div v-if="songs.length" class="-mx-2" :class="{ stagger: songs.length <= 60 }">
                        <SongRow
                            v-for="(song, index) in songs"
                            :key="trackKey(song)"
                            :song="song"
                            :index="index"
                            :liked="isLiked(song)"
                            :removable="isOwnPlaylist"
                            show-album
                            @play="onPlay"
                            @like="onLike"
                            @menu="onSongMenu"
                        />
                    </div>

                    <AppEmpty
                        v-else
                        title="这个歌单还没有歌曲"
                        description="换一张歌单，或稍后再来看看。"
                    >
                        <template #icon>
                            <Disc3 :size="20" :stroke-width="1.5" />
                        </template>
                    </AppEmpty>
                </section>
            </template>
        </template>

        <AppSheet
            v-model="showCreateSheet"
            title="新建歌单"
            :description="
                createLocalPlaylistFlag
                    ? '创建后会立即出现在你的本地歌单列表。'
                    : '创建后会立即出现在你的歌单列表。'
            "
            side="center"
            :width="360"
        >
            <AppInput
                v-model="newPlaylistName"
                placeholder="歌单名称"
                aria-label="歌单名称"
                clearable
                @keyup.enter="submitCreatePlaylist"
            />
            <template #footer>
                <AppButton variant="secondary" size="sm" @click="showCreateSheet = false">
                    取消
                </AppButton>
                <AppButton
                    variant="primary"
                    size="sm"
                    :loading="creatingPlaylist"
                    :disabled="!newPlaylistName.trim()"
                    @click="submitCreatePlaylist"
                >
                    {{ createLocalPlaylistFlag ? "创建本地歌单" : "创建" }}
                </AppButton>
            </template>
        </AppSheet>

        <AppSheet
            v-model="showDeleteSheet"
            title="删除歌单"
            :description="playlist ? `确定删除歌单「${playlist.name}」吗？此操作不可撤销。` : ''"
            side="center"
            :width="360"
        >
            <p class="t-callout text-muted-foreground">
                歌单中的歌曲不会从音乐平台删除，但歌单本身会被永久移除。
            </p>
            <template #footer>
                <AppButton variant="secondary" size="sm" @click="showDeleteSheet = false">
                    取消
                </AppButton>
                <AppButton
                    variant="danger"
                    size="sm"
                    :loading="deletingPlaylist"
                    @click="confirmDeletePlaylist"
                >
                    删除
                </AppButton>
            </template>
        </AppSheet>
    </div>
</template>

<style scoped>
.cover-shadow {
    box-shadow: var(--shadow-1);
}

.playlist-hero-shell {
    container: playlist-hero / inline-size;
}

.playlist-hero {
    position: relative;
    overflow: hidden;
    border-radius: var(--radius-xl);
    background: var(--surface-2);
    isolation: isolate;
}

.playlist-hero__backdrop {
    position: absolute;
    inset: -35%;
    background-position: center;
    background-size: cover;
    filter: blur(64px) saturate(1.4);
    opacity: 0.55;
    pointer-events: none;
    transform: translateZ(0);
}

.playlist-hero__glass {
    position: relative;
    display: flex;
    align-items: center;
    gap: 24px;
    padding: 24px;
    border: 1px solid var(--sep);
    border-radius: inherit;
    box-shadow: var(--shadow-1);
}

.playlist-hero__cover {
    flex: none;
    width: 160px;
    aspect-ratio: 1;
    box-shadow: var(--shadow-2);
}

.playlist-hero__info {
    display: flex;
    flex-direction: column;
    align-self: stretch;
    min-width: 0;
    flex: 1;
}

.playlist-hero__title {
    display: -webkit-box;
    max-width: 38rem;
    overflow: hidden;
    overflow-wrap: anywhere;
    color: var(--fg);
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
}

.playlist-hero__meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
    margin-top: 8px;
    margin-bottom: auto;
    color: var(--fg-2);
    font-size: 12px;
    line-height: 17px;
}

.playlist-hero__dot {
    color: var(--fg-3);
}

.playlist-hero__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-top: 16px;
}

@container playlist-hero (max-width: 560px) {
    .playlist-hero__glass {
        padding: 18px;
        flex-wrap: wrap;
        align-items: flex-start;
        gap: 18px;
    }

    .playlist-hero__cover {
        width: 128px;
    }

    .playlist-hero__info {
        flex: 1 1 220px;
    }
}

@container playlist-hero (max-width: 400px) {
    .playlist-hero__cover {
        width: 104px;
    }

    .playlist-hero__info {
        flex-basis: 100%;
    }
}

@media (prefers-reduced-transparency: reduce) {
    .playlist-hero__backdrop {
        display: none;
    }
}
</style>
