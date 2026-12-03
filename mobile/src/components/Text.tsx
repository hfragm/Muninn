import type { ComponentProps } from "react"
import { StyleSheet, Text as RNText, TextInput as RNTextInput } from "react-native"
import { sansFamily } from "@/lib/theme"

/**
 * Text in Plus Jakarta Sans, the redesign's interface face.
 *
 * Android does not pick a weight inside a family from `fontWeight`: each
 * weight is its own family. This maps the weight a screen asks for to the
 * matching family, so screens keep writing `fontWeight: "600"` as before.
 * An explicit `fontFamily` (titles, mono) is left alone.
 */
function withFont<S>(style: S) {
  const flat = (StyleSheet.flatten(style as never) ?? {}) as { fontFamily?: string; fontWeight?: string | number }
  if (flat.fontFamily) return style
  return [style, { fontFamily: sansFamily(flat.fontWeight), fontWeight: "normal" as const }]
}

export function Text({ style, ...rest }: ComponentProps<typeof RNText>) {
  return <RNText {...rest} style={withFont(style)} />
}

export function TextInput({ style, ...rest }: ComponentProps<typeof RNTextInput>) {
  return <RNTextInput {...rest} style={withFont(style)} />
}
