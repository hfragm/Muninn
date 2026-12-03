/**
 * Trips out of the app that the app itself asked for: the photo picker, the
 * camera, the share sheet. Android puts Muninn in the background for those,
 * and the biometric lock used to engage, unmount every screen and lose the
 * photo being picked. While one of these is open, going to the background
 * does not lock.
 */
let trips = 0

export function isAway(): boolean {
  return trips > 0
}

export async function whileAway<T>(open: () => Promise<T>): Promise<T> {
  trips++
  try {
    return await open()
  } finally {
    // The app comes back to the foreground just before the promise settles;
    // keep the pass a moment longer so that return is never taken for a leave.
    setTimeout(() => {
      trips = Math.max(0, trips - 1)
    }, 1500)
  }
}
