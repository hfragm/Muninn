/** « 2,4 Mo », « 830 Ko », « 1,2 Go »: storage sizes the French way. */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} o`
  const units = ["Ko", "Mo", "Go", "To"]
  let v = n / 1024
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v.toLocaleString("fr-FR", { maximumFractionDigits: v < 10 ? 1 : 0 })} ${units[i]}`
}
