/**
 * 用户自定义层：把用户写的 CSS / JS 注入应用。
 *
 * - CSS 注入到 <head> 的单个 <style id="flozen-custom-css">，重复保存时原地替换，不堆积节点。
 * - JS 在全局作用域执行一次；脚本可以 return 一个清理函数，下次保存前会先调用它，
 *   避免用户反复保存导致事件监听/定时器泄漏。
 * - 出错只写 console，不影响应用本身运行。
 */

const CSS_ID = "flozen-custom-css"

let jsCleanup: (() => void) | undefined

export interface Customization {
    customCss?: string
    customJs?: string
    customJsTrusted?: boolean
}

export function applyCustomCss(css: string | undefined) {
    const code = (css ?? "").trim()
    let el = document.getElementById(CSS_ID) as HTMLStyleElement | null
    if (!code) {
        el?.remove()
        return
    }
    if (!el) {
        el = document.createElement("style")
        el.id = CSS_ID
        // 标记来源，方便用户在开发者工具里辨认
        el.dataset.source = "user"
        document.head.appendChild(el)
    }
    if (el.textContent !== code) el.textContent = code
}

export function applyCustomJs(js: string | undefined, trusted = false) {
    if (jsCleanup) {
        try {
            jsCleanup()
        } catch (err) {
            console.warn("[Flozen] 自定义脚本的清理函数执行失败", err)
        }
        jsCleanup = undefined
    }

    const code = (js ?? "").trim()
    if (!code) return
    if (!trusted) {
        console.warn("[Flozen] 自定义脚本尚未确认信任，已跳过执行")
        return
    }

    try {
        // 用 Function 而不是 eval：脚本拿到独立的作用域，同时仍可访问 window
        const run = new Function(
            "flozen",
            `"use strict";\n${code}\n;return typeof cleanup === "function" ? cleanup : undefined;`,
        )
        const result = run(window.flozen)
        if (typeof result === "function") jsCleanup = result as () => void
    } catch (err) {
        console.error("[Flozen] 自定义脚本执行失败", err)
    }
}

/** 一次性套用两项自定义内容（启动时调用） */
export function applyCustomization({ customCss, customJs, customJsTrusted }: Customization) {
    applyCustomCss(customCss)
    applyCustomJs(customJs, customJsTrusted === true)
}

/** 暴露给用户脚本的入口：window.flozen */
export function installCustomizeApi() {
    window.flozen = {
        css: applyCustomCss,
        js: (js: string | undefined) => applyCustomJs(js, true),
        /** 当前页面路由（hash 形式），脚本可据此做按页定制 */
        route: () => location.hash.replace(/^#/, "") || "/",
    }
}

declare global {
    interface Window {
        flozen?: {
            css: (css: string | undefined) => void
            js: (js: string | undefined) => void
            route: () => string
        }
    }
}
