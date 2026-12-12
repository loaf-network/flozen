"use strict"

// Bundled NetEase Cloud Music provider preset. The host process owns the JSON-lines
// protocol; this module turns one action into one upstream request.

const fs = require("node:fs")
const { createRequire } = require("node:module")
const { tmpdir } = require("node:os")
const { join } = require("node:path")

// When this preset is copied to the user plugin directory it no longer sits next
// to the packaged node_modules. The host passes the preset directory so the
// dependency tree can still be resolved from the bundled worker runtime.
const packageRoot = process.env.FLOZEN_PLUGIN_BUILTIN_DIR
    ? join(process.env.FLOZEN_PLUGIN_BUILTIN_DIR, "..")
    : join(__dirname, "..", "..")
const packageDir = join(packageRoot, "node_modules", "@mf-creations", "neteasecloudmusicapi")

const requireApi = createRequire(join(packageDir, "package.json"))
const MAX_REQUEST_BYTES = 64 * 1024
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
    [
        "/playlist/track/all",
        ["playlist_track_all", { id: integer, limit: integer, offset: integer, cookie: true }],
    ],
    ["/playlist/create", ["playlist_create", { name: true, privacy: /^(0|10)$/, cookie: true }]],
    ["/playlist/delete", ["playlist_delete", { id: integer, cookie: true }]],
    [
        "/playlist/tracks",
        ["playlist_tracks", { op: /^(add|del)$/, pid: integer, tracks: integers, cookie: true }],
    ],
    ["/toplist", ["toplist", {}]],
    ["/scrobble", ["scrobble", { id: integer, sourceid: integer, time: true, cookie: true }]],
    [
        "/relay/play/state/submit",
        [
            "relay_play_state_submit",
            {
                id: integer,
                progress: true,
                playMode: true,
                type: /^song$/,
                sessionId: true,
                cookie: true,
            },
        ],
    ],
    ["/personalized", ["personalized", { limit: integer }]],
    ["/recommend/resource", ["recommend_resource", { cookie: true }]],
])

let core
function loadCore() {
    if (core) return core
    if (requireApi("./package.json").version !== "4.42.1") throw new Error()
    // No ambient credentials, IP spoofing or .env loading.
    delete process.env.NETEASE_COOKIE
    delete process.env.ENABLE_RANDOM_CN_IP
    requireApi("dotenv").config = () => ({ parsed: {} })

    const temp = tmpdir()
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
        const { getXeapiPublicKey } = requireApi("./util/xeapiKey.js")
        const key = await getXeapiPublicKey({}, globalThis.deviceId)
        if (
            !key?.version ||
            !key.sk ||
            typeof key.publicKey !== "string" ||
            Buffer.from(key.publicKey, "base64").length !== 32
        ) {
            throw new Error()
        }
        await fs.promises.writeFile(join(temp, "xeapi_public_key"), JSON.stringify(key), {
            mode: 0o600,
        })
    })().catch((error) => {
        xeapiReady = undefined
        throw error
    })
    return xeapiReady
}

function codedError(code, message) {
    const error = new Error(message)
    error.code = code
    return error
}

function validResponse(result) {
    if (
        result &&
        Number.isInteger(result.status) &&
        result.status >= 100 &&
        result.status < 600 &&
        has(result, "body")
    ) {
        const { body, cookie, status } = result
        if (
            cookie === undefined ||
            typeof cookie === "string" ||
            (Array.isArray(cookie) && cookie.every((value) => typeof value === "string"))
        ) {
            const response = { status, body }
            if (cookie !== undefined) response.cookie = cookie
            return response
        }
    }
    throw codedError("failed", "上游返回了无效响应")
}

async function dispatchRequest(input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
        throw codedError("invalid_request", "请求参数必须是对象")
    }
    const { path, params } = input
    const route = routes.get(path)
    if (!route || !params || typeof params !== "object" || Array.isArray(params)) {
        throw codedError("invalid_request", "未知的网易云路由")
    }
    const [name, allowed] = route
    const query = Object.create(null)
    for (const [key, value] of Object.entries(params)) {
        if (
            !has(allowed, key) ||
            typeof value !== "string" ||
            (allowed[key] !== true && allowed[key].exec(value)?.[0] !== value)
        ) {
            throw codedError("invalid_request", "请求参数不合法")
        }
        query[key] = value
    }
    if (name === "recommend_resource" && !query.cookie?.trim()) {
        throw codedError("invalid_request", "缺少登录凭据")
    }
    if (name === "login_qr_create") {
        if (!query.key || !query.key.isWellFormed() || Buffer.byteLength(query.key) > 256) {
            throw codedError("invalid_request", "二维码 key 不合法")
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
        throw codedError("unavailable", "网易云 API 暂时不可用")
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
        // In the upstream implementation the QR check catch block accesses its
        // out-of-scope `result`; preserve the original structured rejection.
        result =
            name === "login_qr_check" &&
            error instanceof ReferenceError &&
            error.message === "result is not defined"
                ? qrFailure
                : error
    }
    return validResponse(result)
}

function asObject(value) {
    return value && typeof value === "object" && !Array.isArray(value) ? value : {}
}

function numericString(value) {
    if (typeof value === "number" && Number.isSafeInteger(value)) return String(value)
    if (typeof value === "string" && integer.test(value)) return value
    return ""
}

function boundedInteger(value, fallback, minimum, maximum) {
    const parsed = typeof value === "number" ? value : Number(value)
    if (!Number.isSafeInteger(parsed)) return fallback
    return Math.min(Math.max(parsed, minimum), maximum)
}

async function search(params) {
    const keywords = typeof params.keywords === "string" ? params.keywords.trim() : ""
    if (!keywords) throw codedError("invalid_request", "缺少搜索关键词")
    const limit = boundedInteger(params.limit, 60, 1, 100)
    const offset = boundedInteger(params.offset, 0, 0, 100000)
    const response = await dispatchRequest({
        path: "/cloudsearch",
        params: { keywords, limit: String(limit), offset: String(offset) },
    })
    const result = asObject(asObject(response.body).result)
    const songs = Array.isArray(result.songs) ? result.songs : []
    return {
        tracks: songs,
        total: typeof result.songCount === "number" ? result.songCount : songs.length,
    }
}

async function songUrl(params) {
    const id = numericString(params.id)
    if (!id) throw codedError("invalid_request", "歌曲 ID 无效")
    const level = typeof params.quality === "string" && params.quality.trim()
        ? params.quality.trim()
        : "exhigh"
    const query = { id, level }
    if (typeof params.cookie === "string" && params.cookie) query.cookie = params.cookie
    const response = await dispatchRequest({ path: "/song/url/v1", params: query })
    const body = asObject(response.body)
    return { data: Array.isArray(body.data) ? body.data : [] }
}

async function lyric(params) {
    const id = numericString(params.id)
    if (!id) throw codedError("invalid_request", "歌曲 ID 无效")
    const response = await dispatchRequest({ path: "/lyric", params: { id } })
    return asObject(response.body)
}

async function request(action, params = {}) {
    params = params && typeof params === "object" ? params : {}
    if (action === "ping") return { ok: true, plugin: "netease", version: "1.1.0" }
    if (JSON.stringify(params).length > MAX_REQUEST_BYTES) {
        throw codedError("invalid_request", "请求体过大")
    }
    if (action === "search") return search(params)
    if (action === "song_url") return songUrl(params)
    if (action === "lyric") return lyric(params)
    if (action !== "request") throw codedError("invalid_request", "未知的网易云插件动作")
    return dispatchRequest(params)
}

module.exports = { request }
