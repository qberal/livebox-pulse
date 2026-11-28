"use client"

import { Drawer, DrawerBackdrop, DrawerContent, DrawerTitle, DrawerTrigger } from "@ui-sdk/react/drawer"
import { toast } from "@ui-sdk/react/toast"
import { LogOut, Menu } from "lucide-react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { type ReactNode, useEffect, useState } from "react"

import { Button, buttonClass } from "@/components/ui/button"
import { Badge, StatusDot } from "@/components/ui/card"
import { api, useOverview, useSession } from "@/lib/api"
import { cn } from "@/lib/format"
import type { SessionInfo } from "@/lib/types"

import { CommandPalette } from "./command-palette"
import { LivePill } from "./live-pill"
import { LogoMark } from "./logo"
import { isActive, NAV } from "./nav"
import { ThemeToggle } from "./theme-toggle"

function Brand({ sub }: { sub?: string | null }) {
  return (
    <Link href="/" className="flex items-center gap-3 rounded-xl px-1 py-1 outline-offset-2">
      <LogoMark className="size-9 drop-shadow-[0_4px_10px_rgb(255_100_31/0.45)]" />
      <span className="min-w-0 leading-tight">
        <span className="block text-[15px] font-semibold tracking-[-0.01em]">Livebox Pulse</span>
        <span className="block truncate text-xs text-fg-3">{sub ?? "Connexion…"}</span>
      </span>
    </Link>
  )
}

const brandSub = (session: SessionInfo | undefined) => session?.model ?? (session?.demo ? "Mode démo" : null)

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname()
  return (
    <nav aria-label="Navigation principale" className="flex flex-col gap-0.5">
      {NAV.map((item) => {
        const active = isActive(pathname, item.href)
        const Icon = item.icon
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-9.5 items-center gap-3 rounded-[0.7rem] px-3 text-[14px] font-medium transition-colors",
              active ? "bg-surface text-fg shadow-card ring-1 ring-line" : "text-fg-2 hover:bg-surface/60 hover:text-fg",
            )}
          >
            <Icon aria-hidden className={cn("size-[17px]", active ? "text-accent" : "text-fg-3")} />
            {item.label}
          </Link>
        )
      })}
    </nav>
  )
}

function SidebarFooter({ session }: { session: SessionInfo | undefined }) {
  const { data: overview, error } = useOverview()
  const connected = overview?.wan.connected
  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-2xl border border-line bg-surface p-3 shadow-card">
        <div className="flex items-center gap-2 text-[13px] font-medium">
          <StatusDot tone={error ? "bad" : connected ? "ok" : overview ? "bad" : "off"} pulse={!!connected} />
          {error ? "Livebox injoignable" : connected ? "Internet connecté" : overview ? "Internet coupé" : "Connexion…"}
        </div>
        <p className="mt-1 truncate text-xs text-fg-3">
          {overview ? `${overview.box.model} · ${session?.demo ? "démo" : (session?.url?.replace(/^https?:\/\//, "") ?? "")}` : " "}
        </p>
        {session?.demo ? (
          <Badge tone="warn" className="mt-2">
            Mode démo
          </Badge>
        ) : null}
      </div>
      <ThemeToggle />
      {session && !session.envManaged ? (
        <Button
          variant="ghost"
          size="sm"
          className="justify-start"
          onClick={async () => {
            await api("/api/session", { method: "DELETE" })
            window.location.assign("/login")
          }}
        >
          <LogOut aria-hidden />
          Se déconnecter
        </Button>
      ) : null}
    </div>
  )
}

function MobileNav({ session }: { session: SessionInfo | undefined }) {
  const [open, setOpen] = useState(false)
  return (
    <Drawer side="left" open={open} onOpenChange={setOpen}>
      <DrawerTrigger aria-label="Menu" className={buttonClass("ghost", "icon", "lg:hidden")}>
        <Menu aria-hidden className="size-5" />
      </DrawerTrigger>
      <DrawerBackdrop />
      <DrawerContent className="flex h-full w-[min(19rem,85vw)] flex-col gap-6 border-r border-line bg-bg p-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <DrawerTitle className="sr-only">Menu</DrawerTitle>
        <Brand sub={brandSub(session)} />
        <NavLinks onNavigate={() => setOpen(false)} />
        <div className="mt-auto">
          <SidebarFooter session={session} />
        </div>
      </DrawerContent>
    </Drawer>
  )
}

export function AppShell({ children }: { children: ReactNode }) {
  const { data: session } = useSession()
  const router = useRouter()

  useEffect(() => {
    if (session && !session.authenticated) router.replace("/login")
  }, [session, router])

  useEffect(() => {
    return () => toast.dismiss()
  }, [])

  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-7 border-r border-line px-4 py-5 lg:flex">
        <Brand sub={brandSub(session)} />
        <NavLinks />
        <div className="mt-auto">
          <SidebarFooter session={session} />
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-line bg-[var(--glass)] backdrop-blur-xl backdrop-saturate-150 pt-[env(safe-area-inset-top)]">
          <div className="mx-auto flex h-14 w-full max-w-[1320px] items-center gap-3 px-4 sm:px-6 lg:px-10">
            <MobileNav session={session} />
            <div className="lg:hidden">
              <Brand sub={brandSub(session)} />
            </div>
            <div className="ml-auto flex items-center gap-2.5">
              <LivePill />
              <CommandPalette />
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 pt-6 pb-20 sm:px-6 lg:px-10 lg:pt-8">{children}</main>
      </div>
    </div>
  )
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string
  subtitle?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-[26px] font-semibold tracking-[-0.025em] sm:text-[30px]">{title}</h1>
        {subtitle ? <p className="mt-1 text-[14px] text-fg-2">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  )
}
