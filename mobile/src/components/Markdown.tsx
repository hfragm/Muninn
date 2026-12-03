import { Linking, View } from "react-native"
import { usePrefs } from "@/lib/prefs"
import { alpha, fonts } from "@/lib/theme"
import { Text } from "./Text"

/**
 * Notes as the website shows them (react-markdown there): headings, bullet
 * and numbered lists, quotes, **bold**, *italic*, `code`, [links](https://…)
 * and bare links. A small renderer of our own, enough for notes; anything
 * else stays plain text.
 */

type Span = { text: string; bold?: boolean; italic?: boolean; code?: boolean; url?: string }

const INLINE = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*\s][^*]*\*|_[^_\s][^_]*_|`[^`]+`|\[[^\]]+\]\([^)\s]+\)|https?:\/\/[^\s)]+)/g

function spans(line: string): Span[] {
  const out: Span[] = []
  let last = 0
  for (const m of line.matchAll(INLINE)) {
    if (m.index! > last) out.push({ text: line.slice(last, m.index) })
    const t = m[0]
    if (t.startsWith("**") || t.startsWith("__")) out.push({ text: t.slice(2, -2), bold: true })
    else if (t.startsWith("`")) out.push({ text: t.slice(1, -1), code: true })
    else if (t.startsWith("[")) {
      const [, label, url] = t.match(/^\[([^\]]+)\]\(([^)]+)\)$/)!
      out.push({ text: label, url })
    } else if (t.startsWith("http")) out.push({ text: t, url: t })
    else out.push({ text: t.slice(1, -1), italic: true })
    last = m.index! + t.length
  }
  if (last < line.length) out.push({ text: line.slice(last) })
  return out
}

export function Markdown({ source }: { source: string }) {
  const { palette } = usePrefs()
  // Each span sets its own weight: our Text maps a weight to a font family, so a
  // span would otherwise fall back to the regular face inside a bold heading.
  const inline = (line: string, weight: "400" | "800" = "400") =>
    spans(line).map((s, i) => (
      <Text
        key={i}
        onPress={s.url ? () => void Linking.openURL(s.url!) : undefined}
        style={{
          fontWeight: s.bold ? (weight === "800" ? "800" : "700") : weight,
          fontStyle: s.italic ? "italic" : undefined,
          fontFamily: s.code ? fonts.mono : undefined,
          backgroundColor: s.code ? alpha(palette.sub, 0.12) : undefined,
          color: s.url ? palette.teal : undefined,
          textDecorationLine: s.url ? "underline" : undefined,
        }}
      >
        {s.text}
      </Text>
    ))

  const blocks = source.replace(/\r/g, "").split("\n")
  return (
    <View style={{ gap: 4 }}>
      {blocks.map((raw, i) => {
        const line = raw.trimEnd()
        if (!line.trim()) return <View key={i} style={{ height: 6 }} />
        const h = line.match(/^(#{1,3})\s+(.*)$/)
        if (h) {
          const size = [0, 19, 17, 15.5][h[1].length]
          return (
            <Text key={i} style={{ fontSize: size, fontWeight: "800", color: palette.ink, marginTop: 6 }}>
              {inline(h[2], "800")}
            </Text>
          )
        }
        const bullet = line.match(/^\s*[-*+]\s+(.*)$/)
        const num = line.match(/^\s*(\d+)[.)]\s+(.*)$/)
        if (bullet || num) {
          return (
            <View key={i} style={{ flexDirection: "row", gap: 8, paddingLeft: 4 }}>
              <Text style={{ fontSize: 14.5, color: palette.sub, minWidth: num ? 18 : 10 }}>{num ? `${num[1]}.` : "•"}</Text>
              <Text style={{ flex: 1, fontSize: 14.5, lineHeight: 21, color: palette.ink }}>{inline(bullet ? bullet[1] : num![2])}</Text>
            </View>
          )
        }
        const quote = line.match(/^>\s?(.*)$/)
        if (quote) {
          return (
            <View key={i} style={{ borderLeftWidth: 3, borderLeftColor: alpha(palette.prune, 0.5), paddingLeft: 10 }}>
              <Text style={{ fontSize: 14.5, lineHeight: 21, color: palette.sub, fontStyle: "italic" }}>{inline(quote[1])}</Text>
            </View>
          )
        }
        return (
          <Text key={i} style={{ fontSize: 14.5, lineHeight: 21, color: palette.ink }}>
            {inline(line)}
          </Text>
        )
      })}
    </View>
  )
}
