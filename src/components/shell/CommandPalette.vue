<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue"
import { useRoute, useRouter } from "vue-router"
import { ListMusic, Music2, Pause, Play, Puzzle, Search, SkipBack, SkipForward } from "@lucide/vue"
import { toast } from "vue-sonner"
import type { SearchSong } from "@/lib/api"
import { musicService, trackToSearchSong } from "@/lib/providers"
import {
    getAppearance,
    getThemeSync,
    loadConfig,
    type AccentId,
    type Density,
    type ThemeMode,
} from "@/lib/store"
import { next, play, playHistory, playQueue, player, prev, toggle } from "@/lib/player"
import { trackCover } from "@/lib/covers"
import { trackKey } from "@/lib/providers"
import { webUiManager, type WebPluginCommand } from "@/lib/plugins"
import AppSpinner from "@/components/kit/AppSpinner.vue"
import CommandPaletteItem from "./CommandPaletteItem.vue"
import {
    NAV_DEFS,
    createBuiltInDefs,
    type BuiltInDef,
    type PaletteOption,
    type PaletteSection,
} from "./commandPaletteData"

const props = defineProps<{ returnFocus: HTMLElement | null }>()
const open = defineModel<boolean>({ default: false })

const route = useRoute()
const router = useRouter()

const isMac =
    typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.platform ?? "")

const query = ref("")
const results = ref<SearchSong[]>([])
const searchError = ref("")
const loading = ref(false)
const cursor = ref(0)
const input = ref<HTMLInputElement>()
const panel = ref<HTMLElement>()
/** 命令执行后自增，驱动「当前」标记与色板重算 */
const stateTick = ref(0)
/** 保持面板打开的命令执行后用于 aria-live 播报 */
const announcement = ref("")

const initialAppearance = getAppearance()
const themeMode = ref<ThemeMode>(getThemeSync())
const accent = ref<AccentId>(initialAppearance.accent)
const glass = ref(initialAppearance.glass)
const motion = ref(initialAppearance.motion)
const density = ref<Density>(initialAppearance.density)

let timer: number | undefined
let seq = 0

function isDarkTheme() {
    return document.documentElement.classList.contains("dark")
}

function syncState() {
    const appearance = getAppearance()
    themeMode.value = getThemeSync()
    accent.value = appearance.accent
    glass.value = appearance.glass
    motion.value = appearance.motion
    density.value = appearance.density
    stateTick.value += 1
}

/** 通知外观设置页同步本地面板状态（若该页仍在后台挂载） */
function notifyAppearance() {
    window.dispatchEvent(
        new CustomEvent("flozen:appearance-sync", {
            detail: {
                theme: themeMode.value,
                accent: accent.value,
                glass: glass.value,
                motion: motion.value,
                density: density.value,
            },
        }),
    )
}

const builtInDefs = createBuiltInDefs({ themeMode, accent, glass, motion, density }, isDarkTheme)

const items = computed<SearchSong[]>(() =>
    query.value.trim() ? results.value : playHistory.slice(0, 5).map((entry) => entry.song),
)

const pluginCommands = computed<WebPluginCommand[]>(() => {
    const keyword = query.value.trim().toLowerCase()
    return webUiManager.commands.value
        .filter(
            (command) =>
                !keyword ||
                command.title.toLowerCase().includes(keyword) ||
                command.description?.toLowerCase().includes(keyword),
        )
        .slice(0, 4)
})

/** 播放控制（标题随播放状态变化，单独构建） */
const playbackOptions = computed<PaletteOption[]>(() => {
    const song = player.currentSong
    const nowPlaying = song
        ? `${song.name} · ${song.ar.map((artist) => artist.name).join(" / ")}`
        : "当前没有歌曲"
    return [
        {
            key: "playback-toggle",
            kind: "builtin",
            title: player.playing ? "暂停播放" : "继续播放",
            subtitle: nowPlaying,
            icon: player.playing ? Pause : Play,
            cmd: "playback-toggle",
            keywords: ["播放", "暂停", "继续", "play", "pause", "resume", "toggle"],
            run: () => {
                open.value = false
                toggle()
            },
        },
        {
            key: "playback-next",
            kind: "builtin",
            title: "下一首",
            subtitle: "切换到播放队列中的下一首",
            icon: SkipForward,
            cmd: "playback-next",
            keywords: ["下一首", "切歌", "next", "skip"],
            run: () => {
                open.value = false
                next()
            },
        },
        {
            key: "playback-prev",
            kind: "builtin",
            title: "上一首",
            subtitle: "切换到播放队列中的上一首",
            icon: SkipBack,
            cmd: "playback-prev",
            keywords: ["上一首", "切歌", "prev", "previous"],
            run: () => {
                open.value = false
                prev()
            },
        },
        {
            key: "playback-queue",
            kind: "builtin",
            title: "打开播放队列",
            subtitle: "查看当前播放队列",
            icon: ListMusic,
            cmd: "open-queue",
            keywords: ["队列", "播放队列", "queue", "list"],
            run: async () => {
                open.value = false
                await nextTick()
                window.dispatchEvent(new CustomEvent("flozen:open-queue"))
            },
        },
    ]
})

/** 按分组构建统一选项列表；扁平下标用于键盘光标与 aria-activedescendant */
const sections = computed<PaletteSection[]>(() => {
    void stateTick.value
    const keyword = query.value.trim().toLowerCase()
    const matches = (texts: string[]) =>
        !keyword || texts.some((text) => text.toLowerCase().includes(keyword))
    const out: PaletteSection[] = []
    let start = 0
    const push = (key: string, label: string, options: PaletteOption[]) => {
        if (options.length === 0) return
        out.push({ key, label, start, options })
        start += options.length
    }

    const navOptions: PaletteOption[] = NAV_DEFS.filter(
        (nav) => !nav.onlyWithSong || Boolean(player.currentSong),
    )
        .filter((nav) => matches([nav.title, nav.description, ...nav.keywords]))
        .map((nav) => ({
            key: nav.id,
            kind: "nav" as const,
            title: nav.title,
            subtitle: "",
            icon: nav.icon,
            cmd: nav.id,
            active: nav.routeNames.includes(String(route.name)),
            run: () => {
                open.value = false
                void router.push(nav.to)
            },
        }))

    const songOptions: PaletteOption[] = items.value.map((song) => ({
        key: `song-${trackKey(song)}`,
        kind: "song" as const,
        title: song.name,
        subtitle: song.ar.map((artist) => artist.name).join(" / "),
        icon: Music2,
        cover: trackCover(song, 80),
        coverAlt: song.al.name,
        run: () => choose(song),
    }))

    const appearanceOptions: PaletteOption[] = builtInDefs
        .filter((command) => matches([command.title, command.description, ...command.keywords]))
        .map((command) => ({
            key: command.id,
            kind: "builtin" as const,
            title: command.title,
            subtitle: "",
            icon: command.icon,
            swatch: command.swatch?.(),
            cmd: command.id,
            active: command.active(),
            run: () => runBuiltIn(command),
        }))

    const playbackMatched = playbackOptions.value.filter((option) =>
        matches([option.title, option.subtitle, ...(option.keywords ?? [])]),
    )

    const pluginOptions: PaletteOption[] = pluginCommands.value.map((command) => ({
        key: `plugin-${command.key}`,
        kind: "plugin" as const,
        title: command.title,
        subtitle: command.description ?? "插件命令",
        icon: Puzzle,
        cmd: `plugin:${command.key}`,
        run: () => runPluginCommand(command),
    }))

    const rawKeyword = query.value.trim()
    const searchAllOptions: PaletteOption[] = rawKeyword
        ? [
              {
                  key: "search-all",
                  kind: "nav" as const,
                  title: `在搜索页搜索“${rawKeyword}”`,
                  subtitle: "打开完整搜索结果",
                  icon: Search,
                  cmd: "search-all",
                  run: () => {
                      open.value = false
                      void router.push({ path: "/app/search", query: { q: rawKeyword } })
                  },
              },
          ]
        : []

    if (keyword) {
        // 有查询时命令优先：输入「主题」「插件」等词时快速设置/导航不被歌曲结果压到折叠线下
        push("nav", "快速导航", navOptions)
        push("appearance", "外观快捷", appearanceOptions)
        push("playback", "播放控制", playbackMatched)
        push("plugins", "插件命令", pluginOptions)
        push("songs", "搜索结果", songOptions)
        push("search-all", "搜索", searchAllOptions)
    } else {
        // 默认视图保持精简：外观快捷命令交给关键词触发，避免一打开就被设置项淹没
        push("nav", "快速导航", navOptions)
        push("songs", "最近播放", songOptions)
        push("playback", "播放控制", playbackMatched)
        push("plugins", "插件命令", pluginOptions.slice(0, 3))
    }

    return out
})

const flatOptions = computed<PaletteOption[]>(() =>
    sections.value.flatMap((section) => section.options),
)
const totalCount = computed(() => flatOptions.value.length)

/** 光标夹紧到有效范围（搜索结果异步到达后列表可能变短） */
const activeIndex = computed(() => Math.min(cursor.value, Math.max(totalCount.value - 1, 0)))
const activeOptionId = computed(() =>
    totalCount.value > 0 ? `cmdk-opt-${activeIndex.value}` : undefined,
)

const listState = computed(() =>
    loading.value ? "loading" : totalCount.value > 0 ? "ready" : "empty",
)

/** aria-live 播报：命令执行结果优先，其次结果数 */
const liveText = computed(() => {
    if (announcement.value) return announcement.value
    if (loading.value) return "正在搜索"
    if (searchError.value) return searchError.value
    const total = totalCount.value
    const keyword = query.value.trim()
    if (total === 0) return keyword ? "没有找到相关歌曲或命令" : "还没有播放记录"
    return keyword ? `找到 ${total} 个结果` : `共 ${total} 项`
})

watch(open, async (value) => {
    if (!value) {
        ++seq
        window.clearTimeout(timer)
        query.value = ""
        results.value = []
        searchError.value = ""
        loading.value = false
        cursor.value = 0
        announcement.value = ""
        const trigger = props.returnFocus
        await nextTick() // 应用解除 inert 之后再还原触发器焦点。
        if (!open.value) trigger?.focus({ preventScroll: true })
        return
    }
    syncState()
    announcement.value = ""
    searchError.value = ""
    cursor.value = 0
    await nextTick()
    if (open.value) input.value?.focus({ preventScroll: true })
})

watch(query, (value) => {
    window.clearTimeout(timer)
    const current = ++seq
    cursor.value = 0
    announcement.value = ""
    searchError.value = ""
    results.value = []
    const keyword = value.trim()
    loading.value = Boolean(keyword)
    // 防抖 180ms：既不过度请求，也避免逐字闪烁
    if (keyword) timer = window.setTimeout(() => void search(keyword, current), 180)
})

async function search(keyword: string, current: number) {
    searchError.value = ""
    try {
        const providers = await musicService.providers()
        if (current !== seq) return
        if (!providers.length) {
            results.value = []
            searchError.value = "暂无可用音源，请先在设置中启用音乐插件"
            return
        }
        let preferred = ""
        try {
            preferred = (await loadConfig()).defaultProviderId
        } catch {
            preferred = ""
        }
        if (current !== seq) return
        const providerId = providers.some((provider) => provider.id === preferred)
            ? preferred
            : providers[0].id
        const res = await musicService.search(providerId, keyword, { limit: 8, offset: 0 })
        if (current !== seq) return
        results.value = res.tracks.map(trackToSearchSong)
    } catch {
        if (current === seq) {
            results.value = []
            searchError.value = "搜索失败，请稍后重试"
        }
    } finally {
        if (current === seq) loading.value = false
    }
}

function scrollToCursor() {
    const el = panel.value?.querySelector<HTMLElement>(`[data-cmd-index="${activeIndex.value}"]`)
    el?.scrollIntoView({ block: "nearest" })
}

function move(step: number) {
    const total = flatOptions.value.length
    if (total === 0) return
    cursor.value = (activeIndex.value + step + total) % total
    scrollToCursor()
}

function moveEdge(edge: "start" | "end") {
    const total = flatOptions.value.length
    if (total === 0) return
    cursor.value = edge === "start" ? 0 : total - 1
    scrollToCursor()
}

async function execute(option: PaletteOption | undefined) {
    if (!option) return
    await option.run()
}

async function choose(song: SearchSong) {
    const list = items.value
    const index = list.findIndex((item) => trackKey(item) === trackKey(song))
    const fromSearch = Boolean(query.value.trim()) && list.length > 1
    open.value = false
    if (fromSearch) await playQueue(list, Math.max(index, 0))
    else await play(song)
}

/** 外观快捷设置：保持面板打开，即时生效并更新「当前」标记 */
async function runBuiltIn(command: BuiltInDef) {
    try {
        await command.run()
        syncState()
        notifyAppearance()
        announcement.value = command.done
        input.value?.focus({ preventScroll: true })
    } catch (error) {
        syncState()
        notifyAppearance()
        toast.error(`操作失败：${error instanceof Error ? error.message : String(error)}`)
    }
}

async function runPluginCommand(command: WebPluginCommand) {
    open.value = false
    try {
        await command.run()
    } catch (error) {
        toast.error(`插件命令执行失败：${error instanceof Error ? error.message : String(error)}`)
    }
}

function onKeydown(e: KeyboardEvent) {
    if (e.isComposing) return
    if (e.key === "Tab") {
        // 组合框模式：焦点始终留在输入框，Tab 不离开面板
        e.preventDefault()
        input.value?.focus({ preventScroll: true })
        return
    }
    if (e.key === "Escape") {
        e.preventDefault()
        open.value = false
        return
    }
    if (e.key === "ArrowDown") {
        e.preventDefault()
        move(1)
        return
    }
    if (e.key === "ArrowUp") {
        e.preventDefault()
        move(-1)
        return
    }
    if (e.key === "Home") {
        e.preventDefault()
        moveEdge("start")
        return
    }
    if (e.key === "End") {
        e.preventDefault()
        moveEdge("end")
        return
    }
    if (e.key === "Enter") {
        e.preventDefault()
        void execute(flatOptions.value[activeIndex.value])
    }
}

onBeforeUnmount(() => window.clearTimeout(timer))
</script>

<template>
    <Teleport to="body">
        <Transition name="cmdk">
            <div
                v-if="open"
                class="fixed inset-0 z-[420] flex items-start justify-center px-6 pt-[14vh]"
            >
                <div class="cmdk-scrim absolute inset-0" @click="open = false" />

                <div
                    ref="panel"
                    role="dialog"
                    aria-modal="true"
                    aria-label="全局搜索与快速导航"
                    tabindex="-1"
                    class="cmdk-panel relative flex w-full max-w-[560px] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-3 outline-none"
                    @keydown="onKeydown"
                >
                    <div class="cmdk-search">
                        <Search
                            :size="16"
                            :stroke-width="1.7"
                            class="shrink-0 text-subtle"
                            aria-hidden="true"
                        />
                        <input
                            ref="input"
                            v-model="query"
                            type="text"
                            class="cmdk-input"
                            role="combobox"
                            placeholder="搜索歌曲、歌手、专辑或命令"
                            aria-label="搜索歌曲、歌手、专辑或命令"
                            aria-autocomplete="list"
                            aria-expanded="true"
                            aria-controls="cmdk-listbox"
                            :aria-activedescendant="activeOptionId"
                            autocomplete="off"
                            spellcheck="false"
                        />
                        <AppSpinner v-if="loading" :size="14" class="text-subtle" />
                    </div>

                    <div class="hairline-b" />

                    <div
                        id="cmdk-listbox"
                        role="listbox"
                        aria-label="搜索结果与命令"
                        class="cmdk-list scroll-area"
                        :data-state="listState"
                    >
                        <div
                            v-for="section in sections"
                            :key="section.key"
                            role="group"
                            :aria-label="section.label"
                            class="cmdk-group"
                        >
                            <p class="cmdk-label" aria-hidden="true">{{ section.label }}</p>

                            <CommandPaletteItem
                                v-for="(option, i) in section.options"
                                :key="option.key"
                                :option="option"
                                :index="section.start + i"
                                :active="section.start + i === activeIndex"
                                @hover="cursor = $event"
                                @select="execute"
                            />
                        </div>
                    </div>

                    <!-- 空态放在 listbox 之外，保持 listbox 内只有 option / group -->
                    <p v-if="loading && totalCount === 0" class="cmdk-empty">正在搜索…</p>
                    <p v-else-if="totalCount === 0" class="cmdk-empty">
                        {{
                            searchError ||
                            (query.trim()
                                ? "没有找到相关歌曲或命令"
                                : "还没有播放记录，试着搜索一首")
                        }}
                    </p>

                    <div class="cmdk-footer">
                        <span class="cmdk-footer-hint">↑↓ 选择 · ↵ 执行 · Esc 关闭</span>
                        <span class="cmdk-kbd-group" aria-hidden="true">
                            <template v-if="isMac">
                                <kbd class="cmdk-kbd">⌘</kbd>
                                <kbd class="cmdk-kbd">K</kbd>
                            </template>
                            <template v-else>
                                <kbd class="cmdk-kbd">Ctrl</kbd>
                                <kbd class="cmdk-kbd">K</kbd>
                            </template>
                            <span class="cmdk-kbd-label">关闭</span>
                        </span>
                    </div>

                    <p class="sr-only" role="status" aria-live="polite">{{ liveText }}</p>
                </div>
            </div>
        </Transition>
    </Teleport>
</template>

<style scoped>
.cmdk-scrim {
    background: var(--scrim);
}

.cmdk-panel {
    transform-origin: top center;
}

.cmdk-search {
    display: flex;
    align-items: center;
    gap: 12px;
    height: 48px;
    flex-shrink: 0;
    padding: 0 14px;
}

.cmdk-input {
    flex: 1;
    min-width: 0;
    height: 100%;
    border: 0;
    background: transparent;
    color: var(--fg);
    font-size: 14px;
    line-height: 20px;
    outline: none;
}

.cmdk-input::placeholder {
    color: var(--fg-3);
}

.cmdk-list {
    max-height: min(60vh, 480px);
    overflow-y: auto;
    padding: 6px;
}

.cmdk-group + .cmdk-group {
    margin-top: 2px;
}

.cmdk-label {
    padding: 8px 8px 4px;
    font-size: 11px;
    font-weight: 500;
    line-height: 16px;
    letter-spacing: 0.02em;
    color: var(--fg-3);
}

.cmdk-group:first-child .cmdk-label {
    padding-top: 4px;
}

.cmdk-empty {
    padding: 24px 12px;
    text-align: center;
    font-size: 13px;
    line-height: 20px;
    color: var(--fg-2);
}

.cmdk-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    flex-shrink: 0;
    padding: 9px 14px;
    border-top: 1px solid var(--sep);
    font-size: 12px;
    line-height: 18px;
    color: var(--fg-3);
}

.cmdk-footer-hint {
    white-space: nowrap;
}

.cmdk-kbd-group {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
}

.cmdk-kbd {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 20px;
    height: 20px;
    padding: 0 5px;
    border-radius: 5px;
    background: var(--surface-2);
    box-shadow: inset 0 0 0 1px var(--sep);
    color: var(--fg-2);
    font-family: var(--font-mono);
    font-size: 11px;
    font-weight: 500;
    line-height: 1;
}

.cmdk-kbd-label {
    margin-left: 2px;
}

.cmdk-enter-active,
.cmdk-leave-active {
    transition: opacity var(--dur-2) var(--ease-out);
}

.cmdk-leave-active {
    pointer-events: none;
}

.cmdk-enter-active .cmdk-panel {
    transition: transform var(--dur-3) var(--ease-out);
}

.cmdk-leave-active .cmdk-panel {
    transition: transform var(--dur-2) var(--ease-out);
}

.cmdk-enter-from,
.cmdk-leave-to {
    opacity: 0;
}

.cmdk-enter-from .cmdk-panel {
    transform: translateY(-8px) scale(0.98);
}

.cmdk-leave-to .cmdk-panel {
    transform: translateY(-4px);
}

@media (prefers-reduced-motion: reduce) {
    .cmdk-enter-active,
    .cmdk-leave-active,
    .cmdk-enter-active .cmdk-panel,
    .cmdk-leave-active .cmdk-panel {
        transition: none;
    }
}
</style>
