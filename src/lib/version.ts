/** 解析后的版本信息 */
interface ParsedVersion {
    /** major.minor.patch 三段数值 */
    parts: number[]
    /** 预发布标识（如 beta.1），正式版为空字符串 */
    prerelease: string
}

/**
 * 解析版本号字符串，容忍前缀 `v`、构建元数据（`+build`）与预发布后缀（`-beta.1`）。
 * 缺失或非法的段一律按 0 处理，保证解析结果始终是三段数值。
 */
function parseVersion(input: string): ParsedVersion {
    const text = String(input ?? "")
        .trim()
        .replace(/^v/i, "")
    // 构建元数据不参与比较，直接丢弃
    const core = text.split("+")[0]
    const dash = core.indexOf("-")
    const numeric = dash === -1 ? core : core.slice(0, dash)
    const prerelease = dash === -1 ? "" : core.slice(dash + 1)
    const parts = numeric
        .split(".")
        .slice(0, 3)
        .map((seg) => {
            const num = Number.parseInt(seg, 10)
            return Number.isFinite(num) ? num : 0
        })
    while (parts.length < 3) parts.push(0)
    return { parts, prerelease }
}

/**
 * 比较两个版本号：a 大于 b 返回 1，a 小于 b 返回 -1，两者相等返回 0。
 *
 * 逐段做数值比较，因此 `1.10.0` 会正确判定为大于 `1.9.0`（字符串比较会得出相反结论）。
 * 三段数值相同时，正式版视为大于预发布版（`1.2.3` > `1.2.3-beta.1`）；
 * 两者都是预发布版时按标识字典序比较，未完整实现 semver 规范，够用即可。
 */
export function compareVersions(a: string, b: string): number {
    const left = parseVersion(a)
    const right = parseVersion(b)
    for (let i = 0; i < 3; i++) {
        if (left.parts[i] !== right.parts[i]) return left.parts[i] > right.parts[i] ? 1 : -1
    }
    if (left.prerelease === right.prerelease) return 0
    // 有预发布后缀的一方更小
    if (!left.prerelease) return 1
    if (!right.prerelease) return -1
    return left.prerelease > right.prerelease ? 1 : -1
}
