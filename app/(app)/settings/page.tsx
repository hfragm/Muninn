"use client"

import { useNsfw } from "@/lib/nsfw-context"
import { StorageSettings } from "@/components/StorageSettings"
import { AccountSettings, type Account } from "@/components/AccountSettings"
import { PasswordSettings } from "@/components/PasswordSettings"
import { BlockedAccounts } from "@/components/BlockedAccounts"
import { BookmarkFileSettings } from "@/components/BookmarkFileSettings"
import { ModerationNotice } from "@/components/ModerationNotice"
import { useToast } from "@/components/Toaster"
import { motion, AnimatePresence } from "framer-motion"
import { Check, CreditCard, EyeOff, Feather, Hash, Loader2, RefreshCw, ShieldCheck } from "lucide-react"
import Link from "next/link"
import { useEffect, useState } from "react"
import { ItemIcon } from "@/components/ItemIcon"
import { PageHero } from "@/components/PaperHero"
import { PaperTitle, SECTION_TITLE as T } from "@/components/PaperTitle"
import { Segmented } from "@/components/Segmented"
import { SensitiveSites } from "@/components/SensitiveSites"
import { NsfwProtection } from "@/components/NsfwProtection"
import { StealthSettings } from "@/components/StealthSettings"
import { CreateButtonFace } from "@/components/CreateButton"
import { useFabStyle } from "@/lib/fab-style"
import { longDate, MANAGE_PATH, useBilling } from "@/lib/billing-client"

interface Tag { id: string; name: string; color: string; nsfw?: boolean }
interface CollectionItem { id: string; name: string; icon?: string | null }
interface BookmarkImage { id: string; image: string; title: string }

export default function SettingsPage() {
  const { mode, setMode, nsfwLockedBy, nsfwTags, setNsfwTags, nsfwCollections, setNsfwCollections, ready, shownName } = useNsfw()
  const toast = useToast()
  const [tags, setTags] = useState<Tag[]>([])
  const [collections, setCollections] = useState<CollectionItem[]>([])
  const [loading, setLoading] = useState(true)
  const [bgImages, setBgImages] = useState<BookmarkImage[]>([])
  const [bgLoading, setBgLoading] = useState(true)
  const [loginBg, setLoginBg] = useState<string | null>(null)
  const [wallCollectionId, setWallCollectionId] = useState<string | null>(null)
  const [account, setAccount] = useState<(Account & { profileModeration?: { decisionId: string; reason: string } | null }) | null>(null)
  const isAdmin = account?.role === "admin"

  useEffect(() => {
    fetch("/api/account")
      .then((r) => (r.ok ? r.json() : null))
      .then((a) => setAccount(a))
      .catch(() => {})
  }, [])

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return
        setLoginBg(data.loginBackground ?? null)
        setWallCollectionId(data.wallCollectionId ?? null)
      })
      .catch(() => {})
  }, [])

  // manage=1 on both: a tag or collection must stay in its own picker after you
  // flag it, otherwise there is no way to un-flag it.
  useEffect(() => {
    Promise.all([
      fetch("/api/tags?manage=1").then((r) => r.json()),
      fetch("/api/collections?manage=1").then((r) => r.json()),
    ])
      .then(([tagData, colData]) => {
        if (Array.isArray(tagData)) setTags(tagData)
        if (Array.isArray(colData)) setCollections(colData)
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  /**
   * The picker follows the NSFW filter like everything else.
   *
   * An earlier version passed nsfw=1 on the theory that you should be able to
   * choose any of your own images. That was wrong: it turned a settings page into
   * a grid of everything you'd asked to hide. An already-chosen wallpaper keeps
   * showing in the preview above — selecting it was the consent — but the list of
   * candidates does not reintroduce hidden content.
   */
  useEffect(() => {
    if (!ready) return
    // The login wallpaper is seen before signing in: never a sensitive image, as in the app.
    fetch(`/api/bookmarks?hasImage=true&limit=500&sort=createdAt&nsfw=0&lens=none`)
      .then((r) => r.json())
      .then((data: { id: string; image?: string | null; title: string }[]) => {
        if (Array.isArray(data)) {
          setBgImages(data.map((b) => ({ id: b.id, image: b.image!, title: b.title })))
        }
      })
      .catch(() => {})
      .finally(() => setBgLoading(false))
  }, [ready])

  function toggleNsfwTag(name: string) {
    if (nsfwTags.includes(name)) {
      setNsfwTags(nsfwTags.filter((t) => t !== name))
    } else {
      setNsfwTags([...nsfwTags, name])
    }
  }

  function toggleNsfwCollection(id: string) {
    if (nsfwCollections.includes(id)) {
      setNsfwCollections(nsfwCollections.filter((c) => c !== id))
    } else {
      setNsfwCollections([...nsfwCollections, id])
    }
  }

  async function saveWallCollection(id: string | null) {
    const previous = wallCollectionId
    setWallCollectionId(id)
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wallCollectionId: id }),
      })
      if (!res.ok) throw new Error(String(res.status))
      toast.success(id ? "Mur restreint à cette collection" : "Mur : toute la collection")
    } catch {
      setWallCollectionId(previous)
      toast.error("Impossible d'enregistrer le réglage du mur")
    }
  }

  async function saveLoginBg(url: string | null) {
    const previous = loginBg
    setLoginBg(url)
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ loginBackground: url }),
      })
      if (!res.ok) throw new Error(String(res.status))
      toast.success(url ? "Fond d'écran enregistré" : "Fond d'écran supprimé")
    } catch {
      setLoginBg(previous)
      toast.error("Impossible d'enregistrer le fond d'écran")
    }
  }

  return (
    <div className="h-full overflow-y-auto">
      {/* Desktop: the hero spans the page, the settings stay in their column below. */}
      <div className="hidden px-6 pt-6 md:block">
        <PageHero scene="slate" kicker="Ton Muninn" title="Réglages" titleSize={72} />
      </div>
      <div className="mx-auto max-w-2xl p-6 space-y-5 md:pt-0">
        <PaperTitle className="md:hidden">Réglages</PaperTitle>

        {account?.profileModeration && (
          <ModerationNotice
            title="Ta photo, ton nom affiché et ta bio sont masqués par la modération : les autres ne voient que ton nom d'utilisateur."
            moderation={account.profileModeration}
          />
        )}

        {account && <AccountSettings account={account} />}

        {account && <PasswordSettings email={account.email} />}

        {/* The moderation queue, for administrators (website only). */}
        {isAdmin && (
          <section className="raised rounded-[28px] p-5">
            <PaperTitle as="h2" size={T} className="mb-2">Modération</PaperTitle>
            <p className="mb-3 text-xs text-muninn-sub">Les signalements et les contestations à examiner, et le journal des décisions.</p>
            <Link href="/moderation" className="raised-sm inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-bold text-muninn-teal">
              <ShieldCheck className="h-4 w-4" /> Ouvrir la modération
            </Link>
          </section>
        )}

        <SubscriptionSummary />

        {account?.mode === "multi" && <BlockedAccounts />}

        <AppearanceAndRefresh />

        <BookmarkFileSettings />

        {/* The bookmarklet and the extension have their own page: Réglages → Capture. */}
        <section className="raised rounded-[28px] p-5">
          <PaperTitle as="h2" size={T} className="mb-2">Enregistrer depuis le navigateur</PaperTitle>
          <p className="mb-3 text-xs text-muninn-sub">
            Le bouton « + Muninn » pour ta barre de favoris, et l&apos;extension Chrome / Firefox : garder une page de n&apos;importe quel site,
            même ceux que le serveur ne peut pas lire.
          </p>
          <Link href="/settings/capture" className="raised-sm inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-bold text-muninn-teal">
            <Feather className="h-4 w-4" /> Bouton et extension
          </Link>
        </section>

        {/* Login background section */}
        {isAdmin && <section className="raised rounded-[28px] p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <PaperTitle as="h2" size={T}>Fond écran de connexion</PaperTitle>
            {loginBg && (
              <button
                onClick={() => saveLoginBg(null)}
                className="raised-sm h-9 shrink-0 rounded-full px-4 text-xs font-bold text-muninn-coral"
              >
                Supprimer
              </button>
            )}
          </div>

          {loginBg && (
            <div className="mb-4 overflow-hidden rounded-xl border border-muninn-teal/30">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={loginBg} alt="Fond d'écran de connexion" className="h-32 w-full object-cover" />
              <p className="px-3 py-1.5 text-xs text-muninn-ink/50">Image sélectionnée</p>
            </div>
          )}

          <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-muninn-ink/40">
            Choisir parmi vos images
          </p>

          {bgLoading ? (
            <div className="grid grid-cols-4 gap-2">
              {[1,2,3,4,5,6,7,8].map((i) => (
                <div key={i} className="aspect-square animate-pulse rounded-lg bg-muninn-muted" />
              ))}
            </div>
          ) : bgImages.length === 0 ? (
            <p className="text-sm text-muninn-ink/40">Aucune image dans tes plumes.</p>
          ) : (
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
              {bgImages.map((b) => (
                <button
                  key={b.id}
                  onClick={() => saveLoginBg(b.image)}
                  title={b.title}
                  className="group relative aspect-square overflow-hidden rounded-lg"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={b.image} alt={b.title} className="h-full w-full object-cover transition-transform group-hover:scale-110" />
                  {loginBg === b.image && (
                    <div className="absolute inset-0 flex items-center justify-center bg-muninn-teal/50">
                      <Check className="h-5 w-5 text-white" />
                    </div>
                  )}
                </button>
              ))}
            </div>
          )}
          <p className="mt-3 text-xs text-muninn-ink/40">
            Cette image sera affichée en fond sur l&apos;écran de connexion.
          </p>
        </section>}

        {/* Wall */}
        <section className="raised rounded-[28px] p-5">
          <PaperTitle as="h2" size={T} className="mb-2">Mur</PaperTitle>
          <p className="mb-4 text-xs text-muninn-ink/50">
            Restreindre l&apos;affichage ambiant à une collection. Un écran dans le couloir
            qui montre les photos de famille ne devrait pas aussi passer tout le reste.
          </p>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => saveWallCollection(null)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-all ${
                wallCollectionId === null
                  ? "border-muninn-teal bg-muninn-teal/15 text-muninn-teal"
                  : "border-transparent raised-sm text-muninn-ink/60 hover:text-muninn-ink"
              }`}
            >
              Toute la collection
            </button>
            {collections.map((c) => (
              <button
                key={c.id}
                onClick={() => saveWallCollection(c.id)}
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-all ${
                  wallCollectionId === c.id
                    ? "border-muninn-teal bg-muninn-teal/15 text-muninn-teal"
                    : "border-transparent raised-sm text-muninn-ink/60 hover:text-muninn-ink"
                }`}
              >
                <span className="leading-none"><ItemIcon icon={shownName("collection", c) === c.name ? c.icon : "lucide:lock"} fallback="📁" /></span>
                {shownName("collection", c)}
              </button>
            ))}
          </div>
          <p className="mt-3 text-xs text-muninn-ink/40">
            Le mur respecte le filtre NSFW comme le reste. Tu peux aussi surcharger le
            choix pour une session avec <code className="font-mono text-2xs">/wall?collection=&lt;id&gt;</code>.
          </p>
        </section>

        {/* NSFW section */}
        <section className="raised rounded-[28px] p-5">
          <PaperTitle as="h2" size={T} className="mb-4">Contenu NSFW</PaperTitle>

          {/* The three modes of the app; « Voilé » is this device's choice, as on the phone. */}
          <Segmented
            label="Contenu NSFW"
            disabled={!ready || !!nsfwLockedBy}
            value={mode}
            onChange={setMode}
            options={[
              { key: "hidden", label: "Masqué" },
              { key: "veiled", label: "Voilé" },
              { key: "visible", label: "Visible" },
            ]}
          />
          <p className="mb-5 ml-2 mt-2 text-xs text-muninn-sub">
            {nsfwLockedBy
              ? `Imposé par la lentille « ${nsfwLockedBy.lens} ».`
              : mode === "veiled"
                ? "Images floutées, titres cachés : maintiens appuyé pour voir. Élagage et fond d'accueil restent masqués."
                : mode === "visible"
                  ? "Tout est affiché."
                  : "Les plumes marquées NSFW sont masquées partout."}
          </p>

          <NsfwProtection />

          <AnimatePresence>
            {mode === "hidden" && nsfwTags.length > 0 && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="mb-4 flex items-center gap-2 overflow-hidden rounded-lg bg-muninn-coral/10 px-3 py-2 text-xs text-muninn-coral"
              >
                <EyeOff className="h-3.5 w-3.5 shrink-0" />
                {nsfwTags.length} tag{nsfwTags.length > 1 ? "s" : ""} masqué{nsfwTags.length > 1 ? "s" : ""}
              </motion.div>
            )}
          </AnimatePresence>

          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muninn-ink/40">Tags NSFW</p>
          {loading || !ready ? (
            <div className="flex flex-wrap gap-2">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-7 w-16 animate-pulse rounded-full bg-muninn-muted" />
              ))}
            </div>
          ) : tags.length === 0 ? (
            <p className="text-sm text-muninn-ink/40">Aucun tag créé.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {tags.map((t) => {
                const isNsfwTag = nsfwTags.includes(t.name)
                return (
                  <button
                    key={t.id}
                    onClick={() => toggleNsfwTag(t.name)}
                    className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-all ${
                      isNsfwTag
                        ? "border-muninn-coral/50 bg-muninn-coral/15 text-muninn-coral"
                        : `border-muninn-${t.color}/30 bg-muninn-${t.color}/10 text-muninn-${t.color} opacity-60 hover:opacity-100`
                    }`}
                  >
                    <Hash className="h-2.5 w-2.5" />
                    {t.name}
                    {isNsfwTag && <span className="ml-0.5 text-[10px] font-bold">✕</span>}
                  </button>
                )
              })}
            </div>
          )}
          <p className="mt-3 text-xs text-muninn-ink/40">Clique sur un tag pour le marquer / démarquer comme NSFW.</p>

          {/* Whole collections. Flagging twelve tags one at a time is how a leak happens. */}
          <p className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wider text-muninn-ink/40">
            Collections NSFW
          </p>
          {collections.length === 0 ? (
            <p className="text-sm text-muninn-ink/40">Aucune collection créée.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {collections.map((c) => {
                const on = nsfwCollections.includes(c.id)
                return (
                  <button
                    key={c.id}
                    onClick={() => toggleNsfwCollection(c.id)}
                    disabled={!ready}
                    className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-all disabled:opacity-40 ${
                      on
                        ? "border-muninn-coral/50 bg-muninn-coral/15 text-muninn-coral"
                        : "border-transparent raised-sm text-muninn-ink/60 hover:text-muninn-ink"
                    }`}
                  >
                    <span className="leading-none"><ItemIcon icon={c.icon} fallback="📁" /></span>
                    {c.name}
                    {on && <span className="text-[10px] font-bold">✕</span>}
                  </button>
                )
              })}
            </div>
          )}
          <p className="mt-3 text-xs text-muninn-ink/40">
            Une collection marquée disparaît entièrement (son nom, sa vignette et tout
            son contenu) dans les listes, le graphe, les stats et le mur. Seul le fond
            d&apos;écran de connexion reste visible, puisque tu le choisis explicitement.
          </p>

          <SensitiveSites />

          <StealthSettings />
        </section>
        {/* Storage serves the whole server: administrator only. */}
        {isAdmin && <StorageSettings />}

        <PhoneOnly />
      </div>
    </div>
  )
}

/**
 * Apparence and « Infos des plumes », as in the app: the theme (this
 * browser's choice, like the phone's), and re-reading every plume's page.
 */
function AppearanceAndRefresh() {
  const toast = useToast()
  const [fabStyle, setFabStyle] = useFabStyle()
  const [theme, setTheme] = useState<"light" | "dark">("light")
  const [refetching, setRefetching] = useState(false)

  useEffect(() => {
    setTheme(document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light")
  }, [])
  function applyTheme(t: "light" | "dark") {
    setTheme(t)
    document.documentElement.setAttribute("data-theme", t)
    try {
      localStorage.setItem("muninn-theme", t)
    } catch {
      // Not stored: the theme lasts this visit.
    }
  }
  async function refetchAll() {
    // As on the phone. Only what is missing is filled in: a title still equal to
    // its link, an empty description, an image not yet stored (see the route).
    if (!confirm("Tout recharger ?\n\nLes pages sont relues pour compléter ce qui manque : images, titres et descriptions vides, icônes. Les images choisies et les textes modifiés à la main sont gardés.")) return
    setRefetching(true)
    try {
      const res = await fetch("/api/bookmarks/refetch-all", { method: "POST" })
      const d = await res.json()
      toast.success(`${d.updated ?? 0} plume(s) mise(s) à jour`)
    } catch {
      toast.error("Rechargement impossible")
    } finally {
      setRefetching(false)
    }
  }

  return (
    <>
      <section className="raised rounded-[28px] p-5">
        <PaperTitle as="h2" size={T} className="mb-3">Apparence</PaperTitle>
        <Segmented
          label="Thème"
          value={theme}
          onChange={applyTheme}
          options={[
            { key: "light", label: "Clair" },
            { key: "dark", label: "Sombre (palette Nuit)" },
          ]}
        />
        <p className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wider text-muninn-ink/40">Bouton +</p>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <Segmented
            label="Style du bouton +"
            value={fabStyle}
            onChange={setFabStyle}
            className="flex-1"
            options={[
              { key: "neu", label: "Relief" },
              { key: "paper", label: "Papier" },
              { key: "discs", label: "Disques" },
            ]}
          />
          <span className="flex justify-center">
            <CreateButtonFace size={56} />
          </span>
        </div>
      </section>
      <section className="raised rounded-[28px] p-5">
        <PaperTitle as="h2" size={T} className="mb-2">Infos des plumes</PaperTitle>
        <p className="mb-3 text-xs text-muninn-sub">
          Relit la page de chaque plume avec une adresse pour mettre à jour titre, description, image et icône du site. Peut prendre plusieurs minutes.
        </p>
        <button onClick={refetchAll} disabled={refetching} className="raised-sm flex h-10 items-center gap-2 rounded-full px-4 text-sm font-bold text-muninn-ink disabled:opacity-50">
          {refetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          {refetching ? "Rechargement…" : "Tout recharger"}
        </button>
      </section>
    </>
  )
}

/**
 * The plan in one line, and the way to Réglages → Abonnement. Nothing on a
 * server without billing (self-hosted): there is nothing to pay there.
 */
function SubscriptionSummary() {
  const { billing: b } = useBilling()
  if (!b?.enabled) return null
  const sub = b.subscription
  const line = b.admin
    ? "Administrateur : jamais limité."
    : b.beta
      ? "Bêta : tout est gratuit et sans limite."
      : sub?.active
        ? `Muninn Cloud${sub.interval ? (sub.interval === "year" ? ", annuel" : ", mensuel") : ""}${sub.cancelAt ? ` jusqu'au ${longDate(sub.cancelAt)}` : ""} : plumes illimitées.`
        : b.exempt === "grace" && b.graceUntil
          ? `Période offerte jusqu'au ${longDate(b.graceUntil)} : sans limite.`
          : `Formule gratuite : ${b.count} / ${b.limit} plumes.`
  return (
    <section className="raised rounded-[28px] p-5">
      <PaperTitle as="h2" size={T} className="mb-2">Abonnement</PaperTitle>
      <p className="mb-3 text-xs text-muninn-sub">{line}</p>
      <Link href={MANAGE_PATH} className="raised-sm inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-bold text-muninn-teal">
        <CreditCard className="h-4 w-4" /> {sub?.active || b.hasCustomer ? "Gérer mon abonnement" : "Voir les formules"}
      </Link>
    </section>
  )
}

/** What only the phone can do, said once so nobody hunts for it here. */
function PhoneOnly() {
  return (
    <section className="raised rounded-[28px] p-5">
      <PaperTitle as="h2" size={T} className="mb-2">Sur le téléphone</PaperTitle>
      <p className="text-xs leading-relaxed text-muninn-sub">
        Se règlent dans l&apos;app, onglet Plus : verrouillage biométrique, mode panique, voiler en quittant, lieu des photos, rappel Élagage, widgets
        d&apos;écran d&apos;accueil et style du bouton +.
      </p>
    </section>
  )
}
