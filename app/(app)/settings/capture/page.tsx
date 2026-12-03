"use client"

import { ArrowLeft, Check, Copy, Feather, Puzzle } from "lucide-react"
import Link from "next/link"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { PaperTitle, SECTION_TITLE as T } from "@/components/PaperTitle"
import { bookmarklet } from "@/lib/bookmarklet"

/**
 * Réglages → Capture: the « + Muninn » bookmarklet, and how to install the
 * browser extension. A page of its own rather than one more section of
 * Réglages: it needs room for a drag target and its instructions, and it is
 * the page the capture window points to when opened with nothing to save.
 */

/** The origin never changes for the life of a document: nothing to subscribe to. */
const subscribeToNothing = () => () => {}
const readOrigin = () => window.location.origin
const readOriginOnServer = () => ""

export default function CaptureSettingsPage() {
  /*
    The server's address comes from the browser, not from configuration: the
    same build answers on localhost, on a LAN address and behind the reverse
    proxy's hostname, and a bookmarklet pointing at the wrong one opens nothing.
    The one the person installing it is looking at is right by construction.
  */
  const origin = useSyncExternalStore(subscribeToNothing, readOrigin, readOriginOnServer)
  const code = origin ? bookmarklet(origin) : ""
  const anchor = useRef<HTMLAnchorElement>(null)
  const [copied, setCopied] = useState<"code" | "origin" | null>(null)

  /*
    Set through the DOM: React refuses `javascript:` in an href — rightly,
    everywhere except here, where the artefact is one and the person drags it
    to their own bookmarks bar.
  */
  useEffect(() => {
    if (anchor.current && code) anchor.current.setAttribute("href", code)
  }, [code])

  async function copy(what: "code" | "origin") {
    try {
      await navigator.clipboard.writeText(what === "code" ? code : origin)
      setCopied(what)
      setTimeout(() => setCopied(null), 1500)
    } catch {
      // Clipboard refused (plain http): the field below can be selected by hand.
    }
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-2xl space-y-5 p-6">
        <Link href="/settings" className="inline-flex items-center gap-1.5 text-xs font-bold text-muninn-sub hover:text-muninn-ink">
          <ArrowLeft className="h-3.5 w-3.5" /> Réglages
        </Link>
        <PaperTitle>Capture</PaperTitle>
        <p className="text-sm text-muninn-sub">
          Enregistre une page depuis n&apos;importe quel site, même ceux que ton serveur ne peut pas lire : c&apos;est ton navigateur qui lit la
          page, puis l&apos;envoie à Muninn.
        </p>

        <section className="raised rounded-[28px] p-5">
          <PaperTitle as="h2" size={T} className="mb-2">Bouton « + Muninn »</PaperTitle>
          <p className="mb-4 text-xs text-muninn-sub">
            Glisse ce bouton dans ta barre de favoris (Ctrl+Maj+B ou ⌘+Maj+B pour l&apos;afficher). Sur une page à garder, clique-le : une petite
            fenêtre s&apos;ouvre avec le titre et les images de la page.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <a
              ref={anchor}
              draggable
              onClick={(e) => e.preventDefault()}
              aria-disabled={!code}
              title="Glisse-moi dans ta barre de favoris"
              className="flex h-11 cursor-grab items-center gap-2 rounded-full bg-muninn-teal px-5 text-sm font-bold text-white shadow-md active:cursor-grabbing"
            >
              <Feather className="h-4 w-4" /> + Muninn
            </a>
            <button
              type="button"
              onClick={() => void copy("code")}
              disabled={!code}
              className="raised-sm flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-bold text-muninn-ink disabled:opacity-40"
            >
              {copied === "code" ? <Check className="h-3.5 w-3.5 text-muninn-teal" /> : <Copy className="h-3.5 w-3.5" />}
              {copied === "code" ? "Copié" : "Copier le code"}
            </button>
          </div>
          <p className="mb-1.5 mt-4 text-xs font-semibold uppercase tracking-wider text-muninn-ink/40">Si le glisser ne marche pas</p>
          <p className="mb-2 text-xs text-muninn-sub">
            Crée un favori à la main, nomme-le « + Muninn » et colle ce code comme adresse :
          </p>
          <textarea
            readOnly
            value={code}
            rows={3}
            aria-label="Code du bouton + Muninn"
            onFocus={(e) => e.currentTarget.select()}
            className="inset w-full resize-none rounded-2xl px-3 py-2 font-mono text-2xs text-muninn-ink/70"
          />
          <p className="mt-2 text-xs text-muninn-sub">
            Le bouton contient l&apos;adresse de ce serveur ({origin || "…"}), aucun mot de passe : la fenêtre utilise ta session Muninn
            habituelle. Si tu changes l&apos;adresse du serveur, réinstalle-le.
          </p>
        </section>

        <section className="raised rounded-[28px] p-5">
          <div className="mb-2 flex items-center gap-2">
            <Puzzle className="h-5 w-5 text-muninn-ink/60" />
            <PaperTitle as="h2" size={T}>Extension</PaperTitle>
          </div>
          <p className="mb-3 text-xs text-muninn-sub">
            Pour Chrome, Edge, Brave et Firefox : un bouton dans la barre d&apos;outils (raccourci Alt+Maj+M), et « Enregistrer l&apos;image dans
            Muninn » au clic droit. Elle télécharge elle-même les images que ton serveur ne peut pas récupérer.
          </p>
          <p className="mb-2 text-xs text-muninn-sub">
            Elle se trouve dans le dossier <code className="font-mono text-2xs">extension/</code> du code de Muninn ; son fichier README explique
            comment la charger. Dans ses options, indique l&apos;adresse du serveur :
          </p>
          <div className="flex items-center gap-2">
            <code className="inset min-w-0 flex-1 truncate rounded-2xl px-3 py-2 font-mono text-xs text-muninn-ink">{origin || "…"}</code>
            <button
              type="button"
              onClick={() => void copy("origin")}
              disabled={!origin}
              aria-label="Copier l'adresse du serveur"
              className="raised-sm flex h-9 w-9 shrink-0 items-center justify-center rounded-full disabled:opacity-40"
            >
              {copied === "origin" ? <Check className="h-3.5 w-3.5 text-muninn-teal" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
          </div>
          <p className="mt-2 text-xs text-muninn-sub">puis connecte-toi avec ton e-mail et ton mot de passe Muninn : elle garde un jeton, jamais le mot de passe.</p>
        </section>
      </div>
    </div>
  )
}
