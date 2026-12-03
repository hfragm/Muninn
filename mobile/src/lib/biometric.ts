import * as LocalAuthentication from "expo-local-authentication"
import { Platform } from "react-native"

/**
 * Face ID / fingerprint, falling back to the device PIN.
 *
 * Returns true when the person proved it's them — or when the phone has no
 * lock of any kind, since there is then nothing stronger to ask for.
 */
export async function verifyOwner(promptMessage: string): Promise<boolean> {
  if (Platform.OS === "web") return true
  const [hardware, enrolled] = await Promise.all([
    LocalAuthentication.hasHardwareAsync(),
    LocalAuthentication.isEnrolledAsync(),
  ])
  const level = await LocalAuthentication.getEnrolledLevelAsync()
  if ((!hardware || !enrolled) && level === LocalAuthentication.SecurityLevel.NONE) return true
  const result = await LocalAuthentication.authenticateAsync({
    promptMessage,
    cancelLabel: "Annuler",
    disableDeviceFallback: false,
  })
  return result.success
}

/** Whether the phone has any lock (PIN, pattern, fingerprint, face): without one, verifyOwner lets anyone in. */
export async function deviceHasLock(): Promise<boolean> {
  if (Platform.OS === "web") return true
  return (await LocalAuthentication.getEnrolledLevelAsync()) !== LocalAuthentication.SecurityLevel.NONE
}
