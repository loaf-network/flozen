import type { Component, Ref } from "vue"
import {
    Captions,
    FileMusic,
    Home,
    Info,
    Layers,
    ListMusic,
    Monitor,
    Moon,
    Music2,
    Palette,
    Puzzle,
    Rows3,
    Rows4,
    Search,
    Settings,
    Square,
    Sun,
    Zap,
    ZapOff,
} from "@lucide/vue"
import {
    ACCENTS,
    setAccent,
    setDensity,
    setGlass,
    setMotion,
    setTheme,
    type AccentId,
    type Density,
    type ThemeMode,
} from "@/lib/store"

/** 外观快捷设置定义（主题 / 材质 / 动效 / 密度 / 强调色） */
export interface BuiltInDef {
    id: string
    title: string
    description: string
    icon: Component
    keywords: string[]
    active: () => boolean
    /** 执行成功后的无障碍播报文案 */
    done: string
    /** 强调色色板：按当前亮暗解析实际颜色 */
    swatch?: () => string
    run: () => Promise<void> | void
}

/** 快速导航目标 */
export interface NavDef {
    id: string
    title: string
    description: string
    icon: Component
    to: string
    routeNames: string[]
    keywords: string[]
    /** 仅当存在当前歌曲时展示（正在播放页） */
    onlyWithSong?: boolean
}

export type OptionKind = "song" | "nav" | "builtin" | "plugin"

export interface PaletteOption {
    key: string
    kind: OptionKind
    title: string
    subtitle: string
    icon: Component
    cover?: string
    coverAlt?: string
    swatch?: string
    /** 命令项暴露给测试 / Agent 的 data-cmd 标识 */
    cmd?: string
    keywords?: string[]
    active?: boolean
    run: () => Promise<void> | void
}

export interface PaletteSection {
    key: string
    label: string
    /** 该分组首项在扁平列表中的下标 */
    start: number
    options: PaletteOption[]
}

export interface PaletteAppearanceState {
    themeMode: Ref<ThemeMode>
    accent: Ref<AccentId>
    glass: Ref<boolean>
    motion: Ref<boolean>
    density: Ref<Density>
}

export const NAV_DEFS: NavDef[] = [
    {
        id: "nav-home",
        title: "首页",
        description: "发现与推荐",
        icon: Home,
        to: "/app",
        routeNames: ["home"],
        keywords: ["首页", "主页", "推荐", "home"],
    },
    {
        id: "nav-search",
        title: "搜索",
        description: "搜索歌曲、歌手、专辑",
        icon: Search,
        to: "/app/search",
        routeNames: ["search"],
        keywords: ["搜索", "查找", "search"],
    },
    {
        id: "nav-local",
        title: "本地音乐",
        description: "播放与管理本地音频、封面与歌词",
        icon: FileMusic,
        to: "/app/local",
        routeNames: ["local-music"],
        keywords: ["本地", "本地音乐", "本地文件", "local", "导入"],
    },
    {
        id: "nav-playlists",
        title: "歌单",
        description: "浏览与管理我的歌单",
        icon: ListMusic,
        to: "/app/playlists",
        routeNames: ["playlists", "playlist-detail"],
        keywords: ["歌单", "音乐库", "playlist", "library"],
    },
    {
        id: "nav-settings",
        title: "设置",
        description: "外观、隐私、工具箱与账号",
        icon: Settings,
        to: "/app/settings",
        routeNames: ["settings"],
        keywords: ["设置", "偏好", "settings", "preferences"],
    },
    {
        id: "nav-appearance",
        title: "外观设置",
        description: "主题、强调色、材质与自定义样式",
        icon: Palette,
        to: "/app/settings/appearance",
        routeNames: ["settings-appearance"],
        keywords: ["外观", "外观设置", "appearance"],
    },
    {
        id: "nav-plugins",
        title: "插件",
        description: "已安装插件与插件命令",
        icon: Puzzle,
        to: "/app/settings/plugins",
        routeNames: ["settings-plugins"],
        keywords: ["插件", "扩展", "plugins"],
    },
    {
        id: "nav-taskbar-lyrics",
        title: "任务栏歌词",
        description: "Windows 11 任务栏歌词显示设置",
        icon: Captions,
        to: "/app/settings/taskbar-lyrics",
        routeNames: ["settings-taskbar-lyrics"],
        keywords: ["任务栏歌词", "桌面歌词", "歌词", "taskbar"],
    },
    {
        id: "nav-about",
        title: "关于",
        description: "版本与开源信息",
        icon: Info,
        to: "/app/settings/about",
        routeNames: ["settings-about"],
        keywords: ["关于", "版本", "about"],
    },
    {
        id: "nav-player",
        title: "正在播放",
        description: "全屏歌词与播放控制",
        icon: Music2,
        to: "/player",
        routeNames: ["player"],
        keywords: ["正在播放", "播放页", "歌词", "player"],
        onlyWithSong: true,
    },
]

export function createBuiltInDefs(
    state: PaletteAppearanceState,
    isDarkTheme: () => boolean,
): BuiltInDef[] {
    const { themeMode, accent, glass, motion, density } = state
    return [
        {
            id: "theme-light",
            title: "主题：亮色",
            description: "始终使用亮色界面",
            icon: Sun,
            keywords: ["主题", "亮色", "浅色", "theme", "light", "外观"],
            active: () => themeMode.value === "light",
            done: "主题已切换为亮色",
            run: () => setTheme("light"),
        },
        {
            id: "theme-dark",
            title: "主题：暗色",
            description: "始终使用暗色界面",
            icon: Moon,
            keywords: ["主题", "暗色", "深色", "theme", "dark", "外观"],
            active: () => themeMode.value === "dark",
            done: "主题已切换为暗色",
            run: () => setTheme("dark"),
        },
        {
            id: "theme-auto",
            title: "主题：跟随系统",
            description: "随系统外观自动切换亮暗",
            icon: Monitor,
            keywords: ["主题", "跟随系统", "自动", "theme", "auto", "外观"],
            active: () => themeMode.value === "auto",
            done: "主题已切换为跟随系统",
            run: () => setTheme("auto"),
        },
        {
            id: "glass-on",
            title: "材质：液态玻璃",
            description: "开启液态玻璃材质效果",
            icon: Layers,
            keywords: ["材质", "玻璃", "液态", "开启", "glass", "liquid", "on", "外观"],
            active: () => glass.value,
            done: "液态玻璃已开启",
            run: () => setGlass(true),
        },
        {
            id: "glass-off",
            title: "材质：关闭",
            description: "关闭材质效果，使用实色台面",
            icon: Square,
            keywords: ["材质", "玻璃", "关闭", "实色", "glass", "off", "外观"],
            active: () => !glass.value,
            done: "材质效果已关闭",
            run: () => setGlass(false),
        },
        {
            id: "motion-on",
            title: "动效：开启",
            description: "启用界面过渡与微动效",
            icon: Zap,
            keywords: ["动效", "动画", "开启", "motion", "on", "外观"],
            active: () => motion.value,
            done: "界面动效已开启",
            run: () => setMotion(true),
        },
        {
            id: "motion-off",
            title: "动效：关闭",
            description: "关闭界面过渡与动效",
            icon: ZapOff,
            keywords: ["动效", "动画", "关闭", "motion", "off", "外观"],
            active: () => !motion.value,
            done: "界面动效已关闭",
            run: () => setMotion(false),
        },
        {
            id: "density-comfortable",
            title: "信息密度：舒适",
            description: "更宽松的间距与行高",
            icon: Rows3,
            keywords: ["密度", "信息密度", "舒适", "标准", "density", "comfortable", "外观"],
            active: () => density.value === "comfortable",
            done: "信息密度已切换为舒适",
            run: () => setDensity("comfortable"),
        },
        {
            id: "density-compact",
            title: "信息密度：紧凑",
            description: "更紧凑的列表与间距",
            icon: Rows4,
            keywords: ["密度", "信息密度", "紧凑", "density", "compact", "外观"],
            active: () => density.value === "compact",
            done: "信息密度已切换为紧凑",
            run: () => setDensity("compact"),
        },
        ...(Object.keys(ACCENTS) as AccentId[]).map<BuiltInDef>((id) => ({
            id: `accent-${id}`,
            title: `强调色：${ACCENTS[id].label}`,
            description: "切换界面强调色",
            icon: Palette,
            keywords: ["强调色", "主题色", "accent", id],
            active: () => accent.value === id,
            done: `强调色已切换为${ACCENTS[id].label}`,
            swatch: () => ACCENTS[id][isDarkTheme() ? "dark" : "light"],
            run: () => setAccent(id),
        })),
    ]
}
