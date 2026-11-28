"use client"

import { Field, FieldDescription, FieldLabel } from "@ui-sdk/react/field"
import { toast } from "@ui-sdk/react/toast"
import { Copy, Eye, EyeOff, Pencil, QrCode, Timer, UsersRound, Wifi, WifiOff } from "lucide-react"
import { useState } from "react"
import { mutate } from "swr"

import { Sparkline } from "@/components/charts/area-chart"
import { PageHeader } from "@/components/shell/app-shell"
import { Button } from "@/components/ui/button"
import { Badge, Card, IconTile, Skeleton } from "@/components/ui/card"
import { ask } from "@/components/ui/confirm"
import { AppSelect } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { WifiEditDialog } from "@/components/wifi/edit-dialog"
import { WifiQr, wifiQrPayload } from "@/components/wifi/qr"
import { api, errorMessage, useWifi } from "@/lib/api"
import { cn, formatDuration, formatRate } from "@/lib/format"
import { useLiveSeries } from "@/lib/live"
import type { WifiNetwork, WifiState } from "@/lib/types"

const BAND_COLORS: Record<string, string> = { "2.4": "#f59e0b", "5": "#0a84ff", "6": "#a855f7" }

function generation(standard: string | null) {
  const s = standard ?? ""
  if (/be/.test(s)) return "Wi-Fi 7"
  if (/ax/.test(s)) return "Wi-Fi 6"
  if (/ac/.test(s)) return "Wi-Fi 5"
  if (/n/.test(s)) return "Wi-Fi 4"
  return s || "—"
}

const security = (s: string | null) => (s ? s.replace(/-Personal$/, "").replace("WPA2-WPA3", "WPA2/WPA3") : "Ouvert")

async function patchWifi(body: unknown, optimistic: (s: WifiState) => WifiState, success: string) {
  try {
    await mutate<WifiState>(
      "/api/wifi",
      async () => api<WifiState>("/api/wifi", { method: "PATCH", json: body }),
      { optimisticData: (cur) => (cur ? optimistic(cur) : (cur as unknown as WifiState)), rollbackOnError: true, revalidate: false },
    )
    void mutate("/api/overview")
    toast.success(success)
  } catch (e) {
    toast.error("Modification impossible", { description: errorMessage(e) })
  }
}

function ShareCard({ network, title }: { network: WifiNetwork; title: string }) {
  const [reveal, setReveal] = useState(false)
  const payload = wifiQrPayload(network.ssid, network.password, network.security, !network.broadcast)
  return (
    <div className="flex w-full flex-col items-center gap-5 sm:flex-row sm:items-center">
      <WifiQr value={payload} size={136} label={`QR code pour rejoindre ${network.ssid}`} />
      <div className="w-full min-w-0 flex-1">
        <p className="text-xs text-fg-3">{title}</p>
        <p className="mt-0.5 truncate text-[17px] font-semibold">{network.ssid}</p>
        <p className="mt-3 text-xs text-fg-3">Clé de sécurité</p>
        <div className="mt-1 flex items-center gap-1">
          <code className="min-w-0 flex-1 truncate rounded-lg bg-surface-2 px-2.5 py-1.5 font-mono text-[13px]">
            {network.password ? (reveal ? network.password : "•".repeat(Math.min(16, network.password.length))) : "—"}
          </code>
          <Button variant="ghost" size="icon-sm" aria-label={reveal ? "Masquer la clé" : "Afficher la clé"} aria-pressed={reveal} onClick={() => setReveal((r) => !r)}>
            {reveal ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Copier la clé"
            onClick={() =>
              void navigator.clipboard?.writeText(network.password ?? "").then(
                () => toast.success("Clé Wi-Fi copiée"),
                () => toast.error("Copie impossible"),
              )
            }
          >
            <Copy aria-hidden />
          </Button>
        </div>
        <p className="mt-3 flex items-center gap-1.5 text-xs text-fg-3">
          <QrCode aria-hidden className="size-3.5" /> Scanne avec l’appareil photo pour te connecter.
        </p>
      </div>
    </div>
  )
}

function BandCard({ network, globalOn, onEdit }: { network: WifiNetwork; globalOn: boolean; onEdit?: () => void }) {
  const { series, current } = useLiveSeries(network.key, 5 * 60 * 1000)
  const color = BAND_COLORS[network.band ?? "5"] ?? "#0a84ff"
  const on = network.enabled && globalOn
  return (
    <Card className={cn("flex flex-col p-4.5", !on && "opacity-75")}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <IconTile color={on ? color : "var(--fg-3)"}>{on ? <Wifi aria-hidden /> : <WifiOff aria-hidden />}</IconTile>
          <div>
            <p className="text-[15px] font-semibold">{network.label}</p>
            <p className="text-xs text-fg-3">
              {generation(network.standard)} · {security(network.security)}
            </p>
          </div>
        </div>
        <Switch
          aria-label={`${network.label} ${network.enabled ? "activé" : "désactivé"}`}
          checked={network.enabled}
          disabled={!globalOn}
          onCheckedChange={(next) =>
            void patchWifi(
              { networks: { keys: [network.key], patch: { enabled: next } } },
              (s) => ({ ...s, networks: s.networks.map((n) => (n.key === network.key ? { ...n, enabled: next } : n)) }),
              `${network.label} ${next ? "activé" : "désactivé"}`,
            )
          }
        />
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
        {[
          { k: "Canal", v: network.channel ? `${network.channel}${network.autoChannel ? " · auto" : ""}` : "—" },
          { k: "Largeur", v: network.bandwidth?.replace("MHz", " MHz") ?? "—" },
          { k: "Clients", v: String(network.clients) },
        ].map((x) => (
          <div key={x.k} className="rounded-xl bg-surface-2 px-2 py-2">
            <dt className="text-[11px] text-fg-3">{x.k}</dt>
            <dd className="mt-0.5 truncate text-[13px] font-medium tabular-nums">{x.v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex items-end justify-between gap-3">
        <div className="text-[12.5px] tabular-nums text-fg-2">
          <span className="text-down">↓</span> {current ? formatRate(current.down) : "—"}{" "}
          <span className="ml-2 text-up">↑</span> {current ? formatRate(current.up) : "—"}
        </div>
        {onEdit ? (
          <Button variant="ghost" size="sm" onClick={onEdit}>
            <Pencil aria-hidden /> Modifier
          </Button>
        ) : null}
      </div>
      <Sparkline data={series} height={34} className="mt-2" />
    </Card>
  )
}

const GUEST_DURATIONS = [
  { value: "1", label: "Pendant 1 heure" },
  { value: "4", label: "Pendant 4 heures" },
  { value: "24", label: "Pendant 24 heures" },
  { value: "0", label: "Sans limite" },
] as const

export default function WifiPage() {
  const { data, error } = useWifi()
  const [editing, setEditing] = useState<{ keys: string[]; title: string } | null>(null)
  const [guestHours, setGuestHours] = useState<"1" | "4" | "24" | "0">("4")

  const primary = (data?.networks ?? []).filter((n) => !n.guest && !n.secondary)
  const guests = (data?.networks ?? []).filter((n) => n.guest && !n.secondary)
  const unified = data?.unifiedSsid ?? new Set(primary.map((n) => n.ssid)).size <= 1
  const main = primary[0]
  const clients = primary.reduce((s, n) => s + n.clients, 0)
  const editTargets = editing ? (data?.networks ?? []).filter((n) => editing.keys.includes(n.key)) : []

  async function toggleWifi(next: boolean) {
    if (!next) {
      const ok = await ask({
        title: "Couper tout le Wi-Fi ?",
        description: `${clients} appareil${clients > 1 ? "s" : ""} perdront la connexion. Si tu utilises cette page en Wi-Fi, tu ne pourras la rouvrir qu’en Ethernet.`,
        confirmLabel: "Couper le Wi-Fi",
      })
      if (!ok) return
    }
    await patchWifi({ enabled: next }, (s) => ({ ...s, enabled: next }), next ? "Wi-Fi activé" : "Wi-Fi coupé")
  }

  return (
    <>
      <PageHeader
        title="Wi-Fi"
        subtitle={
          data
            ? `${data.enabled ? `${clients} appareil${clients > 1 ? "s" : ""} connecté${clients > 1 ? "s" : ""}` : "Wi-Fi coupé"} · ${primary.length} bande${primary.length > 1 ? "s" : ""}`
            : error
              ? errorMessage(error)
              : "Chargement…"
        }
      />

      {!data ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-56" />
          <Skeleton className="h-56" />
          <Skeleton className="h-48" />
          <Skeleton className="h-48" />
        </div>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-5">
            <Card className="p-5 lg:col-span-2">
              <Field className="flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <IconTile color={data.enabled ? "var(--accent)" : "var(--fg-3)"} className="size-11 rounded-2xl [&_svg]:size-5">
                    {data.enabled ? <Wifi aria-hidden /> : <WifiOff aria-hidden />}
                  </IconTile>
                  <div className="flex flex-col">
                    <FieldLabel className="text-[17px] font-semibold text-fg">Wi-Fi</FieldLabel>
                    <FieldDescription className="text-[13px]">{data.enabled ? "Diffusé sur toutes les bandes actives" : "Toutes les bandes sont coupées"}</FieldDescription>
                  </div>
                </div>
                <Switch checked={data.enabled} onCheckedChange={(v) => void toggleWifi(v)} />
              </Field>
              {main ? (
                <dl className="mt-5 divide-y divide-line rounded-xl bg-surface-2 px-3.5">
                  <div className="flex justify-between gap-3 py-2.5 text-sm">
                    <dt className="text-fg-2">Réseau</dt>
                    <dd className="truncate font-medium">{unified ? main.ssid : "Un nom par bande"}</dd>
                  </div>
                  <div className="flex justify-between gap-3 py-2.5 text-sm">
                    <dt className="text-fg-2">Sécurité</dt>
                    <dd>{security(main.security)}</dd>
                  </div>
                  <div className="flex justify-between gap-3 py-2.5 text-sm">
                    <dt className="text-fg-2">Visibilité</dt>
                    <dd>{main.broadcast ? "Visible" : "Masqué"}</dd>
                  </div>
                </dl>
              ) : null}
              {unified && main ? (
                <Button className="mt-4 w-full" onClick={() => setEditing({ keys: primary.map((n) => n.key), title: "Modifier le Wi-Fi" })}>
                  <Pencil aria-hidden /> Modifier le nom ou la clé
                </Button>
              ) : null}
            </Card>

            <Card className="flex items-center p-5 lg:col-span-3">
              {main ? <ShareCard network={main} title="Partager le Wi-Fi" /> : <p className="text-sm text-fg-3">Aucun réseau.</p>}
            </Card>
          </div>

          <h2 className="mt-8 mb-3 text-[15px] font-semibold">Bandes de fréquence</h2>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {primary.map((n) => (
              <BandCard
                key={n.key}
                network={n}
                globalOn={data.enabled}
                onEdit={unified ? undefined : () => setEditing({ keys: [n.key], title: `Modifier ${n.label}` })}
              />
            ))}
          </div>

          {guests.length ? (
            <>
              <h2 className="mt-8 mb-3 text-[15px] font-semibold">Réseau invités</h2>
              <Card className="grid gap-6 p-5 lg:grid-cols-5">
                <div className="lg:col-span-2">
                  <Field className="flex-row items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <IconTile color={data.guestEnabled ? "#22c55e" : "var(--fg-3)"}>
                        <UsersRound aria-hidden />
                      </IconTile>
                      <div className="flex flex-col">
                        <FieldLabel className="text-[15px] font-semibold text-fg">Wi-Fi invités</FieldLabel>
                        <FieldDescription className="text-[13px]">Isolé de tes appareils, accès Internet seulement.</FieldDescription>
                      </div>
                    </div>
                    <Switch
                      checked={data.guestEnabled}
                      disabled={!data.enabled}
                      onCheckedChange={(next) =>
                        void patchWifi(
                          { guest: { enabled: next, hours: Number(guestHours) } },
                          (s) => ({ ...s, guestEnabled: next }),
                          next ? "Wi-Fi invités activé" : "Wi-Fi invités désactivé",
                        )
                      }
                    />
                  </Field>
                  <div className="mt-5 flex flex-wrap items-center gap-3">
                    {data.guestEnabled ? (
                      <Badge tone="ok">
                        <Timer aria-hidden />
                        {data.guestTimerSeconds ? `Se coupe dans ${formatDuration(data.guestTimerSeconds, true)}` : "Sans limite de durée"}
                      </Badge>
                    ) : (
                      <>
                        <span className="text-[13px] text-fg-2">À l’activation :</span>
                        <AppSelect label="Durée du Wi-Fi invités" value={guestHours} onChange={setGuestHours} options={GUEST_DURATIONS} />
                      </>
                    )}
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {guests.map((g) => (
                      <Badge key={g.key} tone={g.active ? "ok" : "neutral"}>
                        {g.label} · {g.clients} client{g.clients > 1 ? "s" : ""}
                      </Badge>
                    ))}
                  </div>
                  <Button className="mt-4" onClick={() => setEditing({ keys: guests.map((g) => g.key), title: "Modifier le Wi-Fi invités" })}>
                    <Pencil aria-hidden /> Modifier le nom ou la clé
                  </Button>
                </div>
                <div className="lg:col-span-3">
                  <ShareCard network={guests[0]} title="Partager avec tes invités" />
                </div>
              </Card>
            </>
          ) : null}
        </>
      )}

      <WifiEditDialog
        targets={editTargets}
        open={!!editing && editTargets.length > 0}
        onOpenChange={(o) => {
          if (!o) setEditing(null)
        }}
        title={editing?.title ?? ""}
      />
    </>
  )
}
