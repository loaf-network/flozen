"use strict"

const assert = require("node:assert/strict")
const { execFileSync, spawn } = require("node:child_process")
const { once } = require("node:events")
const { createServer } = require("node:http")
const { mkdtempSync, rmSync, statSync } = require("node:fs")
const { tmpdir } = require("node:os")
const { dirname, join, resolve } = require("node:path")
const { createInterface } = require("node:readline")
const test = require("node:test")

const [nodePath, hostPath, arch] = process.argv.slice(2)
assert.ok(nodePath && hostPath && arch, "Usage: check-plugin-host.cjs NODE HOST EXPECTED_ARCH")
const executable = resolve(nodePath)
const host = resolve(hostPath)

const crcTable = new Uint32Array(256)
for (let index = 0; index < 256; index += 1) {
    let value = index
    for (let bit = 0; bit < 8; bit += 1) {
        value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    }
    crcTable[index] = value >>> 0
}

function crc32(buffer) {
    let value = 0xffffffff
    for (const byte of buffer) value = crcTable[(value ^ byte) & 0xff] ^ (value >>> 8)
    return (value ^ 0xffffffff) >>> 0
}

function makeZip(entries) {
    const chunks = []
    const central = []
    let offset = 0
    for (const [name, text] of entries) {
        const nameBuffer = Buffer.from(name, "utf8")
        const body = Buffer.from(text, "utf8")
        const checksum = crc32(body)
        const local = Buffer.alloc(30)
        local.writeUInt32LE(0x04034b50, 0)
        local.writeUInt16LE(20, 4)
        local.writeUInt16LE(0x0800, 6)
        local.writeUInt16LE(0, 8)
        local.writeUInt32LE(checksum, 14)
        local.writeUInt32LE(body.length, 18)
        local.writeUInt32LE(body.length, 22)
        local.writeUInt16LE(nameBuffer.length, 26)
        chunks.push(local, nameBuffer, body)

        const header = Buffer.alloc(46)
        header.writeUInt32LE(0x02014b50, 0)
        header.writeUInt16LE(20, 4)
        header.writeUInt16LE(20, 6)
        header.writeUInt16LE(0x0800, 8)
        header.writeUInt32LE(checksum, 16)
        header.writeUInt32LE(body.length, 20)
        header.writeUInt32LE(body.length, 24)
        header.writeUInt16LE(nameBuffer.length, 28)
        header.writeUInt32LE(offset, 42)
        central.push(header, nameBuffer)
        offset += local.length + nameBuffer.length + body.length
    }
    const centralSize = central.reduce((sum, chunk) => sum + chunk.length, 0)
    const end = Buffer.alloc(22)
    end.writeUInt32LE(0x06054b50, 0)
    end.writeUInt16LE(entries.length, 8)
    end.writeUInt16LE(entries.length, 10)
    end.writeUInt32LE(centralSize, 12)
    end.writeUInt32LE(offset, 16)
    return Buffer.concat([...chunks, ...central, end])
}

test(`plugin-host install and stdio: ${host}`, { timeout: 20_000 }, async (t) => {
    assert.equal(process.arch, arch, "Expected to verify on a native runner")
    assert.ok(statSync(host).isFile())
    assert.ok(statSync(join(dirname(host), "node-LICENSE.txt")).isFile())

    const fixture = makeZip([
        [
            "plugin.json",
            JSON.stringify({
                id: "fixture",
                name: "测试插件",
                version: "1.0.0",
                apiVersion: 1,
                runtime: "node",
                isolation: "worker",
                entry: "main.cjs",
                account: { title: "测试账号", ui: "account.js" },
            }),
        ],
        [
            "main.cjs",
            'module.exports = { request(action) { if (action === "ping") return { ok: true, version: "1.0.0" }; throw new Error("unsupported") } }\n',
        ],
        ["account.js", 'export function setup(api) { api.container.textContent = "fixture" }\n'],
    ])

    const server = createServer((request, response) => {
        if (request.url !== "/fixture.zip") {
            response.writeHead(404)
            response.end()
            return
        }
        response.writeHead(200, {
            "Content-Type": "application/zip",
            "Content-Length": fixture.length,
        })
        response.end(fixture)
    })
    server.listen(0, "127.0.0.1")
    await once(server, "listening")
    const address = server.address()
    assert.ok(address && typeof address === "object")

    const cwd = mkdtempSync(join(tmpdir(), "flozen-ci-plugin-host-"))
    const env = {
        TMPDIR: cwd,
        TMP: cwd,
        TEMP: cwd,
        FLOZEN_PLUGIN_USER_DIR: join(cwd, "user-plugins"),
        FLOZEN_PLUGIN_STATE_FILE: join(cwd, "plugins-state.json"),
    }
    const windows = process.platform === "win32"
    if (windows) env.SystemRoot = process.env.SystemRoot

    let child, closed
    t.after(async () => {
        server.close()
        if (child) {
            if (child.exitCode === null && child.signalCode === null) child.kill()
            await closed.catch(() => {})
        }
        rmSync(cwd, { recursive: true, force: true })
    })

    const runtime = execFileSync(
        executable,
        ["-p", "JSON.stringify([process.version, process.platform, process.arch])"],
        {
            cwd,
            env,
            encoding: "utf8",
            timeout: 5000,
        },
    )
    assert.deepEqual(JSON.parse(runtime), ["v24.19.0", process.platform, arch])

    const flags = windows ? ["--preserve-symlinks", "--preserve-symlinks-main"] : []
    child = spawn(executable, [...flags, host], { cwd, env })
    closed = once(child, "close")
    const stdinFinished = once(child.stdin, "finish")
    let stderrBytes = 0
    child.stderr.on("data", (chunk) => {
        stderrBytes += chunk.length
    })

    const exchange = async () => {
        const lines = createInterface({ input: child.stdout, crlfDelay: Infinity })[
            Symbol.asyncIterator
        ]()
        const send = async (message) => {
            child.stdin.write(`${JSON.stringify(message)}\n`)
            const next = await lines.next()
            assert.equal(next.done, false, "Plugin host closed stdout before responding")
            const reply = JSON.parse(next.value)
            assert.equal(reply.id, message.id)
            assert.equal(reply.ok, true, reply.error)
            return reply
        }

        const empty = await send({ id: 1, method: "list" })
        assert.deepEqual(empty.result.plugins, [])
        assert.equal(empty.result.userDirectory, env.FLOZEN_PLUGIN_USER_DIR)

        const url = `http://127.0.0.1:${address.port}/fixture.zip`
        const installed = await send({ id: 2, method: "install", params: { url } })
        assert.equal(installed.result.plugin.id, "fixture")
        assert.equal(installed.result.plugin.account.title, "测试账号")
        assert.equal(installed.result.plugin.enabled, true)

        const listed = await send({ id: 3, method: "list" })
        assert.deepEqual(
            listed.result.plugins.map((plugin) => plugin.id),
            ["fixture"],
        )

        const ping = await send({
            id: 4,
            method: "call",
            pluginId: "fixture",
            action: "ping",
            params: {},
        })
        assert.equal(ping.result?.version, "1.0.0")

        const ui = await send({
            id: 5,
            method: "read_account_ui",
            pluginId: "fixture",
        })
        assert.match(ui.result.source, /setup\(api\)/)

        child.stdin.end()
        assert.equal((await lines.next()).done, true, "Unexpected extra plugin-host output")
    }

    const [[code, signal]] = await Promise.all([closed, stdinFinished, exchange()])
    assert.deepEqual([code, signal], [0, null])
    assert.equal(stderrBytes, 0, "Unexpected plugin-host stderr")
})
