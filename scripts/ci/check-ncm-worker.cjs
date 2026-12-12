"use strict"

const assert = require("node:assert/strict")
const { execFileSync, spawn } = require("node:child_process")
const { once } = require("node:events")
const { mkdtempSync, rmSync, statSync } = require("node:fs")
const { tmpdir } = require("node:os")
const { dirname, join, resolve } = require("node:path")
const { createInterface } = require("node:readline")
const test = require("node:test")

const [nodePath, hostPath, arch] = process.argv.slice(2)
assert.ok(nodePath && hostPath && arch, "Usage: check-ncm-worker.cjs NODE HOST EXPECTED_ARCH")
const executable = resolve(nodePath)
const host = resolve(hostPath)

// This handler generates a QR locally; it does not fetch a QR key, call NetEase
// or need a session. It loads the real packaged dependency tree (no mocks).
test(`bundled plugin-host stdio: ${host}`, { timeout: 15_000 }, async (t) => {
    assert.equal(process.arch, arch, "Expected to verify on a native runner")
    assert.ok(statSync(host).isFile())
    assert.ok(statSync(join(dirname(host), "node-LICENSE.txt")).isFile())

    const cwd = mkdtempSync(join(tmpdir(), "flozen-ci-ncm-"))
    const env = {
        TMPDIR: cwd,
        TMP: cwd,
        TEMP: cwd,
        FLOZEN_PLUGIN_BUILTIN_DIR: join(dirname(host), "plugins"),
        FLOZEN_PLUGIN_USER_DIR: join(cwd, "user-plugins"),
        FLOZEN_PLUGIN_STATE_FILE: join(cwd, "plugins-state.json"),
    }
    const windows = process.platform === "win32"
    if (windows) env.SystemRoot = process.env.SystemRoot

    let child, closed
    t.after(async () => {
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

    // Match the sidecar's launch flags and use only the isolated writable temp
    // directory. Do not inherit credentials, NODE_PATH or NODE_OPTIONS.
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
        const id = 1
        const key = "ci-local &?音乐"
        const request = {
            id,
            method: "call",
            pluginId: "netease",
            action: "request",
            params: { path: "/login/qr/create", params: { key, qrimg: "true" } },
        }
        child.stdin.write(`${JSON.stringify(request)}\n`)

        const first = await lines.next()
        assert.equal(first.done, false, "Plugin host closed stdout before responding")
        const reply = JSON.parse(first.value)
        assert.deepEqual(
            [reply.id, reply.ok, reply.result?.status, reply.result?.body?.code],
            [id, true, 200, 200],
        )
        assert.equal(
            reply.result.body.data.qrurl,
            `https://music.163.com/login?codekey=${encodeURIComponent(key)}`,
        )
        const pngPrefix = "data:image/png;base64,"
        const image = reply.result.body.data.qrimg
        assert.ok(image.startsWith(pngPrefix))
        assert.equal(
            Buffer.from(image.slice(pngPrefix.length), "base64").subarray(0, 8).toString("hex"),
            "89504e470d0a1a0a",
        )

        // The real host exits when it sees EOF; wait for the response first.
        child.stdin.end()
        assert.equal((await lines.next()).done, true, "Unexpected extra plugin-host output")
    }

    const [[code, signal]] = await Promise.all([closed, stdinFinished, exchange()])
    assert.deepEqual([code, signal], [0, null])
    assert.equal(stderrBytes, 0, "Unexpected plugin-host stderr")
    assert.ok(statSync(join(cwd, "anonymous_token")).isFile())
})
