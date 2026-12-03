"use client"

import { SessionProvider } from "next-auth/react"
import { ToastProvider } from "./Toaster"
import { NsfwProvider } from "@/lib/nsfw-context"

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <NsfwProvider>
        <ToastProvider>{children}</ToastProvider>
      </NsfwProvider>
    </SessionProvider>
  )
}
