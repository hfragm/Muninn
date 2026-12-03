import { currentUser, unauthorized } from "@/lib/session"
import { getDB } from "@/lib/db"
import { BookmarkEntity } from "@/lib/entities/bookmark.entity"
import { excludeNsfw, ownBookmarksReachNsfw, resolveNsfwView } from "@/lib/nsfw"
import { NextResponse } from "next/server"
import type { DataSource } from "typeorm"

/**
 * Everything on this page is a count, and counting is what a database does.
 *
 * This route used to load the whole library with its tags joined, on every
 * view of the page (and of the phone's « Plus » tab), then walk it five times
 * in JavaScript. Each panel is now a GROUP BY over the account's bookmarks,
 * and the only column that still crosses the wire is `url`, grouped, because
 * "which site is this" is URL parsing, not arithmetic. The response keeps its
 * shape, field for field (the phone reads it too).
 *
 * ── Days and months, in one timezone ─────────────────────────────────────────
 *
 * Days used to be keyed in UTC and months on the server's wall clock, so on a
 * server east of Greenwich a plume saved at 00:30 on the 1st counted for the
 * new month in the bars and for the previous one in the heatmap. Both are now
 * read in the same zone: `?tz=<IANA name>` when the client sends one (the web
 * page sends the browser's, so its heatmap squares are the person's days), the
 * server's own zone otherwise (the phone, for now).
 *
 * `createdAt` is `timestamp without time zone`, read by the driver, and by the
 * rest of the app, as a wall clock of the server's zone. So a date is placed by
 * first pinning it to that zone, then reading it in the requested one.
 */
const SERVER_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone

const LOCAL = `(("b"."createdAt" AT TIME ZONE CAST(:serverTz AS text)) AT TIME ZONE CAST(:tz AS text))`
const DAY_KEY = `to_char(${LOCAL}, 'YYYY-MM-DD')`
const MONTH_KEY = `to_char(${LOCAL}, 'YYYY-MM')`

/** Zone names Postgres knows. Server-wide, read once; nothing per account. */
let pgZones: Promise<Set<string>> | null = null

/**
 * The zone asked for, if both Postgres and the JS runtime know it; otherwise
 * the server's. A name Postgres doesn't know would be a 500, so it is checked
 * against its own list rather than guessed.
 */
async function requestedZone(db: DataSource, raw: string | null): Promise<string> {
  if (!raw || raw.length > 64 || !/^[A-Za-z0-9_+\-/]+$/.test(raw)) return SERVER_TZ
  try {
    new Intl.DateTimeFormat("en", { timeZone: raw })
  } catch {
    return SERVER_TZ
  }
  pgZones ??= db
    .query(`SELECT name FROM pg_timezone_names`)
    .then((rows: { name: string }[]) => new Set(rows.map((r) => r.name)))
    .catch((error) => {
      pgZones = null
      throw error
    })
  return (await pgZones).has(raw) ? raw : SERVER_TZ
}

/** Year and month (0-based) of `date` as a wall clock of `timeZone`. */
function yearMonthIn(date: Date, timeZone: string): { year: number; month: number } {
  const parts = new Intl.DateTimeFormat("en", { timeZone, year: "numeric", month: "numeric" }).formatToParts(date)
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value)
  return { year: get("year"), month: get("month") - 1 }
}

/** French month label of a calendar month, independent of the server's zone. */
const monthLabel = (year: number, month: number, options: Intl.DateTimeFormatOptions) =>
  new Date(Date.UTC(year, month, 1)).toLocaleString("fr-FR", { ...options, timeZone: "UTC" })

export async function GET(request: Request) {
  const user = await currentUser()
  if (!user) return unauthorized()

  const { searchParams } = new URL(request.url)
  const view = await resolveNsfwView(user.id, searchParams)
  const includeNsfw = view !== "hide"

  const db = await getDB()
  const tz = await requestedZone(db, searchParams.get("tz"))

  // Stats used to count everything, so hidden bookmarks still showed up in the
  // totals, the heatmap, the domain list and the tag ranking.
  //
  // Veiled: sensitive plumes count in the totals and the calendar, but their
  // sites, their tags and their colours stay out of what is named or drawn.
  // So two gates: `counted` for the totals, `legible` for what is named.
  // Several queries carry them, so ask once whether they can remove anything.
  const reachable = view !== "show" && (await ownBookmarksReachNsfw(user.id, searchParams))
  const countedGate = view === "hide" && reachable
  const legibleGate = reachable

  const bookmarks = (gated: boolean) => {
    const qb = db
      .getRepository(BookmarkEntity)
      .createQueryBuilder("b")
      .where("b.userId = :userId", { userId: user.id })
      .setParameters({ serverTz: SERVER_TZ, tz })
    if (gated) excludeNsfw(qb, "b")
    return qb
  }

  const [dayRows, colorRows, tagRows, urlRows, [totals]] = await Promise.all([
    // Heatmap and months in one pass: one row per day with anything in it.
    bookmarks(countedGate)
      .select(DAY_KEY, "day")
      .addSelect("COUNT(*)", "n")
      .groupBy("day")
      .orderBy("day", "ASC")
      .getRawMany<{ day: string; n: string }>(),

    // Each band's palette, most frequent first: averaging colours only ever
    // produces mud.
    bookmarks(legibleGate)
      .select(MONTH_KEY, "month")
      .addSelect(`"b"."dominantColor"`, "color")
      .addSelect("COUNT(*)", "n")
      .andWhere(`"b"."dominantColor" IS NOT NULL AND "b"."dominantColor" <> ''`)
      .groupBy("month")
      .addGroupBy(`"b"."dominantColor"`)
      .orderBy("month", "ASC")
      .addOrderBy("n", "DESC")
      .addOrderBy(`"b"."dominantColor"`, "ASC")
      .getRawMany<{ month: string; color: string; n: string }>(),

    // Each band's dominant tag and, summed over the months, the top ten: a
    // bookmark is in exactly one month, so the sums are the overall counts.
    bookmarks(legibleGate)
      .innerJoin("b.tags", "tag")
      .select(MONTH_KEY, "month")
      .addSelect("tag.id", "tagId")
      .addSelect("tag.name", "name")
      .addSelect("tag.color", "color")
      .addSelect("COUNT(*)", "n")
      .groupBy("month")
      .addGroupBy("tag.id")
      .orderBy("month", "ASC")
      .addOrderBy("n", "DESC")
      .addOrderBy("tag.name", "ASC")
      .getRawMany<{ month: string; tagId: string; name: string; color: string; n: string }>(),

    // The one exception: hostnames need a URL parser.
    bookmarks(legibleGate)
      .select(`"b"."url"`, "url")
      .addSelect("COUNT(*)", "n")
      .andWhere(`"b"."url" IS NOT NULL AND "b"."url" <> ''`)
      .groupBy(`"b"."url"`)
      .getRawMany<{ url: string; n: string }>(),

    db.query(
      `SELECT
         (SELECT COUNT(*) FROM tags WHERE "userId" = $1 AND ($2 OR nsfw = false)) AS "tags",
         (SELECT COUNT(*) FROM collections WHERE "userId" = $1 AND ($2 OR nsfw = false)) AS "collections"`,
      [user.id, includeNsfw]
    ) as Promise<{ tags: string; collections: string }[]>,
  ])

  // Daily counts: every day on record, as before; the clients keep the last year.
  const dailyCounts: Record<string, number> = {}
  const countByMonth = new Map<string, number>()
  let total = 0
  for (const row of dayRows) {
    const n = Number(row.n)
    dailyCounts[row.day] = n
    // The same day, hence the same zone: a day is in exactly one month.
    const month = row.day.slice(0, 7)
    countByMonth.set(month, (countByMonth.get(month) ?? 0) + n)
    total += n
  }

  // Top domains
  const domainCounts: Record<string, number> = {}
  for (const { url, n } of urlRows) {
    try {
      const domain = new URL(url).hostname.replace(/^www\./, "")
      domainCounts[domain] = (domainCounts[domain] ?? 0) + Number(n)
    } catch {}
  }
  const topDomains = Object.entries(domainCounts)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 10)
    .map(([domain, count]) => ({ domain, count }))

  // Top tags: the monthly rows summed back up.
  const tagTotals = new Map<string, { name: string; color: string; count: number }>()
  for (const row of tagRows) {
    const seen = tagTotals.get(row.tagId) ?? { name: row.name, color: row.color, count: 0 }
    seen.count += Number(row.n)
    tagTotals.set(row.tagId, seen)
  }
  const topTags = [...tagTotals.values()]
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 10)

  // Monthly counts (last 12 months, ending with this month in the same zone)
  const now = yearMonthIn(new Date(), tz)
  const monthly = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(now.year, now.month - (11 - i), 1))
    const year = d.getUTCFullYear()
    const month = d.getUTCMonth()
    return {
      label: monthLabel(year, month, { month: "short" }),
      count: countByMonth.get(`${year}-${String(month + 1).padStart(2, "0")}`) ?? 0,
    }
  })

  const avgPerMonth = monthly.reduce((s, m) => s + m.count, 0) / 12

  /*
    Core sample — the whole history as sediment rather than another bar chart.
    One band per month, oldest at the bottom like a real core, thickness by
    volume, and each band tinted with the actual dominant colours of what you
    saved that month. The palette comes from the collection, not from the theme,
    which is the same principle the rest of the interface runs on.
  */
  const colorsByMonth = new Map<string, string[]>()
  for (const row of colorRows) {
    const band = colorsByMonth.get(row.month) ?? []
    if (band.length < 4) band.push(row.color)
    colorsByMonth.set(row.month, band)
  }

  // Rows arrive most frequent first within each month.
  const topTagByMonth = new Map<string, { name: string; color: string }>()
  for (const row of tagRows) {
    if (!topTagByMonth.has(row.month)) topTagByMonth.set(row.month, { name: row.name, color: row.color })
  }

  const strata = [...countByMonth.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([key, count]) => {
      const [year, month] = key.split("-").map(Number)
      return {
        key,
        label: monthLabel(year, month - 1, { month: "long", year: "numeric" }),
        year,
        month: month - 1,
        count,
        colors: colorsByMonth.get(key) ?? [],
        topTag: topTagByMonth.get(key) ?? null,
      }
    })

  return NextResponse.json({
    total,
    totalTags: Number(totals.tags),
    totalCollections: Number(totals.collections),
    avgPerMonth: Math.round(avgPerMonth * 10) / 10,
    dailyCounts,
    topDomains,
    topTags,
    monthly,
    strata,
  })
}
