/**
 * Links that open the app from outside.
 *
 * "Partager → Muninn" from another app arrives as a deep link on the
 * `expo-sharing` host; send it to the add sheet, which reads the payload.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    if (new URL(path).hostname === "expo-sharing") return "/add"
  } catch {
    // Not a full URL: a plain in-app path, leave it alone.
  }
  return path
}
