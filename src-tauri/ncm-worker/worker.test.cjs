"use strict"

const assert = require("node:assert/strict")
const { spawn } = require("node:child_process")
const { once } = require("node:events")
const fs = require("node:fs")
const { tmpdir } = require("node:os")
const { dirname, join } = require("node:path")
const { createInterface } = require("node:readline")
const test = require("node:test")

// Exercise the deployed entry point with an isolated, entirely local upstream.
const core = {
    "package.json": '{"version":"4.42.0","main":"main.js"}',
    "main.js": 'throw new Error("Unexpected entry point")',
    "node_modules/axios/index.js": "exports.default = { defaults: {} }",
    "node_modules/dotenv/index.js": 'exports.config = () => { throw new Error("dotenv not disabled") }',
    "node_modules/safe-decode-uri-component/index.js": "module.exports = decodeURIComponent",
    "util/index.js": `
        exports.generateDeviceId = () => 'fixture-device'
        exports.cookieToJson = value => ({ fixture: value.slice(value.indexOf('=') + 1) })
    `,
    "util/request.js": `
        module.exports = async (uri, data, options) => {
            console.log('do not emit upstream logs', options.cookie)
            console.error('do not emit upstream errors', options.cookie)
            if (uri === '/qr') throw { status: 502, body: { code: 502 }, cookie: [] }
            return { status: 200, body: [data, options.cookie], cookie: 'fixture=value' }
        }
    `,
}

function start(t, fixtures) {
    const dir = fs.mkdtempSync(join(tmpdir(), "flozen-worker-test-"))
    const workerPath = join(dir, "worker.cjs")
    fs.copyFileSync(join(__dirname, "worker.cjs"), workerPath)
    if (fixtures) {
        for (const [name, source] of Object.entries({ ...core, ...fixtures })) {
            const path = join(dir, "node_modules", "@neteasecloudmusicapienhanced", "api", name)
            fs.mkdirSync(dirname(path), { recursive: true })
            fs.writeFileSync(path, source)
        }
    }
    const env = {
        ...process.env,
        TMPDIR: dir,
        TMP: dir,
        TEMP: dir,
        NETEASE_COOKIE: "fixture=ambient",
        ENABLE_RANDOM_CN_IP: "true",
    }
    delete env.NODE_OPTIONS
    delete env.NODE_PATH
    const child = spawn(process.execPath, [workerPath], { cwd: dir, env })
    const done = once(child, "close")
    const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
    let stderrBytes = 0
    child.stderr.on("data", (chunk) => (stderrBytes += chunk.length))
    t.after(async () => {
        if (child.exitCode === null && child.signalCode === null) child.kill()
        await done
        fs.rmSync(dir, { recursive: true, force: true })
    })
    return {
        write: (bytes) => child.stdin.write(bytes),
        next: async () => JSON.parse((await lines.next()).value),
        async end() {
            child.stdin.end()
            assert.deepEqual(await done, [0, null])
            assert.equal(stderrBytes, 0)
        },
    }
}

const line = (id, path, params = {}) => `${JSON.stringify({ id, path, params })}\n`
const response = (id, status, body, cookie) => ({
    id,
    kind: "response",
    status,
    body,
    ...(cookie === undefined ? {} : { cookie }),
})

test("rejects out-of-scope requests, but missing dependencies are unavailable", { timeout: 8000 }, async (t) => {
    const worker = start(t)
    for (const [id, path, params] of [
        [1, "/register/anonimous", {}],
        [2, "/cloudsearch", { keywords: "test", proxy: "ignored" }],
        [3, "/logout", { cookie: "fixture=value" }],
        [4, "/song/url/v1", { id: "1", unblock: "true" }],
        [5, "/playlist/delete", { id: "1,2" }],
        [6, "/personalized", { limit: 6 }],
        [7, "/user/account", JSON.parse('{"__proto__":"fixture"}')],
    ]) {
        worker.write(line(id, path, params))
        assert.deepEqual(await worker.next(), { id, kind: "error" })
    }
    worker.write(line(8, "/personalized", { limit: "6" }))
    assert.deepEqual(await worker.next(), { id: 8, kind: "unavailable" })
    await worker.end()
})

test("personal recommendations only use the explicitly supplied account", { timeout: 8000 }, async (t) => {
    const worker = start(t, {
        "module/recommend_resource.js": `
            module.exports = ({ cookie }) => ({ status: 200, body: { account: cookie.fixture } })
        `,
    })
    worker.write(line(1, "/recommend/resource") + line(2, "/recommend/resource", { cookie: " " }))
    assert.deepEqual(await worker.next(), { id: 1, kind: "error" })
    assert.deepEqual(await worker.next(), { id: 2, kind: "error" })
    worker.write(line(3, "/recommend/resource", { cookie: "fixture=first" }))
    assert.deepEqual(await worker.next(), response(3, 200, { account: "first" }))
    worker.write(line(4, "/recommend/resource", { cookie: "fixture=second" }))
    assert.deepEqual(await worker.next(), response(4, 200, { account: "second" }))
    await worker.end()
})

test("handles independent IDs while lazily coalescing song bootstrap", { timeout: 8000 }, async (t) => {
    const worker = start(t, {
        "util/xeapiKey.js": `
            const assert = require('node:assert/strict')
            exports.getXeapiPublicKey = async (...args) => {
                assert.deepEqual(args, [{}, 'fixture-device'])
                assert.equal(process.env.NETEASE_COOKIE, undefined)
                assert.equal(process.env.ENABLE_RANDOM_CN_IP, undefined)
                assert.equal(globalThis.finishBootstrap, undefined)
                await new Promise(resolve => { globalThis.finishBootstrap = resolve })
                return { publicKey: Buffer.alloc(32).toString('base64'), sk: 'fixture', version: '1' }
            }
        `,
        "module/song_url_v1.js": `
            module.exports = (query, request) => {
                require('dotenv').config()
                return request('/song', query.id, { cookie: query.cookie })
            }
        `,
        "module/cloudsearch.js": `
            module.exports = query => {
                globalThis.finishBootstrap()
                return { status: 200, body: query.keywords }
            }
        `,
    })
    const first = Buffer.from(line(1, "/song/url/v1", { id: "13", cookie: "fixture%3Da%3Db" }))
    const second = Buffer.from(line(2, "/song/url/v1", { id: "15", cookie: "fixture=c" }))
    const third = Buffer.from(line(3, "/cloudsearch", { keywords: "音乐" }))
    const split = third.indexOf(Buffer.from("音")) + 1
    worker.write(Buffer.concat([first, second, third.subarray(0, split)]))
    worker.write(third.subarray(split))
    assert.deepEqual(await worker.next(), response(3, 200, "音乐"))
    const songs = [await worker.next(), await worker.next()].sort((a, b) => a.id - b.id)
    assert.deepEqual(songs, [
        response(1, 200, ["13", { fixture: "a=b" }], "fixture=value"),
        response(2, 200, ["15", { fixture: "c" }], "fixture=value"),
    ])
    await worker.end()
})

test("preserves structured rejections and exits on EOF with an active endpoint", { timeout: 8000 }, async (t) => {
    const worker = start(t, {
        "module/login_qr_check.js": `
            module.exports = async (query, request) => {
                if (query.key === 'waiting') return new Promise(resolve => {
                    globalThis.waiting = true
                    setInterval(resolve, 60000)
                })
                try {
                    const result = await request('/qr', {}, {})
                    return result
                } catch (error) {
                    result.cookie.join(';')
                    throw error
                }
            }
        `,
        "module/toplist.js": `
            module.exports = () => {
                if (!globalThis.waiting) throw new Error('fixture')
                throw { status: 400, body: null, cookie: ['fixture=empty'] }
            }
        `,
    })
    worker.write(line(1, "/login/qr/check", { key: "fixture" }))
    assert.deepEqual(await worker.next(), response(1, 502, { code: 502 }, []))
    worker.write(line(2, "/toplist"))
    assert.deepEqual(await worker.next(), { id: 2, kind: "error" })
    worker.write(line(3, "/login/qr/check", { key: "waiting" }) + line(4, "/toplist"))
    assert.deepEqual(await worker.next(), response(4, 400, null, ["fixture=empty"]))
    await worker.end()
})
