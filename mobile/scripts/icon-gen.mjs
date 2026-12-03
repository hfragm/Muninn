// Muninn launcher icon: the centre button's papercut (PaperFab), in white.
import { chromium } from "playwright"
const out = process.argv[2]
function rand(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647 } }
function blob(cx, cy, r, wobble, seed) {
  const next = rand(seed)
  const waves = [2, 3, 5, 7].map((k, i) => ({ k, a: wobble / (i + 1) * (0.6 + next() * 0.8), p: next() * Math.PI * 2 }))
  const N = 56
  const pts = Array.from({ length: N }, (_, j) => { const t = (j / N) * Math.PI * 2; const rr = r * (1 + waves.reduce((s, w) => s + w.a * Math.sin(w.k * t + w.p), 0)); return [cx + rr * Math.cos(t), cy + rr * Math.sin(t)] })
  const mid = (i) => { const [x1, y1] = pts[i % N], [x2, y2] = pts[(i + 1) % N]; return [(x1 + x2) / 2, (y1 + y2) / 2] }
  let d = `M${mid(0).join(" ")}`
  for (let i = 1; i <= N; i++) d += `Q${pts[i % N].join(" ")} ${mid(i).join(" ")}`
  return d + "Z"
}
const mix = (a, b, t) => { const n = (h, i) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16); return "#" + [0, 1, 2].map((i) => Math.round(n(a, i) + (n(b, i) - n(a, i)) * t).toString(16).padStart(2, "0")).join("") }
const HOLES = [0.74, 0.59, 0.45, 0.32]
/** scale: hole radius base, k: shadow scale (button is 62 px with these shadows). */
function art({ W, R, k, mono }) {
  const c = W / 2
  const fill = (lv) => mix("#FFFFFF", "#C3C8DC", lv * 0.16)
  const holes = HOLES.map((h, i) => blob(c + i * 0.4 * k, c + i * 0.6 * k, R * h, 0.06, 101 + i * 37))
  const sheet = (i) => `M0 0H${W}V${W}H0Z ${holes[i]}`
  if (mono) return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}">${holes.map((h) => `<path d="${h}" fill="none" stroke="#fff" stroke-width="${3 * k}"/>`).join("")}</svg>`
  const sh = `<filter id="s" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB"><feDropShadow dx="${1.3 * k}" dy="${1.9 * k}" stdDeviation="${0.8 * k}" flood-color="#262B5C" flood-opacity=".30"/><feDropShadow dx="${-0.5 * k}" dy="${-0.6 * k}" stdDeviation="0" flood-color="#fff" flood-opacity=".95"/></filter>`
  const layers = HOLES.map((_, i) => i).reverse().map((i) => `<path d="${sheet(i)}" fill-rule="evenodd" fill="${fill(i)}" filter="url(#s)"/>`).join("")
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}"><defs>${sh}</defs><rect width="${W}" height="${W}" fill="${fill(HOLES.length)}"/>${layers}</svg>`
}
/** The loading screen: the button itself, a hand-cut disc lying on the page, transparent around. */
function disc({ W, R, k }) {
  const c = W / 2
  const fill = (lv) => mix("#FFFFFF", "#C3C8DC", lv * 0.16)
  const outer = blob(c, c, R, 0.035, 11)
  const holes = HOLES.map((h, i) => blob(c + i * 0.4 * k, c + i * 0.6 * k, R * h, 0.06, 101 + i * 37))
  const sh = `<filter id="s" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB"><feDropShadow dx="${1.3 * k}" dy="${1.9 * k}" stdDeviation="${0.8 * k}" flood-color="#262B5C" flood-opacity=".30"/><feDropShadow dx="${-0.5 * k}" dy="${-0.6 * k}" stdDeviation="0" flood-color="#fff" flood-opacity=".95"/></filter>
  <filter id="o" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="${5 * k}" stdDeviation="${4.5 * k}" flood-color="#262B5C" flood-opacity=".22"/></filter>
  <clipPath id="c"><path d="${outer}"/></clipPath>`
  const layers = HOLES.map((_, i) => i).reverse().map((i) => `<path d="${outer} ${holes[i]}" fill-rule="evenodd" fill="${fill(i)}" filter="url(#s)"/>`).join("")
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}"><defs>${sh}</defs><path d="${outer}" fill="${fill(HOLES.length)}" filter="url(#o)"/><g clip-path="url(#c)">${layers}</g><path d="${outer}" fill="none" stroke="${fill(0)}" stroke-width="${2 * k}"/></svg>`
}
const b = await chromium.launch({ channel: "chrome" })
const p = await (await b.newContext({ viewport: { width: 1024, height: 1024 } })).newPage()
async function shot(svg, file, transparent) {
  await p.setContent(`<html><body style="margin:0;background:${transparent ? "transparent" : "#fff"}">${svg}</body></html>`)
  await p.locator("svg").screenshot({ path: file, omitBackground: !!transparent })
}
// Legacy icon: the cut fills the tile (launchers round the corners).
await shot(art({ W: 1024, R: 500, k: 1024 / 62 * 0.55, mono: false }), `${out}/icon.png`)
// Adaptive foreground: 108 dp canvas, only the inner 66 % is sure to show.
await shot(art({ W: 1024, R: 360, k: 1024 / 62 * 0.42, mono: false }), `${out}/adaptive-icon.png`)
await shot(art({ W: 1024, R: 360, k: 1024 / 62 * 0.42, mono: true }), `${out}/adaptive-icon-monochrome.png`, true)
await shot(disc({ W: 600, R: 240, k: 480 / 62 }), `${out}/splash-icon.png`, true)
// Website favicon: the same disc, cut out (no tile behind it), filling the
// frame so it reads in a browser tab. Written next to the others; copy it
// to app/icon.png in the website.
await shot(disc({ W: 512, R: 206, k: 512 / 62 * 0.5 }), `${out}/favicon.png`, true)
await b.close()
