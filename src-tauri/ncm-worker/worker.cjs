"use strict"

const fs = require("node:fs")
const { createRequire } = require("node:module")
const { tmpdir } = require("node:os")
const { join } = require("node:path")

// Upstream may log a response (including cookies) on rejection. Only the local
// protocol writer can write to stdout; discard logs on both streams.
const writeFrame = process.stdout.write.bind(process.stdout)
process.stdout.write = process.stderr.write = (_chunk, encoding, callback) => {
    const done = typeof encoding === "function" ? encoding : callback
    if (done) queueMicrotask(done)
    return true
}
const fail = () => process.exit(1)
process.stdout.on("error", fail)
process.on("uncaughtException", fail)
process.on("unhandledRejection", fail)
process.stdin.once("end", () => process.exit(0))

const requireApi = createRequire(
    join(__dirname, "node_modules", "@neteasecloudmusicapienhanced", "api", "package.json"),
)
const MAX_FRAME_BYTES = 64 * 1024
const MAX_IN_FLIGHT = 8
const REQUEST_TIMEOUT_MS = 5000
const has = Object.hasOwn
const integer = /^\d+$/
const integers = /^\d+(,\d+)*$/
const bool = /^(true|false)$/
const qrKey = /^[^\r\n]{1,256}$/u

// No path interpolation from IPC input and no generic upstream options. A true
// validator allows a string as-is; regexes constrain fields interpolated by modules.
const routes = new Map([
    ["/login/qr/key", ["login_qr_key", {}]],
    ["/login/qr/create", ["login_qr_create", { key: qrKey, qrimg: bool }]],
    ["/login/qr/check", ["login_qr_check", { key: qrKey }]],
    ["/logout", ["logout", {}]],
    ["/user/account", ["user_account", { cookie: true }]],
    ["/cloudsearch", ["cloudsearch", { keywords: true, limit: integer, offset: integer }]],
    ["/search/suggest", ["search_suggest", { keywords: true }]],
    ["/search/hot/detail", ["search_hot_detail", {}]],
    ["/song/url/v1", ["song_url_v1", { id: integer, level: true, cookie: true }]],
    ["/lyric", ["lyric", { id: integer }]],
    ["/song/detail", ["song_detail", { ids: integers }]],
    ["/like", ["like", { id: integer, like: bool, cookie: true }]],
    ["/likelist", ["likelist", { uid: integer, cookie: true }]],
    ["/vip/info", ["vip_info", { cookie: true }]],
    ["/user/playlist", ["user_playlist", { uid: integer, cookie: true }]],
    ["/playlist/detail", ["playlist_detail", { id: integer, cookie: true }]],
    ["/playlist/track/all", ["playlist_track_all", { id: integer, limit: integer, offset: integer, cookie: true }]],
    ["/playlist/create", ["playlist_create", { name: true, privacy: /^(0|10)$/, cookie: true }]],
    ["/playlist/delete", ["playlist_delete", { id: integer, cookie: true }]],
    ["/playlist/tracks", ["playlist_tracks", { op: /^(add|del)$/, pid: integer, tracks: integers, cookie: true }]],
    ["/toplist", ["toplist", {}]],
    ["/scrobble", ["scrobble", { id: integer, sourceid: integer, time: true, cookie: true }]],
    ["/relay/play/state/submit", ["relay_play_state_submit", { id: integer, progress: true, playMode: true, type: /^song$/, sessionId: true, cookie: true }]],
    ["/personalized", ["personalized", { limit: integer }]],
    ["/recommend/resource", ["recommend_resource", { cookie: true }]],
])

let core
function loadCore() {
    if (core) return core
    if (requireApi("./package.json").version !== "4.42.0") throw new Error()

    // No ambient credentials, IP spoofing or .env loading. The pinned release's
    // song module calls dotenv.config() without arguments (also via unblockmusic-utils).
    delete process.env.NETEASE_COOKIE
    delete process.env.ENABLE_RANDOM_CN_IP
    requireApi("dotenv").config = () => ({ parsed: {} })

    const temp = tmpdir() // Rust supplies a writable, per-user directory.
    try {
        fs.writeFileSync(join(temp, "anonymous_token"), "", { flag: "wx", mode: 0o600 })
    } catch (error) {
        if (error.code !== "EEXIST") throw error
    }

    const { cookieToJson, generateDeviceId } = requireApi("./util/index.js")
    const axios = requireApi("axios").default
    axios.defaults.timeout = REQUEST_TIMEOUT_MS
    axios.defaults.maxRedirects = 0
    axios.defaults.proxy = false
    globalThis.deviceId = generateDeviceId()
    core = {
        request: requireApi("./util/request.js"),
        cookieToJson,
        decodeCookie: requireApi("safe-decode-uri-component"),
        temp,
    }
    return core
}

let xeapiReady
function prepareXeapi(temp) {
    xeapiReady ??= (async () => {
        // Only song_url_v1 requires this public configuration. The upstream
        // helper contacts the fixed NetEase bootstrap endpoint, without user cookies.
        const { getXeapiPublicKey } = requireApi("./util/xeapiKey.js")
        const key = await getXeapiPublicKey({}, globalThis.deviceId)
        if (!key?.version || !key.sk || typeof key.publicKey !== "string" || Buffer.from(key.publicKey, "base64").length !== 32) {
            throw new Error()
        }
        await fs.promises.writeFile(join(temp, "xeapi_public_key"), JSON.stringify(key), { mode: 0o600 })
    })().catch((error) => {
        xeapiReady = undefined
        throw error
    })
    return xeapiReady
}

function responseLine(id, result) {
    if (result && Number.isInteger(result.status) && result.status >= 100 && result.status < 600 && has(result, "body")) {
        const { body, cookie, status } = result
        if (typeof cookie === "string" || (Array.isArray(cookie) && cookie.every((value) => typeof value === "string")) || cookie === undefined) {
            const json = JSON.stringify(body)
            if (json !== undefined) {
                const fields = JSON.stringify({ id, kind: "response", status, cookie })
                return `${fields.slice(0, -1)},"body":${json}}\n`
            }
        }
    }
    return outcomeLine(id, "error")
}

const outcomeLine = (id, kind) => `${JSON.stringify({ id, kind })}\n`
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value)

async function dispatch({ id, path, params }) {
    const route = routes.get(path)
    if (!route || !isObject(params)) return outcomeLine(id, "error")
    const [name, allowed] = route
    const query = Object.create(null)
    for (const [key, value] of Object.entries(params)) {
        if (!has(allowed, key) || typeof value !== "string" || (allowed[key] !== true && allowed[key].exec(value)?.[0] !== value)) {
            return outcomeLine(id, "error")
        }
        query[key] = value
    }
    if (name === "recommend_resource" && !query.cookie?.trim()) return outcomeLine(id, "error")
    if (name === "login_qr_create") {
        if (!query.key || !query.key.isWellFormed() || Buffer.byteLength(query.key) > 256) {
            return outcomeLine(id, "error")
        }
        query.key = encodeURIComponent(query.key)
        query.qrimg = query.qrimg === "true"
    }

    let api, endpoint
    try {
        api = loadCore()
        endpoint = requireApi(`./module/${name}.js`)
        if (typeof endpoint !== "function") throw new Error()
        if (name === "song_url_v1") await prepareXeapi(api.temp)
    } catch {
        return outcomeLine(id, "unavailable")
    }
    if (typeof query.cookie === "string") query.cookie = api.cookieToJson(api.decodeCookie(query.cookie))

    let qrFailure
    const request = async (uri, data, options) => {
        try {
            return await api.request(uri, data, { ...options, timeout: REQUEST_TIMEOUT_MS })
        } catch (error) {
            if (name === "login_qr_check") qrFailure = error
            throw error
        }
    }
    let result
    try {
        result = await endpoint(query, request)
    } catch (error) {
        // In 4.42.0 the QR check catch block accesses its out-of-scope `result`.
        // Preserve the original structured rejection from that same request.
        result = name === "login_qr_check" && error instanceof ReferenceError && error.message === "result is not defined"
            ? qrFailure
            : error
    }
    return responseLine(id, result)
}

// Keep buffering bounded even for a corrupt sender. LF frames may span chunks;
// do not decode until a complete frame is available.
async function* frames() {
    let parts = [], size = 0
    for await (const chunk of process.stdin) {
        let start = 0
        while (start < chunk.length) {
            const newline = chunk.indexOf(10, start)
            const end = newline < 0 ? chunk.length : newline
            size += end - start
            if (size <= MAX_FRAME_BYTES) parts.push(chunk.subarray(start, end))
            else parts = []
            if (newline < 0) break
            if (size <= MAX_FRAME_BYTES) yield Buffer.concat(parts, size)
            parts = []
            size = 0
            start = newline + 1
        }
    }
}

async function send(message) {
    const line = await dispatch(message).catch(() => outcomeLine(message.id, "error"))
    return new Promise((resolve, reject) => {
        writeFrame(line, "utf8", (error) => error ? reject(error) : resolve())
    })
}

async function run() {
    const utf8 = new TextDecoder("utf-8", { fatal: true })
    const active = new Set()
    for await (const bytes of frames()) {
        let message
        try {
            message = JSON.parse(utf8.decode(bytes))
        } catch {
            continue // There is no trusted ID to correlate a malformed frame.
        }
        if (!isObject(message) || !Number.isSafeInteger(message.id) || message.id < 0) continue
        const pending = send(message)
        active.add(pending)
        void pending.then(() => active.delete(pending), fail)
        if (active.size >= MAX_IN_FLIGHT) await Promise.race(active)
    }
}

void run().catch(fail)
