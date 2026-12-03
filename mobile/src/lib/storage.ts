import * as SecureStore from "expo-secure-store"
import { Platform } from "react-native"

/**
 * Key/value storage for the session token and local preferences.
 *
 * On the phone this is the OS keystore (Android Keystore), so the bearer token
 * never sits in plain files. The web build — used only to preview the app in a
 * browser — has no keystore and falls back to localStorage.
 */

export async function getItem(key: string): Promise<string | null> {
  if (Platform.OS === "web") {
    try {
      return globalThis.localStorage?.getItem(key) ?? null
    } catch {
      return null
    }
  }
  return SecureStore.getItemAsync(key)
}

export async function setItem(key: string, value: string): Promise<void> {
  if (Platform.OS === "web") {
    try {
      globalThis.localStorage?.setItem(key, value)
    } catch {}
    return
  }
  await SecureStore.setItemAsync(key, value)
}

export async function removeItem(key: string): Promise<void> {
  if (Platform.OS === "web") {
    try {
      globalThis.localStorage?.removeItem(key)
    } catch {}
    return
  }
  await SecureStore.deleteItemAsync(key)
}

export async function getJSON<T>(key: string, fallback: T): Promise<T> {
  const raw = await getItem(key)
  if (!raw) return fallback
  try {
    return { ...fallback, ...JSON.parse(raw) }
  } catch {
    return fallback
  }
}

export function setJSON(key: string, value: unknown): Promise<void> {
  return setItem(key, JSON.stringify(value))
}
