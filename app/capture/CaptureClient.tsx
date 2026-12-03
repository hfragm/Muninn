"use client"

import dynamic from "next/dynamic"

/**
 * Client only: everything the window shows comes from its own URL fragment,
 * which the server never sees, so there is nothing to prerender.
 */
const CaptureWindow = dynamic(() => import("@/components/CaptureWindow"), { ssr: false })

export function CaptureClient() {
  return <CaptureWindow />
}
