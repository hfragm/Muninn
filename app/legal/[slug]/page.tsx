import Link from "next/link"
import { notFound } from "next/navigation"
import { PaperTitle, SECTION_TITLE } from "@/components/PaperTitle"
import { LEGAL_PAGES, legalPage } from "@/lib/legal"

export function generateStaticParams() {
  return LEGAL_PAGES.map((p) => ({ slug: p.slug }))
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const page = legalPage((await params).slug)
  return { title: page ? `${page.title} · Muninn` : "Muninn" }
}

/**
 * Legal notice, terms of use and privacy policy. Public: they must be
 * readable before signing up, from the website and from the phone app.
 */
export default async function LegalPageView({ params }: { params: Promise<{ slug: string }> }) {
  const page = legalPage((await params).slug)
  if (!page) notFound()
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
