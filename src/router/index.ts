import { createRouter, createWebHashHistory } from "vue-router"

const router = createRouter({
    history: createWebHashHistory(),
    routes: [
        {
            path: "/",
            name: "splash",
            component: () => import("@/pages/Splash.vue"),
        },
        {
            path: "/landing",
            name: "landing",
            component: () => import("@/pages/Landing.vue"),
        },
        {
            path: "/app",
            component: () => import("@/components/shell/AppLayout.vue"),
            children: [
                {
                    path: "",
                    name: "home",
                    component: () => import("@/pages/Home.vue"),
                },
                {
                    path: "discover",
                    redirect: { name: "home" },
                },
                {
                    path: "search",
                    name: "search",
                    component: () => import("@/pages/Search.vue"),
                },
                {
                    path: "local",
                    name: "local-music",
                    component: () => import("@/pages/LocalMusic.vue"),
                },
                {
                    path: "settings",
                    name: "settings",
                    component: () => import("@/pages/Settings.vue"),
                },
                {
                    path: "settings/loaf",
                    name: "settings-loaf",
                    component: () => import("@/pages/settings/LNProfile.vue"),
                },
                {
                    path: "settings/appearance",
                    name: "settings-appearance",
                    component: () => import("@/pages/settings/Appearance.vue"),
                },
                {
                    path: "settings/audio",
                    name: "settings-audio",
                    component: () => import("@/pages/settings/Audio.vue"),
                },
                {
                    path: "settings/listening-stats",
                    name: "settings-listening-stats",
                    component: () => import("@/pages/settings/ListeningStats.vue"),
                },
                {
                    path: "settings/privacy",
                    name: "settings-privacy",
                    component: () => import("@/pages/settings/Privacy.vue"),
                },
                {
                    path: "settings/toolbox",
                    name: "settings-toolbox",
                    component: () => import("@/pages/settings/Toolbox.vue"),
                },
                {
                    path: "settings/taskbar-lyrics",
                    name: "settings-taskbar-lyrics",
                    component: () => import("@/pages/settings/TaskbarLyrics.vue"),
                },
                {
                    path: "settings/plugins",
                    name: "settings-plugins",
                    component: () => import("@/pages/settings/Plugins.vue"),
                },
                {
                    path: "settings/about",
                    name: "settings-about",
                    component: () => import("@/pages/settings/About.vue"),
                },
                {
                    path: "playlists",
                    name: "playlists",
                    component: () => import("@/pages/PlaylistDetail.vue"),
                },
                {
                    path: "playlists/:id",
                    name: "playlist-detail",
                    component: () => import("@/pages/PlaylistDetail.vue"),
                },
            ],
        },
        {
            path: "/player",
            name: "player",
            component: () => import("@/pages/Player.vue"),
        },
    ],
})

export default router
