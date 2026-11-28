"use client"

import { Radio, RadioGroup, RadioIndicator } from "@ui-sdk/react/radio"
import { Cable, Globe, Network, UsersRound, Wifi } from "lucide-react"
import { useMemo, useState } from "react"

import { AreaChart, Sparkline, type SeriesPoint } from "@/components/charts/area-chart"
import { PageHeader } from "@/components/shell/app-shell"
import { Card, Skeleton } from "@/components/ui/card"
import { Segmented } from "@/components/ui/segmented"
import { errorMessage, useInterfaceHistory } from "@/lib/api"
import { cn, formatBytes, formatRate, splitRate } from "@/lib/format"
import { useBackfilledSeries, useLive } from "@/lib/live"
import type { InterfaceInfo } from "@/lib/types"

type Range = "live" | "1" | "6" | "24" | "72"

const RANGES: ReadonlyArray<{ value: Range; label: React.ReactNode }> = [
  {
    value: "live",
    label: (
      <span className="inline-flex items-center gap-1.5">
        <span className="live-dot size-1.5 rounded-full bg-ok text-ok" /> Direct
      </span>
    ),
  },
  { value: "1", label: "1 h" },
  { value: "6", label: "6 h" },
  { value: "24", label: "24 h" },
  { value: "72", label: "3 jours" },
]

const KIND_ICON = { wan: Globe, lan: Network, eth: Cable, wifi: Wifi, guest: UsersRound }
const LIVE_WINDOW = 30 * 60 * 1000

function stats(points: SeriesPoint[]) {
  let peakDown = 0
  let peakUp = 0
  let volDown = 0
  let volUp = 0
  let sumDown = 0
  let sumUp = 0
  for (let i = 0; i < points.length; i++) {
    const p = points[i]
    peakDown = Math.max(peakDown, p.down)
    peakUp = Math.max(peakUp, p.up)
    sumDown += p.down
    sumUp += p.up
    if (i > 0) {
      const dt = (p.t - points[i - 1].t) / 1000
      if (dt > 0 && dt < 600) {
        volDown += p.down * dt
        volUp += p.up * dt
      }
    }
  }
  const n = Math.max(1, points.length)
  return { peakDown, peakUp, avgDown: sumDown / n, avgUp: sumUp / n, volDown, volUp }
}

function Stat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="bg-surface px-5 py-3.5">
      <p className="flex items-center gap-1.5 text-xs text-fg-3">
        <span className="size-1.5 rounded-full" style={{ background: color }} />
        {label}
      </p>
      <p className="mt-0.5 text-[17px] font-semibold tabular-nums">{value}</p>
    </div>
  )
}

function InterfaceCard({ intf, series }: { intf: InterfaceInfo; series: SeriesPoint[] }) {
  const Icon = KIND_ICON[intf.kind]
  const cur = series.at(-1)
  const end = cur?.t ?? 0
  return (
    <label className="card relative flex cursor-pointer flex-col gap-2 p-3.5 transition-[box-shadow,background-color] hover:bg-surface-2/60 has-data-checked:ring-2 has-data-checked:ring-accent">
      <span className="flex items-center gap-2 pr-6">
        <Icon aria-hidden className="size-4 shrink-0 text-fg-3" />
        <span className="truncate text-[13.5px] font-medium">{intf.name}</span>
      </span>
      <Radio
        value={intf.key}
        className="absolute top-3.5 right-3.5 size-4 rounded-full border border-line-strong bg-surface data-checked:border-accent data-checked:bg-accent"
      >
        <RadioIndicator className="size-1.5 rounded-full bg-white before:hidden" />
      </Radio>
      <span className="flex items-baseline gap-3 text-[12.5px] tabular-nums">
        <span>
          <span className="text-down">↓</span> {cur ? formatRate(cur.down) : "—"}
        </span>
        <span className="text-fg-3">
          <span className="text-up">↑</span> {cur ? formatRate(cur.up) : "—"}
        </span>
      </span>
      <Sparkline data={series} height={30} domain={end ? [end - 5 * 60 * 1000, end] : undefined} />
    </label>
  )
}

export default function TrafficPage() {
  const live = useLive()
  const [selected, setSelected] = useState<string | null>(null)
  const [range, setRange] = useState<Range>("live")
  const key = selected ?? live.interfaces[0]?.key ?? null
  const intf = live.interfaces.find((i) => i.key === key) ?? null
  const historyHours = range === "live" ? null : Number(range)
  const { data: history, error, isLoading } = useInterfaceHistory(
    historyHours && intf?.historyId ? intf.key : null,
    historyHours ?? 1,
  )

  const seriesByKey = useMemo(() => {
    const map: Record<string, SeriesPoint[]> = {}
    for (const p of live.points) {
      for (const [k, [down, up]] of Object.entries(p.rates)) (map[k] ??= []).push({ t: p.t, down, up })
    }
    return map
  }, [live.points])

  const now = live.points.at(-1)?.t ?? 0
  const { series: liveSeries } = useBackfilledSeries(intf, LIVE_WINDOW)
  const data = range === "live" ? liveSeries : (history ?? [])
  const s = stats(data)
  const cur = liveSeries.at(-1)
  const noHistory = range !== "live" && intf && !intf.historyId

  return (
    <>
      <PageHeader title="Trafic" subtitle="Débits mesurés par la Livebox, interface par interface" />

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-4 px-5 pt-5">
          <div className="min-w-0">
            <p className="text-[13px] text-fg-2">{intf?.name ?? "Interface"}</p>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-6 gap-y-1 tabular-nums">
              {(["down", "up"] as const).map((k) => {
                const r = splitRate(cur?.[k])
                return (
                  <span key={k} className="flex items-baseline gap-1.5">
                    <span className={cn("text-lg font-semibold", k === "down" ? "text-down" : "text-up")}>{k === "down" ? "↓" : "↑"}</span>
                    <span className="text-[30px] leading-none font-semibold tracking-[-0.03em]">{cur ? r.value : "—"}</span>
                    <span className="text-sm text-fg-3">{r.unit}</span>
                  </span>
                )
              })}
            </div>
          </div>
          <Segmented<Range> label="Période" value={range} onChange={setRange} options={RANGES} />
        </div>

        <div className="px-2 pt-5 pb-2 sm:px-3">
          {noHistory ? (
            <div className="flex h-[300px] items-center justify-center text-sm text-fg-3">
              La Livebox ne conserve pas d’historique pour cette interface. Passe en « Direct ».
            </div>
          ) : range !== "live" && isLoading && !history ? (
            <Skeleton className="mx-3 h-[300px]" />
          ) : (
            <AreaChart
              data={data}
              height={300}
              domain={range === "live" && now ? [now - LIVE_WINDOW, now] : undefined}
              ariaLabel={`Débit de ${intf?.name ?? "l’interface"}`}
              emptyLabel={
                range === "live"
                  ? "Mesure en cours… le graphe se remplit en direct."
                  : error
                    ? errorMessage(error)
                    : "Aucune mesure sur cette période"
              }
            />
          )}
        </div>

        <div className="grid grid-cols-2 gap-px border-t border-line bg-line md:grid-cols-6">
          <Stat label="Pic réception" value={formatRate(s.peakDown)} color="var(--down)" />
          <Stat label="Moyenne réception" value={formatRate(s.avgDown)} color="var(--down)" />
          <Stat label="Volume reçu" value={formatBytes(s.volDown)} color="var(--down)" />
          <Stat label="Pic envoi" value={formatRate(s.peakUp)} color="var(--up)" />
          <Stat label="Moyenne envoi" value={formatRate(s.avgUp)} color="var(--up)" />
          <Stat label="Volume envoyé" value={formatBytes(s.volUp)} color="var(--up)" />
        </div>
      </Card>

      <h2 className="mt-8 mb-3 text-[15px] font-semibold">Interfaces</h2>
      {live.interfaces.length ? (
        <RadioGroup
          aria-label="Interface affichée"
          value={key}
          onValueChange={(v) => v && setSelected(v)}
          className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4"
        >
          {live.interfaces.map((i) => (
            <InterfaceCard key={i.key} intf={i} series={seriesByKey[i.key] ?? []} />
          ))}
        </RadioGroup>
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      )}
    </>
  )
}
