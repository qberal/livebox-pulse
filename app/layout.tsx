import { GeistMono } from "geist/font/mono"
import { GeistSans } from "geist/font/sans"
import type { Metadata, Viewport } from "next"

import { AppPreferences } from "@/components/shell/app-preferences"
import { ConfirmHost } from "@/components/ui/confirm"
import { Toaster } from "@/components/ui/toaster"

import "./globals.css"

export const metadata: Metadata = {
  title: { default: "Livebox Pulse", template: "%s · Livebox Pulse" },
  description: "Une interface moderne pour piloter et surveiller ta Livebox.",
  applicationName: "Livebox Pulse",
  appleWebApp: { capable: true, title: "Livebox Pulse", statusBarStyle: "black-translucent" },
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f3f3f6" },
    { media: "(prefers-color-scheme: dark)", color: "#09090b" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className={`${GeistSans.variable} ${GeistMono.variable} antialiased`} suppressHydrationWarning>
      <body className="min-h-dvh">
        <AppPreferences>
          {children}
          <ConfirmHost />
          <Toaster />
        </AppPreferences>
      </body>
    </html>
  )
}
