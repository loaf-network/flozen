import type { ClassValue } from "clsx"
import { clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs))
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
