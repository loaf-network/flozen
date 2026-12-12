<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, watch } from "vue"
import AppCard from "@/components/kit/AppCard.vue"
import { webUiManager } from "@/lib/plugins"

const sections = computed(() => webUiManager.sections.value)
const errors = computed(() => Object.entries(webUiManager.errors.value))
const hosts = new Map<string, HTMLElement>()
const mounted = new Map<string, () => void>()
const pending = new Set<string>()
let generation = 0

function setHost(key: string, element: unknown) {
    if (element instanceof HTMLElement) hosts.set(key, element)
    else hosts.delete(key)
}

function cleanupAll() {
    for (const cleanup of mounted.values()) cleanup()
    mounted.clear()
    hosts.clear()
    pending.clear()
}

async function syncMounts() {
    const token = ++generation
    await nextTick()
    const active = new Set(sections.value.map((section) => section.key))
    for (const [key, cleanup] of mounted) {
        if (active.has(key)) continue
        cleanup()
        mounted.delete(key)
    }
    for (const section of sections.value) {
        const host = hosts.get(section.key)
        if (!host || mounted.has(section.key) || pending.has(section.key)) continue
        pending.add(section.key)
        try {
            const cleanup = await section.mount(host)
            if (token !== generation) {
                if (typeof cleanup === "function") cleanup()
                continue
            }
            mounted.set(section.key, typeof cleanup === "function" ? cleanup : () => {})
        } catch (error) {
            console.warn(`[Flozen] 界面插件 ${section.pluginId} 的设置区块加载失败`, error)
            host.textContent = "插件界面加载失败。"
        } finally {
            pending.delete(section.key)
        }
    }
}

onMounted(async () => {
    try {
        await webUiManager.refresh()
    } catch (error) {
        console.warn("[Flozen] 读取界面插件失败", error)
    }
    await syncMounts()
})

watch(sections, () => void syncMounts(), { flush: "post" })

onBeforeUnmount(cleanupAll)
</script>

<template>
    <section v-if="errors.length" class="section" data-section="web-plugin-errors">
        <h2 class="t-subhead mb-3 text-muted-foreground">界面扩展异常</h2>
        <div class="space-y-3">
            <AppCard v-for="[pluginId, message] in errors" :key="pluginId" :padded="false">
                <div class="px-4 py-3.5">
                    <h3 class="t-headline text-foreground">{{ pluginId }}</h3>
                    <p class="mt-1 break-all text-[11px] leading-4 text-muted-foreground">
                        {{ message }}
                    </p>
                </div>
            </AppCard>
        </div>
    </section>
    <section v-if="sections.length" class="section" data-section="web-plugin-settings">
        <h2 class="t-subhead mb-3 text-muted-foreground">界面扩展</h2>
        <div class="space-y-3">
            <AppCard v-for="section in sections" :key="section.key" :padded="false">
                <div class="px-4 py-3.5">
                    <h3 class="t-headline text-foreground">{{ section.title }}</h3>
                    <p
                        v-if="section.description"
                        class="mt-1 text-[11px] leading-4 text-muted-foreground"
                    >
                        {{ section.description }}
                    </p>
                    <div
                        :ref="(element) => setHost(section.key, element)"
                        class="mt-3 text-[12px] leading-5 text-foreground"
                        :data-plugin-section="section.key"
                    ></div>
                </div>
            </AppCard>
        </div>
    </section>
</template>
