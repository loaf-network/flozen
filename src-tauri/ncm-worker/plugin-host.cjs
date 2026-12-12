"use strict"

// A single Node process hosts every Node-based music provider. Plugins run either
// in this main thread (shared), in a worker thread, or in a separate process.
// This file talks JSON lines with the Rust side and never writes logs to stdout.

const fs = require("node:fs")
const path = require("node:path")
const { spawn } = require("node:child_process")
const { Worker } = require("node:worker_threads")

const writeFrame = process.stdout.write.bind(process.stdout)
const swallow = (_chunk, encoding, callback) => {
    const done = typeof encoding === "function" ? encoding : callback
    if (done) queueMicrotask(done)
    return true
}
process.stdout.write = process.stderr.write = swallow
const fail = () => process.exit(1)
process.stdout.on("error", fail)
process.on("uncaughtException", fail)
process.on("unhandledRejection", fail)
process.stdin.once("end", () => void shutdown())

const builtinDir = process.env.FLOZEN_PLUGIN_BUILTIN_DIR || ""
const userDir = process.env.FLOZEN_PLUGIN_USER_DIR || ""
const stateFile = process.env.FLOZEN_PLUGIN_STATE_FILE || ""

const MAX_PLUGIN_BYTES = 1024 * 1024
const REQUEST_TIMEOUT_MS = 30_000
const state = { disabled: new Set() }
const records = new Map()
const activeDispatches = new Set()
let nextRequestId = 0

function readState() {
    try {
        const value = JSON.parse(fs.readFileSync(stateFile, "utf8"))
        if (Array.isArray(value?.disabled)) {
            for (const id of value.disabled) if (typeof id === "string") state.disabled.add(id)
        }
    } catch {
        // A missing or malformed state file means "nothing disabled".
    }
}

function saveState() {
    const directory = path.dirname(stateFile)
    fs.mkdirSync(directory, { recursive: true })
    fs.writeFileSync(stateFile, JSON.stringify({ disabled: [...state.disabled].sort() }, null, 2))
}

function codedError(code, message) {
    const error = new Error(message)
    error.code = code
    return error
}

const idPattern = /^[a-z0-9][a-z0-9._-]{0,63}$/i
const runtimes = new Set(["node", "web"])
const isolations = new Set(["shared", "worker", "process", "web"])

function readManifest(dir) {
    const file = path.join(dir, "plugin.json")
    const raw = JSON.parse(fs.readFileSync(file, "utf8"))
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("plugin.json 必须是对象")
    if (typeof raw.id !== "string" || !idPattern.test(raw.id)) throw new Error("插件 id 无效")
    if (typeof raw.name !== "string" || !raw.name.trim()) throw new Error("插件 name 无效")
    if (typeof raw.version !== "string" || !raw.version.trim()) throw new Error("插件 version 无效")
    if (raw.apiVersion !== 1) throw new Error("仅支持 apiVersion 1")
    if (!runtimes.has(raw.runtime)) throw new Error("插件 runtime 无效")
    const isolation = raw.runtime === "web" ? "web" : raw.isolation || "worker"
    if (
        !isolations.has(isolation) ||
        (raw.runtime === "web" && isolation !== "web") ||
        (raw.runtime === "node" && isolation === "web")
    ) {
        throw new Error("插件 isolation 无效")
    }
    const entry = typeof raw.entry === "string" ? raw.entry.trim() : ""
    if (!entry || path.isAbsolute(entry)) throw new Error("插件 entry 必须是相对路径")
    const entryPath = path.resolve(dir, entry)
    const prefix = dir.endsWith(path.sep) ? dir : dir + path.sep
    if (!entryPath.startsWith(prefix)) throw new Error("插件 entry 越出插件目录")
    if (!fs.statSync(entryPath, { throwIfNoEntry: false })?.isFile()) {
        throw new Error("插件 entry 文件不存在")
    }
    return {
        id: raw.id,
        name: raw.name.trim(),
        version: raw.version.trim(),
        apiVersion: 1,
        runtime: raw.runtime,
        isolation,
        entry,
        entryPath,
        description: typeof raw.description === "string" ? raw.description : undefined,
        author: typeof raw.author === "string" ? raw.author : undefined,
        capabilities: Array.isArray(raw.capabilities)
            ? raw.capabilities.filter((value) => typeof value === "string").slice(0, 64)
            : [],
        settings: raw.settings && typeof raw.settings === "object" ? raw.settings : {},
        builtin: false,
    }
}

/**
 * 预置插件只作为安装源：首次启动复制到用户插件目录，之后与普通用户插件
 * 完全等价，可被禁用、替换或删除。安装记录写在一个单独的文件里，这样用户
 * 手动删除插件目录后不会在下次启动时被重新补装。这样插件清单里的 builtin
 * 永远为 false。
 */
function seedPresetPlugins() {
    if (!builtinDir || !userDir) return
    if (!fs.statSync(builtinDir, { throwIfNoEntry: false })?.isDirectory()) return
    fs.mkdirSync(userDir, { recursive: true })
    const markerFile = path.join(userDir, ".preset-seeded.json")
    let seeded = {}
    try {
        const value = JSON.parse(fs.readFileSync(markerFile, "utf8"))
        if (value && typeof value === "object" && !Array.isArray(value)) seeded = value
    } catch {
        // Missing marker means this is the first launch after installation.
    }
    let changed = false
    const installed = new Map()
    for (const entry of fs.readdirSync(userDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue
        try {
            const manifest = JSON.parse(
                fs.readFileSync(path.join(userDir, entry.name, "plugin.json"), "utf8"),
            )
            if (manifest && typeof manifest.id === "string") {
                installed.set(manifest.id, {
                    dir: path.join(userDir, entry.name),
                    version: typeof manifest.version === "string" ? manifest.version : "",
                })
            }
        } catch {
            // Ignore malformed user folders; they are reported by scanDirectories.
        }
    }
    for (const entry of fs.readdirSync(builtinDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue
        const source = path.join(builtinDir, entry.name)
        let manifest
        try {
            manifest = JSON.parse(fs.readFileSync(path.join(source, "plugin.json"), "utf8"))
        } catch {
            continue
        }
        if (!manifest || typeof manifest.id !== "string" || !idPattern.test(manifest.id)) continue
        const version = typeof manifest.version === "string" ? manifest.version : ""
        const existing = installed.get(manifest.id)
        const seededVersion = typeof seeded[manifest.id] === "string" ? seeded[manifest.id] : ""
        if (seededVersion) {
            // 用户删除了预置插件后不再补装；用户替换过的插件也不覆盖。
            if (!existing || existing.version !== seededVersion) continue
            if (existing.version === version) continue
        } else if (existing && existing.version === version) {
            seeded[manifest.id] = version
            changed = true
            continue
        }
        const target = existing ? existing.dir : path.join(userDir, manifest.id)
        if (existing) fs.rmSync(existing.dir, { recursive: true, force: true })
        fs.mkdirSync(target, { recursive: true })
        fs.cpSync(source, target, { recursive: true, force: true })
        installed.set(manifest.id, { dir: target, version })
        seeded[manifest.id] = version
        changed = true
    }
    if (changed) fs.writeFileSync(markerFile, JSON.stringify(seeded, null, 2))
}

function scanDirectories() {
    const found = []
    const seen = new Set()
    if (!userDir || !fs.statSync(userDir, { throwIfNoEntry: false })?.isDirectory()) return found
    for (const entry of fs.readdirSync(userDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue
        try {
            const manifest = readManifest(path.join(userDir, entry.name))
            if (seen.has(manifest.id)) continue
            seen.add(manifest.id)
            found.push(manifest)
        } catch {
            // Invalid user folders are ignored; the management page can only
            // represent plugins with a readable manifest.
        }
    }
    return found
}

function publicInfo(record) {
    return {
        id: record.id,
        name: record.name,
        version: record.version,
        apiVersion: record.apiVersion,
        runtime: record.runtime,
        isolation: record.isolation,
        entry: record.entry,
        description: record.description,
        author: record.author,
        capabilities: record.capabilities,
        builtin: record.builtin,
        enabled: record.enabled,
        status: record.status,
        error: record.error,
    }
}

function listResult() {
    return {
        plugins: [...records.values()].map(publicInfo),
        userDirectory: userDir,
        builtinDirectory: builtinDir,
    }
}

function unload(record) {
    if (record.worker) {
        record.worker.removeAllListeners()
        void record.worker.terminate()
        record.worker = null
    }
    if (record.child) {
        record.child.removeAllListeners()
        record.child.kill()
        record.child = null
    }
    for (const pending of record.requests.values()) {
        clearTimeout(pending.timer)
        pending.reject(codedError("interrupted", "插件已重新加载"))
    }
    record.requests.clear()
    record.instance = null
    record.status = "disabled"
    record.error = undefined
}

function createRecord(manifest) {
    const record = {
        ...manifest,
        enabled: !state.disabled.has(manifest.id),
        status: "disabled",
        error: undefined,
        instance: null,
        worker: null,
        child: null,
        requests: new Map(),
    }
    return record
}

async function loadRecord(record) {
    unload(record)
    if (!record.enabled) return
    if (record.runtime === "web") {
        record.status = "ready"
        return
    }
    try {
        if (record.isolation === "shared") {
            const pluginDir = path.dirname(record.entryPath)
            for (const cached of Object.keys(require.cache)) {
                if (cached === record.entryPath || cached.startsWith(pluginDir + path.sep)) {
                    delete require.cache[cached]
                }
            }
            const plugin = require(record.entryPath)
            if (!plugin || typeof plugin.request !== "function") {
                throw new Error("Node 插件必须导出 request(action, params)")
            }
            record.instance = plugin
            record.status = "loaded"
            return
        }
        if (record.isolation === "worker") {
            await startWorker(record)
            record.status = "loaded"
            return
        }
        if (record.isolation === "process") {
            await startProcess(record)
            record.status = "loaded"
            return
        }
        throw new Error("不支持的隔离模式")
    } catch (error) {
        record.status = "error"
        record.error = error instanceof Error ? error.message : String(error)
    }
}

function startWorker(record) {
    return new Promise((resolve, reject) => {
        let settled = false
        const worker = new Worker(path.join(__dirname, "worker-entry.cjs"), {
            workerData: { entry: record.entryPath, pluginId: record.id },
        })
        record.worker = worker
        const finish = (error) => {
            if (settled) return
            settled = true
            if (error) reject(error)
            else resolve()
        }
        worker.on("message", (message) => {
            if (message?.type === "ready") {
                finish()
                return
            }
            if (message?.type === "fatal") {
                finish(codedError("failed", message.error || "插件启动失败"))
                return
            }
            handleWorkerReply(record, message)
        })
        worker.on("error", (error) => {
            record.status = "error"
            record.error = error instanceof Error ? error.message : String(error)
            if (!settled) finish(error)
            rejectWorkerRequests(record, error)
        })
        worker.on("exit", (code) => {
            record.status = "error"
            record.error = `插件 worker 退出（${code}）`
            if (!settled) finish(codedError("failed", record.error))
            record.worker = null
            rejectWorkerRequests(record, codedError("interrupted", record.error))
        })
    })
}

function handleWorkerReply(record, message) {
    if (!message || !Number.isSafeInteger(message.id)) return
    const pending = record.requests.get(message.id)
    if (!pending) return
    record.requests.delete(message.id)
    clearTimeout(pending.timer)
    if (message.ok) pending.resolve(message.result)
    else pending.reject(codedError(message.code || "failed", message.error || "插件调用失败"))
}

function rejectWorkerRequests(record, error) {
    for (const pending of record.requests.values()) {
        clearTimeout(pending.timer)
        pending.reject(error)
    }
    record.requests.clear()
}

function startProcess(record) {
    return new Promise((resolve, reject) => {
        let settled = false
        const child = spawn(process.execPath, [path.join(__dirname, "process-entry.cjs")], {
            cwd: path.dirname(record.entryPath),
            env: {
                ...process.env,
                FLOZEN_PLUGIN_ENTRY: record.entryPath,
                FLOZEN_PLUGIN_ID: record.id,
            },
            stdio: ["pipe", "pipe", "ignore"],
            windowsHide: true,
        })
        record.child = child
        let buffer = ""
        child.stdout.setEncoding("utf8")
        child.stdout.on("data", (chunk) => {
            buffer += chunk
            let newline
            while ((newline = buffer.indexOf("\n")) >= 0) {
                const line = buffer.slice(0, newline)
                buffer = buffer.slice(newline + 1)
                let message
                try {
                    message = JSON.parse(line)
                } catch {
                    continue
                }
                if (message?.type === "ready" && !settled) {
                    settled = true
                    resolve()
                } else if (message?.type === "fatal" && !settled) {
                    settled = true
                    reject(codedError("failed", message.error || "插件启动失败"))
                } else {
                    handleWorkerReply(record, message)
                }
            }
        })
        child.on("error", (error) => {
            record.status = "error"
            record.error = error instanceof Error ? error.message : String(error)
            if (!settled) {
                settled = true
                reject(error)
            }
            rejectWorkerRequests(record, error)
        })
        child.on("exit", (code) => {
            record.status = "error"
            record.error = `插件进程退出（${code}）`
            if (!settled) {
                settled = true
                reject(codedError("failed", record.error))
            }
            record.child = null
            rejectWorkerRequests(record, codedError("interrupted", record.error))
        })
    })
}

function requestThroughChannel(record, action, params) {
    const id = ++nextRequestId
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            record.requests.delete(id)
            reject(codedError("timeout", "插件请求超时"))
        }, REQUEST_TIMEOUT_MS)
        record.requests.set(id, { resolve, reject, timer })
        const message = { id, action, params: params ?? {}, context: { pluginId: record.id } }
        try {
            if (record.isolation === "worker" && record.worker) record.worker.postMessage(message)
            else if (record.isolation === "process" && record.child) {
                record.child.stdin.write(JSON.stringify(message) + "\n")
            } else {
                throw codedError("unavailable", "插件未运行")
            }
        } catch (error) {
            record.requests.delete(id)
            clearTimeout(timer)
            reject(error)
        }
    })
}

async function callPlugin(record, action, params) {
    if (!record.enabled) throw codedError("unavailable", "插件已禁用")
    if (record.status !== "loaded" && record.runtime === "node") await loadRecord(record)
    if (record.status !== "loaded") throw codedError("unavailable", record.error || "插件未加载")
    if (record.isolation === "shared") {
        let timer
        const timeout = new Promise((_, reject) => {
            timer = setTimeout(
                () => reject(codedError("timeout", "插件请求超时")),
                REQUEST_TIMEOUT_MS,
            )
        })
        try {
            return await Promise.race([
                Promise.resolve(
                    record.instance.request(action, params ?? {}, { pluginId: record.id }),
                ),
                timeout,
            ])
        } finally {
            clearTimeout(timer)
        }
    }
    return requestThroughChannel(record, action, params)
}

async function refresh() {
    const manifests = scanDirectories()
    const ids = new Set(manifests.map((manifest) => manifest.id))
    for (const [id, record] of records) {
        if (!ids.has(id)) {
            unload(record)
            records.delete(id)
        }
    }
    const loads = []
    for (const manifest of manifests) {
        let record = records.get(manifest.id)
        if (!record) {
            record = createRecord(manifest)
            records.set(manifest.id, record)
            loads.push(loadRecord(record))
            continue
        }
        const changed =
            record.name !== manifest.name ||
            record.version !== manifest.version ||
            record.entryPath !== manifest.entryPath ||
            record.isolation !== manifest.isolation ||
            record.runtime !== manifest.runtime
        Object.assign(record, {
            name: manifest.name,
            version: manifest.version,
            apiVersion: manifest.apiVersion,
            runtime: manifest.runtime,
            isolation: manifest.isolation,
            entry: manifest.entry,
            entryPath: manifest.entryPath,
            description: manifest.description,
            author: manifest.author,
            capabilities: manifest.capabilities,
            settings: manifest.settings,
            builtin: false,
            enabled: !state.disabled.has(manifest.id),
        })
        if (changed || (record.enabled && record.status === "disabled")) loads.push(loadRecord(record))
    }
    await Promise.all(loads)
}

async function setEnabled(pluginId, enabled) {
    await refresh()
    const record = records.get(pluginId)
    if (!record) throw codedError("not_found", "插件不存在")
    record.enabled = Boolean(enabled)
    if (record.enabled) {
        state.disabled.delete(pluginId)
        await loadRecord(record)
    } else {
        state.disabled.add(pluginId)
        unload(record)
    }
    saveState()
    return listResult()
}

async function reload(pluginId) {
    await refresh()
    const record = records.get(pluginId)
    if (!record) throw codedError("not_found", "插件不存在")
    await loadRecord(record)
    return listResult()
}

async function readUi(pluginId) {
    await refresh()
    const record = records.get(pluginId)
    if (!record) throw codedError("not_found", "插件不存在")
    if (!record.enabled) throw codedError("unavailable", "插件已禁用")
    if (record.runtime !== "web") throw codedError("invalid_request", "不是 web 插件")
    const source = fs.readFileSync(record.entryPath, "utf8")
    if (Buffer.byteLength(source) > MAX_PLUGIN_BYTES) throw codedError("too_large", "插件入口过大")
    return { source }
}

async function dispatch(message) {
    if (!message || !Number.isSafeInteger(message.id) || message.id < 0) return
    try {
        let result
        if (message.method === "list") {
            await refresh()
            result = listResult()
        } else if (message.method === "set_enabled") {
            result = await setEnabled(String(message.pluginId || ""), Boolean(message.params?.enabled))
        } else if (message.method === "reload") {
            result = await reload(String(message.pluginId || ""))
        } else if (message.method === "read_ui") {
            result = await readUi(String(message.pluginId || ""))
        } else if (message.method === "call") {
            await refresh()
            const record = records.get(String(message.pluginId || ""))
            if (!record) throw codedError("not_found", "插件不存在")
            result = await callPlugin(record, String(message.action || ""), message.params)
        } else {
            throw codedError("invalid_request", "未知的宿主方法")
        }
        writeFrame(JSON.stringify({ id: message.id, ok: true, result: result ?? null }) + "\n")
    } catch (error) {
        writeFrame(
            JSON.stringify({
                id: message.id,
                ok: false,
                code: error?.code || "failed",
                error: String(error?.message || error).slice(0, 2000),
            }) + "\n",
        )
    }
}

async function run() {
    readState()
    seedPresetPlugins()
    await refresh()
    const utf8 = new TextDecoder("utf-8", { fatal: true })
    let buffer = ""
    for await (const chunk of process.stdin) {
        buffer += utf8.decode(chunk, { stream: true })
        let newline
        while ((newline = buffer.indexOf("\n")) >= 0) {
            const line = buffer.slice(0, newline)
            buffer = buffer.slice(newline + 1)
            let message
            try {
                message = JSON.parse(line)
            } catch {
                continue
            }
            const task = dispatch(message)
            activeDispatches.add(task)
            void task.finally(() => activeDispatches.delete(task))
        }
        if (buffer.length > 64 * 1024 * 1024) buffer = ""
    }
}

async function shutdown() {
    await Promise.allSettled([...activeDispatches])
    for (const record of records.values()) unload(record)
    process.exit(0)
}

void run().catch(fail)
