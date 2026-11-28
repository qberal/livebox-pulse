"use client"

import { PhoneIncoming, PhoneMissed, PhoneOff, PhoneOutgoing } from "lucide-react"
import { useMemo, useState } from "react"

import { PageHeader } from "@/components/shell/app-shell"
import { Badge, Card, EmptyState, IconTile, Skeleton } from "@/components/ui/card"
import { Segmented } from "@/components/ui/segmented"
import { errorMessage, usePhone } from "@/lib/api"
import { formatCallDuration, formatDay, formatPhone, formatTime } from "@/lib/format"
import type { CallEntry } from "@/lib/types"

type Filter = "all" | "missed" | "incoming" | "outgoing"

const TYPE = {
  incoming: { label: "Reçu", icon: PhoneIncoming, color: "var(--ok)" },
  outgoing: { label: "Émis", icon: PhoneOutgoing, color: "var(--accent)" },
  missed: { label: "Manqué", icon: PhoneMissed, color: "var(--bad)" },
} as const

export default function PhonePage() {
  const { data, error } = usePhone()
  const [filter, setFilter] = useState<Filter>("all")

  const calls = useMemo(() => data?.calls ?? [], [data])
  const counts = {
    all: calls.length,
    missed: calls.filter((c) => c.type === "missed").length,
    incoming: calls.filter((c) => c.type === "incoming").length,
    outgoing: calls.filter((c) => c.type === "outgoing").length,
  }
  const totalTalk = calls.reduce((s, c) => s + c.duration, 0)

  const days = useMemo(() => {
    const groups = new Map<string, CallEntry[]>()
    for (const c of calls.filter((x) => filter === "all" || x.type === filter)) {
      const t = Date.parse(c.at)
      const key = Number.isFinite(t) ? new Date(t).toDateString() : "?"
      groups.set(key, [...(groups.get(key) ?? []), c])
    }
    return [...groups.entries()]
  }, [calls, filter])

  return (
    <>
      <PageHeader
        title="Téléphone"
        subtitle={data ? `${calls.length} appel${calls.length > 1 ? "s" : ""} dans le journal` : error ? errorMessage(error) : "Chargement…"}
      />

      <div className="grid gap-4 md:grid-cols-4">
        {data ? (
          <>
            {data.lines
              .filter((l) => l.enabled || l.number)
              .map((l) => (
                <Card key={l.name} className="p-4.5 md:col-span-1">
                  <p className="text-[13px] text-fg-2">Ligne {l.name.replace(/^LINE/i, "")}</p>
                  <p className="mt-1 text-[17px] font-semibold tabular-nums">{l.number ? formatPhone(l.number) : "—"}</p>
                  <Badge tone={l.status === "Up" ? "ok" : "neutral"} className="mt-2">
                    {l.status === "Up" ? "En service" : (l.status ?? "Inactive")}
                  </Badge>
                </Card>
              ))}
            {(["missed", "incoming", "outgoing"] as const).map((t) => {
              const meta = TYPE[t]
              const Icon = meta.icon
              return (
                <Card key={t} className="flex items-center gap-3 p-4.5">
                  <IconTile color={meta.color}>
                    <Icon aria-hidden />
                  </IconTile>
                  <div>
                    <p className="text-[13px] text-fg-2">{t === "missed" ? "Manqués" : t === "incoming" ? "Reçus" : "Émis"}</p>
                    <p className="text-[20px] font-semibold tabular-nums">{counts[t]}</p>
                  </div>
                </Card>
              )
            })}
          </>
        ) : (
          Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-24" />)
        )}
      </div>

      <div className="mt-6 mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold">
          Journal des appels
          {totalTalk ? <span className="ml-2 text-[13px] font-normal text-fg-3">· {formatCallDuration(totalTalk)} de conversation</span> : null}
        </h2>
        <Segmented<Filter>
          label="Filtrer les appels"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "Tous" },
            { value: "missed", label: "Manqués" },
            { value: "incoming", label: "Reçus" },
            { value: "outgoing", label: "Émis" },
          ]}
        />
      </div>

      <Card className="p-2">
        {!data ? (
          <div className="grid gap-2 p-2">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : days.length === 0 ? (
          <EmptyState icon={<PhoneOff />} title="Aucun appel">
            Le journal est vide pour ce filtre.
          </EmptyState>
        ) : (
          days.map(([day, list]) => (
            <section key={day} aria-label={day}>
              <h3 className="px-3 pt-4 pb-1.5 text-xs font-semibold tracking-wide text-fg-3 uppercase first-letter:uppercase">
                {list[0].at ? formatDay(Date.parse(list[0].at)) : "Date inconnue"}
              </h3>
              <ul>
                {list.map((c) => {
                  const meta = TYPE[c.type]
                  const Icon = meta.icon
                  return (
                    <li key={c.id} className="flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-surface-2">
                      <IconTile color={meta.color} className="size-8 rounded-full [&_svg]:size-4">
                        <Icon aria-label={meta.label} />
                      </IconTile>
                      <div className="min-w-0 flex-1">
                        <p className={`truncate text-[14.5px] font-medium ${c.type === "missed" ? "text-bad" : ""}`}>
                          {c.name ?? (c.number === "Numéro masqué" ? c.number : formatPhone(c.number))}
                        </p>
                        <p className="truncate text-[12.5px] text-fg-3 tabular-nums">
                          {c.name ? `${formatPhone(c.number)} · ` : ""}
                          {meta.label}
                        </p>
                      </div>
                      <div className="text-right text-[13px] tabular-nums">
                        <p>{c.at ? formatTime(Date.parse(c.at)) : "—"}</p>
                        <p className="text-fg-3">{formatCallDuration(c.duration)}</p>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))
        )}
      </Card>
    </>
  )
}
