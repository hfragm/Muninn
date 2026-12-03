"use client"

import { motion } from "framer-motion"
import { Loader2 } from "lucide-react"
import Image from "next/image"
import { PaperRaven } from "@/components/Logo"
import { signIn, signOut } from "next-auth/react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { PaperTitle } from "@/components/PaperTitle"
import { RestrictedNotice, type Standing } from "@/components/RestrictedNotice"

/**
 * Where to go once signed in: `?next=` when it is a path on this site (the
 * /capture window sends people here and wants them back), the home page
 * otherwise. Read at submit time, so the page needs no Suspense boundary for
 * useSearchParams. "//host" and "/\host" are other sites to a browser: refused.
 */
function nextPath(): string {
  const next = new URLSearchParams(window.location.search).get("next") ?? ""
  return next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/"
}

export default function LoginPage() {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)
  const [bgImage, setBgImage] = useState<string | null>(null)
  const [canSignUp, setCanSignUp] = useState(false)
  // The hosted service's legal pages, linked only there; null until the server has said.
  const [hosted, setHosted] = useState<boolean | null>(null)
  const [standing, setStanding] = useState<Standing | null>(null)
  const [ended, setEnded] = useState(false)
  const [support, setSupport] = useState<string | null>(null)
  const [forgot, setForgot] = useState(false)
  const router = useRouter()

  // Sent here by the app with a session it no longer accepts: clear the cookie.
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("ended")) return
    void signOut({ redirect: false })
      .catch(() => {})
      .then(() => setEnded(true))
  }, [])

  useEffect(() => {
    fetch("/api/settings/public")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.loginBackground) setBgImage(data.loginBackground)
        setCanSignUp(data?.mode === "multi")
        setSupport(typeof data?.support === "string" ? data.support : null)
        // `legal.consent` is true on the hosted service only, whose texts they are.
        setHosted(!!data?.legal?.consent)
      })
      .catch(() => setHosted(false))
  }, [])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError("")
    const result = await signIn("credentials", { email, password, redirect: false })
    if (result?.ok && !result.error) {
      router.push(nextPath())
      return
    }
    if (result?.code === "restricted") {
      // Suspended or banned: ask for the reasons with the same credentials.
      const res = await fetch("/api/account/standing", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      }).catch(() => null)
      const data = await res?.json().catch(() => null)
      if (data?.restricted) {
        setStanding(data)
        setLoading(false)
        return
      }
    }
    setError("E-mail ou mot de passe incorrect")
    setLoading(false)
  }

  return (
    <div className="relative flex min-h-full items-center justify-center overflow-hidden">
      {/* Background */}
      {bgImage ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={bgImage}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-muninn-ink/60 backdrop-blur-sm" />
        </>
      ) : (
        <div className="absolute inset-0 bg-muninn-paper" />
      )}

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative z-10 w-full max-w-sm px-4"
      >
        <div className="mb-8 flex flex-col items-center text-center">
          {/* The paper raven reads over a wallpaper's dark scrim as well as on the page. */}
          {bgImage ? (
            <Image src="/raven-paper.png" alt="Muninn" width={150} height={150} priority />
          ) : (
            <>
              {/* As in the app: the paper raven, MUNINN cut into paper, the motto in mono. */}
              <PaperRaven size={150} priority />
              <PaperTitle size={64} className="mt-3">Muninn</PaperTitle>
              <p className="mt-2 font-mono text-xs tracking-[0.3em] text-muninn-sub">TA MÉMOIRE VISUELLE</p>
            </>
          )}
          <p className={`mt-3 text-sm ${bgImage ? "text-white/70" : "text-muninn-sub"}`}>
            Connecte-toi pour retrouver ta collection
          </p>
        </div>

        {standing ? (
          <RestrictedNotice standing={standing} email={email} password={password} hosted={!!hosted} onBack={() => setStanding(null)} />
        ) : (
        <form
          onSubmit={handleSubmit}
          className="raised space-y-4 rounded-[28px] p-6"
        >
          {ended && <p className="text-xs text-muninn-sub">Ta session a pris fin. Reconnecte-toi.</p>}
          <div>
            <label className="mb-1.5 ml-3 block text-xs font-bold text-muninn-sub">E-mail</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
              className="inset h-12 w-full rounded-full px-5 text-sm text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"
            />
          </div>
          <div>
            <label className="mb-1.5 ml-3 block text-xs font-bold text-muninn-sub">Mot de passe</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
              className="inset h-12 w-full rounded-full px-5 text-sm text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"
            />
          </div>
          {error && <p className="text-xs text-muninn-coral">{error}</p>}
          <button
            type="button"
            onClick={() => setForgot((v) => !v)}
            aria-expanded={forgot}
            className="ml-3 text-xs font-bold text-muninn-teal hover:underline"
          >
            Mot de passe oublié ?
          </button>
          {forgot && (
            /* Muninn sends no e-mail: the way back is a person. */
            <p className="inset rounded-[18px] px-4 py-3 text-xs leading-relaxed text-muninn-ink/80" role="note">
              {support ? (
                <>
                  Muninn n&apos;envoie pas d&apos;e-mail. Écris au support depuis l&apos;adresse de ton compte :{" "}
                  <a href={`mailto:${support}?subject=${encodeURIComponent("Mot de passe oublié")}`} className="font-bold text-muninn-teal hover:underline">{support}</a>.
                  On te donnera un mot de passe temporaire, que tu remplaceras à la connexion.
                </>
              ) : (
                <>
                  Muninn n&apos;envoie pas d&apos;e-mail. Demande à l&apos;administrateur de ton serveur : il peut te définir un mot de passe temporaire
                  depuis la page Modération, que tu remplaceras à la connexion.
                </>
              )}
            </p>
          )}
          <button
            type="submit"
            disabled={loading}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-[18px] bg-muninn-teal text-sm font-bold text-white shadow-[0_10px_22px_rgba(10,125,118,0.35)] transition-transform hover:-translate-y-0.5 disabled:opacity-50"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Se connecter
          </button>
        </form>
        )}
        {/* Its place is kept while unknown, so the hosted page does not shift when the links arrive. */}
        {hosted !== false && (
          <p className={`mt-6 text-center text-[11px] ${hosted ? "" : "invisible"} ${bgImage ? "text-white/60" : "text-muninn-sub"}`}>
            <Link href="/legal/mentions" className="hover:underline">Mentions légales</Link> ·{" "}
            <Link href="/legal/cgu" className="hover:underline">Conditions</Link> ·{" "}
            <Link href="/legal/cgv" className="hover:underline">Vente</Link> ·{" "}
            <Link href="/legal/confidentialite" className="hover:underline">Confidentialité</Link>
          </p>
        )}
        {canSignUp && (
          <p className={`mt-5 text-center text-sm ${bgImage ? "text-white/80" : "text-muninn-sub"}`}>
            Pas encore de compte ?{" "}
            <Link href="/register" className="font-bold text-muninn-teal hover:underline">
              Créer un compte
            </Link>
          </p>
        )}
      </motion.div>
    </div>
  )
}
