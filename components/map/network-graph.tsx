"use client"

import { Minus } from "lucide-react"
import { useEffect, useMemo, useRef } from "react"

import { cn, formatRate } from "@/lib/format"
import type { LiveState } from "@/lib/live"
import type { TopoLink, TopoNode } from "@/lib/types"

import { layout, NODE_H, NODE_W, nodeRate, nodeVisual, type Placed } from "./model"

const LINK_STYLE: Record<TopoLink, { stroke: string; width: number; dash?: string; cap?: "round" }> = {
  fiber: { stroke: "var(--accent)", width: 2.5 },
  ethernet: { stroke: "var(--line-strong)", width: 1.75 },
  internal: { stroke: "var(--line-strong)", width: 1.75 },
  wifi: { stroke: "var(--line-strong)", width: 1.75, dash: "5 5" },
  plc: { stroke: "#d97706", width: 2.5, dash: "0.5 6", cap: "round" },
}

function flowDuration(bytesPerSecond: number) {
  if (bytesPerSecond < 2000) return null
  const mbps = (bytesPerSecond * 8) / 1e6
  return Math.max(0.35, 2.6 - Math.log10(mbps + 1) * 0.9)
}

function edgePath(a: Placed, b: Placed) {
  const x1 = a.x + NODE_W
  const y1 = a.y + NODE_H / 2
  const x2 = b.x
  const y2 = b.y + NODE_H / 2
  const trunk = x1 + 30
  const mid = { x: (trunk + x2) / 2, y: y2 }
  if (Math.abs(y2 - y1) < 1) return { d: `M${x1},${y1} H${x2}`, mid }
  const dir = y2 > y1 ? 1 : -1
  const r = Math.min(12, Math.abs(y2 - y1) / 2)
  return {
    d: `M${x1},${y1} H${trunk - r} Q${trunk},${y1} ${trunk},${y1 + dir * r} V${y2 - dir * r} Q${trunk},${y2} ${trunk + r},${y2} H${x2}`,
    mid,
  }
}

function Node({
  p,
  live,
  highlighted,
  dimmed,
  onToggle,
  onOpen,
}: {
  p: Placed
  live: LiveState
  highlighted: boolean
  dimmed: boolean
  onToggle: (id: string) => void
  onOpen: (n: TopoNode) => void
}) {
  const n = p.node
  const { icon: Icon, color } = nodeVisual(n)
  const rate = nodeRate(n, live)
  const total = rate ? rate[0] + rate[1] : 0
  const isDevice = !!n.mac
  const strong = n.kind === "box" || n.kind === "internet"
  const sub = total >= 1000 ? `↓ ${formatRate(rate![0])}  ↑ ${formatRate(rate![1])}` : !n.active && isDevice ? "Hors ligne" : n.sub

  return (
    <div
      data-node-id={n.id}
      className={cn("absolute transition-opacity duration-200", dimmed && "opacity-35")}
      style={{ left: p.x, top: p.y, width: NODE_W, height: NODE_H }}
    >
      <button
        type="button"
        onClick={() => (isDevice || !p.childCount ? onOpen(n) : onToggle(n.id))}
        title={n.label}
        className={cn(
          "flex h-full w-full items-center gap-2.5 rounded-[0.9rem] border px-2.5 text-left shadow-card transition-[box-shadow,translate,border-color] hover:-translate-y-px hover:shadow-pop",
          strong ? "border-line-strong bg-surface-2" : "border-line bg-surface",
          !n.active && isDevice && "border-dashed",
          highlighted && "border-accent ring-3 ring-[color-mix(in_oklab,var(--accent)_35%,transparent)]",
        )}
      >
        <span
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-[0.6rem]"
          style={{
            color: n.active || !isDevice ? color : "var(--fg-3)",
            background: `color-mix(in oklab, ${n.active || !isDevice ? color : "var(--fg-3)"} 14%, transparent)`,
          }}
        >
          <Icon aria-hidden className="size-4" />
        </span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className={cn("block truncate text-[13px] font-semibold", !n.active && isDevice && "text-fg-2")}>{n.label}</span>
          <span className="mt-0.5 block truncate text-[11.5px] text-fg-3 tabular-nums">{sub ?? " "}</span>
        </span>
        {isDevice ? (
          <span
            aria-hidden
            className="size-1.5 shrink-0 rounded-full"
            style={{ background: n.active ? "var(--ok)" : "var(--surface-3)" }}
          />
        ) : null}
      </button>
      {p.childCount && n.kind !== "internet" ? (
        <button
          type="button"
          aria-expanded={p.open}
          aria-label={`${p.open ? "Replier" : "Déplier"} ${n.label}`}
          onClick={() => onToggle(n.id)}
          className={cn(
            "absolute top-1/2 -right-3 z-10 inline-flex h-6 min-w-6 -translate-y-1/2 items-center justify-center rounded-full border px-1.5 text-[11px] font-semibold tabular-nums shadow-card transition-colors",
            p.open
              ? "border-line-strong bg-surface text-fg-2 hover:bg-surface-2"
              : "border-accent bg-accent text-white hover:bg-[color-mix(in_oklab,var(--accent)_85%,black)]",
          )}
        >
          {p.open ? <Minus aria-hidden className="size-3" strokeWidth={3} /> : p.hidden || p.childCount}
        </button>
      ) : null}
    </div>
  )
}

export function NetworkGraph({
  root,
  expanded,
  showOffline,
  live,
  zoom,
  highlight,
  focusId,
  onToggle,
  onOpen,
}: {
  root: TopoNode
  expanded: Set<string>
  showOffline: boolean
  live: LiveState
  zoom: number
  highlight: Set<string>
  focusId: string | null
  onToggle: (id: string) => void
  onOpen: (n: TopoNode) => void
}) {
  const viewport = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null)
  const { placed, edges, width, height } = useMemo(() => layout(root, expanded, showOffline), [root, expanded, showOffline])

  useEffect(() => {
    const el = viewport.current
    const target = focusId ? placed.find((p) => p.node.id === focusId) : null
    if (!el || !target) return
    el.scrollTo({
      left: (target.x + NODE_W / 2) * zoom - el.clientWidth / 2,
      top: (target.y + NODE_H / 2) * zoom - el.clientHeight / 2,
      behavior: "smooth",
    })
  }, [focusId, placed, zoom])

  const searching = highlight.size > 0

  return (
    <div
      ref={viewport}
      data-graph-viewport
      style={{ height: `min(${Math.ceil(height * zoom) + 4}px, calc(100dvh - 15rem))` }}
      className="relative min-h-80 cursor-grab overflow-auto overscroll-contain rounded-[1.125rem] border border-line bg-[radial-gradient(circle,var(--line)_1px,transparent_1px)] [background-size:22px_22px] active:cursor-grabbing"
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest("button") || e.button !== 0) return
        const el = viewport.current!
        drag.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop, moved: false }
        el.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d) return
        const el = viewport.current!
        el.scrollLeft = d.left - (e.clientX - d.x)
        el.scrollTop = d.top - (e.clientY - d.y)
      }}
      onPointerUp={() => {
        drag.current = null
      }}
      onPointerCancel={() => {
        drag.current = null
      }}
    >
      <div style={{ width: width * zoom, height: height * zoom }}>
        <div className="relative origin-top-left" style={{ width, height, transform: `scale(${zoom})` }}>
          <svg width={width} height={height} className="absolute inset-0" aria-hidden>
            {edges.map(({ from, to }) => {
              const style = LINK_STYLE[to.node.link]
              const { d, mid } = edgePath(from, to)
              const rate = nodeRate(to.node, live)
              const flow = rate ? flowDuration(rate[0] + rate[1]) : null
              const faded = searching && !highlight.has(to.node.id) && !highlight.has(from.node.id)
              return (
                <g key={`${from.node.id}>${to.node.id}`} opacity={faded ? 0.35 : !to.node.active && to.node.mac ? 0.5 : 1}>
                  <path
                    d={d}
                    fill="none"
                    stroke={style.stroke}
                    strokeWidth={style.width}
                    strokeDasharray={style.dash}
                    strokeLinecap={style.cap}
                  />
                  {flow ? (
                    <path
                      d={d}
                      fill="none"
                      stroke={to.node.link === "plc" ? "#f59e0b" : "var(--down)"}
                      strokeWidth={style.width}
                      strokeDasharray="4 8"
                      className="flow-line"
                      style={{ animationDuration: `${flow}s` }}
                    />
                  ) : null}
                  {to.node.link === "plc" ? (
                    <g transform={`translate(${mid.x},${mid.y})`}>
                      <rect x={-15} y={-9} width={30} height={18} rx={9} fill="var(--surface)" stroke="#d97706" strokeWidth={1} />
                      <text textAnchor="middle" dy="0.35em" className="fill-warn text-[9.5px] font-bold">
                        CPL
                      </text>
                    </g>
                  ) : null}
                </g>
              )
            })}
          </svg>
          {placed.map((p) => (
            <Node
              key={p.node.id}
              p={p}
              live={live}
              highlighted={highlight.has(p.node.id)}
              dimmed={searching && !highlight.has(p.node.id)}
              onToggle={onToggle}
              onOpen={onOpen}
            />
          ))}
        </div>
      </div>
    </div>
  )
}
