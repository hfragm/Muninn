/**
 * A plume's place from a request body: `latitude`, `longitude` and `place`.
 *
 * Returns undefined when none of the three keys was sent (leave the plume as
 * it is), all three null to clear it, or validated values. Coordinates out of
 * range, or only one of the two, count as no place at all.
 */
export function parsePlace(body: Record<string, unknown>): { latitude: number | null; longitude: number | null; place: string | null } | undefined {
  if (!("latitude" in body) && !("longitude" in body) && !("place" in body)) return undefined
  const lat = typeof body.latitude === "number" && Number.isFinite(body.latitude) && Math.abs(body.latitude) <= 90 ? body.latitude : null
  const lng = typeof body.longitude === "number" && Number.isFinite(body.longitude) && Math.abs(body.longitude) <= 180 ? body.longitude : null
  if (lat === null || lng === null) return { latitude: null, longitude: null, place: null }
  const place = typeof body.place === "string" && body.place.trim() ? body.place.trim().slice(0, 160) : null
  return { latitude: lat, longitude: lng, place }
}
