#!/usr/bin/env node
/**
 * Builds the icon data shared by the website and the phone app, for the icons
 * of collections and plumes:
 *
 *   lucide.json   { name: "<path …/>…" }   Lucide, from lucide-react-native
 *   iconoir.json  { name: "<path …/>…" }   Iconoir (regular), from iconoir
 *   emoji.json    [{ u, h, l, t, g }]       every emoji: character, OpenMoji
 *                                           file (hex, or null), French label,
 *                                           French keywords, group
 *
 * The SVG bodies are drawn by each side inside its own <svg> with the
 * library's stroke settings (see components/ItemIcon.tsx and
 * mobile/src/components/ItemIcon.tsx). OpenMoji images themselves are not
 * copied: the server serves them from node_modules (/api/icons/openmoji/…).
 *
 * Run after upgrading lucide-react-native, iconoir, emojibase-data or
 * openmoji:   node scripts/build-icons.mjs
 */
import fs from "node:fs"
import path from "node:path"

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..")
const out = [path.join(root, "lib/icons"), path.join(root, "mobile/src/icons")]

// --- Lucide: the icon nodes are literal objects in each ESM module.
const lucideDir = path.join(root, "mobile/node_modules/lucide-react-native/dist/esm/icons")
const lucide = {}
for (const file of fs.readdirSync(lucideDir).filter((f) => f.endsWith(".mjs"))) {
  const src = fs.readFileSync(path.join(lucideDir, file), "utf8")
  const m = src.match(/const __iconData = (\{[\s\S]*?\n\});/)
  if (!m) continue
  const data = Function(`return ${m[1]}`)()
  lucide[data.name] = data.node
    .map(([tag, attrs]) => `<${tag}${Object.entries(attrs).filter(([k]) => k !== "key").map(([k, v]) => ` ${k}="${v}"`).join("")}/>`)
    .join("")
}

// --- Iconoir: one SVG file per icon; keep what is inside <svg>.
const iconoirDir = path.join(root, "node_modules/iconoir/icons/regular")
const iconoir = {}
for (const file of fs.readdirSync(iconoirDir).filter((f) => f.endsWith(".svg"))) {
  const svg = fs.readFileSync(path.join(iconoirDir, file), "utf8")
  iconoir[file.slice(0, -4)] = svg.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "").replace(/\s*\n\s*/g, "")
}

// --- Emoji, with French labels and keywords; each matched to its OpenMoji file.
const openmojiDir = path.join(root, "node_modules/openmoji/color/svg")
const openmoji = new Set(fs.readdirSync(openmojiDir).map((f) => f.replace(/\.svg$/, "")))
const findOpenmoji = (hex) => [hex, hex.replace(/-FE0F/g, ""), `${hex}-FE0F`].find((h) => openmoji.has(h)) ?? null
const COMPONENT_GROUP = 2
const emoji = JSON.parse(fs.readFileSync(path.join(root, "node_modules/emojibase-data/fr/compact.json"), "utf8"))
  .filter((e) => e.group !== undefined && e.group !== COMPONENT_GROUP)
  .map((e) => ({ u: e.unicode, h: findOpenmoji(e.hexcode), l: e.label, t: (e.tags ?? []).join(" "), g: e.group }))

for (const dir of out) {
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, "lucide.json"), JSON.stringify(lucide))
  fs.writeFileSync(path.join(dir, "iconoir.json"), JSON.stringify(iconoir))
  fs.writeFileSync(path.join(dir, "emoji.json"), JSON.stringify(emoji))
}
console.log(`lucide ${Object.keys(lucide).length}, iconoir ${Object.keys(iconoir).length}, emoji ${emoji.length} (${emoji.filter((e) => e.h).length} with OpenMoji)`)
