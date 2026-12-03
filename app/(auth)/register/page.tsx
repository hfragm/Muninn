"use client"

import { motion } from "framer-motion"
import { Loader2 } from "lucide-react"
import Image from "next/image"
import { PaperRaven } from "@/components/Logo"
import Link from "next/link"
import { signIn } from "next-auth/react"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { PaperTitle } from "@/components/PaperTitle"

const field =
  "inset h-12 w-full rounded-full px-5 text-sm text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40"
const label = "mb-1.5 ml-3 block text-xs font-bold text-muninn-sub"

/**
 * Sign-up, on a server run with MUNINN_MODE=multi. The account is created by
 * /api/register, then signed in through Auth.js like the login page does.
 * On the hosted service, the terms are accepted here, in the version the
 * server announced (lib/legal.ts); a self-hosted server asks for none.
 */
export default function RegisterPage() {
  const [email, setEmail] = useState("")
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [acceptTerms, setAcceptTerms] = useState(false)
  const [confirmAge, setConfirmAge] = useState(false)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState<boolean | null>(null)
  // On the hosted service: the terms to accept, in this version.
  const [legal, setLegal] = useState<{ consent: boolean; version: string } | null>(null)
  const router = useRouter()

  useEffect(() => {
    fetch("/api/settings/public")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        setOpen(data?.mode === "multi")
        setLegal(data?.legal ?? null)
      })
      .catch(() => setOpen(false))
  }, [])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError("")
    if (password !== confirm) return setError("Les deux mots de passe ne correspondent pas.")
    setLoading(true)
    const res = await fetch("/api/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, username, password, acceptTerms, termsVersion: legal?.version, confirmAge }),
    }).catch(() => null)
    if (!res?.ok) {
      const data = await res?.json().catch(() => null)
      setError(data?.error ?? "Inscription impossible, réessaie plus tard.")
      setLoading(false)
      return
    }
    const result = await signIn("credentials", { email, password, redirect: false })
    if (result?.ok) router.push("/")
    else router.push("/login")
  }

  return (
    <div className="relative flex min-h-full items-center justify-center overflow-hidden bg-muninn-paper py-10">
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="relative z-10 w-full max-w-sm px-4">
        <div className="mb-6 flex flex-col items-center text-center">
          <PaperRaven size={110} priority />
          <PaperTitle size={52} className="mt-2">Muninn</PaperTitle>
          <p className="mt-3 text-sm text-muninn-sub">Crée ton compte</p>
        </div>

        {open === false ? (
          <div className="raised rounded-[28px] p-6 text-center text-sm text-muninn-sub">
            Les inscriptions sont fermées sur ce serveur.
            <Link href="/login" className="mt-4 block font-bold text-muninn-teal hover:underline">
              Retour à la connexion
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="raised space-y-4 rounded-[28px] p-6">
            <div>
              <label className={label}>E-mail</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" className={field} />
            </div>
            <div>
              <label className={label}>Nom d&apos;utilisateur</label>
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase())}
                required
                minLength={3}
                maxLength={24}
                pattern="[a-z0-9_.]{3,24}"
                title="3 à 24 caractères : lettres minuscules, chiffres, point ou tiret bas"
                autoComplete="username"
                className={field}
              />
              <p className="ml-3 mt-1 text-[11px] text-muninn-sub">C&apos;est par ce nom que tes amis te trouveront.</p>
            </div>
            <div>
              <label className={label}>Mot de passe</label>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={10} autoComplete="new-password" className={field} />
              <p className="ml-3 mt-1 text-[11px] text-muninn-sub">10 caractères minimum.</p>
            </div>
            <div>
              <label className={label}>Confirmer le mot de passe</label>
              <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required autoComplete="new-password" className={field} />
            </div>
            <label className="flex items-start gap-3 px-1 text-xs text-muninn-ink">
              <input type="checkbox" checked={confirmAge} onChange={(e) => setConfirmAge(e.target.checked)} required className="mt-0.5 h-4 w-4 accent-muninn-teal" />
              <span>J&apos;ai 18 ans ou plus. Muninn peut contenir des contenus réservés aux adultes.</span>
            </label>
            {legal?.consent && (
              <label className="flex items-start gap-3 px-1 text-xs text-muninn-ink">
                <input type="checkbox" checked={acceptTerms} onChange={(e) => setAcceptTerms(e.target.checked)} required className="mt-0.5 h-4 w-4 accent-muninn-teal" />
                <span>
                  J&apos;accepte les{" "}
                  <Link href="/legal/cgu" target="_blank" className="font-bold text-muninn-teal hover:underline">
                    CGU
                  </Link>
                  , les{" "}
                  <Link href="/legal/cgv" target="_blank" className="font-bold text-muninn-teal hover:underline">
                    CGV
                  </Link>{" "}
                  et la{" "}
                  <Link href="/legal/confidentialite" target="_blank" className="font-bold text-muninn-teal hover:underline">
                    politique de confidentialité
                  </Link>
                  .
                </span>
              </label>
            )}
            {error && <p className="text-xs text-muninn-coral">{error}</p>}
            <button
              type="submit"
              disabled={loading || open === null}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-[18px] bg-muninn-teal text-sm font-bold text-white shadow-[0_10px_22px_rgba(10,125,118,0.35)] transition-transform hover:-translate-y-0.5 disabled:opacity-50"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Créer mon compte
            </button>
            <p className="text-center text-sm text-muninn-sub">
              Déjà un compte ?{" "}
              <Link href="/login" className="font-bold text-muninn-teal hover:underline">
                Se connecter
              </Link>
            </p>
          </form>
        )}
      </motion.div>
    </div>
  )
}
