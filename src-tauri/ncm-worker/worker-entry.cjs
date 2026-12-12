"use strict"

const { parentPort, workerData } = require("node:worker_threads")

// Never let plugin logs corrupt the host's JSON-lines channel.
process.stdout.write = process.stderr.write = (_chunk, encoding, callback) => {
    const done = typeof encoding === "function" ? encoding : callback
    if (done) queueMicrotask(done)
    return true
}

function fail(error) {
    parentPort.postMessage({ type: "fatal", error: String(error?.stack || error).slice(0, 4000) })
    process.exit(1)
}

process.on("uncaughtException", fail)
process.on("unhandledRejection", fail)

let plugin
try {
    plugin = require(workerData.entry)
    if (!plugin || typeof plugin.request !== "function") {
        throw new Error("Node 插件必须导出 request(action, params)")
    }
} catch (error) {
    fail(error)
}

parentPort.postMessage({ type: "ready" })

parentPort.on("message", (message) => {
    if (!message || !Number.isSafeInteger(message.id)) return
    Promise.resolve()
        .then(() => plugin.request(String(message.action || ""), message.params || {}, message.context || {}))
        .then((result) => {
            parentPort.postMessage({ id: message.id, ok: true, result: result ?? null })
        })
        .catch((error) => {
            parentPort.postMessage({
                id: message.id,
                ok: false,
                code: error?.code || "failed",
                error: String(error?.message || error).slice(0, 2000),
            })
        })
})
