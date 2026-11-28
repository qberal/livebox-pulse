"use client"

import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@ui-sdk/react/menu"
import {
  Ban,
  Copy,
  Lock,
  LockOpen,
  MonitorSmartphone,
  MoreHorizontal,
  Palette,
  Pencil,
  Power,
  SearchX,
  ShieldCheck,
} from "lucide-react"
import { useDeferredValue, useMemo, useState } from "react"

import { CustomizeDialog } from "@/components/devices/customize-dialog"
import { DeviceDrawer } from "@/components/devices/device-drawer"
import { DeviceIcon, SignalBars } from "@/components/devices/meta"
import { LeaseDialog } from "@/components/network/lease-dialog"
import { PageHeader } from "@/components/shell/app-shell"
import { buttonClass } from "@/components/ui/button"
import { Badge, Card, EmptyState, Skeleton } from "@/components/ui/card"
import { SearchInput } from "@/components/ui/field"
import { popupItemClass } from "@/components/ui/select"
import { Segmented } from "@/components/ui/segmented"
import { AppSelect } from "@/components/ui/select"
import { errorMessage, useDevices, useNetwork } from "@/lib/api"
import { copyText, quickReserve, releaseIp, setBlocked, wakeDevice } from "@/lib/device-actions"
import { cn, formatRate, formatRelative } from "@/lib/format"
import { useLive } from "@/lib/live"
import { selectDevice, useSelectedDevice } from "@/lib/selection"
import type { Device } from "@/lib/types"

type Filter = "all" | "online" | "wifi" | "ethernet" | "offline" | "blocked"
type Sort = "activity" | "name" | "ip" | "signal" | "recent"

const ipNum = (ip: string | null) => (ip ? ip.split(".").reduce((a, b) => a * 256 + Number(b), 0) : Number.MAX_SAFE_INTEGER)

function matches(d: Device, q: string) {
  if (!q) return true
  const hay = `${d.name} ${d.ipv4 ?? ""} ${d.mac} ${d.vendor ?? ""} ${d.interfaceLabel ?? ""} ${d.rawType}`.toLowerCase()
  return q
    .toLowerCase()
    .split(/\s+/)
    .every((part) => hay.includes(part))
}

const GRID =
  "grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 md:grid-cols-[auto_minmax(0,1.6fr)_minmax(0,0.9fr)_minmax(0,1.1fr)_7.5rem]"

function RowMenu({
  device,
  onCustomize,
  onEditLease,
}: {
  device: Device
  onCustomize: (d: Device) => void
  onEditLease: (mac: string) => void
}) {
  const item = popupItemClass
  return (
    <Menu>
      <MenuTrigger
        aria-label={`Actions pour ${device.name}`}
        className={buttonClass("ghost", "icon-sm", "shrink-0 data-open:bg-surface-2 data-open:text-fg")}
      >
        <MoreHorizontal aria-hidden />
      </MenuTrigger>
      <MenuContent align="end" sideOffset={4} className="popup-surface pop-anim min-w-56 p-1.5">
        <MenuItem className={item} onSelect={() => onCustomize(device)}>
          <Palette aria-hidden className="text-fg-3" /> Personnaliser…
        </MenuItem>
        {device.blocked ? (
          <MenuItem className={item} onSelect={() => void setBlocked(device, false)}>
            <ShieldCheck aria-hidden className="text-ok" /> Rétablir Internet
          </MenuItem>
        ) : (
          <MenuItem className={item} onSelect={() => void setBlocked(device, true)}>
            <Ban aria-hidden className="text-warn" /> Couper Internet
          </MenuItem>
        )}
        {device.reservedIp ? (
          <>
            <MenuItem className={item} onSelect={() => onEditLease(device.mac)}>
              <Pencil aria-hidden className="text-fg-3" /> Changer l’adresse fixe…
            </MenuItem>
            <MenuItem className={item} onSelect={() => void releaseIp(device)}>
              <LockOpen aria-hidden className="text-fg-3" /> Libérer l’adresse fixe
            </MenuItem>
          </>
        ) : (
          <MenuItem className={item} disabled={!device.ipv4} onSelect={() => void quickReserve(device)}>
            <Lock aria-hidden className="text-fg-3" /> Fixer l’adresse {device.ipv4 ?? "IP"}
          </MenuItem>
        )}
        {device.link === "ethernet" ? (
          <MenuItem className={item} onSelect={() => void wakeDevice(device)}>
            <Power aria-hidden className="text-fg-3" /> Réveiller (Wake-on-LAN)
          </MenuItem>
        ) : null}
        <MenuSeparator className="my-1 h-px bg-line" />
        {device.ipv4 ? (
          <MenuItem className={item} onSelect={() => copyText(device.ipv4!, "Adresse IP")}>
            <Copy aria-hidden className="text-fg-3" /> Copier l’adresse IP
          </MenuItem>
        ) : null}
        <MenuItem className={item} onSelect={() => copyText(device.mac, "Adresse MAC")}>
          <Copy aria-hidden className="text-fg-3" /> Copier l’adresse MAC
        </MenuItem>
      </MenuContent>
    </Menu>
  )
}

function Row({
  device,
  rate,
  onOpen,
  onCustomize,
  onEditLease,
}: {
  device: Device
  rate?: [number, number]
  onOpen: () => void
  onCustomize: (d: Device) => void
  onEditLease: (mac: string) => void
}) {
  return (
    <div className="flex items-center gap-1 rounded-xl pr-1.5 transition-colors hover:bg-surface-2 has-[>button:focus-visible]:bg-surface-2">
      <button type="button" onClick={onOpen} className={`${GRID} min-w-0 flex-1 rounded-xl px-3 py-2.5 text-left`}>
        <DeviceIcon device={device} />
        <span className="min-w-0">
          <span className="flex items-center gap-2">
            <span className={cn("truncate text-[14.5px] font-medium", !device.active && "text-fg-2")}>{device.name}</span>
            {device.blocked ? (
              <Badge tone="bad">
                <Ban aria-hidden /> Bloqué
              </Badge>
            ) : null}
            {device.guest ? <Badge tone="up">Invité</Badge> : null}
          </span>
          <span className="block truncate text-[12.5px] text-fg-3 md:hidden">
            {device.active ? [device.ipv4, device.interfaceLabel].filter(Boolean).join(" · ") : `Vu ${formatRelative(device.lastConnection)}`}
          </span>
          <span className="hidden truncate text-[12.5px] text-fg-3 md:block">{device.vendor ?? device.mac}</span>
        </span>
        <span className="hidden items-center gap-1.5 font-mono text-[13px] text-fg-2 md:flex">
          {device.ipv4 ?? device.reservedIp ?? "—"}
          {device.reservedIp ? <Lock aria-label={`Adresse fixe ${device.reservedIp}`} className="size-3 text-accent" /> : null}
        </span>
        <span className="hidden min-w-0 items-center gap-2 text-[13px] text-fg-2 md:flex">
          {device.link === "wifi" && device.active ? <SignalBars signal={device.signal} /> : null}
          <span className="truncate">{device.active ? (device.interfaceLabel ?? "—") : `Vu ${formatRelative(device.lastConnection)}`}</span>
        </span>
        <span className="text-right text-[12.5px] tabular-nums md:text-[13px]">
          {rate && rate[0] + rate[1] > 0 ? (
            <>
              <span className="block font-medium text-fg">↓ {formatRate(rate[0])}</span>
              <span className="block text-fg-3">↑ {formatRate(rate[1])}</span>
            </>
          ) : device.active ? (
            <span className="inline-flex items-center gap-1.5 text-fg-3">
              <span className="size-1.5 rounded-full bg-ok" /> En ligne
            </span>
          ) : (
            <span className="text-fg-3">Hors ligne</span>
          )}
        </span>
      </button>
      <RowMenu device={device} onCustomize={onCustomize} onEditLease={onEditLease} />
    </div>
  )
}

export default function DevicesPage() {
  const { data, error, isLoading } = useDevices()
  const { data: network } = useNetwork()
  const [customizing, setCustomizing] = useState<Device | null>(null)
  const [leaseMac, setLeaseMac] = useState<string | null>(null)
  const live = useLive()
  const selected = useSelectedDevice()
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<Filter>("all")
  const [sort, setSort] = useState<Sort>("activity")
  const q = useDeferredValue(query.trim())

  const counts = useMemo(() => {
    const d = data ?? []
    return {
      all: d.length,
      online: d.filter((x) => x.active).length,
      wifi: d.filter((x) => x.active && x.link === "wifi").length,
      ethernet: d.filter((x) => x.active && x.link === "ethernet").length,
      offline: d.filter((x) => !x.active).length,
      blocked: d.filter((x) => x.blocked).length,
    }
  }, [data])

  const sections = useMemo(() => {
    const list = (data ?? []).filter((d) => {
      if (!matches(d, q)) return false
      if (filter === "online") return d.active
      if (filter === "wifi") return d.active && d.link === "wifi"
      if (filter === "ethernet") return d.active && d.link === "ethernet"
      if (filter === "offline") return !d.active
      if (filter === "blocked") return d.blocked
      return true
    })
    const traffic = (d: Device) => {
      const r = live.stations[d.mac]
      return r ? r[0] + r[1] : 0
    }
    const cmp: Record<Sort, (a: Device, b: Device) => number> = {
      activity: (a, b) => traffic(b) - traffic(a) || a.name.localeCompare(b.name, "fr"),
      name: (a, b) => a.name.localeCompare(b.name, "fr", { numeric: true }),
      ip: (a, b) => ipNum(a.ipv4) - ipNum(b.ipv4),
      signal: (a, b) => (b.signal ?? -999) - (a.signal ?? -999),
      recent: (a, b) => (b.lastConnection ?? "").localeCompare(a.lastConnection ?? ""),
    }
    const sorted = [...list].sort(cmp[sort])
    const online = sorted.filter((d) => d.active)
    const offline = sorted
      .filter((d) => !d.active)
      .sort(sort === "activity" ? cmp.recent : cmp[sort])
    return [
      { key: "online", title: "En ligne", items: online },
      { key: "offline", title: "Hors ligne", items: offline },
    ].filter((s) => s.items.length)
  }, [data, q, filter, sort, live.stations])

  const shown = sections.reduce((n, s) => n + s.items.length, 0)

  return (
    <>
      <PageHeader
        title="Appareils"
        subtitle={
          data
            ? `${counts.online} en ligne · ${counts.wifi} en Wi-Fi · ${counts.ethernet} en Ethernet · ${counts.all} connus`
            : error
              ? errorMessage(error)
              : "Chargement…"
        }
      />

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
        <SearchInput
          label="Rechercher un appareil"
          placeholder="Nom, adresse IP, MAC, fabricant…"
          value={query}
          onChange={setQuery}
          className="w-full lg:max-w-sm"
        />
        <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
          <Segmented<Filter>
            label="Filtrer les appareils"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: <>Tous <span className="text-fg-3 tabular-nums">{counts.all}</span></> },
              { value: "online", label: <>En ligne <span className="text-fg-3 tabular-nums">{counts.online}</span></> },
              { value: "wifi", label: "Wi-Fi" },
              { value: "ethernet", label: "Ethernet" },
              { value: "offline", label: "Hors ligne" },
              ...(counts.blocked
                ? [{ value: "blocked" as const, label: <>Bloqués <span className="text-fg-3 tabular-nums">{counts.blocked}</span></> }]
                : []),
            ]}
          />
          <AppSelect<Sort>
            label="Trier par"
            value={sort}
            onChange={setSort}
            options={[
              { value: "activity", label: "Activité" },
              { value: "name", label: "Nom" },
              { value: "ip", label: "Adresse IP" },
              { value: "signal", label: "Signal Wi-Fi" },
              { value: "recent", label: "Dernière connexion" },
            ]}
          />
        </div>
      </div>

      <Card className="p-2">
        <div className="hidden items-center gap-1 pr-1.5 md:flex">
          <div className={`${GRID} flex-1 px-3 pt-2 pb-1 text-xs font-medium text-fg-3`}>
            <span className="w-9" />
            <span>Appareil</span>
            <span>Adresse IP</span>
            <span>Connexion</span>
            <span className="text-right">Débit</span>
          </div>
          <span className="w-8 shrink-0" />
        </div>
        {isLoading && !data ? (
          <div className="grid gap-2 p-2">
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : shown === 0 ? (
          q ? (
            <EmptyState icon={<SearchX />} title="Aucun appareil trouvé">
              Rien ne correspond à « {q} ».
            </EmptyState>
          ) : (
            <EmptyState icon={<MonitorSmartphone />} title="Aucun appareil">
              {error ? errorMessage(error) : "Aucun appareil dans cette catégorie."}
            </EmptyState>
          )
        ) : (
          sections.map((s) => (
            <section key={s.key} aria-label={s.title}>
              {sections.length > 1 || filter === "all" ? (
                <h2 className="px-3 pt-4 pb-1.5 text-xs font-semibold tracking-wide text-fg-3 uppercase">
                  {s.title} · {s.items.length}
                </h2>
              ) : null}
              <ul>
                {s.items.map((d) => (
                  <li key={d.mac}>
                    <Row
                      device={d}
                      rate={live.stations[d.mac]}
                      onOpen={() => selectDevice(d.mac)}
                      onCustomize={setCustomizing}
                      onEditLease={setLeaseMac}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </Card>

      <DeviceDrawer mac={selected} onClose={() => selectDevice(null)} onEditLease={setLeaseMac} />
      {customizing ? (
        <CustomizeDialog device={customizing} open onOpenChange={(o) => !o && setCustomizing(null)} />
      ) : null}
      <LeaseDialog
        key={leaseMac ?? "none"}
        open={!!leaseMac}
        onOpenChange={(o) => !o && setLeaseMac(null)}
        devices={data ?? []}
        network={network}
        initialMac={leaseMac ?? undefined}
      />
    </>
  )
}
