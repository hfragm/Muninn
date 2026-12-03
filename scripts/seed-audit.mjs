// Exhaustive audit data set for the LOCAL test database. One account
// « audit » gets the full cross product of what a plume can be (kind ×
// tags × collections), with icons, picture shapes, notes, places and list
// membership rotated over it; plus every friendship state, list shares
// both ways, lenses, wall programs and dates spread over 14 months.
//   node scripts/seed-audit.mjs http://localhost:3010
// Re-running wipes the « audit » account first, so it is idempotent.
import sharp from "sharp"
import { execFileSync } from "node:child_process"

const B = process.argv[2] ?? "http://localhost:3010"
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(B)) throw new Error("local server only")
const H = { "content-type": "application/json" }

async function call(token, path, method = "GET", body) {
  const res = await fetch(B + path, { method, headers: { ...H, Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined })
  const text = await res.text()
  if (!res.ok) throw new Error(`${method} ${path} ${res.status} ${text.slice(0, 200)}`)
  return text ? JSON.parse(text) : null
}
async function login(name) {
  const r = await fetch(B + "/api/mobile/token", { method: "POST", headers: H, body: JSON.stringify({ email: `${name}@test.local`, password: `motdepasse-${name}` }) })
  return r.ok ? (await r.json()).token : null
}
async function account(name, fresh = false) {
  if (fresh) {
    const t = await login(name)
    if (t) await call(t, "/api/account", "DELETE", { password: `motdepasse-${name}` }).catch(() => {})
  }
  // Only register a missing account: registration is rate limited per address.
  const existing = await login(name)
  if (existing) return existing
  await fetch(B + "/api/register", { method: "POST", headers: H, body: JSON.stringify({ email: `${name}@test.local`, username: name, password: `motdepasse-${name}`, acceptTerms: true, confirmAge: true }) })
  return login(name)
}
const sql = (q) => execFileSync("docker", ["exec", "muninn-test-db", "psql", "-U", "muninn", "-d", "muninn", "-tAc", q]).toString().trim()

/** A picture with real colour and structure: gradient, discs and a label. */
async function picture(hue, w, h, label) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},70%,62%)"/><stop offset="1" stop-color="hsl(${(hue + 40) % 360},65%,36%)"/></linearGradient></defs>
    <rect width="100%" height="100%" fill="url(#g)"/>
    <circle cx="${w * 0.3}" cy="${h * 0.35}" r="${Math.min(w, h) * 0.22}" fill="hsl(${(hue + 180) % 360},60%,70%)" opacity=".75"/>
    <circle cx="${w * 0.7}" cy="${h * 0.65}" r="${Math.min(w, h) * 0.18}" fill="#fff" opacity=".35"/>
    <text x="50%" y="90%" font-family="Helvetica" font-weight="700" font-size="${Math.round(Math.min(w, h) / 11)}" fill="#fff" text-anchor="middle">${label}</text></svg>`
  return sharp(Buffer.from(svg)).jpeg({ quality: 80 }).toBuffer()
}
async function upload(token, buf, name) {
  const form = new FormData()
  form.append("file", new Blob([buf], { type: "image/jpeg" }), name)
  const res = await fetch(B + "/api/upload/image", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form })
  const d = await res.json()
  if (!res.ok) throw new Error("upload " + JSON.stringify(d))
  return d
}

const A = await account("audit", true)
const J = await account("jules")
const others = Object.fromEntries(await Promise.all(["ines", "zoe", "marc", "lea"].map(async (n) => [n, await account(n)])))

// ---- Tags: colours, one sensitive, one very long, many for overflow.
const T = {}
for (const [name, color, nsfw] of [["voyage", "#1F7FE0"], ["cuisine", "#F0582F"], ["design", "#6E4BFF"], ["lecture", "#0A7D76"], ["musique", "#D23A78"], ["jardin", "#12996B"], ["intime", "#D23A78", true], ["un-tag-au-nom-vraiment-tres-long-pour-voir-le-debordement"], ["été"], ["à-faire"], ["2026"], ["idée"], ["photo"], ["recette-du-dimanche"], ["inspiration"]]) {
  const t = await call(A, "/api/tags", "POST", { name })
  if (color || nsfw) await call(A, `/api/tags/${t.id}`, "PUT", { ...(color ? { color } : {}), nsfw: !!nsfw })
  T[name] = t.id
}
const TAGSETS = [
  ["aucun tag", []],
  ["un tag", ["voyage"]],
  ["trois tags", ["cuisine", "design", "lecture"]],
  ["sensible seul", ["intime"]],
  ["sensible + normaux", ["intime", "voyage", "photo"]],
  ["tag très long", ["un-tag-au-nom-vraiment-tres-long-pour-voir-le-debordement", "été"]],
  ["beaucoup de tags", ["voyage", "cuisine", "design", "lecture", "musique", "jardin", "été", "à-faire", "2026", "idée"]],
]

// ---- Collections: every visibility, icon set, sensitive, empty, long name, many.
const C = {}
for (const [name, icon, visibility, nsfw] of [
  ["Voyages", "✈️", "public"], ["Recettes", "lucide:chef-hat", "friends"], ["Design", "iconoir:design-pencil", "private"],
  ["Maison", "openmoji:1F3E0", "public"], ["Collection sensible", "lucide:lock", "private", true], ["Sensible publique", "🔞", "public", true],
  ["Vide", null, "private"], ["Une collection au nom vraiment très long pour tester l'affichage", "📚", "friends"],
  ["Lectures", "lucide:book-open", "private"], ["Musique", "🎵", "friends"], ["Jardin", "iconoir:leaf", "public"], ["Sans icône", null, "public"],
  ["Inspiration", "openmoji:1F4A1", "private"], ["Photos", "📷", "private"], ["Archives 2025", "lucide:archive", "private"],
]) {
  const c = await call(A, "/api/collections", "POST", { name, icon })
  await call(A, `/api/collections/${c.id}`, "PUT", { visibility, nsfw: !!nsfw })
  C[name] = c.id
}
const COLLSETS = [
  ["sans collection", []],
  ["collection publique", ["Voyages"]],
  ["collection amis", ["Recettes"]],
  ["collection sensible", ["Collection sensible"]],
  ["plusieurs collections", ["Design", "Lectures", "Inspiration"]],
  ["sensible + normale", ["Sensible publique", "Maison"]],
]

const KINDS = ["link", "article", "image", "note", "place"]
const ICONS = [null, "⭐", "lucide:heart", "iconoir:bookmark", "openmoji:1F4A1"]
const SHAPES = [[1200, 800], [800, 1200], [1000, 1000], [1600, 600], [600, 1500], [1200, 630]]
const PLACES = [["Montpellier, Écusson", 43.611, 3.877], ["Sète, Mont Saint-Clair", 43.404, 3.69], ["Nîmes, Arènes", 43.835, 4.36], ["Paris, Marais", 48.857, 2.358], ["Saussines", 43.756, 4.035], ["Claret", 43.865, 3.904]]
const NOTES = [null, "Une ligne de note.", "# Titre\n\n- un point\n- **gras** et *italique*\n- [un lien](https://exemple.fr)\n\n> une citation\n\n" + "Un long paragraphe qui raconte pourquoi cette plume compte. ".repeat(12)]
const TITLES = ["", " avec un titre volontairement très long qui doit passer sur plusieurs lignes puis être coupé", " 😀", " « guillemets » et apostrophe ’", " ÜNÏCÖDÉ ñ ß"]

const made = []
let n = 0
for (const kind of KINDS) {
  for (const [tagLabel, tagNames] of TAGSETS) {
    for (const [collLabel, collNames] of COLLSETS) {
      const i = n++
      const hue = (i * 37) % 360
      const title = `${{ link: "Lien", article: "Article", image: "Image", note: "Note", place: "Photo" }[kind]} · ${tagLabel} · ${collLabel}${TITLES[i % TITLES.length]}`
      const body = {
        title,
        type: kind === "place" ? "image" : kind,
        tagIds: tagNames.map((t) => T[t]),
        collectionIds: collNames.map((c) => C[c]),
        icon: ICONS[i % ICONS.length],
        notes: NOTES[i % NOTES.length],
      }
      if (kind === "link" || kind === "article") {
        body.url = `https://${kind}-${i}.exemple.fr/une/page?numero=${i}`
        body.description = i % 2 ? "Description récupérée sur la page, avec des accents : é è à ç œ." : null
      }
      // Links alternate with and without picture; notes never have one.
      const withPicture = kind === "image" || kind === "place" || kind === "article" || (kind === "link" && i % 2 === 0)
      if (withPicture) {
        const [w, h] = SHAPES[i % SHAPES.length]
        Object.assign(body, await upload(A, await picture(hue, w, h, `#${i}`), `p-${i}.jpg`))
      }
      if (kind === "place") {
        const [place, lat, lon] = PLACES[i % PLACES.length]
        Object.assign(body, { place, latitude: lat, longitude: lon })
      }
      const b = await call(A, "/api/bookmarks", "POST", body)
      made.push({ id: b.id, image: b.image, kind, sensitive: tagNames.includes("intime") || collNames.some((c) => c.includes("ensible")) })
    }
  }
}

// ---- Visual duplicates and provenance.
const dupe = made.find((m) => m.image && !m.sensitive)
for (let k = 0; k < 3; k++) await call(A, "/api/bookmarks", "POST", { title: `Doublon visuel ${k + 1}`, type: "image", image: dupe.image, sourceBookmarkId: dupe.id })

// ---- Lists: every tone and icon set, every visibility; empty, short, long, partly and fully done; sensitive inside.
const TONES = ["bleu", "orange", "vert", "prune", "fuchsia", "teal", null]
const LICONS = ["🛒", "lucide:chef-hat", "iconoir:gift", "openmoji:1F3AC", "✈️", "lucide:music", "🌱", "📍", "lucide:book-open", "✨", "iconoir:heart", "🎁"]
const LNAMES = ["Courses", "À cuisiner", "Cadeaux", "Films", "Voyages", "Musique", "Jardin", "Lieux", "À lire", "Vide", "Une liste au nom vraiment très long pour voir", "Tout fait"]
const lists = []
for (let i = 0; i < LNAMES.length; i++) {
  const l = await call(A, "/api/lists", "POST", { name: LNAMES[i], icon: LICONS[i], color: TONES[i % TONES.length], doneLabel: ["Acheté", "Cuisiné", "Offert", "Vu", "Fait", "Écouté", "Planté", "Visité", "Lu", "Fait", "Fait", "Fait"][i] })
  await call(A, `/api/lists/${l.id}`, "PUT", { visibility: ["private", "friends", "public"][i % 3] })
  lists.push(l.id)
}
const sizes = [5, 12, 3, 25, 8, 1, 40, 6, 15, 0, 4, 7]
for (let i = 0; i < lists.length; i++) {
  if (!sizes[i]) continue
  const ids = made.slice((i * 17) % (made.length - sizes[i]), (i * 17) % (made.length - sizes[i]) + sizes[i]).map((m) => m.id)
  await call(A, `/api/lists/${lists[i]}/items`, "POST", { bookmarkIds: ids })
  const done = LNAMES[i] === "Tout fait" ? ids : ids.slice(0, Math.floor(ids.length / 3))
  for (const id of done) await call(A, `/api/lists/${lists[i]}/items/${id}`, "PATCH", { done: true })
}

// ---- People: friend (jules), incoming request (ines), outgoing (zoe), stranger public (marc), private profile (lea).
const tryDo = async (label, f) => { try { await f() } catch (e) { console.log(label + ":", e.message) } }
await tryDo("jules", async () => {
  await call(J, "/api/friends", "POST", { username: "audit" })
  const inc = (await call(A, "/api/friends")).incoming?.find((x) => x.username === "jules")
  if (inc) await call(A, `/api/friends/${inc.friendshipId}`, "PATCH", { action: "accept" })
})
await tryDo("ines", () => call(others.ines, "/api/friends", "POST", { username: "audit" }))
await tryDo("zoe", () => call(A, "/api/friends", "POST", { username: "zoe" }))
await tryDo("profiles", async () => {
  await call(others.marc, "/api/account", "PATCH", { displayName: "Marc Public", bio: "Profil public, pas ami.", profileVisibility: "public" })
  await call(others.lea, "/api/account", "PATCH", { displayName: "Léa Privée", profileVisibility: "private" })
  await call(J, "/api/account", "PATCH", { displayName: "Jules", bio: "L'ami de test.", profileVisibility: "friends" })
  await call(A, "/api/account", "PATCH", { displayName: "Compte Audit", bio: "Compte de test exhaustif.", profileVisibility: "public" })
})
await tryDo("shares", async () => {
  // Jules shares two lists with me, one to edit, one to read, one holding a sensitive plume.
  const jt = await call(J, "/api/tags", "POST", { name: "sensible-jules" })
  await call(J, `/api/tags/${jt.id}`, "PUT", { nsfw: true })
  const up = await upload(J, await picture(330, 900, 1200, "Jules sensible"), "j.jpg")
  const jb1 = await call(J, "/api/bookmarks", "POST", { title: "Plume de Jules", type: "note", notes: "partagée", tagIds: [] })
  const jb2 = await call(J, "/api/bookmarks", "POST", { ...up, title: "Plume sensible de Jules", type: "image", tagIds: [jt.id] })
  const edit = await call(J, "/api/lists", "POST", { name: "Liste de Jules (modifiable)", icon: "🎁", color: "orange" })
  const read = await call(J, "/api/lists", "POST", { name: "Liste de Jules (lecture)", icon: "lucide:eye", color: "teal" })
  await call(J, `/api/lists/${edit.id}/items`, "POST", { bookmarkIds: [jb1.id, jb2.id] })
  await call(J, `/api/lists/${read.id}/items`, "POST", { bookmarkIds: [jb1.id] })
  await call(J, `/api/lists/${edit.id}/shares`, "PUT", { username: "audit", permission: "edit" })
  await call(J, `/api/lists/${read.id}/shares`, "PUT", { username: "audit", permission: "read" })
  // And I share two of mine with Jules.
  await call(A, `/api/lists/${lists[0]}/shares`, "PUT", { username: "jules", permission: "read" })
  await call(A, `/api/lists/${lists[3]}/shares`, "PUT", { username: "jules", permission: "edit" })
})

// ---- Lenses: tags, collections, exclusion, schedule, NSFW lock, sort, theme.
for (const lens of [
  { name: "Travail", icon: "💼", includeTags: ["design", "lecture"] },
  { name: "Sans sensible", icon: "🌙", excludeTags: ["intime"], nsfwOverride: "hide" },
  { name: "Voyages", icon: "✈️", includeCollections: [C.Voyages], sort: "title" },
  { name: "Soirée", icon: "lucide:moon", startHour: 19, endHour: 23, days: [1, 2, 3, 4, 5], theme: "dark" },
  { name: "Tout montrer", icon: "openmoji:1F441", nsfwOverride: "show" },
]) await tryDo("lens", () => call(A, "/api/lenses", "POST", lens))

// ---- Wall programs.
for (const p of [
  { name: "Salon", includeCollections: [C.Photos, C.Voyages], slideSeconds: 20, shuffle: true, nsfwMode: "hide" },
  { name: "Atelier soir", includeTags: ["design"], tagMatch: "all", slideSeconds: 8, shuffle: false, startHour: 18, endHour: 22, days: [1, 3, 5] },
  { name: "Désactivé", enabled: false, includeTags: ["voyage"] },
]) await tryDo("wall", () => call(A, "/api/wall/programs", "POST", p))

// ---- Dates over 14 months, open counts: stats heatmap, sort and review (old, never opened).
await tryDo("dates", async () => {
  const uid = sql(`SELECT id FROM users WHERE username = 'audit'`)
  sql(`UPDATE bookmarks SET "createdAt" = now() - (random() * interval '420 days'), "openCount" = floor(random() * 6)::int, "lastOpenedAt" = CASE WHEN random() < 0.5 THEN NULL ELSE now() - (random() * interval '20 days') END WHERE "userId" = '${uid}'`)
  sql(`UPDATE bookmarks SET "openCount" = 0, "lastOpenedAt" = NULL, "createdAt" = now() - interval '90 days' WHERE id IN (SELECT id FROM bookmarks WHERE "userId" = '${uid}' ORDER BY random() LIMIT 20)`)
})

console.log(JSON.stringify({ plumes: made.length + 3, sensibles: made.filter((m) => m.sensitive).length, lists: lists.length, collections: Object.keys(C).length, tags: Object.keys(T).length }))
