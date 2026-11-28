"use client"

import { Globe, Router } from "lucide-react"
import { type ComponentType, type SVGProps, useEffect, useRef, useState } from "react"

import { formatRate } from "@/lib/format"

export interface TopologyBranch {
  key: string
  label: string
  sub: string
  icon: ComponentType<SVGProps<SVGSVGElement>>
  color: string
  rate: number
  muted?: boolean
}

function flowDuration(rate: number) {
  if (rate < 1000) return null
  const mbps = (rate * 8) / 1e6
  return Math.max(0.35, 2.6 - Math.log10(mbps + 1) * 0.9)
}

const ROW = 60

export function Topology({
  wanLabel,
  wanSub,
  wanRate,
  boxLabel,
  boxSub,
  branches,
}: {
  wanLabel: string
  wanSub: string
  wanRate: number
  boxLabel: string
  boxSub: string
  branches: TopologyBranch[]
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [W, setW] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const H = Math.max(200, branches.length * ROW + 24)
  const mid = H / 2
  const nodeW = Math.min(236, Math.max(170, W * 0.24))
  const nodeH = 46
  const brW = nodeW + 20
  const wanX = 1
  const brX = W - brW - 1
  const boxX = Math.round((wanX + nodeW + brX) / 2 - nodeW / 2 - Math.min(40, W * 0.03))
  const wanFlow = flowDuration(wanRate)

  return (
    <>
      <div ref={ref} className="hidden w-full md:block">
      {W > 0 ? (
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block" role="img" aria-label="Topologie du réseau">
        <defs>
          <style>{`@keyframes lbh-flow { to { stroke-dashoffset: -20; } } .lbh-flow { animation: lbh-flow linear infinite; } @media (prefers-reduced-motion: reduce) { .lbh-flow { animation: none; } }`}</style>
        </defs>

        <path d={`M${wanX + nodeW},${mid} L${boxX},${mid}`} stroke="var(--line-strong)" strokeWidth={2} fill="none" />
        {wanFlow ? (
          <path
            d={`M${wanX + nodeW},${mid} L${boxX},${mid}`}
            stroke="var(--down)"
            strokeWidth={2}
            fill="none"
            strokeDasharray="4 6"
            className="lbh-flow"
            style={{ animationDuration: `${wanFlow}s` }}
          />
        ) : null}

        {branches.map((b, i) => {
          const y = 12 + i * ROW + ROW / 2
          const d = `M${boxX + nodeW},${mid} C${boxX + nodeW + 30},${mid} ${brX - 30},${y} ${brX},${y}`
          const flow = flowDuration(b.rate)
          return (
            <g key={b.key}>
              <path d={d} stroke="var(--line-strong)" strokeWidth={1.5} fill="none" />
              {flow ? (
                <path
                  d={d}
                  stroke={b.color}
                  strokeWidth={1.75}
                  fill="none"
                  strokeDasharray="4 6"
                  className="lbh-flow"
                  style={{ animationDuration: `${flow}s` }}
                />
              ) : null}
            </g>
          )
        })}

        <Node x={wanX} y={mid - nodeH / 2} w={nodeW} h={nodeH} icon={Globe} color="var(--accent)" label={wanLabel} sub={wanSub} />
        <Node
          x={boxX}
          y={mid - nodeH / 2 - 4}
          w={nodeW}
          h={nodeH + 8}
          icon={Router}
          color="var(--fg)"
          label={boxLabel}
          sub={boxSub}
          strong
        />
        {branches.map((b, i) => (
          <Node
            key={b.key}
            x={brX}
            y={12 + i * ROW + (ROW - nodeH) / 2}
            w={brW}
            h={nodeH}
            icon={b.icon}
            color={b.color}
            label={b.label}
            sub={b.rate >= 1000 ? `${b.sub} · ${formatRate(b.rate)}` : b.sub}
            muted={b.muted}
          />
        ))}
      </svg>
      ) : null}
      </div>

      <ul className="grid gap-2 md:hidden">
        {branches.map((b) => {
          const Icon = b.icon
          return (
            <li key={b.key} className="flex items-center gap-3 rounded-xl bg-surface-2 px-3 py-2.5">
              <span
                className="inline-flex size-8 items-center justify-center rounded-lg"
                style={{ color: b.color, background: `color-mix(in oklab, ${b.color} 14%, transparent)` }}
              >
                <Icon className="size-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{b.label}</span>
                <span className="block truncate text-xs text-fg-2">{b.sub}</span>
              </span>
              <span className="text-xs font-medium tabular-nums text-fg-2">{b.rate >= 1000 ? formatRate(b.rate) : ""}</span>
            </li>
          )
        })}
      </ul>
    </>
  )
}

function Node({
  x,
  y,
  w,
  h,
  icon: Icon,
  color,
  label,
  sub,
  strong,
  muted,
}: {
  x: number
  y: number
  w: number
  h: number
  icon: ComponentType<SVGProps<SVGSVGElement>>
  color: string
  label: string
  sub: string
  strong?: boolean
  muted?: boolean
}) {
  return (
    <g opacity={muted ? 0.55 : 1}>
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={14}
        fill={strong ? "var(--surface-2)" : "var(--surface)"}
        stroke={strong ? "var(--line-strong)" : "var(--line)"}
      />
      <rect x={x + 9} y={y + h / 2 - 14} width={28} height={28} rx={8} fill={color} fillOpacity={0.13} />
      <Icon x={x + 16} y={y + h / 2 - 7} width={14} height={14} stroke={color} />
      <text x={x + 46} y={y + h / 2 - 3} className="fill-fg text-[12.5px] font-semibold">
        {label}
      </text>
      <text x={x + 46} y={y + h / 2 + 12} className="fill-fg-2 text-[11px] tabular-nums">
        {sub}
      </text>
    </g>
  )
}
