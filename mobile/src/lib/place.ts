import * as Location from "expo-location"

/** Where a photo was taken: coordinates and a readable name. */
export interface Place {
  latitude: number
  longitude: number
  /** « Montpellier, Écusson », or null when the phone could not name it. */
  place: string | null
}

/** Ask for the phone's position, while the app is in use only. */
export async function askLocation(): Promise<boolean> {
  const res = await Location.requestForegroundPermissionsAsync()
  return res.granted
}

/** The phone's position now: the last known one if recent, else a fresh fix (10 s at most). */
async function phonePosition(): Promise<{ latitude: number; longitude: number } | null> {
  const perm = await Location.getForegroundPermissionsAsync()
  if (!perm.granted) return null
  const last = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000, requiredAccuracy: 200 })
  if (last) return last.coords
  const fresh = await Promise.race([
    Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 10_000)),
  ])
  return fresh?.coords ?? null
}

/** City and neighbourhood, from the phone's own geocoder. */
async function placeName(latitude: number, longitude: number): Promise<string | null> {
  try {
    const [a] = await Location.reverseGeocodeAsync({ latitude, longitude })
    if (!a) return null
    const town = a.city ?? a.subregion ?? a.region
    const area = a.district && a.district !== town ? a.district : null
    return [town, area].filter(Boolean).join(", ") || null
  } catch {
    return null
  }
}

/**
 * The place of a photo: the position the camera wrote into it if any, else
 * the phone's position now (the session has just ended, so it is where the
 * photos were taken). Null when neither is available.
 */
export async function photoPlace(fromPhoto: { latitude: number; longitude: number } | null | undefined): Promise<Place | null> {
  const coords = fromPhoto && (fromPhoto.latitude || fromPhoto.longitude) ? fromPhoto : await phonePosition().catch(() => null)
  if (!coords) return null
  return { latitude: coords.latitude, longitude: coords.longitude, place: await placeName(coords.latitude, coords.longitude) }
}
