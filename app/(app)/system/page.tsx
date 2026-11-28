"use client"

import { Meter, MeterIndicator, MeterTrack } from "@ui-sdk/react/meter"
import { Cpu, Globe, LogOut, Power, Router, Signal } from "lucide-react"

import { PageHeader } from "@/components/shell/app-shell"
import { Button } from "@/components/ui/button"
import { Badge, Card, CardHeader, IconTile, KeyValue, Skeleton } from "@/components/ui/card"
import { api, errorMessage, useOverview, useSession } from "@/lib/api"
import { formatBytes, formatDate, formatDuration, formatMbps, formatNumber } from "@/lib/format"
import { rxQuality, tempQuality, type Tone, txQuality } from "@/lib/quality"
import { rebootLivebox } from "@/lib/reboot"

function Gauge({
  label,
  value,
  unit,
  min,
  max,
  quality,
  digits = 1,
}: {
  label: string
  value: number | null
  unit: string
  min: number
  max: number
  quality: { tone: Tone; label: string } | null
  digits?: number
}) {
  return (
    <div className="rounded-2xl bg-surface-2 p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] text-fg-2">{label}</span>
        {quality ? <Badge tone={quality.tone}>{quality.label}</Badge> : null}
      </div>
      <p className="mt-1.5 text-[24px] font-semibold tracking-[-0.02em] tabular-nums">
        {value === null ? "—" : formatNumber(value, digits)}
        <span className="ml-1 text-sm font-medium text-fg-3">{unit}</span>
      </p>
      {value !== null ? (
        <Meter value={value} min={min} max={max} aria-label={label} locale="fr-FR" getValueLabel={(v) => `${formatNumber(v, digits)} ${unit}`} className="mt-3">
          <MeterTrack className="bg-surface-3">
            <MeterIndicator style={{ background: `var(--${quality?.tone ?? "accent"})` }} />
          </MeterTrack>
        </Meter>
      ) : null}
      <div className="mt-1.5 flex justify-between text-[11px] text-fg-3 tabular-nums">
        <span>
          {min} {unit}
        </span>
        <span>
          {max} {unit}
        </span>
      </div>
    </div>
  )
}

export default function SystemPage() {
  const { data: ov, error } = useOverview()
  const { data: session } = useSession()
  const fiber = ov?.optical ?? null
  const mem = ov?.box.memory ?? null
  const memUsed = mem ? mem.total - mem.free : 0
  const memPct = mem ? Math.round((memUsed / mem.total) * 100) : 0

  return (
    <>
      <PageHeader
        title={ov?.box.model ?? "Livebox"}
        subtitle={ov ? `Logiciel ${ov.box.software}` : error ? errorMessage(error) : "Chargement…"}
        actions={
          <>
            {session && !session.envManaged ? (
              <Button
                onClick={async () => {
                  await api("/api/session", { method: "DELETE" })
                  window.location.assign("/login")
                }}
              >
                <LogOut aria-hidden /> Déconnexion
              </Button>
            ) : null}
            <Button variant="danger" onClick={() => rebootLivebox(session?.demo)}>
              <Power aria-hidden /> Redémarrer
            </Button>
          </>
        }
      />

      {!ov ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-80" />
          <Skeleton className="h-80" />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader
              icon={
                <IconTile color="#ff7a00">
                  <Router aria-hidden />
                </IconTile>
              }
              title="Équipement"
              subtitle={`En ligne depuis ${formatDuration(ov.box.uptime)}`}
            />
            <dl className="divide-y divide-line px-5 pt-2 pb-3">
              <KeyValue label="Modèle">{ov.box.rawModel === ov.box.model ? ov.box.model : `${ov.box.model} (${ov.box.rawModel})`}</KeyValue>
              <KeyValue label="Version logicielle" mono>{ov.box.software}</KeyValue>
              <KeyValue label="Matériel" mono>{ov.box.hardware ?? "—"}</KeyValue>
              <KeyValue label="Numéro de série" mono>{ov.box.serial ?? "—"}</KeyValue>
              <KeyValue label="Adresse MAC" mono>{ov.box.mac ?? "—"}</KeyValue>
              <KeyValue label="Redémarrages">{ov.box.reboots ?? "—"}</KeyValue>
              <KeyValue label="Heure de la box">{ov.box.time ? formatDate(Date.parse(ov.box.time.replace(/ GMT([+-]\d{2})(\d{2})$/, " GMT$1:$2"))) : "—"}</KeyValue>
            </dl>
            {mem ? (
              <div className="border-t border-line px-5 py-4">
                <div className="flex items-center justify-between text-[13px]">
                  <span className="flex items-center gap-2 text-fg-2">
                    <Cpu aria-hidden className="size-4" /> Mémoire
                  </span>
                  <span className="tabular-nums">
                    {formatBytes(memUsed * 1024)} / {formatBytes(mem.total * 1024)} · {memPct} %
                  </span>
                </div>
                <Meter value={memPct} aria-label="Mémoire utilisée" locale="fr-FR" className="mt-2.5">
                  <MeterTrack>
                    <MeterIndicator className={memPct > 85 ? "bg-bad" : memPct > 70 ? "bg-warn" : "bg-accent"} />
                  </MeterTrack>
                </Meter>
              </div>
            ) : null}
          </Card>

          <Card>
            <CardHeader
              icon={
                <IconTile color="var(--accent)">
                  <Globe aria-hidden />
                </IconTile>
              }
              title="Connexion Internet"
              subtitle={ov.wan.offer ?? undefined}
              actions={<Badge tone={ov.wan.connected ? "ok" : "bad"}>{ov.wan.connected ? "Connectée" : ov.wan.state}</Badge>}
            />
            <dl className="divide-y divide-line px-5 pt-2 pb-3">
              <KeyValue label="Adresse IPv4" mono>{ov.wan.ipv4 ?? "—"}</KeyValue>
              <KeyValue label="Adresse IPv6" mono>{ov.wan.ipv6 ?? "—"}</KeyValue>
              <KeyValue label="Préfixe délégué" mono>{ov.wan.ipv6Prefix ?? "—"}</KeyValue>
              <KeyValue label="Passerelle" mono>{ov.wan.gateway ?? "—"}</KeyValue>
              <KeyValue label="DNS" mono>
                <span title={ov.wan.dns.join("\n")}>{ov.wan.dns.filter((d) => !d.includes(":")).join(", ") || ov.wan.dns[0] || "—"}</span>
              </KeyValue>
              <KeyValue label="Mode">{ov.wan.mode ?? "—"}</KeyValue>
              <KeyValue label="Débit synchronisé">
                {formatMbps(fiber?.downRateMbps ?? ov.wan.downMaxMbps)} ↓ · {formatMbps(fiber?.upRateMbps ?? ov.wan.upMaxMbps)} ↑
              </KeyValue>
              <KeyValue label="Dernière erreur">{ov.wan.lastError && ov.wan.lastError !== "None" ? ov.wan.lastError : "Aucune"}</KeyValue>
            </dl>
          </Card>

          {fiber ? (
            <Card className="lg:col-span-2">
              <CardHeader
                icon={
                  <IconTile color="#22c55e">
                    <Signal aria-hidden />
                  </IconTile>
                }
                title="Diagnostic fibre"
                subtitle={`${fiber.linkType ?? "PON"} · ${fiber.state?.replace(/_/g, " ") ?? "état inconnu"}${fiber.maxRate ? ` · module ${formatMbps(fiber.maxRate)}` : ""}`}
              />
              <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
                <Gauge label="Puissance reçue" value={fiber.rxPower} unit="dBm" min={-32} max={-6} quality={rxQuality(fiber.rxPower, fiber.linkType)} />
                <Gauge label="Puissance émise" value={fiber.txPower} unit="dBm" min={0} max={10} quality={txQuality(fiber.txPower, fiber.linkType)} />
                <Gauge label="Température" value={fiber.temperature} unit="°C" min={0} max={100} quality={tempQuality(fiber.temperature)} digits={0} />
                <Gauge
                  label="Tension"
                  value={fiber.voltage}
                  unit="V"
                  min={3}
                  max={3.6}
                  digits={2}
                  quality={fiber.voltage === null ? null : fiber.voltage < 3 || fiber.voltage > 3.5 ? { tone: "bad", label: "Hors norme" } : fiber.voltage < 3.1 || fiber.voltage > 3.4 ? { tone: "warn", label: "Limite" } : { tone: "ok", label: "Normale" }}
                />
              </div>
              <p className="px-5 pb-5 text-[12.5px] text-fg-3">
                Repères {fiber.linkType === "XGS-PON" ? "XGS-PON" : "GPON"} : une puissance reçue entre{" "}
                {fiber.linkType === "XGS-PON" ? "−24 et −13" : "−26 et −12"} dBm est idéale. En dehors, vérifie la prise optique et le cordon.
              </p>
            </Card>
          ) : null}
        </div>
      )}
    </>
  )
}
