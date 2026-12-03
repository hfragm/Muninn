import { safeFetch } from "./safe-fetch"

/**
 * The optional Discord channel of the moderators: MODERATION_DISCORD_WEBHOOK,
 * a Discord webhook address. Unset, nothing is sent; the queue on the site
 * and the notifications inside Muninn are the channel that always works.
 *
 * The message says only that something is waiting: what kind of thing
 * (a plume, a profile, a list), the reason picked from the list, how many
 * reports it has, and the link to the moderation page. Never the content,
 * a title, a name, a handle, an address or the reporter's words: Discord is
 * a third party, and a report may be about something sensitive or about a
 * person.
 *
 * Sent through safeFetch, like every address that comes from configuration
 * a human typed: an internal address is refused, which is intended (a
 * webhook is Discord's, on the public Internet). Only Discord's own hosts
 * are accepted.
 */

export interface ModerationAlert {
  kind: "report" | "appeal"
  /** « Plume partagée », « Profil », « Liste », « Compte ». */
  target: string
  /** The reason's label (never the reporter's own words). */
  reason: string | null
  /** Open reports on this target, this one included. */
  count: number
}

const DISCORD_HOSTS = new Set(["discord.com", "discordapp.com", "ptb.discord.com", "canary.discord.com"])

/** The configured webhook, if it is a Discord webhook address; null otherwise. */
export function webhookUrl(raw = process.env.MODERATION_DISCORD_WEBHOOK): URL | null {
  const value = raw?.trim()
  if (!value) return null
  try {
    const url = new URL(value)
    if (url.protocol !== "https:" || !DISCORD_HOSTS.has(url.hostname) || !url.pathname.startsWith("/api/webhooks/")) return null
    return url
  } catch {
    return null
  }
}

/** The site's public address, for the link: AUTH_URL or NEXTAUTH_URL; none when not configured. */
function moderationLink(): string | null {
  const configured = (process.env.AUTH_URL || process.env.NEXTAUTH_URL)?.trim()
  if (!configured) return null
  try {
    return new URL("/moderation", configured).toString()
  } catch {
    return null
  }
}

/** The JSON body sent to Discord. Pure, so it can be checked without sending anything. */
export function buildDiscordMessage(alert: ModerationAlert, link = moderationLink()) {
  const lines = [
    alert.kind === "appeal" ? "**Muninn : une décision est contestée**" : "**Muninn : nouveau signalement**",
    `Type : ${alert.target}`,
    ...(alert.reason ? [`Motif : ${alert.reason}`] : []),
    `Signalements en attente sur cette cible : ${alert.count}`,
    link ? `À examiner : ${link}` : "À examiner sur la page Modération du site.",
  ]
  return {
    content: lines.join("\n"),
    // Never ping anyone, whatever the text holds.
    allowed_mentions: { parse: [] as string[] },
  }
}

export type Transport = (url: URL, init: RequestInit) => Promise<Response>

const defaultTransport: Transport = (url, init) => safeFetch(url, init, { timeoutMs: 8_000, maxRedirects: 0 })

/**
 * Tell the moderators' Discord channel. Never throws: an alert is a side
 * effect of a report already stored. Returns whether Discord accepted it
 * (false when no webhook is configured).
 */
export async function sendModerationAlert(alert: ModerationAlert, transport: Transport = defaultTransport, url = webhookUrl()): Promise<boolean> {
  if (!url) return false
  try {
    const res = await transport(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(buildDiscordMessage(alert)),
    })
    await res.body?.cancel().catch(() => {})
    if (!res.ok) console.error("[moderation] Discord webhook answered", res.status)
    return res.ok
  } catch (err) {
    console.error("[moderation] Discord webhook", err instanceof Error ? err.message : err)
    return false
  }
}
