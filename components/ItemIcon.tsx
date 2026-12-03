/**
 * The icon of a collection or a plume on the website. A value is an emoji,
 * « lucide:<name> » or « iconoir:<name> » (a line icon drawn in the text
 * colour, through a CSS mask over the icon served by /api/icons), or
 * « openmoji:<hex> » (an OpenMoji cartoon emoji, CC BY-SA 4.0). Sized in em,
 * so it follows the text around it. Same values as the phone app.
 */
export function ItemIcon({ icon, fallback, className = "" }: { icon?: string | null; fallback?: string; className?: string }) {
  const value = icon || fallback
  if (!value) return null
  const i = value.indexOf(":")
  const set = i > 0 ? value.slice(0, i) : ""
  const name = value.slice(i + 1)
  if (set === "lucide" || set === "iconoir") {
    const url = `url(/api/icons/${set}/${encodeURIComponent(name)}.svg)`
    return (
      <span
        aria-hidden="true"
        className={`inline-block h-[1em] w-[1em] shrink-0 bg-current align-[-0.125em] ${className}`}
        style={{ maskImage: url, WebkitMaskImage: url, maskSize: "contain", WebkitMaskSize: "contain", maskRepeat: "no-repeat", WebkitMaskRepeat: "no-repeat" }}
      />
    )
  }
  if (set === "openmoji") {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={`/api/icons/openmoji/${name}.svg`} alt="" aria-hidden="true" className={`inline-block h-[1.15em] w-[1.15em] shrink-0 align-[-0.2em] ${className}`} />
  }
  return <span className={className}>{value}</span>
}

/**
 * The icon as text, for places that only take a string (select options):
 * the emoji itself, OpenMoji's emoji rebuilt from its code points, nothing
 * for a line icon.
 */
export function iconText(icon: string | null | undefined, fallback = "📁"): string {
  if (!icon) return fallback
  if (icon.startsWith("openmoji:")) {
    try {
      return String.fromCodePoint(...icon.slice(9).split("-").map((h) => parseInt(h, 16)))
    } catch {
      return fallback
    }
  }
  return icon.startsWith("lucide:") || icon.startsWith("iconoir:") ? "" : icon
}
