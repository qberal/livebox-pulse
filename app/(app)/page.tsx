"use client"

import { Meter, MeterIndicator, MeterTrack } from "@ui-sdk/react/meter"
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Cable,
  CircleCheck,
  CircleSlash,
  Globe,
  MonitorSmartphone,
  Phone,
  Router,
  Signal,
  Tv,
  UsersRound,
  Wifi,
} from "lucide-react"
import Link from "next/link"
import { useMemo } from "react"

import { AreaChart } from "@/components/charts/area-chart"
import { Donut } from "@/components/charts/donut"
import { Topology, type TopologyBranch } from "@/components/charts/topology"
import { DeviceIcon, SignalBars } from "@/components/devices/meta"
import { PageHeader } from "@/components/shell/app-shell"
import { Badge, Card, CardHeader, IconTile, Skeleton } from "@/components/ui/card"
import { errorMessage, useDevices, useOverview } from "@/lib/api"
import { cn, formatDuration, formatMbps, formatNumber, formatRate, splitRate } from "@/lib/format"
import { useBackfilledSeries, useLive, wanKey } from "@/lib/live"
import { rxQuality } from "@/lib/quality"
import { selectDevice } from "@/lib/selection"
import type { Device, InterfaceInfo } from "@/lib/types"

const WINDOW = 5 * 60 * 1000

function BigRate({ label, value, color, icon: Icon }: { label: string; value: number | undefined; color: string; icon: typeof ArrowDown }) {
  const r = splitRate(value)
  return (
    <div>
      <div className="flex items-center gap-1.5 text-[13px] font-medium text-fg-2">
        <span className="inline-flex size-4.5 items-center justify-center rounded-full" style={{ background: `color-mix(in oklab, ${color} 16%, transparent)`, color }}>
          <Icon aria-hidden className="size-3" strokeWidth={2.75} />
        </span>
        {label}
      </div>
      <div className="mt-1 flex items-baseline gap-1.5 tabular-nums">
        <span className="text-[34px] leading-none font-semibold tracking-[-0.03em] sm:text-[40px]">{value === undefined ? "—" : r.value}</span>
        <span className="text-[15px] font-medium text-fg-3">{r.unit}</span>
      </div>
    </div>
  )
}

function Tile({
  href,
  icon,
  color,
  label,
  value,
  sub,
  children,
}: {
  href: string
  icon: React.ReactNode
  color: string
  label: string
  value: React.ReactNode
  sub?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <Link href={href} className="card group flex flex-col gap-3 p-4.5 transition-[translate,box-shadow] hover:-translate-y-0.5 hover:shadow-pop">
      <div className="flex items-center justify-between">
        <IconTile color={color}>{icon}</IconTile>
        <ArrowRight aria-hidden className="size-4 text-fg-3 opacity-0 transition-opacity group-hover:opacity-100" />
      </div>
      <div>
        <p className="text-[13px] text-fg-2">{label}</p>
        <p className="mt-0.5 text-[22px] font-semibold tracking-[-0.02em] tabular-nums">{value}</p>
        {sub ? <p className="mt-0.5 truncate text-[12.5px] text-fg-3">{sub}</p> : null}
      </div>
      {children}
    </Link>
  )
}

function ServiceRow({ icon: Icon, label, on }: { icon: typeof Globe; label: string; on: boolean | null }) {
  return (
    <div className="flex items-center gap-3 py-2">
      <Icon aria-hidden className="size-4 text-fg-3" />
      <span className="flex-1 text-sm">{label}</span>
      {on === null ? (
        <span className="text-xs text-fg-3">—</span>
      ) : on ? (
        <span className="flex items-center gap-1 text-[13px] font-medium text-ok">
          <CircleCheck aria-hidden className="size-4" /> Actif
        </span>
      ) : (
        <span className="flex items-center gap-1 text-[13px] font-medium text-fg-3">
          <CircleSlash aria-hidden className="size-4" /> Inactif
        </span>
      )}
    </div>
  )
}

function rateOf(live: ReturnType<typeof useLive>, keys: string[], samples = 4) {
  const pts = live.points.slice(-samples)
  if (!pts.length) return 0
  let sum = 0
  for (const p of pts) for (const k of keys) sum += (p.rates[k]?.[0] ?? 0) + (p.rates[k]?.[1] ?? 0)
  return sum / pts.length
}

const BAND_COLORS: Record<string, string> = { "2.4": "#f59e0b", "5": "#0a84ff", "6": "#a855f7" }

function buildBranches(interfaces: InterfaceInfo[], devices: Device[], live: ReturnType<typeof useLive>): TopologyBranch[] {
  const active = devices.filter((d) => d.active)
  const eth = interfaces.filter((i) => i.kind === "eth")
  const wired = active.filter((d) => d.link === "ethernet")
  const repeaters = active.filter((d) => d.category === "repeater" && d.link === "wifi")
  const viaRepeater = active.filter((d) => d.link === "wifi" && /répéteur/.test(d.interfaceLabel ?? ""))
  const branches: TopologyBranch[] = [
    {
      key: "eth",
      label: "Ethernet",
      sub: `${wired.length} appareil${wired.length > 1 ? "s" : ""}`,
      icon: Cable,
      color: "#64748b",
      rate: rateOf(live, eth.map((i) => i.key)),
    },
  ]
  for (const intf of interfaces.filter((i) => i.kind === "wifi")) {
    const count = active.filter((d) => d.interfaceKey === intf.key).length
    const band = intf.historyId?.match(/^(2\.4|5|6)GHz/)?.[1] ?? "5"
    branches.push({
      key: intf.key,
      label: intf.name,
      sub: `${count} appareil${count > 1 ? "s" : ""}`,
      icon: Wifi,
      color: BAND_COLORS[band] ?? "#0a84ff",
      rate: rateOf(live, [intf.key]),
      muted: count === 0,
    })
  }
  if (repeaters.length || viaRepeater.length) {
    branches.push({
      key: "rep",
      label: `Répéteur${repeaters.length > 1 ? "s" : ""} Wi-Fi`,
      sub: `${viaRepeater.length} appareil${viaRepeater.length > 1 ? "s" : ""} relayé${viaRepeater.length > 1 ? "s" : ""}`,
      icon: Signal,
      color: "#06b6d4",
      rate: 0,
    })
  }
  const guests = interfaces.filter((i) => i.kind === "guest")
  const guestCount = active.filter((d) => d.guest).length
  if (guestCount) {
    branches.push({
      key: "guest",
      label: "Invités",
      sub: `${guestCount} appareil${guestCount > 1 ? "s" : ""}`,
      icon: UsersRound,
      color: "#22c55e",
      rate: rateOf(live, guests.map((i) => i.key)),
    })
  }
  return branches
}

export default function OverviewPage() {
  const { data: ov, error } = useOverview()
  const { data: devices } = useDevices()
  const live = useLive()
  const wan = wanKey(live.interfaces)
  const { series, current } = useBackfilledSeries(
    live.interfaces.find((i) => i.key === wan),
    WINDOW,
  )
  const now = live.points.at(-1)?.t ?? 0

  const branches = useMemo(
    () => buildBranches(live.interfaces, devices ?? [], live),
    [live, devices],
  )

  const topStations = useMemo(() => {
    const byMac = new Map((devices ?? []).map((d) => [d.mac, d]))
    return Object.entries(live.stations)
      .map(([mac, [down, up]]) => ({ device: byMac.get(mac), down, up }))
      .filter((x): x is { device: Device; down: number; up: number } => !!x.device)
      .sort((a, b) => b.down + b.up - (a.down + a.up))
      .slice(0, 6)
  }, [live.stations, devices])

  const split = useMemo(() => {
    const palette = ["#64748b", "#0a84ff", "#a855f7", "#f59e0b", "#22c55e", "#ef4444", "#06b6d4", "#ec4899"]
    return live.interfaces
      .filter((i) => i.kind === "eth" || i.kind === "wifi" || i.kind === "guest")
      .map((i, idx) => ({ key: i.key, label: i.name, value: rateOf(live, [i.key], 8), color: palette[idx % palette.length] }))
      .sort((a, b) => b.value - a.value)
  }, [live])
  const splitTotal = split.reduce((s, x) => s + x.value, 0)

  const rx = ov?.optical ? rxQuality(ov.optical.rxPower, ov.optical.linkType) : null
  const memPct = ov?.box.memory ? Math.round(((ov.box.memory.total - ov.box.memory.free) / ov.box.memory.total) * 100) : null
  const fiber = ov?.optical
  const syncDown = fiber?.downRateMbps ?? ov?.wan.downMaxMbps ?? null
  const syncUp = fiber?.upRateMbps ?? ov?.wan.upMaxMbps ?? null

  return (
    <>
      <PageHeader
        title="Vue d’ensemble"
        subtitle={
          ov ? (
            <>
              {ov.box.model} · en ligne depuis {formatDuration(ov.box.uptime)}
            </>
          ) : error ? (
            <span className="text-bad">{errorMessage(error)}</span>
          ) : (
            "Chargement…"
          )
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="overflow-hidden lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-4 px-5 pt-5">
            <div className="flex flex-wrap items-end gap-x-10 gap-y-4">
              <BigRate label="Réception" value={current?.down} color="var(--down)" icon={ArrowDown} />
              <BigRate label="Envoi" value={current?.up} color="var(--up)" icon={ArrowUp} />
            </div>
            <div className="flex flex-col items-end gap-1.5">
              {ov ? (
                <Badge tone={ov.wan.connected ? "ok" : "bad"}>
                  <span className={cn("size-1.5 rounded-full bg-current", ov.wan.connected && "live-dot")} />
                  {ov.wan.connected ? "Connecté" : "Déconnecté"}
                </Badge>
              ) : (
                <Skeleton className="h-5.5 w-24" />
              )}
              <span className="text-xs text-fg-3">5 dernières minutes</span>
            </div>
          </div>
          <div className="px-2 pt-4 pb-2 sm:px-3">
            <AreaChart
              data={series}
              domain={now ? [now - WINDOW, now] : undefined}
              height={210}
              mirror
              ariaLabel="Débit Internet des 5 dernières minutes"
              emptyLabel={live.status === "error" ? (live.error ?? "Mesure indisponible") : "Mesure du débit en cours…"}
            />
          </div>
          <div className="grid grid-cols-2 gap-px border-t border-line bg-line sm:grid-cols-4">
            {[
              { k: "Synchro ↓", v: formatMbps(syncDown) },
              { k: "Synchro ↑", v: formatMbps(syncUp) },
              { k: "IP publique", v: ov?.wan.ipv4 ?? "—", mono: true },
              { k: "Accès", v: ov ? `${ov.wan.linkType?.toUpperCase() === "GPON" || fiber ? "Fibre" : "WAN"} · ${fiber?.linkType ?? ov.wan.protocol?.toUpperCase() ?? ""}` : "—" },
            ].map((x) => (
              <div key={x.k} className="bg-surface px-5 py-3">
                <p className="text-xs text-fg-3">{x.k}</p>
                <p className={cn("mt-0.5 truncate text-sm font-medium tabular-nums", x.mono && "font-mono text-[13px]")}>{x.v}</p>
              </div>
            ))}
          </div>
        </Card>

        <div className="grid gap-4">
          <Card className="p-5">
            <div className="flex items-center gap-3">
              <IconTile color="var(--accent)">
                <Router aria-hidden />
              </IconTile>
              <div className="min-w-0">
                <p className="text-[15px] font-semibold">{ov?.box.model ?? "Livebox"}</p>
                <p className="truncate text-xs text-fg-3">{ov?.box.software ?? " "}</p>
              </div>
            </div>
            <div className="mt-4 divide-y divide-line">
              <ServiceRow icon={Globe} label="Internet" on={ov ? (ov.services.internet ?? ov.wan.connected) : null} />
              <ServiceRow icon={Tv} label="TV d’Orange" on={ov?.services.tv ?? null} />
              <ServiceRow icon={Phone} label="Téléphone" on={ov?.services.phone ?? null} />
              <ServiceRow icon={Wifi} label="Wi-Fi" on={ov ? ov.wifi.enabled : null} />
              <ServiceRow icon={UsersRound} label="Wi-Fi invités" on={ov ? ov.wifi.guestEnabled : null} />
            </div>
          </Card>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Tile
          href="/devices"
          icon={<MonitorSmartphone aria-hidden />}
          color="#0a84ff"
          label="Appareils connectés"
          value={ov ? formatNumber(ov.devices.active) : "—"}
          sub={ov ? `${ov.devices.wifi} Wi-Fi · ${ov.devices.ethernet} Ethernet` : " "}
        >
          {ov && ov.devices.active ? (
            <div className="flex h-1.5 overflow-hidden rounded-full bg-surface-3" aria-hidden>
              <div className="bg-down" style={{ width: `${(ov.devices.wifi / ov.devices.active) * 100}%` }} />
              <div className="bg-[#64748b]" style={{ width: `${(ov.devices.ethernet / ov.devices.active) * 100}%` }} />
            </div>
          ) : null}
        </Tile>
        <Tile
          href="/wifi"
          icon={<Wifi aria-hidden />}
          color="#a855f7"
          label="Wi-Fi"
          value={ov ? (ov.wifi.enabled ? "Activé" : "Coupé") : "—"}
          sub={ov ? (ov.wifi.guestEnabled ? "Réseau invités ouvert" : "Réseau invités fermé") : " "}
        />
        <Tile
          href="/system"
          icon={<Signal aria-hidden />}
          color={rx ? `var(--${rx.tone})` : "#22c55e"}
          label="Signal fibre"
          value={fiber?.rxPower !== null && fiber?.rxPower !== undefined ? `${formatNumber(fiber.rxPower, 1)} dBm` : "—"}
          sub={rx ? `Signal ${rx.label.toLowerCase()} · ${fiber?.linkType}` : ov ? "Non disponible" : " "}
        />
        <Tile
          href="/system"
          icon={<Router aria-hidden />}
          color="#ff7a00"
          label="Mémoire Livebox"
          value={memPct !== null ? `${memPct} %` : "—"}
          sub={ov ? `Redémarrée il y a ${formatDuration(ov.box.uptime, true)}` : " "}
        >
          {memPct !== null ? (
            <Meter value={memPct} aria-label="Mémoire utilisée" locale="fr-FR">
              <MeterTrack>
                <MeterIndicator className={memPct > 85 ? "bg-bad" : memPct > 70 ? "bg-warn" : "bg-[#ff7a00]"} />
              </MeterTrack>
            </Meter>
          ) : null}
        </Tile>
      </div>

      <Card className="mt-4">
        <CardHeader
          title="Topologie"
          subtitle="Comment tes appareils rejoignent Internet, en direct"
          actions={
            <Link href="/map" className="flex items-center gap-1 text-[13px] font-medium text-accent hover:underline">
              Carte complète <ArrowRight aria-hidden className="size-3.5" />
            </Link>
          }
        />
        <div className="p-4 sm:p-5">
          {live.interfaces.length && devices ? (
            <Topology
              wanLabel="Internet"
              wanSub={current ? `${formatRate(current.down)} ↓` : (fiber?.linkType ?? "Fibre")}
              wanRate={(current?.down ?? 0) + (current?.up ?? 0)}
              boxLabel={ov?.box.model ?? "Livebox"}
              boxSub={ov ? `${ov.devices.active} appareils en ligne` : ""}
              branches={branches}
            />
          ) : (
            <Skeleton className="h-56 w-full" />
          )}
        </div>
      </Card>

      <div className="mt-4 grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader
            title="Appareils Wi-Fi les plus actifs"
            subtitle="Débit instantané mesuré par la Livebox"
            actions={
              <Link href="/devices" className="text-[13px] font-medium text-accent hover:underline">
                Tout voir
              </Link>
            }
          />
          <ul className="p-2.5">
            {topStations.length ? (
              topStations.map(({ device, down, up }) => (
                <li key={device.mac}>
                  <Link
                    href="/devices"
                    onClick={() => selectDevice(device.mac)}
                    className="flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-surface-2"
                  >
                    <DeviceIcon device={device} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{device.name}</span>
                      <span className="flex items-center gap-1.5 text-xs text-fg-3">
                        <SignalBars signal={device.signal} /> {device.interfaceLabel}
                      </span>
                    </span>
                    <span className="text-right text-[13px] tabular-nums">
                      <span className="block font-medium">
                        <span className="text-down">↓</span> {formatRate(down)}
                      </span>
                      <span className="block text-fg-3">
                        <span className="text-up">↑</span> {formatRate(up)}
                      </span>
                    </span>
                  </Link>
                </li>
              ))
            ) : (
              <li className="px-3 py-8 text-center text-sm text-fg-3">
                {live.status === "ready" ? "Aucune activité Wi-Fi en ce moment." : "Mesure en cours…"}
              </li>
            )}
          </ul>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader title="Répartition du trafic local" subtitle="Par port et par bande Wi-Fi" />
          <div className="flex flex-col items-center gap-5 p-5 sm:flex-row sm:items-center">
            <Donut
              segments={split.filter((s) => s.value > 0)}
              ariaLabel="Répartition du trafic par interface"
              center={
                <>
                  <span className="text-[17px] font-semibold tabular-nums">{formatRate(splitTotal)}</span>
                  <span className="text-[11px] text-fg-3">total local</span>
                </>
              }
            />
            <ul className="w-full min-w-0 flex-1 space-y-1.5">
              {split.slice(0, 6).map((s) => (
                <li key={s.key} className="flex items-center gap-2 text-[13px]">
                  <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: s.color }} />
                  <span className="min-w-0 flex-1 truncate text-fg-2">{s.label}</span>
                  <span className="font-medium tabular-nums">{splitTotal ? Math.round((s.value / splitTotal) * 100) : 0} %</span>
                </li>
              ))}
            </ul>
          </div>
        </Card>
      </div>
    </>
  )
}
