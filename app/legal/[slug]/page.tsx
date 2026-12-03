import Link from "next/link"
import { notFound } from "next/navigation"
import { connection } from "next/server"
import { PaperTitle, SECTION_TITLE } from "@/components/PaperTitle"
import { hostedService, LEGAL_PAGES, legalPage } from "@/lib/legal"

/** Override via NEXT_PUBLIC_SOURCE_URL if you deploy a fork. */
const SOURCE_URL = process.env.NEXT_PUBLIC_SOURCE_URL || "https://github.com/hfragm/muninn"
const LICENSE_URL = "https://polyformproject.org/licenses/shield/1.0.0"

// No generateStaticParams: MUNINN_HOSTED is read when the server runs, not
// when the image is built, so these pages are rendered on request.
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  await connection()
  const page = legalPage((await params).slug)
  if (!page) return { title: "Muninn" }
  return { title: hostedService() ? `${page.title} · Muninn` : "Ce serveur · Muninn" }
}

/**
 * Legal notice, terms of use and privacy policy. Public: they must be
 * readable before signing up, from the website and from the phone app.
 *
 * They are the hosted service's (MUNINN_HOSTED=1). A self-hosted server gets
 * a short neutral page at the same addresses instead, rather than a 404: an
 * older app or an old bookmark still lands on something that says who to ask,
 * and where the code and its licence are.
 */
export default async function LegalPageView({ params }: { params: Promise<{ slug: string }> }) {
  await connection()
  const page = legalPage((await params).slug)
  if (!page) notFound()
  if (!hostedService()) return <SelfHosted />
  return (
    <div className="min-h-full overflow-y-auto bg-muninn-paper">
      <div className="mx-auto max-w-2xl px-5 py-10">
        <nav className="mb-8 flex flex-wrap gap-2" aria-label="Pages légales">
          {LEGAL_PAGES.map((p) => (
            <Link
              key={p.slug}
              href={`/legal/${p.slug}`}
              className={`rounded-full px-4 py-2 text-xs font-bold ${p.slug === page.slug ? "inset text-muninn-teal" : "raised-sm text-muninn-sub hover:text-muninn-ink"}`}
            >
              {p.title}
            </Link>
          ))}
        </nav>
        <PaperTitle size={40}>{page.title}</PaperTitle>
        <p className="mt-2 font-mono text-[11px] uppercase tracking-widest text-muninn-sub">Mise à jour le {page.updated}</p>
        <div className="mt-8 space-y-7">
          {page.sections.map((s) => (
            <section key={s.title}>
              <PaperTitle as="h2" size={SECTION_TITLE} className="mb-3">{s.title}</PaperTitle>
              {s.body.map((para, i) => (
                <p key={i} className="mb-2 text-sm leading-relaxed text-muninn-ink/80">
                  {para}
                </p>
              ))}
            </section>
          ))}
        </div>
        <p className="mt-10 text-sm">
          <Link href="/login" className="font-bold text-muninn-teal hover:underline">
            Retour à Muninn
          </Link>
        </p>
      </div>
    </div>
  )
}

function SelfHosted() {
  return (
    <div className="min-h-full overflow-y-auto bg-muninn-paper">
      <div className="mx-auto max-w-2xl px-5 py-10">
        <PaperTitle size={40}>Ce serveur</PaperTitle>
        <div className="mt-8 space-y-3 text-sm leading-relaxed text-muninn-ink/80">
          <p>
            Ce serveur Muninn est exploité par son administrateur. Les conditions du service Muninn hébergé ne
            s&apos;appliquent pas ici ; adresse-toi à l&apos;administrateur de ce serveur.
          </p>
          <p>
            Muninn est un logiciel dont le{" "}
            <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer" className="font-bold text-muninn-teal hover:underline">
              code source
            </a>{" "}
            est publié sous la licence{" "}
            <a href={LICENSE_URL} target="_blank" rel="noopener noreferrer" className="font-bold text-muninn-teal hover:underline">
              PolyForm Shield 1.0.0
            </a>
            . Copyright Helptech Informatique.
          </p>
        </div>
        <p className="mt-10 text-sm">
          <Link href="/login" className="font-bold text-muninn-teal hover:underline">
            Retour à Muninn
          </Link>
        </p>
      </div>
    </div>
  )
}
