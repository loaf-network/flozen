import { getNcmAccount, type UserProfile } from "./api/ncm"
import { ncmSession, saveNcmSession } from "./store"

async function verifyNcmCookie(cookie: string): Promise<UserProfile | null> {
    const res = await getNcmAccount(cookie)
    if (res.code !== 200) throw new Error("网易云音乐账号暂时无法验证")
    const profile = res.profile
    return profile && Number.isSafeInteger(profile.userId) && profile.userId > 0 ? profile : null
}

export async function signInNcm(cookie: string, current: () => boolean) {
    const previousCookie = ncmSession.cookie
    const profile = await verifyNcmCookie(cookie)
    if (!profile || !current()) return null
    return (await saveNcmSession(cookie, profile, previousCookie)) ? profile : null
}

let refresh: { cookie: string; promise: Promise<UserProfile | null> } | undefined

// 启动、引导与账号页复用同一次校验；只有明确为游客才清除会话，网络失败不退出。
export function refreshNcmSession(cookie: string): Promise<UserProfile | null> {
    if (refresh?.cookie === cookie) return refresh.promise
    const promise = verifyNcmCookie(cookie).then(async (profile) => {
        const saved = await saveNcmSession(cookie, profile, cookie)
        return saved ? profile : null
    })
    refresh = { cookie, promise }
    const clear = () => {
        if (refresh?.promise === promise) refresh = undefined
    }
    void promise.then(clear, clear)
    return promise
}
