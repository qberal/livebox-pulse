"use client"

import { Drawer, DrawerBackdrop, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle } from "@ui-sdk/react/drawer"
import { toast } from "@ui-sdk/react/toast"
import { Ban, Copy, Lock, Palette, Pencil, Power, ShieldCheck, Trash2, X } from "lucide-react"
import { useState } from "react"
import { mutate } from "swr"

import { AreaChart } from "@/components/charts/area-chart"
import { Button, buttonClass } from "@/components/ui/button"
import { Badge, KeyValue, Skeleton } from "@/components/ui/card"
import { ask } from "@/components/ui/confirm"
import { Segmented } from "@/components/ui/segmented"
import { Switch } from "@/components/ui/switch"
import { Tip } from "@/components/ui/tip"
import { api, errorMessage, useDevice, useDeviceHistory } from "@/lib/api"
import { copyText, quickReserve, releaseIp, setBlocked, wakeDevice } from "@/lib/device-actions"
import { formatBytes, formatDate, formatRate, formatRelative } from "@/lib/format"
import { useLive } from "@/lib/live"
import { useMedia } from "@/lib/use-media"

import { CustomizeDialog } from "./customize-dialog"
import { CATEGORY, DeviceIcon, SignalBars, signalQuality } from "./meta"

const RANGES = [
  { value: "6", label: "6 h" },
  { value: "24", label: "24 h" },
  { value: "72", label: "3 j" },
] as const

function CopyValue({ value, label }: { value: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className="truncate font-mono text-[13px]">{value}</span>
      <Tip label={`Copier ${label.toLowerCase()}`}>
        <Button variant="ghost" size="icon-sm" aria-label={`Copier ${label.toLowerCase()}`} className="size-6 [&_svg]:size-3.5" onClick={() => copyText(value, label)}>
          <Copy aria-hidden />
        </Button>
      </Tip>
    </span>
  )
}

export function DeviceDrawer({
  mac,
  onClose,
  onEditLease,
}: {
  mac: string | null
  onClose: () => void
  onEditLease: (mac: string) => void
}) {
  const desktop = useMedia("(min-width: 768px)", true)
  const [hours, setHours] = useState<"6" | "24" | "72">("6")
  const [renaming, setRenaming] = useState(false)
  const [current, setCurrent] = useState<string | null>(mac)
  if (mac && mac !== current) setCurrent(mac)
  const { data: device, error } = useDevice(current)
  const { data: history } = useDeviceHistory(current, Number(hours))
  const live = useLive()

  const station = current ? live.stations[current] : undefined
  const meta = device ? (CATEGORY[device.category] ?? CATEGORY.other) : null
  const q = signalQuality(device?.signal ?? null)
  const total = history?.reduce(
    (acc, p, i) => {
      const dt = i > 0 ? (p.t - history[i - 1].t) / 1000 : 0
      if (dt > 0 && dt < 600) {
        acc.down += p.down * dt
        acc.up += p.up * dt
      }
      return acc
    },
    { down: 0, up: 0 },
  )

  async function forget() {
    if (!device) return
    const ok = await ask({
      title: `Oublier « ${device.name} » ?`,
      description: "L’appareil disparaîtra de la liste jusqu’à sa prochaine connexion. Il reviendra avec le nom et l’icône choisis ici.",
      confirmLabel: "Oublier",
    })
    if (!ok) return
    try {
      await api(`/api/devices/${encodeURIComponent(device.mac)}`, { method: "DELETE" })
      await mutate("/api/devices")
      toast.success("Appareil oublié", { description: device.name })
      onClose()
    } catch (e) {
      toast.error("Action impossible", { description: errorMessage(e) })
    }
  }

  return (
    <>
      <Drawer
        side={desktop ? "right" : "bottom"}
        open={!!mac}
        onOpenChange={(open) => {
          if (!open) onClose()
        }}
      >
        <DrawerBackdrop />
        <DrawerContent
          initialFocus="content"
          className={
            desktop
              ? "flex h-full w-[min(30rem,100vw)] flex-col border-l border-line bg-bg outline-none"
              : "flex h-[calc(100dvh-2.5rem)] flex-col rounded-t-[1.4rem] border-t border-line bg-bg outline-none"
          }
        >
          {!desktop ? <div aria-hidden className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-surface-3" /> : null}
          <div className="flex items-start gap-3.5 px-5 pt-5 pb-4">
            {device ? (
              <Tip label="Changer l’icône">
                <button
                  type="button"
                  aria-label="Changer le nom et l’icône"
                  onClick={() => setRenaming(true)}
                  className="inline-flex h-auto shrink-0 rounded-2xl border-0 bg-transparent p-0 outline-offset-2 transition-transform hover:scale-105 hover:bg-transparent active:scale-95"
                >
                  <DeviceIcon device={device} size="lg" />
                </button>
              </Tip>
            ) : (
              <Skeleton className="size-12 rounded-2xl" />
            )}
            <div className="min-w-0 flex-1">
              <DrawerTitle className="truncate text-[19px] font-semibold tracking-[-0.015em]">
                {device?.name ?? (error ? "Appareil introuvable" : "Chargement…")}
              </DrawerTitle>
              <DrawerDescription className="mt-1 flex flex-wrap items-center gap-1.5 text-[13px] text-fg-2">
                {device ? (
                  <>
                    <Badge tone={device.active ? "ok" : "neutral"}>
                      {device.active ? "En ligne" : `Vu ${formatRelative(device.lastConnection)}`}
                    </Badge>
                    {device.blocked ? (
                      <Badge tone="bad">
                        <Ban aria-hidden /> Internet bloqué
                      </Badge>
                    ) : null}
                    <span>{meta?.label}</span>
                    {device.custom.name || device.custom.icon ? <Badge tone="accent">Personnalisé</Badge> : null}
                  </>
                ) : (
                  <span>{error ? errorMessage(error) : " "}</span>
                )}
              </DrawerDescription>
            </div>
            <DrawerClose aria-label="Fermer" className={buttonClass("ghost", "icon-sm", "rounded-full")}>
              <X aria-hidden />
            </DrawerClose>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-8">
            {device ? (
              <>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <Button size="sm" className="h-auto flex-col gap-1 py-2.5" onClick={() => setRenaming(true)}>
                    <Palette aria-hidden />
                    Personnaliser
                  </Button>
                  {device.blocked ? (
                    <Button size="sm" className="h-auto flex-col gap-1 py-2.5" onClick={() => setBlocked(device, false)}>
                      <ShieldCheck aria-hidden className="text-ok" />
                      Débloquer
                    </Button>
                  ) : (
                    <Button size="sm" className="h-auto flex-col gap-1 py-2.5" onClick={() => setBlocked(device, true)}>
                      <Ban aria-hidden className="text-warn" />
                      Bloquer
                    </Button>
                  )}
                  <Button
                    size="sm"
                    className="h-auto flex-col gap-1 py-2.5"
                    disabled={device.link !== "ethernet"}
                    onClick={() => wakeDevice(device)}
                  >
                    <Power aria-hidden />
                    Réveiller
                  </Button>
                  <Button size="sm" className="h-auto flex-col gap-1 py-2.5" disabled={device.active} onClick={forget}>
                    <Trash2 aria-hidden className={device.active ? undefined : "text-bad"} />
                    Oublier
                  </Button>
                </div>

                <section className="card mt-4 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-sm font-semibold">Trafic</h3>
                    <Segmented label="Période" size="sm" value={hours} onChange={setHours} options={RANGES} />
                  </div>
                  {station ? (
                    <p className="mt-2 text-[13px] text-fg-2 tabular-nums">
                      En direct : <span className="font-medium text-down">↓ {formatRate(station[0])}</span>
                      {"  "}
                      <span className="font-medium text-up">↑ {formatRate(station[1])}</span>
                    </p>
                  ) : null}
                  <div className="mt-3 -mx-1">
                    <AreaChart
                      data={history ?? []}
                      height={150}
                      ariaLabel={`Trafic de ${device.name}`}
                      emptyLabel={history ? "Pas d’historique pour cet appareil" : "Chargement…"}
                    />
                  </div>
                  {total ? (
                    <div className="mt-3 grid grid-cols-2 gap-2 text-[13px]">
                      <div className="rounded-xl bg-surface-2 px-3 py-2">
                        <p className="text-fg-3">Reçu</p>
                        <p className="font-semibold tabular-nums">{formatBytes(total.down)}</p>
                      </div>
                      <div className="rounded-xl bg-surface-2 px-3 py-2">
                        <p className="text-fg-3">Envoyé</p>
                        <p className="font-semibold tabular-nums">{formatBytes(total.up)}</p>
                      </div>
                    </div>
                  ) : null}
                </section>

                <section className="card mt-4 px-4 py-1.5">
                  <dl className="divide-y divide-line">
                    <KeyValue label="Adresse IP">
                      {device.ipv4 ? (
                        <span className="inline-flex items-center gap-2">
                          {device.reservedIp === device.ipv4 ? <Badge tone="accent">Fixe</Badge> : null}
                          <CopyValue value={device.ipv4} label="Adresse IP" />
                        </span>
                      ) : (
                        "—"
                      )}
                    </KeyValue>
                    <div className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <span className="flex min-w-0 items-center gap-2">
                        <Lock aria-hidden className="size-3.5 shrink-0 text-fg-3" />
                        <span className="min-w-0">
                          <span id="fixed-ip-label" className="block">
                            Toujours la même adresse IP
                          </span>
                          <span className="block truncate text-xs text-fg-3">
                            {device.reservedIp ? `Réservée : ${device.reservedIp}` : "Attribuée automatiquement"}
                          </span>
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        <Tip label="Choisir l’adresse">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label="Choisir l’adresse fixe"
                            className="size-7 [&_svg]:size-3.5"
                            onClick={() => onEditLease(device.mac)}
                          >
                            <Pencil aria-hidden />
                          </Button>
                        </Tip>
                        <Switch
                          aria-labelledby="fixed-ip-label"
                          checked={!!device.reservedIp}
                          disabled={!device.reservedIp && !device.ipv4}
                          onCheckedChange={(next) => void (next ? quickReserve(device) : releaseIp(device))}
                        />
                      </span>
                    </div>
                    <KeyValue label="Adresse MAC">
                      <CopyValue value={device.mac} label="Adresse MAC" />
                    </KeyValue>
                    {device.ipv6.length ? (
                      <KeyValue label="IPv6" mono>
                        <span title={device.ipv6.join("\n")}>{device.ipv6[0]}</span>
                      </KeyValue>
                    ) : null}
                    <KeyValue label="Connexion">{device.interfaceLabel ?? "—"}</KeyValue>
                    {device.link === "wifi" ? (
                      <>
                        <KeyValue label="Signal">
                          <span className="inline-flex items-center gap-2">
                            <SignalBars signal={device.signal} />
                            {device.signal ? `${q.label} · ${device.signal} dBm` : "—"}
                            {device.snr ? <span className="text-fg-3">SNR {device.snr} dB</span> : null}
                          </span>
                        </KeyValue>
                        <KeyValue label="Débit du lien">
                          {device.linkRate ? `${device.linkRate} Mb/s` : "—"}
                          {device.standard ? <span className="text-fg-3"> · 802.11{device.standard}</span> : null}
                        </KeyValue>
                      </>
                    ) : null}
                    {device.custom.name && device.originalName !== device.name ? (
                      <KeyValue label="Nom d’origine">{device.originalName}</KeyValue>
                    ) : null}
                    <KeyValue label="Fabricant">{device.vendor ?? "—"}</KeyValue>
                    <KeyValue label="Type Livebox">{device.rawType || "—"}</KeyValue>
                    <KeyValue label="Attribution IP">{device.ipSource ?? "—"}</KeyValue>
                    <KeyValue label="Première connexion">{formatDate(device.firstSeen)}</KeyValue>
                    <KeyValue label="Dernière connexion">{formatDate(device.lastConnection)}</KeyValue>
                  </dl>
                </section>
              </>
            ) : error ? null : (
              <div className="grid gap-3">
                <Skeleton className="h-16" />
                <Skeleton className="h-56" />
                <Skeleton className="h-72" />
              </div>
            )}
          </div>
        </DrawerContent>
      </Drawer>
      {device ? <CustomizeDialog device={device} open={renaming} onOpenChange={setRenaming} /> : null}
    </>
  )
}
