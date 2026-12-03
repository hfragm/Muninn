"""
Turn the showcase mock-up (mockups/site/index.html, the reference page) into
the template the server fills (lib/vitrine-template.ts). Re-run after editing
the mock-up:  python3 scripts/build-vitrine.py

The parts that depend on the server (beta, APK) become %%TOKENS%%, filled by
app/bienvenue/route.ts. What belongs to the hosted service only (prices,
the subscription, its host and its terms) sits between <!--hosted--> and
<!--/hosted-->, and its self-hosted counterpart between <!--self--> and
<!--/self-->: the route keeps one and drops the other (MUNINN_HOSTED). The
reference file itself is never modified.
"""
import json, pathlib, sys

root = pathlib.Path(__file__).resolve().parent.parent
html = (root / "mockups/site/index.html").read_text(encoding="utf-8")

def sub(old, new, count=1):
    global html
    if html.count(old) < 1:
        sys.exit(f"not found in the mock-up: {old[:70]!r}")
    html = html.replace(old, new) if count == 0 else html.replace(old, new, count)

sub("../mobile/clear/", "/vitrine/", 0)
# White everywhere: page, reliefs and wells share one white, the shadows draw the relief.
sub("--paper:#EEF0F8; --well:#E7E9F3;", "--paper:#FFFFFF; --well:#FFFFFF;")
sub("--lo:rgba(98,106,160,.26);", "--lo:rgba(98,106,160,.24);")
# The two nav buttons side by side, and room for them on a phone.
sub('nav .btn{height:44px;font-size:14px;padding:0 18px;margin-left:auto}', 'nav .btn{height:44px;font-size:14px;padding:0 18px;margin-left:auto}\nnav .nav-login+.btn{margin-left:10px}\nnav .btn{white-space:nowrap}\n@media (max-width:480px){nav .bar{gap:8px;padding:0 8px 0 16px}nav .logo{font-size:15px}nav .btn{padding:0 12px;font-size:13px}}')
# Sign-in next to the sign-up: someone with an account must reach it from the top of the page.
sub('<a class="btn primary" href="#tarifs">Essayer</a>', '<a class="btn nav-login" href="/login">Connexion</a><a class="btn primary" href="%%CTA_HREF%%">%%NAV_CTA%%</a>')
sub('<div class="mono kicker">Ta mémoire visuelle · Android · Web · Serveur</div>', '<div class="mono kicker">%%KICKER%%</div>')
sub('<a class="btn primary" href="#tarifs">Muninn Cloud · 2,99 € / mois</a>', '<a class="btn primary" href="%%CTA_HREF%%">%%HERO_CTA%%</a>')
sub('<span>Comptes et amis <b style="color:var(--prune)">bientôt</b></span>', "<span>Comptes, amis et listes partagées</span>")
sub('<div class="amount">2,99 € <small>/ mois</small></div>', "%%CLOUD_PRICE%%")
sub("<li>Amis et listes partagées <b>bientôt</b></li>", "<li>Amis et listes partagées</li>")
sub("<li>Paiement sécurisé par Stripe, sans engagement</li>", "<li>%%CLOUD_PAYMENT%%</li>")
sub('<a class="btn" href="#">S\'abonner avec Stripe</a>', '<a class="btn" href="%%CTA_HREF%%">%%CLOUD_CTA%%</a>')
sub("<p>APK signé, ou bientôt sur le Play Store. Choisis Muninn Cloud ou ton serveur.</p>", "<p>%%APK_TEXT%%</p>")
sub('<a class="btn primary" style="margin-top:16px;height:46px" href="#">Télécharger l\'APK</a>', "%%APK_BUTTON%%")
sub('<a class="btn raised" style="margin-top:16px;height:46px" href="#">muninn.asgard-ht.eu</a>', '<a class="btn raised" style="margin-top:16px;height:46px" href="/login">Ouvrir Muninn</a>')
sub("<p>Avec un compte Muninn Cloud, ouvre ta collection dans le navigateur.</p>", "<p>Avec ton compte Muninn, ouvre ta collection dans le navigateur.</p>")
sub('<a href="#">Mentions légales</a><a href="#">CGU</a><a href="#">Confidentialité</a>', '<a href="/legal/mentions">Mentions légales</a><a href="/legal/cgu">Conditions d\'utilisation</a><a href="/legal/confidentialite">Confidentialité</a>')
sub('<a href="#">Code source (PolyForm Shield)</a>', '<a href="https://github.com/hfragm/Muninn">Code source (PolyForm Shield)</a>')
sub('<a href="#">Lucide · Iconoir</a>', '<a href="https://lucide.dev">Lucide</a><a href="https://iconoir.com">Iconoir</a>')
# A bigger hero title: the text column takes more of the width and the
# papercut word runs a little past it, toward the phones.
sub(".hero{padding:70px 24px 40px;display:grid;grid-template-columns:1.1fr .9fr;", ".hero{padding:70px 24px 40px;display:grid;grid-template-columns:1.35fr .65fr;")
sub("html{overflow-x:hidden}\n</style>", "html{overflow-x:hidden}\n@media (min-width:901px){.hero .cut{width:100%;max-width:none;margin:6px 0 4px;position:relative;z-index:3}}\n</style>")

# White everywhere: the system section loses its tinted wash (the cut titles' top sheet is the white page).
sub('<section id="systeme" style="background:linear-gradient(180deg,transparent,rgba(110,75,255,.06))">', '<section id="systeme">')

# --- Closer to the app ---------------------------------------------------
# Section titles cut into the page like the app's page titles, each word
# measured once the font is in, so the cut fits it exactly.
for kick, word in [("Fonctions", "Fonctions"), ("Le système", "Système"), ("Tarifs", "Tarifs"), ("Télécharger", "Télécharger"), ("Questions", "Questions")]:
    sub(f'<div class="mono kicker">{kick}</div>', f'<svg class="cut sec" data-word="{word.upper()}" viewBox="0 0 560 104" role="img" aria-label="{word}"></svg>')
sub("""document.querySelectorAll("svg.cut").forEach((svg, n) => {
  const word = svg.dataset.word, id = "c" + n
  const t = (extra) => `<text x="4" y="88" font-family="Archivo Black" font-size="96" letter-spacing="3" ${extra}>${word}</text>`""", """const drawCuts = () => document.querySelectorAll("svg.cut").forEach((svg, n) => {
  const word = svg.dataset.word, id = "c" + n
  svg.innerHTML = `<text x="4" y="88" font-family="Archivo Black" font-size="96" letter-spacing="3">${word}</text>`
  const W = Math.ceil(svg.querySelector("text").getComputedTextLength() + 12)
  svg.setAttribute("viewBox", `0 0 ${W} 104`)
  const t = (extra) => `<text x="4" y="88" font-family="Archivo Black" font-size="96" letter-spacing="3" ${extra}>${word}</text>`""")
sub("""    masks += `<mask id="${id}m${i}" maskUnits="userSpaceOnUse" x="0" y="0" width="560" height="104"><rect width="560" height="104" fill="#000"/>""", """    masks += `<mask id="${id}m${i}" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="104"><rect width="${W}" height="104" fill="#000"/>""")
sub("""    sheets += `<g filter="url(#sh)"><rect width="560" height="104" """, """    if (i > 1) sheets += `<g filter="url(#sh)"><rect width="${W}" height="104" """)
sub("""<g clip-path="url(#${id}c)"><rect width="560" height="104" fill="#BDC1D4"/>${sheets}</g>`
})""", """<g clip-path="url(#${id}c)"><rect width="${W}" height="104" fill="#BDC1D4"/>${sheets}</g>`
  // The top sheet is the page itself, white, the word's first wandering
  // erosion cut out of it: no band of colour around the letters and no
  // outline, only the edge of the page casting its shadow into the hole.
  // The sheet only covers a thin band around the word: outside it the image
  // stays transparent, so it never shows as a box on the page, and its
  // shadow falls only into the word, never outward.
  svg.innerHTML += `<mask id="${id}p" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="104">${t('fill="#fff" stroke="#fff" stroke-width="5" stroke-linejoin="round"')}${t('fill="#000" filter="url(#er1)"')}</mask><mask id="${id}o" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="104">${t('fill="#fff" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"')}</mask><g mask="url(#${id}o)"><g filter="url(#shp)"><rect width="${W}" height="104" fill="${PAGE}" mask="url(#${id}p)"/></g></g>`
})

/* Bake each cut into a plain image once: live SVG filters (noise, erosion,
   blur) were recomputed on every zoom and scroll and the page lagged. The
   font is embedded in the SVG so the image draws the same word. */
async function fontFace() {
  try {
    const css = await (await fetch("https://fonts.googleapis.com/css2?family=Archivo+Black&display=swap")).text()
    const urls = [...css.matchAll(/url\\((https:[^)]+)\\)/g)].map((m) => m[1])
    const bytes = new Uint8Array(await (await fetch(urls[urls.length - 1])).arrayBuffer())
    let bin = ""
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return `@font-face{font-family:"Archivo Black";src:url(data:font/woff2;base64,${btoa(bin)}) format("woff2")}`
  } catch { return null }
}
async function bake(face) {
  for (const svg of document.querySelectorAll("svg.cut")) {
    try {
      const W = svg.viewBox.baseVal.width, box = svg.getBoundingClientRect()
      const scale = Math.min(4, Math.max(2, 3 * (devicePixelRatio || 1) * box.width / W))
      const markup = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * scale}" height="${104 * scale}" viewBox="0 0 ${W} 104"><style>${face}</style><defs>${f}</defs>${svg.innerHTML}</svg>`
      const img = new Image()
      img.src = URL.createObjectURL(new Blob([markup], { type: "image/svg+xml" }))
      await img.decode()
      const c = document.createElement("canvas")
      c.width = Math.round(W * scale); c.height = Math.round(104 * scale)
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height)
      const out = new Image()
      out.src = c.toDataURL("image/png")
      out.alt = svg.getAttribute("aria-label") || svg.dataset.word
      out.className = svg.getAttribute("class")
      if (svg.getAttribute("style")) out.setAttribute("style", svg.getAttribute("style"))
      await out.decode()
      svg.replaceWith(out)
    } catch {}
  }
}
document.fonts.ready.then(async () => {
  drawCuts()
  const face = await fontFace()
  if (face) bake(face)
})

/* Each glass note gets a copy of the scene under it (its container's other
   children), lined up with the original and bent by the glass filter, and
   moving against the note's float so it stays in place. */
function refract() {
  document.querySelectorAll(".note-glass").forEach((note) => {
    note.querySelector(".refr")?.remove()
    const host = note.offsetParent
    if (!host) return
    const layer = document.createElement("div")
    layer.className = "refr"
    layer.setAttribute("aria-hidden", "true")
    layer.style.cssText = `left:${-note.offsetLeft - note.clientLeft}px;top:${-note.offsetTop - note.clientTop}px;width:${host.clientWidth}px;height:${host.clientHeight}px;animation-delay:${getComputedStyle(note).animationDelay}`
    for (const el of host.children) if (!el.classList.contains("note-glass")) layer.appendChild(el.cloneNode(true))
    note.prepend(layer)
    note.classList.add("refracting")
  })
}
addEventListener("load", refract)
let rt
addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(refract, 150) })

/* The bar hides on the way down and comes back on the way up. */
let lastY = scrollY
const bar = document.querySelector("nav")
addEventListener("scroll", () => {
  const y = scrollY
  if (y > lastY + 6 && y > 140) bar.classList.add("hide")
  else if (y < lastY - 6 || y < 40) bar.classList.remove("hide")
  if (Math.abs(y - lastY) > 6) lastY = y
}, { passive: true })""")

# Clear glass bar, and the app's relief on every control.
sub('<nav><div class="bar glass">', '''<!-- Liquid glass: what lies behind the glass is bent by a slow, smooth
     wave, so it stays visible but its detail no longer fights the text. -->
<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="lgx" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
  <feTurbulence type="fractalNoise" baseFrequency="0.007 0.018" numOctaves="1" seed="7" result="n"/>
  <feGaussianBlur in="n" stdDeviation="5" result="ns"/>
  <feDisplacementMap in="SourceGraphic" in2="ns" scale="62" xChannelSelector="R" yChannelSelector="G" result="d"/>
  <feGaussianBlur in="d" stdDeviation="1.4"/>
</filter></svg>
<nav><div class="bar lg">''')
sub('<div class="links"><a href="#fonctions">Fonctions</a><a href="#systeme">Le système</a><a href="#tarifs">Tarifs</a><a href="#telecharger">Télécharger</a><a href="#faq">FAQ</a></div>',
    '<div class="links"><a class="navpill" href="#fonctions">Fonctions</a><a class="navpill" href="#systeme">Le système</a><a class="navpill" href="#tarifs">Tarifs</a><a class="navpill" href="#telecharger">Télécharger</a><a class="navpill" href="#faq">FAQ</a></div>')

# Clear glass over the phones: two floating notes, the screen readable through them.
sub('<div class="phone a"><img src="/vitrine/02-accueil.png" alt="Accueil de Muninn"></div>',
    '<div class="phone a"><img src="/vitrine/02-accueil.png" alt="Accueil de Muninn"></div>\n    <div class="lg note-glass n1"><span class="mono">Ce jour-là · 2024</span><b>3 plumes d\'il y a deux ans</b></div>\n    <div class="lg note-glass n2"><span class="dot"></span><b>Retrouve par couleur</b></div>')
sub('<div class="frame"><div class="wave" style="background:linear-gradient(160deg,#FF6A4D,#FFB43C)"></div><div class="phone">',
    '<div class="frame"><div class="wave" style="background:linear-gradient(160deg,#FF6A4D,#FFB43C)"></div><div class="lg note-glass n3"><b>Verre clair</b><span class="mono">Sans flou, l\'image reste nette</span></div><div class="phone">')

sub("@media (min-width:901px){.hero .cut{", """/* Section titles: the app's papercut, sized by height. */
.cut.sec{width:auto;height:clamp(46px,6.2vw,76px);max-width:100%;margin:0 0 14px -4px}
/* The app's relief: a convex white face (light top left, soft shade bottom
   right) lifted by a long shadow, springy on hover and press. */
.raised,.navpill{background:linear-gradient(145deg,#FFFFFF 0%,#F6F7FC 55%,#EDEFF7 100%);
  box-shadow:-6px -6px 14px rgba(255,255,255,.95),8px 10px 22px rgba(98,106,160,.30),inset 1px 1px 0 rgba(255,255,255,1),inset -2px -2px 5px rgba(98,106,160,.10);
  transition:transform .22s cubic-bezier(.34,1.45,.5,1),box-shadow .22s ease,scale .18s cubic-bezier(.34,1.45,.5,1)}
a.raised:hover,button.raised:hover,.navpill:hover{transform:translateY(-2px);box-shadow:-7px -7px 16px rgba(255,255,255,.95),11px 14px 28px rgba(98,106,160,.34),inset 1px 1px 0 #fff,inset -2px -2px 5px rgba(98,106,160,.10)}
a.raised:active,button.raised:active,.navpill:active{transform:none;scale:.96;box-shadow:-2px -2px 6px rgba(255,255,255,.9),3px 4px 9px rgba(98,106,160,.28),inset 1px 1px 0 #fff,inset -2px -2px 5px rgba(98,106,160,.12)}
.btn.primary{background:linear-gradient(145deg,#8467FF,#6E4BFF 55%,#5B38F0);box-shadow:-5px -5px 12px rgba(255,255,255,.9),9px 12px 24px rgba(110,75,255,.42),inset 1px 1px 0 rgba(255,255,255,.45),inset -2px -3px 6px rgba(40,10,140,.28)}
.btn.teal{background:linear-gradient(145deg,#139A92,#0A7D76 55%,#086A64);box-shadow:-5px -5px 12px rgba(255,255,255,.9),9px 12px 24px rgba(10,125,118,.38),inset 1px 1px 0 rgba(255,255,255,.4),inset -2px -3px 6px rgba(0,50,46,.3)}
.btn:active{scale:.96}
/* The bar: one sheet of clear glass, as the app's floating tab bar. Links
   sit flat on the glass and light up softly; only the call to action is a
   solid button. No relief pills inside glass. */
nav .links{gap:4px}
nav .links .navpill,nav .nav-login{height:40px;display:inline-flex;align-items:center;padding:0 16px;border-radius:20px;color:var(--ink);font-weight:600;
  background:none!important;box-shadow:none!important;transition:background .2s ease,scale .18s cubic-bezier(.34,1.45,.5,1)}
nav .links .navpill:hover,nav .nav-login:hover{background:rgba(110,75,255,.10)!important;transform:none}
nav .links .navpill:active,nav .nav-login:active{scale:.95}
nav .bar.lg::before{padding:1.5px}
/* Liquid glass, clear: no blur, the page stays sharp through it; a bright
   rim, a specular sheen across the top and a soft lift. */
.lg{position:relative;background:rgba(255,255,255,.04);
  border:1.5px solid rgba(255,255,255,.9);
  box-shadow:inset 2px 2px 1px -1px rgba(255,255,255,1),inset -2px -2px 2px -1px rgba(30,27,58,.18),inset 0 0 0 1px rgba(255,255,255,.25),inset 0 0 26px rgba(255,255,255,.28),0 20px 44px -16px rgba(30,27,58,.38);
  -webkit-backdrop-filter:saturate(1.7) brightness(1.1);backdrop-filter:saturate(1.7) brightness(1.1);
  backdrop-filter:url(#lgx) saturate(1.5) brightness(1.12)}
/* Clear glass, as iOS: the middle fully see-through, the light caught only
   along the rim (bright top left, a thin sheen across the top edge). */
.lg::before{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;
  background:linear-gradient(135deg,rgba(255,255,255,.55),rgba(255,255,255,0) 22%,rgba(255,255,255,0) 78%,rgba(255,255,255,.35));
  -webkit-mask:linear-gradient(#000,#000) content-box,linear-gradient(#000,#000);-webkit-mask-composite:xor;mask-composite:exclude;padding:6px}
.lg > *{position:relative}
/* Notes: the glass carries its own bent copy of what lies under it (see the
   script), so the bending works in every browser, not only Chromium. */
.note-glass{overflow:hidden}
.note-glass.refracting{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}
.note-glass::before{z-index:1}
/* A tint over the bent copy (the copy hides the note's own background). */
.note-glass::after{content:"";position:absolute;inset:0;border-radius:inherit;z-index:1;pointer-events:none;background:var(--glass-tint,transparent)}
.note-glass > :not(.refr){z-index:2}
.refr{position:absolute;pointer-events:none;z-index:0;filter:url(#lgx) saturate(1.5) brightness(1.12);animation:floaty-inv 6s ease-in-out infinite;will-change:translate}
@keyframes floaty-inv{0%,100%{translate:0 0}50%{translate:0 8px}}
@media (prefers-reduced-motion:reduce){.refr{animation:none}}
html.no-lgx.no-lgx .lg{-webkit-backdrop-filter:blur(3px) saturate(1.7) brightness(1.1);backdrop-filter:blur(3px) saturate(1.7) brightness(1.1)}
/* clip, not hidden: hidden made the body a scroll box and the sticky bar
   scrolled away with the page. */
html,body{overflow-x:clip}
nav{transition:transform .55s cubic-bezier(.2,1.25,.3,1),opacity .35s ease}
nav.hide{transform:translateY(-140%) scale(.94);opacity:0}
.note-glass{position:absolute;z-index:5;border-radius:22px;padding:12px 16px;display:flex;flex-direction:column;gap:2px;color:var(--ink);
  text-shadow:0 0 6px rgba(255,255,255,.95),0 0 14px rgba(255,255,255,.8);animation:floaty 6s ease-in-out infinite}
.note-glass b{font-size:15px}
.note-glass .mono{font-size:10.5px;color:var(--ink)}
.note-glass.n1{left:-24px;top:300px}
.note-glass.n2{right:6px;top:70px;flex-direction:row;align-items:center;gap:10px;animation-delay:-3s}
.note-glass.n2 .dot{width:22px;height:22px;border-radius:11px;background:conic-gradient(#FF6A4D,#FFB43C,#12996B,#2F9BFF,#6E4BFF,#E23DA8,#FF6A4D);box-shadow:inset 0 0 0 2px rgba(255,255,255,.8)}
.note-glass.n3{left:4%;bottom:60px;animation-delay:-1.5s}
@keyframes floaty{0%,100%{translate:0 0}50%{translate:0 -8px}}
@media (prefers-reduced-motion:reduce){.note-glass{animation:none}nav{transition:none}}
@media (max-width:900px){.note-glass.n1{left:0;top:auto;bottom:30px}.note-glass.n2{right:0}}
@media (min-width:901px){.hero .cut{""")

# --- Light or dark, as the visitor's system -------------------------------
sub('const LAYERS = ["#BBC0D4","#C2C6D9","#C9CDDE","#D0D3E3","#D7DAE7","#DEE0EC","#E5E7F1"]',
    """const DARK = document.documentElement.dataset.theme === "dark"
// Same strata as the app in each theme; the page colour is the top sheet.
const LAYERS = DARK ? ["#1C1F3A","#262A49","#323759","#3F456A","#4D547C","#5C648F","#6C75A3"] : ["#BBC0D4","#C2C6D9","#C9CDDE","#D0D3E3","#D7DAE7","#DEE0EC","#E5E7F1"]
const BASE = DARK ? "#14162B" : "#BDC1D4", PAGE = DARK ? "#0F1020" : "#FFFFFF"
// The titles are baked for one theme: a switch of theme (the system's, or
// the app's choice made in another tab) redraws the page.
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if (!localStorage.getItem("muninn-theme")) location.reload() })
addEventListener("storage", (e) => { if (e.key === "muninn-theme") location.reload() })""")
# Before any paint: the app's choice (same site, same storage key), else the system's.
sub("<style>", """<script>
if (!/Chrome|Chromium|Edg\\//.test(navigator.userAgent)) document.documentElement.classList.add("no-lgx")
try {
  const t = localStorage.getItem("muninn-theme")
  if (t === "dark" || (!t && matchMedia("(prefers-color-scheme: dark)").matches)) document.documentElement.dataset.theme = "dark"
} catch {}
</script>
<style>""")
sub('<feFlood flood-color="#2A2F62" flood-opacity=".42"/>', '<feFlood flood-color="${DARK ? "#000" : "#2A2F62"}" flood-opacity="${DARK ? .7 : .42}"/>')
sub('<feFlood flood-color="#fff" flood-opacity=".85"/>', '<feFlood flood-color="#fff" flood-opacity="${DARK ? .1 : .85}"/>')
# sRGB, as the app: in linear RGB the dark page colour lost precision in the
# round trip and the sheet came out darker than the page, a box around each letter.
sub('<filter id="sh" x="-5%" y="-20%" width="110%" height="140%">', '<filter id="sh" x="-5%" y="-20%" width="110%" height="140%" color-interpolation-filters="sRGB">')
# The page sheet casts its shadow into the word, without the light edge that would tint the whole sheet.
sub("defs.innerHTML = f", """f += `<filter id="shp" x="-5%" y="-20%" width="110%" height="140%" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceAlpha" stdDeviation="1" result="b"/><feOffset in="b" dx="1.5" dy="2" result="o1"/><feFlood flood-color="${DARK ? "#000" : "#2A2F62"}" flood-opacity="${DARK ? .7 : .42}"/><feComposite in2="o1" operator="in" result="d"/><feMerge><feMergeNode in="d"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`
defs.innerHTML = f""")
sub("""<rect width="${W}" height="104" fill="#BDC1D4"/>""", """<rect width="${W}" height="104" fill="${BASE}"/>""")
sub("</style>", """/* Dark, when the app is dark (or the system, with no choice made). */
html[data-theme="dark"]{--paper:#0F1020;--well:#0F1020;--ink:#E8E9F5;--sub:#9EA1C4;--hi:rgba(255,255,255,.06);--lo:rgba(0,0,0,.6)}
html[data-theme="dark"] .raised,html[data-theme="dark"] .navpill{background:linear-gradient(145deg,#1B1D35 0%,#15172C 55%,#111325 100%); box-shadow:-5px -5px 12px rgba(255,255,255,.05),8px 10px 22px rgba(0,0,0,.6),inset 1px 1px 0 rgba(255,255,255,.08),inset -2px -2px 5px rgba(0,0,0,.35)}
html[data-theme="dark"] a.raised:hover,html[data-theme="dark"] button.raised:hover,html[data-theme="dark"] .navpill:hover{box-shadow:-6px -6px 14px rgba(255,255,255,.06),11px 14px 28px rgba(0,0,0,.65),inset 1px 1px 0 rgba(255,255,255,.1),inset -2px -2px 5px rgba(0,0,0,.35)}
html[data-theme="dark"] a.raised:active,html[data-theme="dark"] button.raised:active,html[data-theme="dark"] .navpill:active{box-shadow:-2px -2px 6px rgba(255,255,255,.04),3px 4px 9px rgba(0,0,0,.55),inset 1px 1px 0 rgba(255,255,255,.08)}
html[data-theme="dark"] .inset{box-shadow:inset 4px 4px 9px rgba(0,0,0,.6),inset -4px -4px 9px rgba(255,255,255,.05)}
html[data-theme="dark"] .btn.primary,html[data-theme="dark"] .btn.teal{box-shadow:-4px -4px 10px rgba(255,255,255,.05),9px 12px 24px rgba(0,0,0,.55),inset 1px 1px 0 rgba(255,255,255,.35),inset -2px -3px 6px rgba(0,0,0,.3)}
html[data-theme="dark"] .lg{background:rgba(15,16,32,.08);border-color:rgba(255,255,255,.14); box-shadow:inset 2px 2px 1px -1px rgba(255,255,255,.45),inset -2px -2px 2px -1px rgba(0,0,0,.4),inset 0 0 26px rgba(255,255,255,.06),0 20px 44px -16px rgba(0,0,0,.7); backdrop-filter:url(#lgx) saturate(1.4) brightness(.9)}
html[data-theme="dark"] .lg::before{background:linear-gradient(135deg,rgba(255,255,255,.28),rgba(255,255,255,0) 22%,rgba(255,255,255,0) 78%,rgba(255,255,255,.14))}
html[data-theme="dark"] .note-glass{--glass-tint:rgba(15,16,32,.5);color:var(--ink);text-shadow:0 0 6px rgba(15,16,32,.95),0 0 14px rgba(15,16,32,.8)}
html[data-theme="dark"] nav .links .navpill:hover,html[data-theme="dark"] nav .nav-login:hover{background:rgba(154,128,255,.16)!important}
html[data-theme="dark"] .note-glass .mono{color:var(--ink)}
html[data-theme="dark"] .price.cloud .btn{background:#fff;color:var(--prune)}
html[data-theme="dark"] .dl .card code{color:var(--ink)}
</style>""")

# --- Hosted service or self-hosted server ---------------------------------
# A self-hosted server is not the hosted service: no prices, no subscription,
# no host, no terms of the hosted service there. See app/bienvenue/route.ts.
def hosted(old, self_hosted=""):
    sub(old, f"<!--hosted-->{old}<!--/hosted-->" + (f"<!--self-->{self_hosted}<!--/self-->" if self_hosted else ""))

sub("Une app Android, un site, un serveur à toi ou le nôtre.", "%%META_DESC%%")
hosted('<a class="navpill" href="#tarifs">Tarifs</a>')
sub('<a class="btn raised" href="#telecharger">Auto-héberger, gratuit</a>', '<a class="btn raised" href="#telecharger">%%HERO_ALT%%</a>')
start, end = html.index('<section id="tarifs">'), html.index('<section id="telecharger"')
html = html[:start] + "<!--hosted-->" + html[start:end].rstrip() + "<!--/hosted-->\n\n" + html[end:]
hosted("<p>Oui. Auto-hébergé, elles ne quittent pas ton serveur. Sur Muninn Cloud, elles restent en France et tu peux tout exporter ou supprimer ton compte depuis l'app.</p>",
       "<p>Oui. Elles restent sur ce serveur, et tu peux tout exporter ou supprimer ton compte depuis l'app ou le site.</p>")
hosted("<summary>Je peux passer de l'un à l'autre ?</summary><p>Oui : exporte depuis Muninn Cloud, importe sur ton serveur, ou l'inverse.</p>",
       "<summary>Je peux emporter ma collection ?</summary><p>Oui : exporte-la depuis les réglages, puis importe-la sur un autre serveur Muninn.</p>")
hosted('<p style="margin-top:10px">Édité par Helptech Informatique · Hébergé par Asgard Hosting.</p>',
       '<p style="margin-top:10px">Muninn, installé sur ce serveur par son administrateur.</p>')
hosted('<a href="#tarifs">Tarifs</a>')
hosted('<div><h4>Légal</h4><a href="/legal/mentions">Mentions légales</a><a href="/legal/cgu">Conditions d\'utilisation</a><a href="/legal/confidentialite">Confidentialité</a></div>')
# Source-available, not « libre »: the column is named after what it holds.
sub("<h4>Libre</h4>", "<h4>Code</h4>")
# The source code link, the same as the sidebar's (NEXT_PUBLIC_SOURCE_URL).
sub('<a href="https://github.com/hfragm/Muninn">Code source', '<a href="%%SOURCE_URL%%">Code source')

out = root / "lib/vitrine-template.ts"
out.write_text(
    "// Generated by scripts/build-vitrine.py from mockups/site/index.html. Do not edit by hand.\n"
    "export const VITRINE_TEMPLATE: string = " + json.dumps(html, ensure_ascii=False) + "\n",
    encoding="utf-8",
)
print(f"wrote {out.relative_to(root)} ({len(html)} chars)")
