"use client"

import { CoreSample, type Stratum } from "@/components/CoreSample"

import { LoadError } from "@/components/LoadError"
import { fetchJson } from "@/lib/fetch-json"
import { Loader2 } from "lucide-react"
import { useNsfw } from "@/lib/nsfw-context"
import { useEffect, useState } from "react"
import { PageHero } from "@/components/PaperHero"
import { PaperTitle, SECTION_TITLE } from "@/components/PaperTitle"

/** Read from the theme rather than duplicating hex, so light/dark and any
 *  future palette change follow automatically. */
const TAG_COLORS: Record<string, string> = {
  green: "var(--color-muninn-green)",
  coral: "var(--color-muninn-coral)",
  teal: "var(--color-muninn-teal)",
  orange: "var(--color-muninn-orange)",
}

interface Stats {
  total: number
  totalTags: number
  totalCollections: number
  avgPerMonth: number
  dailyCounts: Record<string, number>
  topDomains: { domain: string; count: number }[]
  topTags: { name: string; color: string; count: number }[]
  monthly: { label: string; count: number }[]
  strata: Stratum[]
}

const DAYS_FR = ["L", "M", "M", "J", "V", "S", "D"]

/** The browser's zone: /api/stats counts days and months in it. */
const timeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? ""
  } catch {
    return ""
  }
}

/** YYYY-MM-DD of a local date. toISOString() would give the UTC date, a day off east of Greenwich. */
const localDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

function buildHeatmap(dailyCounts: Record<string, number>) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  const days: { date: string; count: number; month: number; weekday: number }[] = []
  for (let i = 364; i >= 0; i--) {
    const d = new Date(today)
    d.setDate(d.getDate() - i)
    const dateStr = localDay(d)
    days.push({ date: dateStr, count: dailyCounts[dateStr] ?? 0, month: d.getMonth(), weekday: d.getDay() })
  }

  // Pad to Monday start
  const leadingDays = (days[0].weekday + 6) % 7 // 0=Mon

  type Day = (typeof days)[number]
  const weeks: (Day | null)[][] = []
  let week: (Day | null)[] = Array(leadingDays).fill(null)

  for (const day of days) {
    week.push(day)
    if (week.length === 7) { weeks.push(week); week = [] }
  }
  if (week.length > 0) {
    while (week.length < 7) week.push(null)
    weeks.push(week)
  }

  return weeks
}

/** Sequential ramp on the accent. color-mix keeps it tied to the theme token. */
function cellColor(count: number): string {
  const pct = count === 0 ? 8 : count === 1 ? 28 : count <= 3 ? 52 : count <= 6 ? 76 : 100
  return `color-mix(in oklab, var(--color-muninn-teal) ${pct}%, transparent)`
}

function StatCard({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="raised rounded-[28px] p-5">
      <p className="text-xs font-semibold uppercase tracking-wider text-muninn-ink/40">{label}</p>
      <p className="mt-1 font-display text-3xl font-bold text-muninn-ink">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muninn-ink/40">{sub}</p>}
    </div>
  )
}

export default function StatsPage() {
  const [stats, setStats] = useState<Stats | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const { nsfwEnabled, ready } = useNsfw()

  useEffect(() => {
    if (!ready) return
    // fetchJson raises on a non-2xx: an { error } body used to reach setStats and
    // crash the render on stats.dailyCounts.
    const tz = timeZone()
    fetchJson<Stats>(`/api/stats?nsfw=${nsfwEnabled ? "1" : "0"}${tz ? `&tz=${encodeURIComponent(tz)}` : ""}`)
      .then((s) => { setStats(s); setFailed(false) })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false))
  }, [nsfwEnabled, ready, reloadKey])

  if (loading || !ready) return (
    <div className="flex h-full items-center justify-center">
      <Loader2 className="h-6 w-6 animate-spin text-muninn-ink/30" />
    </div>
  )

  // `!stats` used to return null: a failed request rendered a page with nothing on it.
  if (failed || !stats) return (
    <LoadError
      className="h-full"
      message="Impossible de charger les statistiques."
      onRetry={() => { setLoading(true); setReloadKey((k) => k + 1) }}
    />
  )

  const weeks = buildHeatmap(stats.dailyCounts)
  const maxDomain = Math.max(...stats.topDomains.map(d => d.count), 1)
  const maxTag = Math.max(...stats.topTags.map(t => t.count), 1)

  // Month labels: find first week of each month
  const monthLabels: { weekIdx: number; label: string }[] = []
  const seenMonths = new Set<string>()
  weeks.forEach((week, wi) => {
    const first = week.find(d => d !== null)
    if (!first) return
    // `first.month` is the local month; new Date("YYYY-MM-DD") would be UTC midnight.
    const key = `${first.date.slice(0, 4)}-${first.month}`
    if (!seenMonths.has(key)) {
      seenMonths.add(key)
      const label = new Date(Number(first.date.slice(0, 4)), first.month, 1).toLocaleString("fr-FR", { month: "short" })
      monthLabels.push({ weekIdx: wi, label })
    }
  })

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-5xl p-6">
        <PageHero
          scene="night"
          kicker="Ta mémoire en chiffres"
          title="Statistiques"
          titleSize={62}
          meta={`${stats.total} plume${stats.total > 1 ? "s" : ""}`}
        />
        <PaperTitle className="mb-6 md:hidden">Statistiques</PaperTitle>

        {/* Summary cards */}
        <div className="mb-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <StatCard label="Plumes" value={stats.total} sub="au total" />
          <StatCard label="Tags" value={stats.totalTags} />
          <StatCard label="Collections" value={stats.totalCollections} />
          <StatCard label="Moy. / mois" value={stats.avgPerMonth.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} sub="sur 12 mois" />
        </div>

        {/* Heatmap */}
        <div className="mb-8 raised rounded-[28px] p-5">
          <PaperTitle as="h2" size={SECTION_TITLE} className="mb-4">Activité sur 365 jours</PaperTitle>

          <div className="overflow-x-auto">
            <div style={{ display: "flex", gap: 0 }}>
              {/* Day labels */}
              <div style={{ display: "flex", flexDirection: "column", gap: 3, marginRight: 6, paddingTop: 20 }}>
                {DAYS_FR.map((d, i) => (
                  <div key={i} style={{ height: 12, fontSize: 9, lineHeight: "12px", color: "var(--color-muninn-ink)", opacity: 0.3, width: 12, textAlign: "center" }}>
                    {i % 2 === 0 ? d : ""}
                  </div>
                ))}
              </div>

              {/* Grid */}
              <div>
                {/* Month labels */}
                <div style={{ display: "flex", gap: 3, marginBottom: 4, height: 16 }}>
                  {weeks.map((_, wi) => {
                    const ml = monthLabels.find(m => m.weekIdx === wi)
                    return (
                      <div key={wi} style={{ width: 12, fontSize: 9, color: "var(--color-muninn-ink)", opacity: 0.4, whiteSpace: "nowrap" }}>
                        {ml?.label ?? ""}
                      </div>
                    )
                  })}
                </div>

                {/* Cells — render row by row */}
                {[0, 1, 2, 3, 4, 5, 6].map(row => (
                  <div key={row} style={{ display: "flex", gap: 3, marginBottom: 3 }}>
                    {weeks.map((week, wi) => {
                      const cell = week[row]
                      return (
                        <div
                          key={wi}
                          title={cell ? `${cell.date} : ${cell.count} plume${cell.count > 1 ? "s" : ""}` : ""}
                          style={{
                            width: 12, height: 12,
                            borderRadius: 3,
                            backgroundColor: cell ? cellColor(cell.count) : "transparent",
                            flexShrink: 0,
                          }}
                        />
                      )
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Legend */}
          <div className="mt-3 flex items-center gap-1.5 text-xs text-muninn-ink/40">
            <span>Moins</span>
            {[0, 1, 3, 5, 7].map(v => (
              <div key={v} style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: cellColor(v), flexShrink: 0 }} />
            ))}
            <span>Plus</span>
          </div>
        </div>

        {/* Monthly trend + top domains */}
        <div className="mb-8 grid gap-6 lg:grid-cols-5">
          {/* Core sample — the whole history as sediment, not the last 12 bars */}
          <div className="raised rounded-[28px] p-5 lg:col-span-3">
            <PaperTitle as="h2" size={SECTION_TITLE} className="mb-2">Carotte</PaperTitle>
            <p className="mb-4 text-xs text-muninn-ink/45">
              Ton historique en strates. Une couche par mois, teintée par les couleurs
              dominantes de ce que tu as sauvé.
            </p>
            <CoreSample strata={stats.strata ?? []} />
          </div>

          {/* Top domains */}
          <div className="raised rounded-[28px] p-5 lg:col-span-2">
            <PaperTitle as="h2" size={SECTION_TITLE} className="mb-4">Top domaines</PaperTitle>
            <div className="space-y-2">
              {stats.topDomains.slice(0, 7).map(({ domain, count }) => (
                <div key={domain} className="flex items-center gap-2">
                  <span className="w-28 shrink-0 truncate text-xs text-muninn-ink/70">{domain}</span>
                  <div className="inset flex-1 overflow-hidden rounded-full" style={{ height: 6 }}>
                    <div
                      className="h-full rounded-full bg-muninn-teal"
                      style={{ width: `${(count / maxDomain) * 100}%` }}
                    />
                  </div>
                  <span className="w-5 text-right text-xs text-muninn-ink/40">{count}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Top tags */}
        {stats.topTags.length > 0 && (
          <div className="raised rounded-[28px] p-5">
            <PaperTitle as="h2" size={SECTION_TITLE} className="mb-4">Top tags</PaperTitle>
            <div className="grid gap-2 sm:grid-cols-2">
              {stats.topTags.map(({ name, color, count }) => {
                const col = TAG_COLORS[color] ?? "#7ECBCA"
                return (
                  <div key={name} className="flex items-center gap-2">
                    <span className="w-24 shrink-0 truncate text-xs font-medium" style={{ color: col }}>
                      #{name}
                    </span>
                    <div className="flex-1 overflow-hidden rounded-full" style={{ height: 6, backgroundColor: col + "22" }}>
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${(count / maxTag) * 100}%`, backgroundColor: col }}
                      />
                    </div>
                    <span className="w-5 text-right text-xs text-muninn-ink/40">{count}</span>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
