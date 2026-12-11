import { computed, onScopeDispose, ref } from "vue"
import { checkQr, createQr, getQrKey } from "./api/ncm"

const hints = {
    loading: "正在生成二维码",
    waiting: "使用网易云音乐 App 扫码登录",
    scanned: "已扫码，请在手机上确认",
    authorizing: "正在验证账号",
    expired: "二维码已过期",
    error: "无法完成扫码登录，请重新生成二维码",
}
type QrStatus = keyof typeof hints

export function useNcmQr(onAuthorized: (cookie: string, current: () => boolean) => Promise<void>) {
    const image = ref("")
    const status = ref<QrStatus>("loading")
    const hint = computed(() => hints[status.value])
    let revision = 0
    let timer: ReturnType<typeof setTimeout> | undefined

    function stop() {
        revision++
        clearTimeout(timer)
        timer = undefined
    }

    async function start() {
        stop()
        const attempt = revision
        const current = () => attempt === revision
        image.value = ""
        status.value = "loading"
        try {
            const keyRes = await getQrKey()
            if (!current()) return
            const key = keyRes.data?.unikey
            if (keyRes.code !== 200 || !key) throw new Error("qr-key")
            const res = await createQr(key)
            if (!current()) return
            if (res.code !== 200 || !res.data?.qrimg) throw new Error("qr-create")
            image.value = res.data.qrimg
            status.value = "waiting"
            timer = setTimeout(() => void poll(key, current), 2000)
        } catch {
            if (current()) status.value = "error"
        }
    }

    async function poll(key: string, current: () => boolean) {
        // 等待上一轮返回再计时，慢网时也不会积累轮询请求。
        const result = await checkQr(key).catch(() => null)
        if (!current()) return
        if (result?.code === 800) {
            status.value = "expired"
            return
        }
        if (result?.code === 803) {
            if (!result.cookie) {
                status.value = "error"
                return
            }
            status.value = "authorizing"
            try {
                await onAuthorized(result.cookie, current)
            } catch {
                if (current()) status.value = "error"
            }
            return
        }
        if (result?.code === 802) status.value = "scanned"
        timer = setTimeout(() => void poll(key, current), 2000)
    }

    onScopeDispose(stop)
    return { image, status, hint, start, stop }
}
