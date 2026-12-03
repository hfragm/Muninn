import { Image } from "expo-image"
import { SvgXml } from "react-native-svg"
import { resolveUrl } from "@/lib/session"
import iconoir from "@/icons/iconoir.json"
import lucide from "@/icons/lucide.json"
import { Text } from "./Text"

const LUCIDE = lucide as Record<string, string>
const ICONOIR = iconoir as Record<string, string>

/** Each line set's own stroke, as the website draws them (lib/icons LINE_ATTRS). */
const LINE: Record<"lucide" | "iconoir", string> = {
  lucide: 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"',
  iconoir: 'fill="none" stroke-width="1.5"',
}

/** Split « set:name »; a bare value is an emoji. */
export function splitIcon(icon: string): { set: "lucide" | "iconoir" | "openmoji" | "emoji"; name: string } {
  const i = icon.indexOf(":")
  const set = i > 0 ? icon.slice(0, i) : ""
  if (set === "lucide" || set === "iconoir" || set === "openmoji") return { set, name: icon.slice(i + 1) }
  return { set: "emoji", name: icon }
}

/** The OpenMoji image of an emoji, served by the Muninn server. */
export function openmojiUrl(hex: string) {
  return resolveUrl(`/api/icons/openmoji/${hex}.svg`)
}

/**
 * The icon of a collection or a plume: an emoji, a Lucide or Iconoir line
 * icon in `color`, or an OpenMoji cartoon emoji. Line icons are bundled with
 * the app, so they show offline; OpenMoji images come from the server and
 * are cached by expo-image. `fallback` is shown when there is no icon.
 */
export function ItemIcon({ icon, size = 18, color = "#1E1B3A", fallback }: { icon?: string | null; size?: number; color?: string; fallback?: string }) {
  const value = icon || fallback
  if (!value) return null
  const { set, name } = splitIcon(value)
  if (set === "lucide" || set === "iconoir") {
    const body = (set === "lucide" ? LUCIDE : ICONOIR)[name]
    if (!body) return null
    return <SvgXml xml={`<svg viewBox="0 0 24 24" ${LINE[set]}>${body}</svg>`} width={size} height={size} color={color} />
  }
  if (set === "openmoji") {
    return <Image source={{ uri: openmojiUrl(name) }} style={{ width: size * 1.15, height: size * 1.15 }} contentFit="contain" />
  }
  return <Text style={{ fontSize: size * 0.92, lineHeight: size * 1.15 }}>{name}</Text>
}
