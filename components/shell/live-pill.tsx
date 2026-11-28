"use client"

import { ArrowDown, ArrowUp } from "lucide-react"

import { splitRate } from "@/lib/format"
import { useLiveSeries, wanKey, useLive } from "@/lib/live"

export function LivePill() {
  const live = useLive()
  const { current } = useLiveSeries(wanKey(live.interfaces))
  const down = splitRate(current?.down)
  const up = splitRate(current?.up)
  return (
    <div className="hidden items-center gap-3 rounded-full border border-line bg-surface px-3.5 py-1.5 text-[13px] shadow-card sm:flex" aria-label="Débit Internet en direct">
      <span className="flex items-center gap-1 tabular-nums">
        <ArrowDown aria-hidden className="size-3.5 text-down" strokeWidth={2.5} />
        <span className="font-semibold">{current ? down.value : "—"}</span>
        <span className="text-fg-3">{down.unit}</span>
      </span>
      <span className="h-3.5 w-px bg-line-strong" />
      <span className="flex items-center gap-1 tabular-nums">
        <ArrowUp aria-hidden className="size-3.5 text-up" strokeWidth={2.5} />
        <span className="font-semibold">{current ? up.value : "—"}</span>
        <span className="text-fg-3">{up.unit}</span>
      </span>
    </div>
  )
}
