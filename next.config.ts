import type { NextConfig } from "next";

/**
 * Response headers. No script-src: Next and the theme script inline their
 * code, so a static policy could only say 'unsafe-inline'. What is here cannot
 * break a script: no <base> or <object> injection, no framing by another
 * site, forms post only to us, no MIME sniffing, no referrer leak of plume URLs.
 * HSTS belongs to the reverse proxy that terminates TLS.
 */
const BASE_SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: "base-uri 'self'; object-src 'none'; frame-ancestors 'self'; form-action 'self'" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
]

/**
 * /uploads holds bytes other sites served us: load nothing, run nothing, and
 * sit in an opaque origin if ever opened as a page. app/uploads/[...path]
 * sets the same on its own responses; this covers files the static handler
 * answers (those on disk at boot). The grid's thumbnails (/api/thumb) are the
 * same bytes made smaller, under the same rule: listed here because the
 * site-wide policy above would otherwise replace the route's own.
 */
const UPLOAD_SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: "default-src 'none'; style-src 'unsafe-inline'; sandbox" },
  { key: "X-Content-Type-Options", value: "nosniff" },
]

const nextConfig: NextConfig = {
  async headers() {
    return [
      { source: "/:path*", headers: BASE_SECURITY_HEADERS },
      { source: "/uploads/:path*", headers: UPLOAD_SECURITY_HEADERS },
      { source: "/api/thumb", headers: UPLOAD_SECURITY_HEADERS },
    ]
  },
  output: "standalone",
  // The icon route reads OpenMoji's SVG files by name at run time, which the
  // standalone build cannot trace on its own.
  outputFileTracingIncludes: {
    "/api/icons/[set]/[name]": ["./node_modules/openmoji/color/svg/**"],
  },
  // Left off on purpose: the grid's thumbnails come from /api/thumb
  // (lib/thumbs.ts), which reads the bucket set at run time and through the
  // S3 API. /_next/image could only reach hosts fixed at build time, and not
  // a bucket on a private address.
  images: {
    unoptimized: true,
  },
  // Dev server only: let a phone or another machine on the local network
  // load the dev scripts (otherwise the page renders but never hydrates, and
  // sign-in does nothing). Ignored by production builds.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "*.local"],
};

export default nextConfig;
