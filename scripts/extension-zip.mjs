/**
 * Package the browser extension (extension/) for Chrome and Firefox.
 *
 *   npm run extension:zip
 *
 * Writes, in extension/dist/ (ignored by git):
 *   muninn-chrome-<version>.zip   — Chrome, Edge, Brave (manifest as is)
 *   muninn-firefox-<version>.zip  — Firefox (manifest adapted, see below)
 *   firefox/                      — the same, unpacked, for about:debugging
 *
 * One code base; only the manifest differs. Firefox runs the background as
 * an event page (background.scripts, which lists the shared scripts Chrome's
 * service worker loads with importScripts), needs an add-on id, and has no
 * minimum_chrome_version.
 *
 * No dependency: the zip is written here (deflate from node:zlib), which is
 * all a store or about:debugging asks of it.
 */
import fs from "node:fs"
import path from "node:path"
import zlib from "node:zlib"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "extension")
const dist = path.join(root, "dist")
const FILES = ["background.js", "popup.html", "popup.js", "options.html", "options.js", "style.css"]
const DIRS = ["lib", "icons"]

function sources() {
  const out = [...FILES]
  for (const dir of DIRS) {
    for (const name of fs.readdirSync(path.join(root, dir)).sort()) {
      if (!name.startsWith(".") && !name.startsWith("._")) out.push(`${dir}/${name}`)
    }
  }
  return out
}

function firefoxManifest(chrome) {
  const m = structuredClone(chrome)
  m.background = { scripts: ["lib/api.js", "lib/read-page.js", "background.js"] }
  delete m.minimum_chrome_version
  m.browser_specific_settings = {
    gecko: {
      // Stable id: storage and permissions survive a reinstall. Change it before publishing on AMO if you like.
      id: "capture@muninn.extension",
      // optional_host_permissions and scripting.executeScript({ func }) in MV3.
      strict_min_version: "128.0",
    },
  }
  return m
}

// --- a minimal zip writer -------------------------------------------------

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc32 = (buf) => {
  if (typeof zlib.crc32 === "function") return zlib.crc32(buf) >>> 0
  let c = 0xffffffff
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function zip(entries) {
  const locals = []
  const centrals = []
  let offset = 0
  // A fixed date (1 Jan 2025): the same sources give the same archive.
  const time = 0
  const date = ((2025 - 1980) << 9) | (1 << 5) | 1
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, "utf8")
    const deflated = zlib.deflateRawSync(data, { level: 9 })
    const stored = deflated.length >= data.length
    const body = stored ? data : deflated
    const crc = crc32(data)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6) // UTF-8 names
    local.writeUInt16LE(stored ? 0 : 8, 8)
    local.writeUInt16LE(time, 10)
    local.writeUInt16LE(date, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(body.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    local.writeUInt16LE(0, 28)
    locals.push(local, nameBuf, body)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt16LE(stored ? 0 : 8, 10)
    central.writeUInt16LE(time, 12)
    central.writeUInt16LE(date, 14)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(body.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(nameBuf.length, 28)
    central.writeUInt32LE(0, 30) // extra + comment lengths
    central.writeUInt32LE(0, 34) // disk number + internal attributes
    central.writeUInt32LE(0, 38) // external attributes
    central.writeUInt32LE(offset, 42)
    centrals.push(central, nameBuf)
    offset += local.length + nameBuf.length + body.length
  }
  const centralSize = centrals.reduce((n, b) => n + b.length, 0)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(centralSize, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, ...centrals, end])
}

// --- build -----------------------------------------------------------------

const chromeManifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"))
const version = chromeManifest.version
const files = sources().map((name) => ({ name, data: fs.readFileSync(path.join(root, name)) }))
const json = (m) => Buffer.from(JSON.stringify(m, null, 2) + "\n")

fs.rmSync(dist, { recursive: true, force: true })
fs.mkdirSync(dist, { recursive: true })

const chromeZip = path.join(dist, `muninn-chrome-${version}.zip`)
fs.writeFileSync(chromeZip, zip([{ name: "manifest.json", data: json(chromeManifest) }, ...files]))

const ff = firefoxManifest(chromeManifest)
const firefoxZip = path.join(dist, `muninn-firefox-${version}.zip`)
fs.writeFileSync(firefoxZip, zip([{ name: "manifest.json", data: json(ff) }, ...files]))

const ffDir = path.join(dist, "firefox")
for (const { name, data } of [{ name: "manifest.json", data: json(ff) }, ...files]) {
  fs.mkdirSync(path.dirname(path.join(ffDir, name)), { recursive: true })
  fs.writeFileSync(path.join(ffDir, name), data)
}

for (const f of [chromeZip, firefoxZip]) console.log(`${path.relative(process.cwd(), f)}  ${(fs.statSync(f).size / 1024).toFixed(1)} Ko`)
console.log(`${path.relative(process.cwd(), ffDir)}/  (Firefox, à charger depuis about:debugging)`)
