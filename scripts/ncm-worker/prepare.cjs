const { spawnSync } = require("node:child_process")
const { createHash } = require("node:crypto")
const fs = require("node:fs")
const path = require("node:path")
const { pipeline } = require("node:stream/promises")

const nodeVersion = "24.19.0"
// https://nodejs.org/dist/v24.19.0/SHASUMS256.txt
const releases = {
    "x86_64-pc-windows-msvc": [
        "win-x64.zip",
        "57f71ab3652e797d84acddc79c81cc9ff1c6ddb2a1974cdb83f00fee9bff4c73",
    ],
    "aarch64-pc-windows-msvc": [
        "win-arm64.zip",
        "8502f4a50b458d4cc38ed8f2001556c2cd239d464920f74017926ccb1e1c157f",
    ],
    "x86_64-apple-darwin": [
        "darwin-x64.tar.gz",
        "d1b5e999db158c62fe8f7267a4476b035d8bd93b1a605bac24a3f0dd166e3316",
    ],
    "aarch64-apple-darwin": [
        "darwin-arm64.tar.gz",
        "8294b7aa9b03997481c06babf1e8b270c859358f27da57a11509afe537ac381d",
    ],
    "x86_64-unknown-linux-gnu": [
        "linux-x64.tar.gz",
        "f625d97cd707df4ff96254916fbc5ff014f09c09effe5a1e0ca8f6d41a8789d4",
    ],
    "aarch64-unknown-linux-gnu": [
        "linux-arm64.tar.gz",
        "d28c8a5bf0a808f0ed434a1dce8c54ae98f0371c0bd86ac58abc613f73e6643f",
    ],
}
const installedWindowsX64 = {
    // Official win-x64/node.exe and the LICENSE from node-v24.19.0-win-x64.zip.
    executable: "3602f2bb1a10f2cbab4c36886218a33c1ab3db87290e73b033c46c77147d0237",
    license: "d9c4eeda951d6d08f4aa1316b61aafcf67e6da5f79b18f8edeb56fa6abdc038c",
}

const tauriDir = path.resolve(__dirname, "../../src-tauri")
const sourceDir = path.join(tauriDir, "ncm-worker")
const runtimeDir = path.join(tauriDir, "ncm-worker-runtime")
const binariesDir = path.join(tauriDir, "binaries")
const cacheDir = path.join(binariesDir, ".ncm-cache")
const installArgs = [
    "ci",
    "--omit=dev",
    "--ignore-scripts",
    "--no-bin-links",
    "--install-strategy=hoisted",
    "--no-audit",
    "--no-fund",
    "--prefer-offline",
]

function run(command, args, cwd) {
    const result = spawnSync(command, args, { cwd, stdio: "inherit" })
    if (result.error) throw result.error
    if (result.status !== 0)
        throw new Error(`${command} ${args.join(" ")} failed (${result.signal ?? result.status})`)
}

function targetTriple() {
    // Tauri sets this for both before hooks, including explicit --target builds.
    const supplied =
        process.argv[2] || process.env.TAURI_ENV_TARGET_TRIPLE || process.env.CARGO_BUILD_TARGET
    if (supplied) return supplied
    const result = spawnSync("rustc", ["-vV"], { encoding: "utf8", cwd: tauriDir })
    const host = result.stdout?.match(/^host: (\S+)/m)?.[1]
    if (!host || result.status !== 0) {
        throw new Error(
            "Could not detect the Rust target. Install rustc or pass `npm run prepare:ncm-worker -- <target-triple>`.",
            {
                cause: result.error,
            },
        )
    }
    return host
}

async function sha256(file) {
    const hash = createHash("sha256")
    for await (const chunk of fs.createReadStream(file)) hash.update(chunk)
    return hash.digest("hex")
}

function readIfPresent(file) {
    try {
        return fs.readFileSync(file)
    } catch (error) {
        if (error.code !== "ENOENT") throw error
        return undefined
    }
}

async function matches(file, expected) {
    if (!expected) return false
    try {
        return (await sha256(file)) === expected
    } catch (error) {
        if (error.code !== "ENOENT") throw error
        return false
    }
}

function readReceipt(file) {
    try {
        return JSON.parse(readIfPresent(file) ?? "null")
    } catch (error) {
        if (!(error instanceof SyntaxError)) throw error
        return null
    }
}

async function prepareNode(target, release, temp) {
    const [archiveSuffix, archiveSha256] = release
    const windows = archiveSuffix.endsWith(".zip")
    const output = path.join(binariesDir, `ncm-node-${target}${windows ? ".exe" : ""}`)
    const license = path.join(cacheDir, `${target}.LICENSE`)
    const receiptPath = path.join(cacheDir, `${target}.json`)
    const receipt = readReceipt(receiptPath)
    if (
        receipt?.archiveSha256 === archiveSha256 &&
        (await matches(output, receipt.executable)) &&
        (await matches(license, receipt.license))
    ) {
        if (!windows) fs.chmodSync(output, 0o755)
        console.log(`[ncm-worker] Reusing Node v${nodeVersion} for ${target}`)
        return license
    }

    const localLicense = path.join(path.dirname(fs.realpathSync(process.execPath)), "LICENSE")
    let stagedBinary
    let stagedLicense
    if (
        target === "x86_64-pc-windows-msvc" &&
        process.platform === "win32" &&
        process.arch === "x64" &&
        process.version === `v${nodeVersion}` &&
        (await matches(process.execPath, installedWindowsX64.executable)) &&
        (await matches(localLicense, installedWindowsX64.license))
    ) {
        console.log(`[ncm-worker] Using the verified local Node v${nodeVersion} Windows release`)
        stagedBinary = path.join(temp, "node.exe")
        stagedLicense = path.join(temp, "LICENSE")
        fs.copyFileSync(process.execPath, stagedBinary)
        fs.copyFileSync(localLicense, stagedLicense)
    } else {
        const name = `node-v${nodeVersion}-${archiveSuffix}`
        const url = `https://nodejs.org/dist/v${nodeVersion}/${name}`
        console.log(`[ncm-worker] Downloading ${url}`)
        const archive = path.join(temp, name)
        const response = await globalThis.fetch(url, {
            signal: globalThis.AbortSignal.timeout(300_000),
        })
        if (!response.ok || !response.body)
            throw new Error(`Download failed (HTTP ${response.status}): ${url}`)
        await pipeline(response.body, fs.createWriteStream(archive))
        if (!(await matches(archive, archiveSha256))) throw new Error(`SHA-256 mismatch: ${name}`)

        // Extract only the executable and complete distribution license, not npm.
        const root = name.replace(/\.(zip|tar\.gz)$/, "")
        const binaryMember = `${root}/${windows ? "node.exe" : "bin/node"}`
        const licenseMember = `${root}/LICENSE`
        // Windows' built-in tar can unpack ZIP, unlike Git for Windows' GNU tar.
        const windowsTar =
            process.platform === "win32" && process.env.SystemRoot
                ? path.join(process.env.SystemRoot, "System32", "tar.exe")
                : undefined
        const tar = windowsTar && fs.existsSync(windowsTar) ? windowsTar : "tar"
        run(tar, ["-xf", archive, "-C", temp, binaryMember, licenseMember], temp)
        stagedBinary = path.join(temp, binaryMember)
        stagedLicense = path.join(temp, licenseMember)
    }

    const nextReceipt = {
        archiveSha256,
        executable: await sha256(stagedBinary),
        license: await sha256(stagedLicense),
    }
    if (!windows) fs.chmodSync(stagedBinary, 0o755)
    fs.renameSync(stagedBinary, output)
    fs.renameSync(stagedLicense, license)
    fs.writeFileSync(receiptPath, JSON.stringify(nextReceipt))
    return license
}

function sourceFiles() {
    const files = []
    const walk = (directory, prefix = "") => {
        for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
            if (entry.name === "node_modules") continue
            if (entry.isDirectory()) {
                walk(path.join(directory, entry.name), `${prefix}${entry.name}/`)
                continue
            }
            if (entry.name === "package.json" || entry.name === "package-lock.json") {
                continue
            }
            files.push({
                path: `${prefix}${entry.name}`,
                bytes: fs.readFileSync(path.join(directory, entry.name)),
            })
        }
    }
    walk(sourceDir)
    return files.sort((left, right) => left.path.localeCompare(right.path))
}

function workerInputs() {
    const manifest = fs.readFileSync(path.join(sourceDir, "package.json"))
    const lock = fs.readFileSync(path.join(sourceDir, "package-lock.json"))
    const files = sourceFiles()
    const { packages } = JSON.parse(lock)
    if (!packages) throw new Error("The worker requires an npm lockfile with package metadata")
    for (const [name, metadata] of Object.entries(packages)) {
        if (!name || metadata.dev) continue
        // The same lock must be installable on the build host for either target architecture.
        if (
            !metadata.integrity ||
            metadata.link ||
            metadata.hasInstallScript ||
            metadata.os ||
            metadata.cpu ||
            metadata.libc
        ) {
            throw new Error(
                `Worker dependency ${name} is not a locked, platform-independent package`,
            )
        }
    }
    const digest = createHash("sha256")
        .update(JSON.stringify(installArgs))
        .update(manifest)
        .update("\0")
        .update(lock)
    for (const file of files) digest.update("\0").update(file.path).update("\0").update(file.bytes)
    return { manifest, lock, files, key: digest.digest("hex") }
}

function installWorker(inputs, license, temp) {
    const stamp = path.join(cacheDir, "worker-deps")
    const hasModulesDir = (dir) =>
        fs.statSync(path.join(dir, "node_modules"), { throwIfNoEntry: false })?.isDirectory()
    const dependenciesUpToDate =
        readIfPresent(stamp)?.toString() === inputs.key && hasModulesDir(runtimeDir)
    const output = dependenciesUpToDate ? runtimeDir : path.join(temp, "worker")
    const resources = [
        ...inputs.files.map((file) => [file.path, file.bytes]),
        ["node-LICENSE.txt", fs.readFileSync(license)],
    ]
    if (!dependenciesUpToDate) {
        const npm = process.env.npm_execpath
        if (!npm) throw new Error("Run npm run prepare:ncm-worker to install worker dependencies")
        fs.mkdirSync(output)
        fs.writeFileSync(path.join(output, "package.json"), inputs.manifest)
        fs.writeFileSync(path.join(output, "package-lock.json"), inputs.lock)
        run(process.execPath, [npm, ...installArgs], output)
        if (!hasModulesDir(output)) throw new Error("npm ci did not produce worker node_modules")
        // Keep package metadata and licenses inside dependencies; omit the installer inputs and npm's receipt.
        for (const file of [
            "package.json",
            "package-lock.json",
            "node_modules/.package-lock.json",
        ]) {
            fs.rmSync(path.join(output, file), { force: true })
        }
    }
    for (const [name, bytes] of resources) {
        const destination = path.join(output, name)
        if (readIfPresent(destination)?.equals(bytes)) continue
        const staged = path.join(temp, name)
        fs.mkdirSync(path.dirname(staged), { recursive: true })
        fs.writeFileSync(staged, bytes)
        fs.mkdirSync(path.dirname(destination), { recursive: true })
        fs.renameSync(staged, destination)
    }
    if (dependenciesUpToDate) {
        console.log("[ncm-worker] Reusing locked worker dependencies")
    } else {
        fs.rmSync(runtimeDir, { recursive: true, force: true })
        fs.renameSync(output, runtimeDir)
        fs.writeFileSync(stamp, inputs.key)
    }
}

async function main() {
    const target = targetTriple()
    if (!Object.hasOwn(releases, target))
        throw new Error(`No pinned Node runtime for Rust target ${target}`)
    const inputs = workerInputs()
    fs.mkdirSync(cacheDir, { recursive: true })
    const temp = fs.mkdtempSync(path.join(binariesDir, ".ncm-prepare-"))
    try {
        const license = await prepareNode(target, releases[target], temp)
        installWorker(inputs, license, temp)
        console.log(`[ncm-worker] Runtime ready for ${target}`)
    } finally {
        fs.rmSync(temp, { recursive: true, force: true })
    }
}

main().catch((error) => {
    console.error(`[ncm-worker] ${error.message}`)
    if (error.cause) console.error(error.cause)
    process.exitCode = 1
})
