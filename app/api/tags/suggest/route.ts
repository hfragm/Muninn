import { currentUser, unauthorized } from "@/lib/session"
import { getDB } from "@/lib/db"
import { BookmarkEntity } from "@/lib/entities/bookmark.entity"
import { TagEntity } from "@/lib/entities/tag.entity"
import { hammingDistance } from "@/lib/image-analysis"
import { excludeNsfw, resolveNsfwView } from "@/lib/nsfw"
import { NextResponse } from "next/server"

/**
 * Tags to suggest for a bookmark being added, best first.
 *
 *   GET /api/tags/suggest?url=…&title=…&phash=…&exclude=id,id&nsfw=0|1
 *
 * Three signals, from strongest to weakest:
 *
 *   title  — an existing tag's name appears in the title ("levain" in
 *            "Pain au levain"). Accents and a plural "s" are ignored.
 *   site   — the tags you usually give bookmarks from the same site.
 *   image  — the tags of bookmarks whose image looks like this one (the same
 *            perceptual hash used by "Visuellement similaire").
 *
 * Only existing tags are suggested: this helps reuse your vocabulary, it
 * never invents one. NSFW tags, and bookmarks hidden by the NSFW filter, are
 * left out unless NSFW is shown.
 */

const LIMIT = 5
/** Bits of dHash difference still counted as "looks like this". Stricter than the similar strip. */
const IMAGE_MAX_DISTANCE = 16

const WEIGHT = { title: 10, site: 3, image: 2 } as const
type Reason = keyof typeof WEIGHT

/** "Épeautre", "epeautres" → "epeautre". */
function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/s$/, "")
}

function hostOf(url: string | null): string | null {
  if (!url) return null
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase()
  } catch {
    return null
  }
}

export async function GET(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { searchParams } = new URL(request.url)
  const title = searchParams.get("title") ?? ""
  const host = hostOf(searchParams.get("url"))
  const phash = searchParams.get("phash") ?? ""
  const exclude = new Set((searchParams.get("exclude") ?? "").split(",").filter(Boolean))
  // Suggestions are names: only the shown view puts sensitive ones (or what
  // sensitive plumes are tagged with) forward. Veiled is treated as hidden.
  const includeNsfw = (await resolveNsfwView(user.id, searchParams)) === "show"

  const db = await getDB()
  const tags = await db.getRepository(TagEntity).find({ where: includeNsfw ? { userId: user.id } : { userId: user.id, nsfw: false } })
  const byId = new Map(tags.map((t) => [t.id, t]))

  const score = new Map<string, number>()
  const reasons = new Map<string, Set<Reason>>()
  const add = (tagId: string, reason: Reason, times = 1) => {
    if (!byId.has(tagId) || exclude.has(tagId)) return
    score.set(tagId, (score.get(tagId) ?? 0) + WEIGHT[reason] * times)
    if (!reasons.has(tagId)) reasons.set(tagId, new Set())
    reasons.get(tagId)!.add(reason)
  }

  // 1. Tag names found in the title, as whole words.
  if (title) {
    const words = new Set(title.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3).map(norm))
    for (const t of tags) {
      const name = norm(t.name)
      if (name.length >= 3 && words.has(name)) add(t.id, "title")
    }
  }

  // 2. What this site's bookmarks are usually tagged with.
  if (host) {
    const qb = db
      .getRepository(BookmarkEntity)
      .createQueryBuilder("b")
      .innerJoin("b.tags", "tag")
      .select("tag.id", "tagId")
      .addSelect("COUNT(DISTINCT b.id)", "count")
      .where("b.userId = :userId", { userId: user.id })
      .andWhere("b.url ~* :hostRe", { hostRe: `^https?://(www\\.)?${host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(/|:|$|\\?)` })
      .groupBy("tag.id")
    if (!includeNsfw) excludeNsfw(qb, "b")
    for (const row of await qb.getRawMany<{ tagId: string; count: string }>()) {
      // Diminishing returns: ten bookmarks from a site isn't ten times the evidence.
      add(row.tagId, "site", Math.min(3, Number(row.count)))
    }
  }

  // 3. Tags of bookmarks whose image looks like this one.
  if (/^[0-9a-f]{16}$/i.test(phash)) {
    const qb = db
      .getRepository(BookmarkEntity)
      .createQueryBuilder("b")
      .leftJoinAndSelect("b.tags", "tag")
      .where("b.userId = :userId AND b.phash IS NOT NULL", { userId: user.id })
    if (!includeNsfw) excludeNsfw(qb, "b")
    const near = (await qb.getMany())
      .map((b) => ({ b, d: hammingDistance(phash, b.phash!) }))
      .filter((x): x is { b: typeof x.b; d: number } => x.d !== null && x.d <= IMAGE_MAX_DISTANCE)
      .sort((a, z) => a.d - z.d)
      .slice(0, 8)
    for (const { b } of near) for (const t of b.tags) add(t.id, "image")
  }

  const suggestions = [...score.entries()]
    .sort((a, z) => z[1] - a[1] || byId.get(a[0])!.name.localeCompare(byId.get(z[0])!.name))
    .slice(0, LIMIT)
    .map(([id]) => {
      const t = byId.get(id)!
      return { id: t.id, name: t.name, color: t.color, reasons: [...reasons.get(id)!] }
    })

  return NextResponse.json(suggestions)
}
