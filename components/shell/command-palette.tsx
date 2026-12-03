"use client"

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandItemIcon,
  CommandList,
} from "@ui-sdk/react/command"
import { Dialog, DialogBackdrop, DialogContent, DialogShortcut, DialogTitle, DialogTrigger } from "@ui-sdk/react/dialog"
import { toast } from "@ui-sdk/react/toast"
import { Download, Moon, Power, Search, Sun, UsersRound } from "lucide-react"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { mutate } from "swr"

import { CATEGORY } from "@/components/devices/meta"
import { api, errorMessage, useDevices, useSession, useWifi } from "@/lib/api"
import { downloadBackup } from "@/lib/backup-actions"
import { colorScheme } from "@/lib/preferences"
import { rebootLivebox } from "@/lib/reboot"
import { selectDevice } from "@/lib/selection"

import { NAV } from "./nav"

const itemClass =
  "flex cursor-default items-center gap-3 rounded-[0.6rem] px-3 py-2.5 text-sm outline-none data-highlighted:bg-surface-2 [&_svg]:size-4"

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const router = useRouter()
  const { data: devices } = useDevices()
  const { data: wifi } = useWifi()
  const { data: session } = useSession()

  async function run(value: string) {
    setOpen(false)
    if (value.startsWith("/")) return router.push(value)
    if (value.startsWith("device:")) {
      selectDevice(value.slice(7))
      return router.push("/devices")
    }
    if (value === "theme:dark" || value === "theme:light") return colorScheme.set(value.slice(6) as "dark" | "light")
    if (value === "reboot") return rebootLivebox(session?.demo)
    if (value === "backup:export") return downloadBackup(true)
    if (value === "guest") {
      const next = !wifi?.guestEnabled
      try {
        await api("/api/wifi", { method: "PATCH", json: { guest: { enabled: next, hours: 0 } } })
        await mutate("/api/wifi")
        toast.success(next ? "Wi-Fi invités activé" : "Wi-Fi invités désactivé")
      } catch (error) {
        toast.error("Action impossible", { description: errorMessage(error) })
      }
    }
  }

  const sorted = [...(devices ?? [])].sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name))

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        shortcut="mod+k"
        className="flex h-9 items-center gap-2 rounded-[0.7rem] border border-line bg-surface px-3 text-sm text-fg-3 shadow-card transition-colors hover:bg-surface-2 hover:text-fg-2 md:w-64"
      >
        <Search aria-hidden className="size-4" />
        <span className="sr-only md:not-sr-only md:flex-1 md:text-left">Rechercher…</span>
        <kbd className="hidden rounded-md border border-line bg-surface-2 px-1.5 py-0.5 font-sans text-[11px] text-fg-3 md:inline">
          <DialogShortcut />
        </kbd>
      </DialogTrigger>
      <DialogBackdrop className="fade-anim" />
      <DialogContent className="popup-surface dialog-anim fixed inset-x-0 top-[12vh] mx-auto h-fit w-[min(36rem,calc(100%-1.5rem))] overflow-hidden p-0">
        <DialogTitle className="sr-only">Recherche et commandes</DialogTitle>
        <Command onAction={(value) => void run(String(value))} autoHighlight className="w-full rounded-none border-0 bg-transparent">
          <div className="flex items-center gap-3 border-b border-line px-4!">
            <Search aria-hidden className="size-4 text-fg-3" />
            <CommandInput
              aria-label="Rechercher une page, un appareil ou une action"
              placeholder="Page, appareil, adresse IP, action…"
              className="h-13 w-full border-0 bg-transparent p-0 text-[15px] outline-none placeholder:text-fg-3 focus-visible:outline-none"
            />
          </div>
          <CommandEmpty className="px-4 py-10 text-center text-sm text-fg-3 empty:hidden">Aucun résultat.</CommandEmpty>
          <CommandList className="max-h-[min(26rem,60vh)] overflow-y-auto p-2!">
            <CommandGroup>
              <CommandGroupLabel className="px-3 pt-2 pb-1.5 text-xs font-medium text-fg-3">Pages</CommandGroupLabel>
              {NAV.map((n) => (
                <CommandItem key={n.href} value={n.href} label={n.label} className={itemClass}>
                  <CommandItemIcon>
                    <n.icon aria-hidden />
                  </CommandItemIcon>
                  {n.label}
                </CommandItem>
              ))}
            </CommandGroup>
            <CommandGroup>
              <CommandGroupLabel className="px-3 pt-3 pb-1.5 text-xs font-medium text-fg-3">Actions</CommandGroupLabel>
              <CommandItem value="guest" label="Wi-Fi invités" keywords={["guest", "invité"]} className={itemClass}>
                <CommandItemIcon>
                  <UsersRound aria-hidden />
                </CommandItemIcon>
                {wifi?.guestEnabled ? "Désactiver le Wi-Fi invités" : "Activer le Wi-Fi invités"}
              </CommandItem>
              <CommandItem value="backup:export" label="Exporter la configuration" keywords={["sauvegarde", "backup", "export"]} className={itemClass}>
                <CommandItemIcon>
                  <Download aria-hidden />
                </CommandItemIcon>
                Exporter la configuration
              </CommandItem>
              <CommandItem value="theme:dark" label="Thème sombre" keywords={["dark", "nuit"]} className={itemClass}>
                <CommandItemIcon>
                  <Moon aria-hidden />
                </CommandItemIcon>
                Thème sombre
              </CommandItem>
              <CommandItem value="theme:light" label="Thème clair" keywords={["light", "jour"]} className={itemClass}>
                <CommandItemIcon>
                  <Sun aria-hidden />
                </CommandItemIcon>
                Thème clair
              </CommandItem>
              <CommandItem value="reboot" label="Redémarrer la Livebox" keywords={["reboot", "restart"]} className={itemClass}>
                <CommandItemIcon>
                  <Power aria-hidden className="text-bad" />
                </CommandItemIcon>
                Redémarrer la Livebox
              </CommandItem>
            </CommandGroup>
            {sorted.length ? (
              <CommandGroup>
                <CommandGroupLabel className="px-3 pt-3 pb-1.5 text-xs font-medium text-fg-3">Appareils</CommandGroupLabel>
                {sorted.map((d) => {
                  const Icon = (CATEGORY[d.category] ?? CATEGORY.other).icon
                  return (
                    <CommandItem
                      key={d.mac}
                      value={`device:${d.mac}`}
                      label={d.name}
                      keywords={[d.ipv4 ?? "", d.mac, d.vendor ?? ""].filter(Boolean)}
                      className={itemClass}
                    >
                      <CommandItemIcon>
                        <Icon aria-hidden className={d.active ? "text-fg-2" : "text-fg-3"} />
                      </CommandItemIcon>
                      <span className="min-w-0 flex-1 truncate">{d.name}</span>
                      <span className="font-mono text-xs text-fg-3">{d.ipv4 ?? ""}</span>
                      <span
                        aria-hidden
                        className="size-1.5 rounded-full"
                        style={{ background: d.active ? "var(--ok)" : "var(--surface-3)" }}
                      />
                    </CommandItem>
                  )
                })}
              </CommandGroup>
            ) : null}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  )
}
