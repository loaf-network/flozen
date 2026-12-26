type ClassValue =
    string | number | boolean | null | undefined | ClassValue[] | Record<string, boolean>

function collectClasses(value: ClassValue, out: string[]) {
    if (value === null || value === undefined || typeof value === "boolean") {
        return
    }
    if (typeof value === "string" || typeof value === "number") {
        const text = String(value).trim()
        if (text) out.push(text)
        return
    }
    if (Array.isArray(value)) {
        for (const item of value) collectClasses(item, out)
        return
    }
    for (const [name, enabled] of Object.entries(value)) {
        if (enabled) out.push(name)
    }
}

// 无依赖的 className 拼接：递归扁平化数组、过滤空值/布尔值，其余用空格拼接。
export function cn(...inputs: ClassValue[]): string {
    const classes: string[] = []
    for (const input of inputs) collectClasses(input, classes)
    return classes.join(" ")
}

// 均匀洗牌（Fisher-Yates）：返回新数组，不修改入参。
// 注意不要用 arr.sort(() => Math.random() - 0.5) 代替——它既非均匀分布，也会原地改写原数组。
export function shuffleArray<T>(arr: readonly T[]): T[] {
    const result = [...arr]
    for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        const tmp = result[i]
        result[i] = result[j]
        result[j] = tmp
    }
    return result
}

/** 把未知异常统一成可展示文案；空值或无法识别时回退到 fallback。 */
export function errorText(error: unknown, fallback: string): string {
    if (error instanceof Error && error.message.trim()) return error.message
    if (typeof error === "string" && error.trim()) return error
    return fallback
}
