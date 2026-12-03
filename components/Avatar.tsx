/* eslint-disable @next/next/no-img-element */

/** A round profile photo, or the initial of the name on a soft disc. */
export function Avatar({ src, name, size = 64 }: { src?: string | null; name: string; size?: number }) {
  const initial = (name.trim()[0] ?? "?").toLocaleUpperCase("fr-FR")
  return src ? (
    <img src={src} alt="" width={size} height={size} className="raised-sm shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
  ) : (
    <span
      aria-hidden="true"
      className="raised-sm flex shrink-0 items-center justify-center rounded-full font-bold text-muninn-teal"
      style={{ width: size, height: size, fontSize: size * 0.42 }}
    >
      {initial}
    </span>
  )
}
