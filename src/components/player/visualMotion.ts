import { computed, ref } from "vue"
import {
    createSharedComposable,
    useDocumentVisibility,
    useMutationObserver,
    usePreferredReducedMotion,
} from "@vueuse/core"

// 播放器与所有频谱共用一组窗口可见性、系统偏好和应用设置监听。
export const useVisualMotion = createSharedComposable(() => {
    const visibility = useDocumentVisibility()
    const reducedMotion = usePreferredReducedMotion()
    const enabled = ref(document.documentElement.dataset.motion !== "off")
    useMutationObserver(
        document.documentElement,
        () => {
            enabled.value = document.documentElement.dataset.motion !== "off"
        },
        { attributeFilter: ["data-motion"] },
    )
    return computed(
        () => enabled.value && reducedMotion.value !== "reduce" && visibility.value === "visible",
    )
})
