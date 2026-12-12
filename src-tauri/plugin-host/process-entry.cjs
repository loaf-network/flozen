"use strict"

const entry = process.env.FLOZEN_PLUGIN_ENTRY
const writeFrame = process.stdout.write.bind(process.stdout)

// Keep stdout reserved for protocol frames; plugin logs are discarded.
process.stdout.write = process.stderr.write = (_chunk, encoding, callback) => {
    const done = typeof encoding === "function" ? encoding : callback
    if (done) queueMicrotask(done)
    return true
}
const fail = (error) => {
    writeFrame(
        JSON.stringify({ type: "fatal", error: String(error?.stack || error).slice(0, 4000) }) +
            "\n",
    )
    process.exit(1)
}
process.stdout.on("error", fail)
process.on("uncaughtException", fail)
process.on("unhandledRejection", fail)

let plugin
try {
    if (!entry) throw new Error("缺少插件入口")
    plugin = require(entry)
    if (!plugin || typeof plugin.request !== "function") {
        throw new Error("Node 插件必须导出 request(action, params)")
    }
} catch (error) {
    fail(error)
}

writeFrame(JSON.stringify({ type: "ready" }) + "\n")

let buffer = ""
process.stdin.setEncoding("utf8")
process.stdin.on("data", (chunk) => {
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
        if (!message || !Number.isSafeInteger(message.id)) continue
        Promise.resolve()
            .then(() => plugin.request(String(message.action || ""), message.params || {}, message.context || {}))
            .then((result) => {
                writeFrame(JSON.stringify({ id: message.id, ok: true, result: result ?? null }) + "\n")
            })
            .catch((error) => {
                writeFrame(
                    JSON.stringify({
                        id: message.id,
                        ok: false,
                        code: error?.code || "failed",
                        error: String(error?.message || error).slice(0, 2000),
                    }) + "\n",
                )
            })
    }
})
process.stdin.once("end", () => process.exit(0))
