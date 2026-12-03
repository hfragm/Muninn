import { stat } from "fs/promises"
import path from "path"
import { serverMode } from "@/lib/accounts"
import { legalConsentRequired } from "@/lib/legal"
import { FREE_PLUMES, isBeta } from "@/lib/plan"
import { VITRINE_TEMPLATE } from "@/lib/vitrine-template"

/**
 * The showcase page, served at / to anyone not signed in (see proxy.ts) and
 * at /bienvenue to everyone.
 *
 * Two pages in one template (lib/vitrine-template.ts):
 *
 * - On the hosted service (MUNINN_HOSTED=1, the same test as its terms of
 *   service, `legalConsentRequired`), the offer of the hosted service. Prices
 *   are shown here and nowhere else: never in the phone app. In beta
 *   (BETA_MODE=TRUE) the hosted plan shows as free and asks for no payment;
 *   after it, the two plans of lib/plan.ts: free up to FREE_PLUMES plumes, or
 *   Muninn Cloud at 2,99 € a month or 29,99 € a year (the amounts
 *   `npm run stripe:setup` creates). Self-hosting shows as the other option.
 * - On any other server, a self-hosted one, the same presentation of Muninn
 *   without the hosted service: no prices, no subscription, no host, no link
 *   to the hosted service's terms. The blocks between <!--hosted--> and
 *   <!--/hosted--> go, those between <!--self--> and <!--/self--> stay.
 *
 * The APK button appears when MUNINN_APK names a file in public/download/,
 * or MUNINN_APK_URL an address; on a self-hosted server without either, it
 * points to the GitHub releases. The source code link is the sidebar's:
 * NEXT_PUBLIC_SOURCE_URL, else the upstream repository.
 */
export const dynamic = "force-dynamic"

/** Where the published APKs are, offered by a self-hosted server that names none. */
const RELEASES_URL = "https://github.com/hfragm/Muninn/releases/latest"
const SOURCE_URL = process.env.NEXT_PUBLIC_SOURCE_URL || "https://github.com/hfragm/Muninn"

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!)

async function apk(): Promise<{ href: string; size: string; version: string } | null> {
  // An APK published elsewhere, e.g. a GitHub release:
  // MUNINN_APK_URL=https://github.com/<owner>/<repo>/releases/latest/download/muninn.apk
  // with MUNINN_APK_VERSION=0.5.6 for the text. Only https addresses.
  const url = process.env.MUNINN_APK_URL?.trim()
  if (url) {
    try {
      if (new URL(url).protocol !== "https:") return null
    } catch {
      return null
    }
    const version = process.env.MUNINN_APK_VERSION?.trim().match(/^\d+\.\d+\.\d+$/)?.[0] ?? url.match(/(\d+\.\d+\.\d+)/)?.[1] ?? ""
    return { href: url, size: "", version }
  }
  const name = process.env.MUNINN_APK?.trim()
  if (!name || !/^[\w.-]+\.apk$/.test(name)) return null
  try {
    const s = await stat(path.join(process.cwd(), "public", "download", name))
    const version = name.match(/(\d+\.\d+\.\d+)/)?.[1] ?? ""
    return { href: `/download/${name}`, size: `${Math.round(s.size / 1048576)} Mo`, version }
  } catch {
    return null
  }
}

export async function GET() {
  const hosted = legalConsentRequired()
  const beta = hosted && isBeta()
  const open = serverMode() === "multi"
  const file = await apk()
  const ctaHref = open ? "/register" : "/login"
  const signIn = open ? "Créer un compte" : "Se connecter"

  const common: Record<string, string> = {
    CTA_HREF: ctaHref,
    NAV_CTA: signIn,
    SOURCE_URL: esc(SOURCE_URL),
  }
  const fill: Record<string, string> = hosted
    ? {
        ...common,
        META_DESC: "Une app Android, un site, un serveur à toi ou le nôtre.",
        KICKER: beta ? "Bêta ouverte · Android · Web · Serveur" : "Ta mémoire visuelle · Android · Web · Serveur",
        HERO_CTA: beta ? "Créer mon compte · gratuit pendant la bêta" : "Muninn Cloud · 2,99 € / mois",
        HERO_ALT: "Auto-héberger, gratuit",
        CLOUD_PRICE: beta
          ? '<div class="amount">0 € <small>pendant la bêta</small></div><p style="color:rgba(255,255,255,.8);margin-top:-6px">Puis 2,99 € / mois, annoncé avant toute facturation.</p>'
          : `<div class="amount">2,99 € <small>/ mois</small></div><p style="color:rgba(255,255,255,.85);margin-top:-6px">ou 29,99 € / an. Prix TTC.</p><p style="color:rgba(255,255,255,.9);margin-top:8px">Sans abonnement, ton compte est gratuit jusqu'à ${FREE_PLUMES} plumes, sans carte bancaire.</p>`,
        CLOUD_PAYMENT: beta ? "Aucun moyen de paiement demandé pendant la bêta" : "Paiement sécurisé par Stripe, sans engagement, résiliable à tout moment",
        CLOUD_CTA: open ? (beta ? "Créer mon compte gratuitement" : "Créer mon compte gratuit") : "Se connecter",
        APK_TEXT: file
          ? `Installe l'APK directement sur ton téléphone${file.version ? ` (version ${esc(file.version)}${file.size ? `, ${esc(file.size)}` : ""})` : ""}. À la première ouverture, autorise l'installation depuis ton navigateur. Choisis Muninn Cloud ou ton serveur.`
          : "L'APK arrive très bientôt ici. Choisis ensuite Muninn Cloud ou ton serveur.",
        APK_BUTTON: file
          ? `<a class="btn primary" style="margin-top:16px;height:46px" href="${esc(file.href)}" download>Télécharger l'APK</a>`
          : "",
      }
    : {
        ...common,
        META_DESC: "Une app Android, un site et ton propre serveur.",
        KICKER: "Ta mémoire visuelle · Android · Web · Serveur",
        HERO_CTA: signIn,
        HERO_ALT: "Télécharger l'app",
        APK_TEXT: file
          ? `Installe l'APK directement sur ton téléphone${file.version ? ` (version ${esc(file.version)}${file.size ? `, ${esc(file.size)}` : ""})` : ""}. À la première ouverture, autorise l'installation depuis ton navigateur, puis indique l'adresse de ce serveur dans l'app.`
          : "Installe l'APK de la dernière version publiée, puis indique l'adresse de ce serveur dans l'app.",
        APK_BUTTON: `<a class="btn primary" style="margin-top:16px;height:46px" href="${esc(file?.href ?? RELEASES_URL)}"${file ? " download" : ""}>Télécharger l'APK</a>`,
      }

  const drop = hosted ? "self" : "hosted"
  const html = VITRINE_TEMPLATE.replace(new RegExp(`<!--${drop}-->[\\s\\S]*?<!--/${drop}-->`, "g"), "")
    .replace(/<!--\/?(hosted|self)-->/g, "")
    .replace(/%%([A-Z_]+)%%/g, (_, key: string) => fill[key] ?? "")
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=60" } })
}
