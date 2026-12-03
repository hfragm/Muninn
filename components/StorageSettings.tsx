"use client"

import { useToast } from "@/components/Toaster"
import { motion } from "framer-motion"
import { AlertTriangle, CheckCircle2, Loader2, Lock, XCircle } from "lucide-react"
import { PaperTitle, SECTION_TITLE } from "@/components/PaperTitle"
import { useCallback, useEffect, useState } from "react"

interface StorageState {
  configured: boolean
  source: "env" | "database" | null
  lockedByEnv: boolean
  hasSecret: boolean
  endpoint: string
  region: string
  bucket: string
  accessKeyId: string
  publicBaseUrl: string
  effectivePublicBaseUrl: string
  prefix: string
  forcePathStyle: boolean
}

const EMPTY: StorageState = {
  configured: false, source: null, lockedByEnv: false, hasSecret: false,
  endpoint: "", region: "us-east-1", bucket: "", accessKeyId: "",
  publicBaseUrl: "", effectivePublicBaseUrl: "", prefix: "", forcePathStyle: true,
}

const FIELDS = [
  { key: "endpoint", label: "Endpoint", placeholder: "http://minio.exemple.net:9000", required: true, hint: "URL de l'API. Inclure le port pour MinIO." },
  { key: "bucket", label: "Bucket", placeholder: "muninn", required: true },
  { key: "region", label: "Région", placeholder: "us-east-1", required: false, hint: "Ignorée par MinIO mais requise par le SDK." },
  { key: "accessKeyId", label: "ID de clé d'accès", placeholder: "", required: true },
  { key: "publicBaseUrl", label: "URL publique", placeholder: "https://cdn.exemple.net/muninn", required: false, hint: "URL depuis laquelle le navigateur charge les images. Doit inclure le bucket si ton proxy l'expose ainsi. Par défaut : endpoint + bucket." },
  { key: "prefix", label: "Préfixe", placeholder: "muninn", required: false, hint: "Sous-dossier dans le bucket. Optionnel." },
] as const

type FieldKey = (typeof FIELDS)[number]["key"]

export function StorageSettings() {
  const [state, setState] = useState<StorageState>(EMPTY)
  const [secret, setSecret] = useState("")
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)
  const toast = useToast()

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/settings/storage")
      if (res.ok) setState({ ...EMPTY, ...(await res.json()) })
    } catch {
      // Leave the form empty; the warning banner already tells the story.
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const set = (key: FieldKey, value: string) =>
    setState((s) => ({ ...s, [key]: value }))

  function body() {
    return {
      endpoint: state.endpoint,
      region: state.region,
      bucket: state.bucket,
      accessKeyId: state.accessKeyId,
      // Omitted when untouched, so the stored secret is preserved server-side.
      ...(secret ? { secretAccessKey: secret } : {}),
      publicBaseUrl: state.publicBaseUrl,
      prefix: state.prefix,
      forcePathStyle: state.forcePathStyle,
    }
  }

  async function test() {
    setTesting(true)
    setTestResult(null)
    try {
      const res = await fetch("/api/settings/storage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body()),
      })
      setTestResult(await res.json())
    } catch {
      setTestResult({ ok: false, message: "Requête échouée." })
    } finally {
      setTesting(false)
    }
  }

  async function save() {
    setSaving(true)
    try {
      const res = await fetch("/api/settings/storage", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body()),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? "Échec")
      setState({ ...EMPTY, ...data })
      setSecret("")
      toast.success("Stockage enregistré")
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Enregistrement échoué")
    } finally {
      setSaving(false)
    }
  }

  const disabled = state.lockedByEnv || saving

  return (
    <section className="raised rounded-[28px] p-5">
      <PaperTitle as="h2" size={SECTION_TITLE} className="mb-4">Stockage des images</PaperTitle>

      {loading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="h-5 w-5 animate-spin text-muninn-ink/30" />
        </div>
      ) : (
        <>
          {/* Status */}
          {!state.configured ? (
            <div className="mb-4 flex gap-2.5 rounded-xl border border-muninn-coral/40 bg-muninn-coral/10 px-4 py-3">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-muninn-coral" />
              <div className="text-xs text-muninn-ink/70">
                <p className="font-semibold text-muninn-coral">Aucun stockage objet configuré.</p>
                <p className="mt-1">
                  Les images récupérées sont écrites sur le disque du conteneur et
                  seront <strong>perdues au prochain redéploiement</strong>. Muninn a
                  besoin d&apos;un bucket S3 pour fonctionner correctement.
                </p>
              </div>
            </div>
          ) : (
            <div className="mb-4 flex items-center gap-2 rounded-xl border border-muninn-green/40 bg-muninn-green/10 px-4 py-2.5 text-xs">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-muninn-green" />
              <span className="text-muninn-ink/70">
                Actif, configuré via{" "}
                <strong>{state.source === "env" ? "variables d'environnement" : "cette interface"}</strong>.
              </span>
            </div>
          )}

          {state.lockedByEnv && (
            <div className="mb-4 flex items-center gap-2 rounded-lg bg-muninn-muted px-3 py-2 text-xs text-muninn-ink/60">
              <Lock className="h-3.5 w-3.5 shrink-0" />
              Le bloc S3_* est présent dans l&apos;environnement et prévaut. Retire-le pour éditer ici.
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            {FIELDS.map((f) => (
              <div key={f.key} className={f.key === "publicBaseUrl" || f.key === "endpoint" ? "sm:col-span-2" : ""}>
                <label className="mb-1 block text-xs font-medium text-muninn-ink/60">
                  {f.label}
                  {f.required && <span className="ml-0.5 text-muninn-coral">*</span>}
                </label>
                <input
                  type="text"
                  value={state[f.key]}
                  onChange={(e) => set(f.key, e.target.value)}
                  placeholder={f.placeholder}
                  disabled={disabled}
                  spellCheck={false}
                  autoComplete="off"
                  className="inset w-full rounded-2xl px-4 py-2.5 font-mono text-xs text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40 disabled:opacity-50"
                />
                {"hint" in f && f.hint && (
                  <p className="mt-1 text-[10px] leading-snug text-muninn-ink/35">{f.hint}</p>
                )}
              </div>
            ))}

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-muninn-ink/60">
                Clé d'accès secrète
                <span className="ml-0.5 text-muninn-coral">*</span>
              </label>
              <input
                type="password"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                placeholder={state.hasSecret ? "••••••••  (inchangé)" : ""}
                disabled={disabled}
                spellCheck={false}
                autoComplete="new-password"
                className="inset w-full rounded-2xl px-4 py-2.5 font-mono text-xs text-muninn-ink focus:outline-none focus:ring-2 focus:ring-muninn-teal/40 disabled:opacity-50"
              />
              <p className="mt-1 text-[10px] text-muninn-ink/35">
                Jamais renvoyé par le serveur. Laisse vide pour conserver la clé enregistrée.
              </p>
            </div>

            <label className="flex items-center gap-2 sm:col-span-2">
              <input
                type="checkbox"
                checked={state.forcePathStyle}
                onChange={(e) => setState((s) => ({ ...s, forcePathStyle: e.target.checked }))}
                disabled={disabled}
                className="h-3.5 w-3.5 accent-muninn-teal disabled:opacity-50"
              />
              <span className="text-xs text-muninn-ink/60">
                Path-style : coché pour MinIO et la plupart des gateways auto-hébergées, décoché pour AWS S3.
              </span>
            </label>
          </div>

          {state.effectivePublicBaseUrl && (
            <p className="mt-3 truncate rounded-lg bg-muninn-muted px-3 py-2 font-mono text-[10px] text-muninn-ink/50">
              {state.effectivePublicBaseUrl}/{state.prefix ? `${state.prefix}/` : ""}ab/abcd….jpg
            </p>
          )}

          {testResult && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              className={`mt-3 flex gap-2 rounded-lg px-3 py-2 text-xs ${
                testResult.ok
                  ? "bg-muninn-green/10 text-muninn-green"
                  : "bg-muninn-coral/10 text-muninn-coral"
              }`}
            >
              {testResult.ok
                ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                : <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
              <span className="break-words font-mono leading-snug">{testResult.message}</span>
            </motion.div>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              onClick={test}
              disabled={testing}
              className="raised-sm flex h-10 items-center gap-1.5 rounded-full px-4 text-sm font-bold text-muninn-ink disabled:opacity-40"
            >
              {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Tester la connexion
            </button>
            {!state.lockedByEnv && (
              <button
                onClick={save}
                disabled={saving}
                className="flex h-10 items-center gap-1.5 rounded-full bg-muninn-teal px-4 text-sm font-bold text-white transition-transform active:scale-95 disabled:opacity-50"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Enregistrer
              </button>
            )}
          </div>

          <p className="mt-3 text-[10px] leading-relaxed text-muninn-ink/35">
            Le test écrit, relit puis supprime un petit objet. Il valide les identifiants
            et les droits d&apos;écriture, mais pas que l&apos;URL publique est joignable
            depuis un navigateur (ça dépend de ton proxy et de la policy du bucket).
            Après un changement, lance <code className="font-mono">npm run migrate:images -- --apply</code> pour
            déplacer les images existantes.
          </p>
        </>
      )}
    </section>
  )
}
