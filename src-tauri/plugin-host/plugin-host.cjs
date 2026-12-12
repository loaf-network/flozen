"use strict"

// A single Node process hosts every Node-based music provider. Plugins run either
// in this main thread (shared), in a worker thread, or in a separate process.
// This file talks JSON lines with the Rust side and never writes logs to stdout.

const fs = require("node:fs")
const path = require("node:path")
const zlib = require("node:zlib")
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

const userDir = process.env.FLOZEN_PLUGIN_USER_DIR || ""
const stateFile = process.env.FLOZEN_PLUGIN_STATE_FILE || ""

const MAX_PLUGIN_BYTES = 1024 * 1024
const MAX_PACKAGE_BYTES = 64 * 1024 * 1024
const MAX_EXTRACTED_BYTES = 256 * 1024 * 1024
const MAX_ARCHIVE_ENTRIES = 10000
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
    let account
    if (raw.account !== undefined) {
        if (!raw.account || typeof raw.account !== "object" || Array.isArray(raw.account)) {
            throw new Error("插件 account 必须是对象")
        }
        const ui = typeof raw.account.ui === "string" ? raw.account.ui.trim() : ""
        if (!ui || path.isAbsolute(ui)) throw new Error("插件 account.ui 必须是相对路径")
        const uiPath = path.resolve(dir, ui)
        if (!uiPath.startsWith(prefix)) throw new Error("插件 account.ui 越出插件目录")
        if (!fs.statSync(uiPath, { throwIfNoEntry: false })?.isFile()) {
            throw new Error("插件 account.ui 文件不存在")
        }
        account = {
            title:
                typeof raw.account.title === "string" && raw.account.title.trim()
                    ? raw.account.title.trim()
                    : `${raw.name.trim()} 账号`,
            description:
                typeof raw.account.description === "string"
                    ? raw.account.description
                    : undefined,
            ui,
            uiPath,
        }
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
        account,
    }
}

function readJsonFile(file) {
    try {
        return JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""))
    } catch {
        return undefined
    }
}

/** 旧预置插件被移除后，同步清掉它遗留在插件账号文件里的网易云账号。 */
function removeLegacyNeteaseAccount() {
    if (!stateFile) return
    const file = path.join(path.dirname(stateFile), "flozen-plugin-accounts.json")
    const value = readJsonFile(file)
    if (!value || typeof value !== "object" || Array.isArray(value)) return
    const accounts = value.accounts
    if (!accounts || typeof accounts !== "object" || Array.isArray(accounts)) return
    if (!Object.prototype.hasOwnProperty.call(accounts, "netease")) return
    delete accounts.netease
    const content = JSON.stringify(value, null, 2)
    const temporary = `${file}.tmp-${process.pid}-${Date.now()}`
    try {
        fs.writeFileSync(temporary, content)
        fs.renameSync(temporary, file)
        return
    } catch {
        try {
            fs.rmSync(temporary, { force: true })
        } catch {
            // 临时文件清理失败不影响后续直接写入。
        }
    }
    try {
        fs.writeFileSync(file, content)
    } catch {
        // 账号文件不可写时保持原样，插件扫描仍应继续。
    }
}

/**
 * 一次性清理旧版本内置预置插件：.preset-seeded.json 记录了播种时的 id/version，
 * 只有目录里的 plugin.json 与记录完全一致才删除；用户升级后的目录保留。
 */
function cleanupLegacyPresetPlugins() {
    if (!userDir) return
    const root = path.resolve(userDir)
    const marker = path.join(root, ".preset-seeded.json")
    const seeded = readJsonFile(marker)
    if (!seeded || typeof seeded !== "object" || Array.isArray(seeded)) return
    const removed = new Set()
    for (const [id, version] of Object.entries(seeded)) {
        if (typeof version !== "string" || !idPattern.test(id) || id.includes("..")) continue
        const pluginDir = path.resolve(root, id)
        if (path.dirname(pluginDir) !== root) continue
        const manifest = readJsonFile(path.join(pluginDir, "plugin.json"))
        if (
            !manifest ||
            typeof manifest !== "object" ||
            Array.isArray(manifest) ||
            manifest.id !== id ||
            manifest.version !== version
        ) {
            continue
        }
        try {
            fs.rmSync(pluginDir, { recursive: true, force: true })
            removed.add(id)
        } catch {
            // 删除失败时保留目录，标记文件仍会清理，避免反复尝试。
        }
    }
    try {
        fs.rmSync(marker, { force: true })
    } catch {
        // 标记文件删除失败时下次启动再处理。
    }
    if (removed.has("netease")) removeLegacyNeteaseAccount()
}

function scanDirectories() {
    const found = []
    const seen = new Set()
    if (!userDir || !fs.statSync(userDir, { throwIfNoEntry: false })?.isDirectory()) return found
    for (const entry of fs.readdirSync(userDir, { withFileTypes: true })) {
        if (!entry.isDirectory() || entry.name.startsWith(".")) continue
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

function findZipEnd(buffer) {
    const minimum = Math.max(0, buffer.length - 22 - 0xffff)
    for (let offset = buffer.length - 22; offset >= minimum; offset -= 1) {
        if (buffer.readUInt32LE(offset) === 0x06054b50) return offset
    }
    throw codedError("invalid_request", "插件包不是有效的 ZIP 文件")
}

function extractZip(buffer, destination) {
    if (buffer.length > MAX_PACKAGE_BYTES) throw codedError("too_large", "插件包过大")
    const end = findZipEnd(buffer)
    const count = buffer.readUInt16LE(end + 10)
    const directorySize = buffer.readUInt32LE(end + 12)
    const directoryOffset = buffer.readUInt32LE(end + 16)
    if (count === 0 || count > MAX_ARCHIVE_ENTRIES) {
        throw codedError("invalid_request", "插件包文件数量无效")
    }
    if (directoryOffset + directorySize > buffer.length) {
        throw codedError("invalid_request", "插件包目录损坏")
    }
    fs.mkdirSync(destination, { recursive: true })
    let cursor = directoryOffset
    let extractedBytes = 0
    for (let index = 0; index < count; index += 1) {
        if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== 0x02014b50) {
            throw codedError("invalid_request", "插件包目录损坏")
        }
        const method = buffer.readUInt16LE(cursor + 10)
        const compressedSize = buffer.readUInt32LE(cursor + 20)
        const uncompressedSize = buffer.readUInt32LE(cursor + 24)
        const nameLength = buffer.readUInt16LE(cursor + 28)
        const extraLength = buffer.readUInt16LE(cursor + 30)
        const commentLength = buffer.readUInt16LE(cursor + 32)
        const localOffset = buffer.readUInt32LE(cursor + 42)
        const nameEnd = cursor + 46 + nameLength
        if (nameEnd > buffer.length) throw codedError("invalid_request", "插件包目录损坏")
        const rawName = buffer.subarray(cursor + 46, nameEnd).toString("utf8")
        const name = rawName.replace(/\\/g, "/")
        cursor = nameEnd + extraLength + commentLength
        if (
            !name ||
            name.startsWith("/") ||
            /^[a-zA-Z]:/.test(name) ||
            name.includes("\0") ||
            name.split("/").some((segment) => segment === "..")
        ) {
            throw codedError("invalid_request", "插件包包含非法路径")
        }
        if (name.endsWith("/")) continue
        if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff) {
            throw codedError("invalid_request", "不支持 ZIP64 插件包")
        }
        if (uncompressedSize > MAX_EXTRACTED_BYTES - extractedBytes) {
            throw codedError("too_large", "插件包解压后过大")
        }
        if (
            localOffset + 30 > buffer.length ||
            buffer.readUInt32LE(localOffset) !== 0x04034b50
        ) {
            throw codedError("invalid_request", "插件包文件头损坏")
        }
        const localNameLength = buffer.readUInt16LE(localOffset + 26)
        const localExtraLength = buffer.readUInt16LE(localOffset + 28)
        const dataStart = localOffset + 30 + localNameLength + localExtraLength
        const dataEnd = dataStart + compressedSize
        if (dataEnd > buffer.length) throw codedError("invalid_request", "插件包文件数据损坏")
        const compressed = buffer.subarray(dataStart, dataEnd)
        let data
        if (method === 0) data = compressed
        else if (method === 8) {
            data = zlib.inflateRawSync(compressed, { maxOutputLength: uncompressedSize || 1 })
        } else {
            throw codedError("invalid_request", "插件包使用了不支持的压缩方式")
        }
        if (data.length !== uncompressedSize) {
            throw codedError("invalid_request", "插件包文件大小不一致")
        }
        extractedBytes += data.length
        const target = path.resolve(destination, name)
        if (!target.startsWith(destination + path.sep)) {
            throw codedError("invalid_request", "插件包包含非法路径")
        }
        fs.mkdirSync(path.dirname(target), { recursive: true })
        fs.writeFileSync(target, data, { mode: 0o644 })
    }
}

function findPackageRoot(directory) {
    if (fs.statSync(path.join(directory, "plugin.json"), { throwIfNoEntry: false })?.isFile()) {
        return directory
    }
    const candidates = fs
        .readdirSync(directory, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && entry.name !== "__MACOSX")
        .map((entry) => path.join(directory, entry.name))
        .filter((entry) =>
            fs.statSync(path.join(entry, "plugin.json"), { throwIfNoEntry: false })?.isFile(),
        )
    if (candidates.length !== 1) {
        throw codedError("invalid_request", "插件包必须包含唯一的 plugin.json")
    }
    return candidates[0]
}

async function installPlugin(urlValue) {
    const value = typeof urlValue === "string" ? urlValue.trim() : ""
    if (!value || value.length > 2048) throw codedError("invalid_request", "插件下载地址无效")
    let url
    try {
        url = new URL(value)
    } catch {
        throw codedError("invalid_request", "插件下载地址无效")
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") {
        throw codedError("invalid_request", "插件下载地址必须使用 HTTP 或 HTTPS")
    }
    if (!userDir) throw codedError("unavailable", "插件目录不可用")
    fs.mkdirSync(userDir, { recursive: true })
    let response
    try {
        response = await fetch(url, {
            signal: AbortSignal.timeout(30_000),
            redirect: "follow",
        })
    } catch {
        throw codedError("failed", "插件下载失败，请检查网络")
    }
    if (!response.ok) throw codedError("failed", `插件下载失败（HTTP ${response.status}）`)
    const length = Number(response.headers.get("content-length") || 0)
    if (length > MAX_PACKAGE_BYTES) throw codedError("too_large", "插件包过大")
    const buffer = Buffer.from(await response.arrayBuffer())
    if (buffer.length > MAX_PACKAGE_BYTES) throw codedError("too_large", "插件包过大")

    const stagingRoot = path.join(userDir, `.install-${process.pid}-${Date.now()}`)
    let installedId
    try {
        extractZip(buffer, stagingRoot)
        const source = findPackageRoot(stagingRoot)
        const manifest = readManifest(source)
        const current = records.get(manifest.id)
        if (current) unload(current)
        const target = path.join(userDir, manifest.id)
        const backup = path.join(userDir, `.backup-${manifest.id}-${Date.now()}`)
        let moved = false
        if (fs.existsSync(target)) {
            fs.renameSync(target, backup)
            moved = true
        }
        try {
            fs.cpSync(source, target, { recursive: true, force: true })
        } catch (error) {
            fs.rmSync(target, { recursive: true, force: true })
            if (moved) fs.renameSync(backup, target)
            throw error
        }
        fs.rmSync(backup, { recursive: true, force: true })
        installedId = manifest.id
    } finally {
        fs.rmSync(stagingRoot, { recursive: true, force: true })
    }
    await refresh()
    return {
        plugin: records.get(installedId) ? publicInfo(records.get(installedId)) : undefined,
        userDirectory: userDir,
    }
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
        account: record.account
            ? { title: record.account.title, description: record.account.description }
            : undefined,
        enabled: record.enabled,
        status: record.status,
        error: record.error,
    }
}

function listResult() {
    return {
        plugins: [...records.values()].map(publicInfo),
        userDirectory: userDir,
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
            account: manifest.account,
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

async function readAccountUi(pluginId) {
    await refresh()
    const record = records.get(pluginId)
    if (!record) throw codedError("not_found", "插件不存在")
    if (!record.enabled) throw codedError("unavailable", "插件已禁用")
    if (!record.account?.uiPath) throw codedError("invalid_request", "插件未提供账号界面")
    const source = fs.readFileSync(record.account.uiPath, "utf8")
    if (Buffer.byteLength(source) > MAX_PLUGIN_BYTES) {
        throw codedError("too_large", "插件账号界面过大")
    }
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
        } else if (message.method === "read_account_ui") {
            result = await readAccountUi(String(message.pluginId || ""))
        } else if (message.method === "install") {
            result = await installPlugin(message.params?.url)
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
    cleanupLegacyPresetPlugins()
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
