import type { Metadata } from "next"
import { Archivo_Black, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google"
import Script from "next/script"
import "./globals.css"
import { Providers } from "@/components/Providers"

// The redesign's faces, as in the app: Plus Jakarta Sans for the interface,
// JetBrains Mono for metadata, Archivo Black for the paper-cut titles.
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta", weight: ["400", "500", "600", "700", "800"] })
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", weight: ["400", "500"] })
const archivoBlack = Archivo_Black({ subsets: ["latin"], variable: "--font-archivo-black", weight: "400" })

const themeScript = `
  try {
    var t = localStorage.getItem('muninn-theme');
    if (t === 'dark' || (!t && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
      document.documentElement.setAttribute('data-theme', 'dark');
    }
  } catch(e) {}
`

export const metadata: Metadata = {
  title: "Muninn",
  description: "Ta collection personnelle de plumes, construite autour de la mémoire.",
  // Icons come from the app/icon.png and app/apple-icon.png file conventions,
  // which Next serves at the right sizes. Declaring them here as well would
  // override that with a single unsized PNG.
  openGraph: {
    title: "Muninn",
    description: "Ta collection personnelle de plumes, construite autour de la mémoire.",
    images: ["/og-muninn.png"],
  },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={`${jakarta.variable} ${jetbrains.variable} ${archivoBlack.variable} h-full`} suppressHydrationWarning>
      <body className="h-full antialiased">
        {/*
          Applies the stored theme before first paint, so the page never flashes
          light before switching to dark.

          Uses next/script rather than a bare <script> in <head>: React treats a
          raw script tag inside a component as inert and warns about it, while
          beforeInteractive is injected into the initial HTML and runs ahead of
          any application code — which is exactly what this needs.
        */}
        <Script id="muninn-theme" strategy="beforeInteractive">
          {themeScript}
        </Script>
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
