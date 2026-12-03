/**
 * « 8 nov » for this year, « 2 oct 2025 » for any other: without the year,
 * a plume from last October read as this October.
 */
export function shortDate(iso: string | Date): string {
  const d = new Date(iso)
  const thisYear = d.getFullYear() === new Date().getFullYear()
  return d.toLocaleDateString("fr-FR", thisYear ? { day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" }).replace(".", "")
}
