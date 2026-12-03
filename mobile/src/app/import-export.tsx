import { File, Paths, UploadType } from "expo-file-system"
import * as Sharing from "expo-sharing"
import { Download, FileUp, Square, Upload, X } from "lucide-react-native"
import { useCallback, useEffect, useState } from "react"
import { ActivityIndicator, Platform, Pressable, View } from "react-native"
import { LimitNotice } from "@/components/LimitNotice"
import { SubScreen } from "@/components/SubScreen"
import { Text } from "@/components/Text"
import { Button, Label, List, Muted, Row, Segmented, Toggle } from "@/components/ui"
import { whileAway } from "@/lib/away"
import { usePrefs } from "@/lib/prefs"
import { ApiError, api, rawEndpoint } from "@/lib/session"
import { limitOf } from "@/lib/plan"
import { alpha, inset } from "@/lib/theme"

/**
 * Plus → Importer / exporter: the plumes as a bookmark file (the HTML every
 * browser reads), shared or saved through Android's share sheet, and a
 * browser's file imported after a preview. The same routes and the same
 * steps as Réglages on the website (app/api/account/import).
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
  limit: number
  duplicatesInAccount: number
  duplicatesInFile: number
  refused: number
  refusedSamples: { url: string; title: string; reason: string }[]
  collections: { name: string; count: number; exists: boolean }[]
  tags: { total: number; new: number }
  sensitive: number
  /** Links on known adult sites (the server's lib/nsfw-sites.ts): « Marquer comme sensible ? ». */
  adultSites?: { domain: string; count: number }[]
  singleCollection: string
}

interface Report extends Preview {
  created: number
  collectionsCreated: number
  tagsCreated: number
  markedSensitive: number
}

interface Progress {
  id: string
  fileName: string | null
  createdAt: string
  report: { created: number }
  pending: number
  done: number
  failed: number
  total: number
  finished: boolean
  stopped: boolean
}

/** A chosen file: a copy in the app's cache on the phone, the bytes in the browser preview. */
type Picked = { name: string; native: File; web?: undefined } | { name: string; web: Blob; native?: undefined }

const n = (v: number) => v.toLocaleString("fr-FR")
const plural = (v: number, one: string, many = `${one}s`) => `${n(v)} ${v > 1 ? many : one}`

/** Pick a .html file with the system's document picker (a file input in the browser preview). */
async function pickFile(): Promise<Picked | null> {
  if (Platform.OS === "web") {
    return new Promise((resolve) => {
      const input = document.createElement("input")
      input.type = "file"
      input.accept = ".html,.htm,text/html"
      input.onchange = () => {
        const f = input.files?.[0]
        resolve(f ? { name: f.name, web: f } : null)
      }
      input.click()
    })
  }
  const r = await whileAway(() => File.pickFileAsync({ mimeTypes: ["text/html", "application/octet-stream", "text/*"] }))
  if (r.canceled || !r.result) return null
  // A copy in the cache: the picker's content:// address may not outlive
  // this screen, and the upload wants a file of the app's own.
  const name = (r.result.name || "favoris.html").replace(/[^\w.\- ]+/g, "_")
  const copy = new File(Paths.cache, `import-${Date.now()}-${name}`)
  copy.create()
  copy.write(await r.result.bytes())
  return { name, native: copy }
}

/** POST the file as multipart `file` + `mode`, as the website does. Throws ApiError like api(). */
async function sendFile<T>(path: string, picked: Picked, mode: Mode, markAdult = false): Promise<T> {
  if (picked.web) {
    const form = new FormData()
    form.append("file", picked.web, picked.name)
    form.append("mode", mode)
    if (markAdult) form.append("markAdult", "1")
    return api<T>(path, { method: "POST", body: form })
  }
  const { url, headers } = rawEndpoint(path)
  const res = await picked.native.upload(url, {
    httpMethod: "POST",
    uploadType: UploadType.MULTIPART,
    fieldName: "file",
    mimeType: "text/html",
    parameters: markAdult ? { mode, markAdult: "1" } : { mode },
    headers: { ...headers, Accept: "application/json" },
  })
  let data: unknown = null
  try {
    data = JSON.parse(res.body)
  } catch {
    throw new ApiError(res.status, "Réponse inattendue du serveur", true)
  }
  if (res.status < 200 || res.status >= 300) {
    throw new ApiError(res.status, (data as { error?: string } | null)?.error ?? `Erreur ${res.status}`, false, "", data)
  }
  return data as T
}

export default function ImportExportScreen() {
  const { palette, ensureUnlocked } = usePrefs()
  const [summary, setSummary] = useState<ExportSummary | null>(null)
  const [sensitive, setSensitive] = useState(false)
  /** The suggestion for links on adult sites, accepted unless turned off. */
  const [markAdult, setMarkAdult] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [exportNote, setExportNote] = useState<string | null>(null)

  const [picked, setPicked] = useState<Picked | null>(null)
  const [mode, setMode] = useState<Mode>("folders")
  const [preview, setPreview] = useState<Preview | null>(null)
  const [busy, setBusy] = useState<"preview" | "import" | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [limit, setLimit] = useState<string | null>(null)
  const [report, setReport] = useState<Report | null>(null)
  const [imports, setImports] = useState<Progress[]>([])
  const [showRefused, setShowRefused] = useState(false)

  const loadSummary = useCallback(() => {
    api<ExportSummary>("/api/account/export/bookmarks?summary=1")
      .then((s) => {
        setSummary(s)
        setSensitive(s.defaultIncludeSensitive)
      })
      .catch(() => {})
  }, [])
  const loadProgress = useCallback(() => {
    api<{ imports: Progress[] }>("/api/account/import")
      .then((d) => setImports(Array.isArray(d.imports) ? d.imports : []))
      .catch(() => {})
  }, [])
  useEffect(() => {
    loadSummary()
    loadProgress()
  }, [loadSummary, loadProgress])

  // While pages are being read, the progress moves: look again every few seconds.
  const running = imports.some((i) => !i.finished)
  useEffect(() => {
    if (!running) return
    const t = setInterval(loadProgress, 4000)
    return () => clearInterval(t)
  }, [running, loadProgress])

  const exportFile = async () => {
    setExporting(true)
    setExportNote(null)
    try {
      // With a code, the sensitive plumes go out only inside a window (the server's lib/nsfw-lock.ts).
      if (sensitive && !(await ensureUnlocked("Exporter le contenu sensible"))) throw new Error("Code requis pour exporter le contenu sensible.")
      const { url, headers } = rawEndpoint(`/api/account/export/bookmarks?sensitive=${sensitive ? 1 : 0}`)
      const res = await fetch(url, { headers })
      if (!res.ok) throw new Error(`Erreur ${res.status}`)
      const html = await res.text()
      const name = `muninn-plumes-${new Date().toISOString().slice(0, 10)}.html`
      if (Platform.OS === "web") {
        const a = document.createElement("a")
        a.href = URL.createObjectURL(new Blob([html], { type: "text/html" }))
        a.download = name
        a.click()
        return
      }
      const file = new File(Paths.cache, name)
      if (file.exists) file.delete()
      file.create()
      file.write(html)
      // The share sheet: « Enregistrer dans Fichiers », Drive, a mail…
      await whileAway(() => Sharing.shareAsync(file.uri, { mimeType: "text/html", dialogTitle: "Mes favoris Muninn", UTI: "public.html" }))
    } catch (e) {
      setExportNote(e instanceof Error ? e.message : "Export impossible.")
    } finally {
      setExporting(false)
    }
  }

  const runPreview = async (p: Picked, m: Mode) => {
    setBusy("preview")
    setError(null)
    setLimit(null)
    setPreview(null)
    setShowRefused(false)
    try {
      setPreview(await sendFile<Preview>("/api/account/import/preview", p, m))
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lecture impossible.")
    } finally {
      setBusy(null)
    }
  }

  const choose = async () => {
    const p = await pickFile().catch((e) => {
      setError(e instanceof Error ? e.message : "Fichier illisible.")
      return null
    })
    if (!p) return
    setPicked(p)
    setReport(null)
    await runPreview(p, mode)
  }

  const changeMode = (m: Mode) => {
    setMode(m)
    if (picked) void runPreview(picked, m)
  }

  const run = async () => {
    if (!picked) return
    setBusy("import")
    setError(null)
    try {
      const r = await sendFile<Report>("/api/account/import", picked, mode, markAdult && !!preview?.adultSites?.length)
      setReport(r)
      setPreview(null)
      setPicked(null)
      loadProgress()
      loadSummary()
    } catch (e) {
      const l = limitOf(e)
      if (l) setLimit(l)
      else setError(e instanceof Error ? e.message : "Import impossible.")
    } finally {
      setBusy(null)
    }
  }

  const stop = async (id: string) => {
    await api(`/api/account/import?id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => {})
    loadProgress()
  }

  const sensitiveCount = summary?.sensitiveWithLink ?? 0
  const count = summary ? summary.withLink - (sensitive ? 0 : sensitiveCount) : 0
  const box = [{ borderRadius: 20, padding: 14, marginTop: 12 }, inset(palette)]

  return (
    <SubScreen title="Importer / exporter" meta="FICHIER DE FAVORIS · .HTML">
      <Muted style={{ fontSize: 12.5, lineHeight: 18, marginBottom: 6 }}>
        Le fichier que lisent et produisent Chrome, Firefox, Safari, Edge, Pinboard ou Raindrop.
      </Muted>

      <Label style={{ marginTop: 12 }}>Exporter</Label>
      {summary ? (
        <Muted style={{ fontSize: 13, lineHeight: 19 }} a={0.75}>
          {`${plural(count, "plume")} dans le fichier${sensitiveCount > 0 && !sensitive ? ", sans le contenu sensible" : ""}.`}
          {summary.withoutLink > 0
            ? ` ${plural(summary.withoutLink, "plume")} sans lien (notes, photos, vidéos) n'y ${summary.withoutLink > 1 ? "sont" : "est"} pas : « Télécharger mes données », dans Compte, contient tout.`
            : ""}
        </Muted>
      ) : (
        <ActivityIndicator color={palette.teal} />
      )}
      {summary?.adult && sensitiveCount > 0 ? (
        <List style={{ marginTop: 10 }}>
          <Row
            first
            label="Inclure le contenu sensible"
            sub={`${plural(sensitiveCount, "plume")}, en clair dans le fichier`}
            right={<Toggle value={sensitive} color={palette.fuchsia} onChange={setSensitive} />}
          />
        </List>
      ) : null}
      <Button
        label={exporting ? "Préparation…" : "Exporter et partager"}
        kind="ghost"
        icon={<Download size={16} color={palette.ink} />}
        onPress={() => void exportFile()}
        disabled={exporting || !summary}
        style={{ marginTop: 10 }}
      />
      {exportNote ? <Text style={{ marginTop: 8, color: palette.coral, fontSize: 13 }}>{exportNote}</Text> : null}

      <Label style={{ marginTop: 26 }}>Importer</Label>
      <Muted style={{ fontSize: 12.5, lineHeight: 18, marginBottom: 10 }}>
        Exporte d&apos;abord tes favoris depuis ton navigateur, puis choisis le fichier. Rien n&apos;est ajouté avant que tu confirmes. 10 Mo et 20 000
        liens au plus.
      </Muted>
      <Segmented
        height={46}
        accessibilityLabel="Dossiers du fichier"
        value={mode}
        onChange={changeMode}
        disabled={busy !== null}
        options={[
          { key: "folders", label: "Par dossier" },
          { key: "single", label: "Une collection" },
          { key: "none", label: "Aucune" },
        ]}
      />
      <Muted style={{ fontSize: 12, marginTop: 6, marginLeft: 6, lineHeight: 17 }}>
        {mode === "folders"
          ? "Chaque dossier devient une collection, créée si besoin (« Dossier / Sous-dossier »)."
          : mode === "single"
            ? `Tout va dans « ${preview?.singleCollection ?? "Import du JJ/MM"} ».`
            : "Rangées dans aucune collection ; les tags sont gardés."}
      </Muted>
      <Button
        label={busy === "preview" ? "Lecture…" : picked ? "Choisir un autre fichier" : "Choisir un fichier .html"}
        kind="ghost"
        icon={<FileUp size={16} color={palette.teal} />}
        onPress={() => void choose()}
        disabled={busy !== null}
        style={{ marginTop: 12 }}
      />
      {picked ? <Muted style={{ fontSize: 12, marginTop: 6, marginLeft: 6 }}>{picked.name}</Muted> : null}
      {error ? <Text style={{ marginTop: 10, color: palette.coral, fontSize: 13, lineHeight: 18 }}>{error}</Text> : null}
      {limit ? <View style={{ marginTop: 12 }}><LimitNotice message={limit} /></View> : null}

      {preview ? (
        <View style={box}>
          <Text style={{ fontSize: 15, fontWeight: "700", color: palette.ink }}>{plural(preview.found, "lien trouvé", "liens trouvés")}</Text>
          <Text style={{ fontSize: 13.5, color: palette.green, marginTop: 6, fontWeight: "700" }}>{plural(preview.importable, "nouvelle plume", "nouvelles plumes")}</Text>
          {preview.duplicatesInAccount > 0 ? <Muted style={{ fontSize: 13, marginTop: 3 }} a={0.75}>{`${plural(preview.duplicatesInAccount, "lien déjà", "liens déjà")} dans ton Muninn : ignoré${preview.duplicatesInAccount > 1 ? "s" : ""}`}</Muted> : null}
          {preview.duplicatesInFile > 0 ? <Muted style={{ fontSize: 13, marginTop: 3 }} a={0.75}>{`${plural(preview.duplicatesInFile, "doublon")} dans le fichier : une seule plume`}</Muted> : null}
          {preview.refused > 0 ? (
            <Pressable onPress={() => setShowRefused((v) => !v)} accessibilityRole="button">
              <Muted style={{ fontSize: 13, marginTop: 3 }} a={0.75}>
                {`${plural(preview.refused, "lien refusé", "liens refusés")} (internes, invalides, non web) · `}
                <Text style={{ color: palette.teal, fontWeight: "700", fontSize: 13 }}>{showRefused ? "masquer" : "voir"}</Text>
              </Muted>
            </Pressable>
          ) : null}
          {showRefused
            ? preview.refusedSamples.map((r, i) => (
                <Muted key={i} style={{ fontSize: 11.5, marginTop: 4, marginLeft: 8, lineHeight: 16 }} a={0.6}>{`${r.title || r.url || "(sans adresse)"} — ${r.reason}`}</Muted>
              ))
            : null}
          {preview.tags.total > 0 ? <Muted style={{ fontSize: 13, marginTop: 3 }} a={0.75}>{`${plural(preview.tags.total, "tag")}${preview.tags.new ? `, dont ${plural(preview.tags.new, "nouveau", "nouveaux")}` : ""}`}</Muted> : null}
          {preview.sensitive > 0 ? <Muted style={{ fontSize: 13, marginTop: 3 }} a={0.75}>{`${plural(preview.sensitive, "plume marquée", "plumes marquées")} sensible`}</Muted> : null}
          {preview.adultSites?.length ? (
            <List style={{ marginTop: 10 }}>
              <Row
                first
                label="Marquer comme sensibles ?"
                sub={`${plural(preview.adultSites.reduce((n, s) => n + s.count, 0), "lien")} sur des sites pour adultes (${preview.adultSites.slice(0, 3).map((s) => s.domain).join(", ")}${preview.adultSites.length > 3 ? "…" : ""})`}
                right={<Toggle value={markAdult} color={palette.coral} onChange={setMarkAdult} />}
              />
            </List>
          ) : null}
          {preview.collections.length > 0 ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
              {preview.collections.slice(0, 24).map((c) => (
                <View key={c.name} style={{ borderRadius: 12, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: alpha(palette.ink, 0.06) }}>
                  <Text style={{ fontSize: 12, color: palette.ink }}>{`${c.name} · ${c.count}${c.exists ? "" : " · nouvelle"}`}</Text>
                </View>
              ))}
              {preview.collections.length > 24 ? <Muted style={{ fontSize: 12, alignSelf: "center" }}>{`+ ${preview.collections.length - 24}`}</Muted> : null}
            </View>
          ) : null}
          {preview.overLimit > 0 ? (
            <Text style={{ marginTop: 10, fontSize: 13, lineHeight: 18, color: palette.orange }}>
              {preview.willImport > 0
                ? `La formule gratuite permet encore ${plural(preview.willImport, "plume")} (${preview.limit} au total) : seules les ${n(preview.willImport)} premières du fichier seront importées.`
                : `Tu as atteint les ${preview.limit} plumes de la formule gratuite : rien ne peut être importé.`}
            </Text>
          ) : null}
          <View style={{ flexDirection: "row", gap: 10, marginTop: 14 }}>
            <Button
              label={busy === "import" ? "Import…" : preview.willImport === 0 ? "Rien à importer" : `Importer ${n(preview.willImport)}`}
              icon={busy === "import" ? <ActivityIndicator size="small" color="#fff" /> : <Upload size={16} color="#fff" />}
              onPress={() => void run()}
              disabled={busy !== null || preview.willImport === 0}
              style={{ flex: 1 }}
            />
            <Button
              label="Annuler"
              kind="ghost"
              icon={<X size={16} color={palette.ink} />}
              onPress={() => {
                setPreview(null)
                setPicked(null)
              }}
              disabled={busy !== null}
            />
          </View>
        </View>
      ) : null}

      {report ? (
        <View style={box} accessibilityLiveRegion="polite">
          <Text style={{ fontSize: 15, fontWeight: "700", color: palette.ink }}>
            {report.created > 0 ? `${plural(report.created, "plume importée", "plumes importées")}.` : "Aucune plume ajoutée."}
          </Text>
          <Muted style={{ fontSize: 13, marginTop: 4, lineHeight: 18 }} a={0.75}>
            {[
              report.collectionsCreated ? plural(report.collectionsCreated, "collection créée", "collections créées") : null,
              report.tagsCreated ? plural(report.tagsCreated, "tag créé", "tags créés") : null,
              report.duplicatesInAccount ? `${plural(report.duplicatesInAccount, "doublon")} ignoré${report.duplicatesInAccount > 1 ? "s" : ""}` : null,
              report.refused ? plural(report.refused, "lien refusé", "liens refusés") : null,
              report.overLimit ? `${n(report.overLimit)} au-delà de la formule gratuite` : null,
              report.markedSensitive ? `${plural(report.markedSensitive, "plume marquée", "plumes marquées")} sensible${report.markedSensitive > 1 ? "s" : ""}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Muted>
          {report.created > 0 ? (
            <Muted style={{ fontSize: 12, marginTop: 6, lineHeight: 17 }}>
              Images, descriptions et icônes arrivent peu à peu : le serveur lit les pages en arrière-plan, quelques-unes à la fois. Tu peux quitter cet écran.
            </Muted>
          ) : null}
        </View>
      ) : null}

      {imports.length > 0 ? (
        <>
          <Label style={{ marginTop: 22 }}>Derniers imports</Label>
          {imports.map((i) => {
            const read = i.done + i.failed
            const pct = i.total ? Math.min(100, Math.round((read / i.total) * 100)) : 100
            return (
              <View key={i.id} style={[{ borderRadius: 16, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 8 }, inset(palette)]}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <Text numberOfLines={1} style={{ flex: 1, fontSize: 13, fontWeight: "700", color: palette.ink }}>
                    {`${i.fileName ?? "Fichier"} · ${new Date(i.createdAt).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}`}
                  </Text>
                  {!i.finished ? (
                    <Pressable
                      onPress={() => void stop(i.id)}
                      accessibilityRole="button"
                      accessibilityLabel="Arrêter la lecture des pages"
                      hitSlop={8}
                      style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
                    >
                      <Square size={12} color={palette.coral} />
                      <Text style={{ fontSize: 12, fontWeight: "700", color: palette.coral }}>Arrêter</Text>
                    </Pressable>
                  ) : null}
                </View>
                <Muted style={{ fontSize: 12, marginTop: 3 }}>
                  {`${plural(i.report.created, "plume")} · ${
                    i.finished
                      ? i.stopped
                        ? `lecture arrêtée (${plural(read, "page lue", "pages lues")})`
                        : `pages lues${i.failed ? `, ${plural(i.failed, "illisible")}` : ""}`
                      : `pages lues : ${n(read)} / ${n(i.total)}`
                  }`}
                </Muted>
                {!i.finished ? (
                  <View style={{ height: 6, borderRadius: 3, backgroundColor: alpha(palette.ink, 0.1), marginTop: 8, overflow: "hidden" }}>
                    <View style={{ width: `${pct}%`, height: "100%", borderRadius: 3, backgroundColor: palette.teal }} />
                  </View>
                ) : null}
              </View>
            )
          })}
        </>
      ) : null}
    </SubScreen>
  )
}
