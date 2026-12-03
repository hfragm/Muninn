"use client"

import { AlertTriangle, Check, Download, FileUp, Loader2, Square, Upload, X } from "lucide-react"
import Link from "next/link"
import { useCallback, useEffect, useRef, useState } from "react"
import { PaperTitle, SECTION_TITLE as T } from "@/components/PaperTitle"
import { Segmented } from "@/components/Segmented"
import { useToast } from "@/components/Toaster"
import { useNsfw } from "@/lib/nsfw-context"

/**
 * Réglages → Importer / exporter: the plumes as a bookmark file (the HTML
 * every browser reads), and a browser's or a service's file into Muninn,
 * with a preview first (app/api/account/import, lib/bookmark-import.ts).
 * The phone app has the same, in Plus → Importer / exporter.
 */

interface ExportSummary {
  withLink: number
  sensitiveWithLink: number | null
  withoutLink: number
  defaultIncludeSensitive: boolean
  adult: boolean
}

type Mode = "folders" | "single" | "none"

interface Preview {
  found: number
  importable: number
  willImport: number
  overLimit: number
  remaining: number | null
  limit: number
  duplicatesInAccount: number
  duplicateSamples: { url: string; title: string }[]
  duplicatesInFile: number
  refused: number
  refusedSamples: { url: string; title: string; reason: string }[]
  collections: { name: string; count: number; exists: boolean; nsfw: boolean }[]
  tags: { total: number; new: number }
  sensitive: number
  /** Links on known adult sites (lib/nsfw-sites.ts): « Marquer comme sensible ? ». */
  adultSites?: { domain: string; count: number }[]
  singleCollection: string
}

interface Report extends Preview {
  importId: string | null
  created: number
  collectionsCreated: number
  tagsCreated: number
  markedSensitive: number
}

interface Progress {
  id: string
  fileName: string | null
  createdAt: string
  report: { created: number; duplicatesInAccount: number; refused: number; overLimit: number }
  pending: number
  done: number
  failed: number
  total: number
  finished: boolean
  stopped: boolean
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("fr-FR")} ${n > 1 ? many : one}`

export function BookmarkFileSettings() {
  // Bumped by an import, so the export's counts are read again.
  const [imported, setImported] = useState(0)
  return (
    <section className="raised rounded-[28px] p-5" id="import-export">
      <PaperTitle as="h2" size={T} className="mb-2">Importer / exporter</PaperTitle>
      <p className="mb-4 text-xs text-muninn-sub">
        Le fichier de favoris que lisent et produisent Chrome, Firefox, Safari, Edge, Pinboard ou Raindrop (format « Netscape », .html).
      </p>
      <ExportPart key={imported} />
      <div className="my-5 h-px bg-muninn-ink/10" />
      <ImportPart onImported={() => setImported((n) => n + 1)} />
    </section>
  )
}

function ExportPart() {
  const [summary, setSummary] = useState<ExportSummary | null>(null)
  const [sensitive, setSensitive] = useState(false)
  const { ensureUnlocked } = useNsfw()

  useEffect(() => {
    fetch("/api/account/export/bookmarks?summary=1")
      .then((r) => (r.ok ? r.json() : null))
      .then((s: ExportSummary | null) => {
        if (!s) return
        setSummary(s)
        setSensitive(s.defaultIncludeSensitive)
      })
      .catch(() => {})
  }, [])

  const sensitiveCount = summary?.sensitiveWithLink ?? 0
  const count = summary ? summary.withLink - (sensitive ? 0 : sensitiveCount) : 0
  return (
    <div>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muninn-ink/40">Exporter</p>
      {summary ? (
        <p className="mb-3 text-sm text-muninn-ink/80" data-testid="export-count">
          {plural(count, "plume")} dans le fichier
          {sensitiveCount > 0 && !sensitive ? ", sans le contenu sensible" : ""}.
          {summary.withoutLink > 0 && (
            <span className="text-muninn-sub">
              {" "}
              {plural(summary.withoutLink, "plume")} sans lien (notes, photos, vidéos envoyées) n&apos;y {summary.withoutLink > 1 ? "sont" : "est"} pas : un
              navigateur n&apos;en ferait rien. « Télécharger mes données », plus haut, contient tout.
            </span>
          )}
        </p>
      ) : (
        <p className="mb-3 text-sm text-muninn-sub">…</p>
      )}
      {summary?.adult && sensitiveCount > 0 && (
        <label className="mb-3 flex cursor-pointer items-start gap-2 text-sm text-muninn-ink">
          <input type="checkbox" checked={sensitive} onChange={(e) => setSensitive(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[var(--color-muninn-teal)]" />
          <span>
            Inclure le contenu sensible ({plural(sensitiveCount, "plume")})
            <span className="block text-xs text-muninn-sub">Le fichier est du texte lisible : titres et adresses y sont en clair.</span>
          </span>
        </label>
      )}
      <a
        href={`/api/account/export/bookmarks?sensitive=${sensitive ? 1 : 0}`}
        download
        onClick={async (e) => {
          // With a code (lib/nsfw-lock.ts), the sensitive plumes go out only
          // inside a window: the code first, then the download.
          if (!sensitive) return
          e.preventDefault()
          const href = e.currentTarget.href
          if (await ensureUnlocked("Exporter le contenu sensible")) window.location.assign(href)
        }}
        className="raised-sm inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-bold text-muninn-teal"
      >
        <Download className="h-4 w-4" /> Exporter mes favoris (.html)
      </a>
    </div>
  )
}

function ImportPart({ onImported }: { onImported: () => void }) {
  const toast = useToast()
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [mode, setMode] = useState<Mode>("folders")
  const [preview, setPreview] = useState<Preview | null>(null)
  const [busy, setBusy] = useState<"preview" | "import" | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [report, setReport] = useState<Report | null>(null)
  const [imports, setImports] = useState<Progress[]>([])
  const [showRefused, setShowRefused] = useState(false)
  /** The suggestion for the links on adult sites, accepted unless unticked. */
  const [markAdult, setMarkAdult] = useState(true)

  const send = useCallback(async (path: string, f: File, m: Mode, adult = false) => {
    const body = new FormData()
    body.append("file", f)
    body.append("mode", m)
    if (adult) body.append("markAdult", "1")
    const res = await fetch(path, { method: "POST", body })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error ?? `Erreur ${res.status}`)
    return data
  }, [])

  const loadProgress = useCallback(
    () =>
      fetch("/api/account/import")
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data) setImports(Array.isArray(data.imports) ? data.imports : [])
        })
        .catch(() => {}),
    []
  )

  useEffect(() => {
    fetch("/api/account/import")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setImports(Array.isArray(data.imports) ? data.imports : [])
      })
      .catch(() => {})
  }, [])

  // While pages are being read, the progress moves: look again every few seconds.
  const running = imports.some((i) => !i.finished)
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => void loadProgress(), 4000)
    return () => clearInterval(t)
  }, [running, loadProgress])

  async function choose(f: File | null, m = mode) {
    setFile(f)
    setPreview(null)
    setReport(null)
    setError(null)
    setShowRefused(false)
    if (!f) return
    setBusy("preview")
    try {
      setPreview(await send("/api/account/import/preview", f, m))
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lecture impossible")
    } finally {
      setBusy(null)
    }
  }

  async function changeMode(m: Mode) {
    setMode(m)
    if (file) await choose(file, m)
  }

  async function run() {
    if (!file || !preview) return
    setBusy("import")
    setError(null)
    try {
      const r: Report = await send("/api/account/import", file, mode, markAdult && !!preview.adultSites?.length)
      setReport(r)
      setPreview(null)
      setFile(null)
      if (input.current) input.current.value = ""
      toast.success(`${plural(r.created, "plume importée", "plumes importées")}`)
      onImported()
      void loadProgress()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import impossible")
    } finally {
      setBusy(null)
    }
  }

  async function stop(id: string) {
    const res = await fetch(`/api/account/import?id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => null)
    if (res?.ok) toast.success("Lecture des pages arrêtée")
    void loadProgress()
  }

  function reset() {
    setFile(null)
    setPreview(null)
    setError(null)
    if (input.current) input.current.value = ""
  }

  return (
    <div>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muninn-ink/40">Importer</p>
      <p className="mb-3 text-xs text-muninn-sub">
        Exporte tes favoris depuis ton navigateur (dans Chrome : Favoris → Gestionnaire de favoris → ⋮ → Exporter), puis choisis le fichier. Rien
        n&apos;est ajouté avant que tu confirmes. 10 Mo et 20 000 liens au plus.
      </p>
      <Segmented
        label="Dossiers du fichier"
        value={mode}
        onChange={(m) => void changeMode(m)}
        size="sm"
        disabled={busy !== null}
        options={[
          { key: "folders", label: "Par dossier" },
          { key: "single", label: "Une collection" },
          { key: "none", label: "Aucune" },
        ]}
      />
      <p className="mb-3 mt-1.5 text-xs text-muninn-sub">
        {mode === "folders"
          ? "Chaque dossier devient une collection (créée si elle n'existe pas). Un sous-dossier s'appelle « Dossier / Sous-dossier »."
          : mode === "single"
            ? `Tout va dans une collection « ${preview?.singleCollection ?? "Import du JJ/MM"} ».`
            : "Les plumes ne sont rangées dans aucune collection ; les tags sont gardés."}
      </p>

      <input
        ref={input}
        type="file"
        accept=".html,.htm,text/html"
        className="hidden"
        onChange={(e) => void choose(e.target.files?.[0] ?? null)}
        aria-label="Fichier de favoris"
      />
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => input.current?.click()}
          disabled={busy !== null}
          className="raised-sm inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-bold text-muninn-teal disabled:opacity-50"
        >
          {busy === "preview" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
          {file ? "Choisir un autre fichier" : "Choisir un fichier .html"}
        </button>
        {file && <span className="truncate text-xs text-muninn-sub">{file.name}</span>}
      </div>

      {error && (
        <p className="mt-3 flex items-start gap-2 rounded-2xl bg-muninn-coral/10 px-3 py-2 text-sm text-muninn-coral" role="alert">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
        </p>
      )}

      {preview && (
        <div className="inset mt-4 rounded-3xl p-4" data-testid="import-preview">
          <p className="text-sm font-bold text-muninn-ink">
            {plural(preview.found, "lien trouvé", "liens trouvés")} dans le fichier
          </p>
          <ul className="mt-2 space-y-1 text-sm text-muninn-ink/80">
            <li>
              <Check className="mr-1.5 inline h-3.5 w-3.5 text-muninn-green" />
              {plural(preview.importable, "nouvelle plume", "nouvelles plumes")}
            </li>
            {preview.duplicatesInAccount > 0 && (
              <li title={preview.duplicateSamples.map((d) => d.url).join("\n")}>
                · {plural(preview.duplicatesInAccount, "lien déjà", "liens déjà")} dans ton Muninn : ignoré{preview.duplicatesInAccount > 1 ? "s" : ""}
              </li>
            )}
            {preview.duplicatesInFile > 0 && (
              <li>· {plural(preview.duplicatesInFile, "doublon")} dans le fichier : une seule plume, rangée à chaque endroit</li>
            )}
            {preview.refused > 0 && (
              <li>
                · {plural(preview.refused, "lien refusé", "liens refusés")} (adresses internes, invalides ou non web){" "}
                <button onClick={() => setShowRefused((v) => !v)} className="text-xs font-bold text-muninn-teal underline-offset-2 hover:underline">
                  {showRefused ? "masquer" : "voir"}
                </button>
              </li>
            )}
            {preview.tags.total > 0 && (
              <li>
                · {plural(preview.tags.total, "tag")}
                {preview.tags.new > 0 ? `, dont ${plural(preview.tags.new, "nouveau", "nouveaux")}` : ""}
              </li>
            )}
            {preview.sensitive > 0 && <li>· {plural(preview.sensitive, "plume marquée", "plumes marquées")} sensible : masquée{preview.sensitive > 1 ? "s" : ""} comme les autres</li>}
          </ul>
          {preview.adultSites?.length ? (
            <label className="mt-3 flex items-start gap-2 rounded-2xl bg-muninn-coral/10 px-3 py-2 text-sm text-muninn-ink">
              <input type="checkbox" checked={markAdult} onChange={(e) => setMarkAdult(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[var(--color-muninn-coral)]" />
              <span>
                {plural(preview.adultSites.reduce((n, s) => n + s.count, 0), "lien")} sur des sites pour adultes (
                {preview.adultSites.slice(0, 3).map((s) => s.domain).join(", ")}
                {preview.adultSites.length > 3 ? "…" : ""}). Les marquer comme sensibles ?
              </span>
            </label>
          ) : null}
          {showRefused && (
            <ul className="mt-2 max-h-48 overflow-y-auto rounded-2xl bg-muninn-ink/5 p-2 text-xs text-muninn-sub">
              {preview.refusedSamples.map((r, i) => (
                <li key={i} className="py-0.5">
                  <span className="font-semibold text-muninn-ink/80">{r.title || r.url || "(sans adresse)"}</span> — {r.reason}
                </li>
              ))}
              {preview.refused > preview.refusedSamples.length && <li className="py-0.5">… et {preview.refused - preview.refusedSamples.length} autres.</li>}
            </ul>
          )}
          {preview.collections.length > 0 && (
            <div className="mt-3">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muninn-ink/40">Collections</p>
              <div className="flex flex-wrap gap-1.5">
                {preview.collections.slice(0, 40).map((c) => (
                  <span key={c.name} className="raised-sm rounded-full px-2.5 py-1 text-xs text-muninn-ink/80">
                    {c.name} <span className="text-muninn-sub">· {c.count}{c.exists ? "" : " · nouvelle"}</span>
                  </span>
                ))}
                {preview.collections.length > 40 && <span className="px-1 py-1 text-xs text-muninn-sub">+ {preview.collections.length - 40}</span>}
              </div>
            </div>
          )}
          {preview.overLimit > 0 && (
            <p className="mt-3 rounded-2xl bg-muninn-orange/10 px-3 py-2 text-sm text-muninn-ink" role="status">
              {preview.willImport > 0
                ? `La formule gratuite permet encore ${plural(preview.willImport, "plume")} (${preview.limit} au total) : seules les ${preview.willImport.toLocaleString("fr-FR")} premières du fichier seront importées, les ${preview.overLimit.toLocaleString("fr-FR")} suivantes non.`
                : `Tu as atteint les ${preview.limit} plumes de la formule gratuite : rien ne peut être importé.`}{" "}
              <Link href="/settings/subscription" className="font-bold text-muninn-teal">
                Gérer mon abonnement
              </Link>
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              onClick={() => void run()}
              disabled={busy !== null || preview.willImport === 0}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-muninn-teal px-4 text-sm font-bold text-white disabled:opacity-50"
            >
              {busy === "import" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              {busy === "import" ? "Import…" : preview.willImport === 0 ? "Rien de nouveau à importer" : `Importer ${plural(preview.willImport, "plume")}`}
            </button>
            <button onClick={reset} disabled={busy !== null} className="raised-sm inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-bold text-muninn-ink disabled:opacity-50">
              <X className="h-4 w-4" /> Annuler
            </button>
          </div>
        </div>
      )}

      {report && (
        <div className="inset mt-4 rounded-3xl p-4 text-sm text-muninn-ink/80" data-testid="import-report" role="status">
          <p className="font-bold text-muninn-ink">
            {report.created > 0 ? `${plural(report.created, "plume importée", "plumes importées")}.` : "Aucune plume ajoutée."}
          </p>
          <p className="mt-1">
            {[
              report.collectionsCreated ? plural(report.collectionsCreated, "collection créée", "collections créées") : null,
              report.tagsCreated ? plural(report.tagsCreated, "tag créé", "tags créés") : null,
              report.duplicatesInAccount ? `${plural(report.duplicatesInAccount, "doublon")} ignoré${report.duplicatesInAccount > 1 ? "s" : ""}` : null,
              report.refused ? `${plural(report.refused, "lien refusé", "liens refusés")}` : null,
              report.overLimit ? `${report.overLimit.toLocaleString("fr-FR")} au-delà de la formule gratuite` : null,
              report.markedSensitive ? `${plural(report.markedSensitive, "plume marquée", "plumes marquées")} sensible${report.markedSensitive > 1 ? "s" : ""}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {report.created > 0 && (
            <p className="mt-1 text-xs text-muninn-sub">
              Les images, descriptions et icônes arrivent peu à peu : Muninn lit les pages en arrière-plan, quelques-unes à la fois. Tu peux
              continuer à utiliser Muninn ou fermer cette page.
            </p>
          )}
        </div>
      )}

      {imports.length > 0 && (
        <div className="mt-5">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muninn-ink/40">Derniers imports</p>
          <ul className="space-y-2" data-testid="import-history">
            {imports.map((i) => {
              const read = i.done + i.failed
              const pct = i.total ? Math.round((read / i.total) * 100) : 100
              return (
                <li key={i.id} className="rounded-2xl bg-muninn-ink/5 px-3 py-2 text-xs text-muninn-sub">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold text-muninn-ink/80">
                      {i.fileName ?? "Fichier"} · {new Date(i.createdAt).toLocaleDateString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                    </span>
                    {!i.finished && (
                      <button onClick={() => void stop(i.id)} className="inline-flex shrink-0 items-center gap-1 font-bold text-muninn-coral" title="Les plumes restent ; leurs pages ne sont plus lues">
                        <Square className="h-3 w-3" /> Arrêter
                      </button>
                    )}
                  </div>
                  <p className="mt-0.5">
                    {plural(i.report.created, "plume")}
                    {i.finished
                      ? i.stopped
                        ? ` · lecture arrêtée (${read.toLocaleString("fr-FR")} page${read > 1 ? "s" : ""} lue${read > 1 ? "s" : ""})`
                        : ` · pages lues${i.failed ? `, ${plural(i.failed, "illisible")}` : ""}`
                      : ` · pages lues : ${read.toLocaleString("fr-FR")} / ${i.total.toLocaleString("fr-FR")}`}
                  </p>
                  {!i.finished && (
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muninn-ink/10" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                      <div className="h-full rounded-full bg-muninn-teal transition-all" style={{ width: `${pct}%` }} />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
