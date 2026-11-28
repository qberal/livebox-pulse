"use client"

import { useEffect, useId, useMemo, useRef, useState } from "react"

import { cn, formatRate, formatShortDay, formatTime } from "@/lib/format"

export interface SeriesPoint {
  t: number
  down: number
  up: number
}

type Key = "down" | "up"

const COLORS: Record<Key, string> = { down: "var(--down)", up: "var(--up)" }
const LABELS: Record<Key, string> = { down: "Réception", up: "Envoi" }

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)))
    ro.observe(el)
    setWidth(Math.floor(el.getBoundingClientRect().width))
    return () => ro.disconnect()
  }, [])
  return [ref, width] as const
}

function niceMax(v: number) {
  if (v <= 0) return 125_000 // 1 Mb/s
  const bits = v * 8
  const exp = Math.pow(10, Math.floor(Math.log10(bits)))
  const f = bits / exp
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10
  return (nice * exp) / 8
}

function monotonePath(pts: Array<[number, number]>) {
  const n = pts.length
  if (n === 0) return ""
  if (n === 1) return `M${pts[0][0]},${pts[0][1]}`
  const dx: number[] = []
  const slope: number[] = []
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1][0] - pts[i][0]
    slope[i] = dx[i] === 0 ? 0 : (pts[i + 1][1] - pts[i][1]) / dx[i]
  }
  const m: number[] = [slope[0]]
  for (let i = 1; i < n - 1; i++) {
    m[i] = slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2
  }
  m[n - 1] = slope[n - 2]
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) {
      m[i] = 0
      m[i + 1] = 0
      continue
    }
    const a = m[i] / slope[i]
    const b = m[i + 1] / slope[i]
    const s = a * a + b * b
    if (s > 9) {
      const tau = 3 / Math.sqrt(s)
      m[i] = tau * a * slope[i]
      m[i + 1] = tau * b * slope[i]
    }
  }
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3
    d += `C${(pts[i][0] + h).toFixed(1)},${(pts[i][1] + m[i] * h).toFixed(1)},${(pts[i + 1][0] - h).toFixed(1)},${(
      pts[i + 1][1] -
      m[i + 1] * h
    ).toFixed(1)},${pts[i + 1][0].toFixed(1)},${pts[i + 1][1].toFixed(1)}`
  }
  return d
}

function downsample(data: SeriesPoint[], target: number): SeriesPoint[] {
  if (data.length <= target || target < 2) return data
  const size = data.length / target
  const out: SeriesPoint[] = []
  for (let b = 0; b < target; b++) {
    const start = Math.floor(b * size)
    const end = Math.min(data.length, Math.floor((b + 1) * size))
    let down = 0
    let up = 0
    let maxDown = 0
    let maxUp = 0
    for (let i = start; i < end; i++) {
      down += data[i].down
      up += data[i].up
      maxDown = Math.max(maxDown, data[i].down)
      maxUp = Math.max(maxUp, data[i].up)
    }
    const count = Math.max(1, end - start)
    // Blend mean and peak so short bursts stay visible once zoomed out.
    out.push({
      t: data[Math.floor((start + end - 1) / 2)].t,
      down: (down / count) * 0.6 + maxDown * 0.4,
      up: (up / count) * 0.6 + maxUp * 0.4,
    })
  }
  return out
}

function segments(data: SeriesPoint[]) {
  if (data.length < 3) return [data]
  const gaps = data.slice(1).map((p, i) => p.t - data[i].t).sort((a, b) => a - b)
  const median = gaps[Math.floor(gaps.length / 2)] || 1
  const out: SeriesPoint[][] = [[]]
  for (let i = 0; i < data.length; i++) {
    if (i > 0 && data[i].t - data[i - 1].t > median * 4) out.push([])
    out[out.length - 1].push(data[i])
  }
  return out.filter((s) => s.length)
}

function timeTicks(min: number, max: number, width: number) {
  const span = max - min
  const count = Math.max(2, Math.floor(width / 110))
  const steps = [15e3, 30e3, 60e3, 120e3, 300e3, 600e3, 900e3, 1800e3, 3600e3, 7200e3, 10800e3, 21600e3, 43200e3, 86400e3]
  const step = steps.find((s) => span / s <= count) ?? 86400e3
  const offset = new Date(min).getTimezoneOffset() * 60e3
  const first = Math.ceil((min - offset) / step) * step + offset
  const ticks: number[] = []
  for (let t = first; t <= max; t += step) ticks.push(t)
  return { ticks, step }
}

export function AreaChart({
  data,
  height = 220,
  keys = ["down", "up"],
  mirror = false,
  domain,
  axes = true,
  className,
  emptyLabel = "En attente de données…",
  ariaLabel,
}: {
  data: SeriesPoint[]
  height?: number
  keys?: Key[]
  mirror?: boolean
  domain?: [number, number]
  axes?: boolean
  className?: string
  emptyLabel?: string
  ariaLabel: string
}) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const uid = useId().replace(/:/g, "")
  const [hover, setHover] = useState<number | null>(null)

  const padL = axes ? 58 : 0
  const padR = axes ? 8 : 0
  const padT = 10
  const padB = axes ? 24 : 2
  const innerW = Math.max(1, width - padL - padR)
  const innerH = Math.max(1, height - padT - padB)

  const sampled = useMemo(() => downsample(data, Math.max(2, Math.floor(innerW / 2))), [data, innerW])

  const xMin = domain?.[0] ?? sampled[0]?.t ?? 0
  const xMax = domain?.[1] ?? sampled.at(-1)?.t ?? 1
  const visible = useMemo(() => sampled.filter((p) => p.t >= xMin && p.t <= xMax), [sampled, xMin, xMax])

  const maxDown = keys.includes("down") ? Math.max(0, ...visible.map((p) => p.down)) : 0
  const maxUp = keys.includes("up") ? Math.max(0, ...visible.map((p) => p.up)) : 0
  const yMaxTop = niceMax(mirror ? maxDown : Math.max(maxDown, maxUp))
  const yMaxBottom = mirror ? niceMax(maxUp) : 0

  const baseY = mirror ? padT + innerH * 0.56 : padT + innerH
  const x = (t: number) => padL + ((t - xMin) / Math.max(1, xMax - xMin)) * innerW
  const y = (v: number, key: Key) => {
    if (!mirror) return padT + innerH - (v / yMaxTop) * innerH
    if (key === "down") return baseY - (v / yMaxTop) * (baseY - padT)
    return baseY + (v / (yMaxBottom || 1)) * (padT + innerH - baseY)
  }

  const keysKey = keys.join()
  const paths = useMemo(() => {
    const segs = segments(visible)
    return keys.map((key) => {
      let line = ""
      let area = ""
      for (const seg of segs) {
        const pts = seg.map((p) => [x(p.t), y(p[key], key)] as [number, number])
        const l = monotonePath(pts)
        line += l
        if (pts.length) area += `${l}L${pts.at(-1)![0].toFixed(1)},${baseY}L${pts[0][0].toFixed(1)},${baseY}Z`
      }
      return { key, line, area }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, keysKey, width, height, yMaxTop, yMaxBottom, mirror, xMin, xMax])

  const yTicks = mirror
    ? [
        { v: yMaxTop, key: "down" as Key },
        { v: yMaxTop / 2, key: "down" as Key },
        { v: yMaxBottom, key: "up" as Key },
      ]
    : [0.25, 0.5, 0.75, 1].map((f) => ({ v: yMaxTop * f, key: "down" as Key }))

  const { ticks: xTicks, step } = timeTicks(xMin, xMax, innerW)
  const multiDay = xMax - xMin > 36 * 3600e3

  const hovered = hover !== null ? visible[hover] : null

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    if (!visible.length) return
    const rect = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - rect.left
    const t = xMin + ((px - padL) / innerW) * (xMax - xMin)
    let lo = 0
    let hi = visible.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (visible[mid].t < t) lo = mid + 1
      else hi = mid
    }
    const i = lo > 0 && Math.abs(visible[lo - 1].t - t) < Math.abs(visible[lo].t - t) ? lo - 1 : lo
    setHover(i)
  }

  const readoutLeft = hovered ? x(hovered.t) : 0
  const flip = readoutLeft > width - 190

  return (
    <div ref={ref} className={cn("relative w-full select-none", className)} style={{ height }}>
      {width > 0 ? (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={ariaLabel}
          className="block touch-pan-y overflow-visible"
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={() => setHover(null)}
        >
          <defs>
            {keys.map((key) => (
              <linearGradient
                key={key}
                id={`g-${uid}-${key}`}
                x1="0"
                x2="0"
                y1={mirror && key === "up" ? "1" : "0"}
                y2={mirror && key === "up" ? "0" : "1"}
              >
                <stop offset="0%" stopColor={COLORS[key]} stopOpacity={0.32} />
                <stop offset="100%" stopColor={COLORS[key]} stopOpacity={0.02} />
              </linearGradient>
            ))}
          </defs>

          {axes
            ? yTicks.map((tick, i) => {
                const ty = y(tick.v, tick.key)
                return (
                  <g key={i}>
                    <line x1={padL} x2={width - padR} y1={ty} y2={ty} stroke="var(--line)" strokeDasharray="3 4" />
                    <text
                      x={padL - 10}
                      y={ty}
                      dy="0.32em"
                      textAnchor="end"
                      className="fill-fg-3 text-[10.5px] tabular-nums"
                    >
                      {formatRate(tick.v)}
                    </text>
                  </g>
                )
              })
            : null}
          <line x1={padL} x2={width - padR} y1={baseY} y2={baseY} stroke="var(--line-strong)" />

          {axes
            ? xTicks.map((t) => (
                <text
                  key={t}
                  x={x(t)}
                  y={height - 6}
                  textAnchor="middle"
                  className="fill-fg-3 text-[10.5px] tabular-nums"
                >
                  {multiDay && step >= 43200e3 ? formatShortDay(t) : formatTime(t, step < 60e3)}
                </text>
              ))
            : null}

          {paths.map((p) => (
            <g key={p.key}>
              <path d={p.area} fill={`url(#g-${uid}-${p.key})`} />
              <path
                d={p.line}
                fill="none"
                stroke={COLORS[p.key]}
                strokeWidth={1.75}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </g>
          ))}

          {hovered ? (
            <g pointerEvents="none">
              <line
                x1={x(hovered.t)}
                x2={x(hovered.t)}
                y1={padT}
                y2={padT + innerH}
                stroke="var(--fg-3)"
                strokeWidth={1}
                strokeDasharray="2 3"
              />
              {keys.map((key) => (
                <circle
                  key={key}
                  cx={x(hovered.t)}
                  cy={y(hovered[key], key)}
                  r={4}
                  fill="var(--surface)"
                  stroke={COLORS[key]}
                  strokeWidth={2}
                />
              ))}
            </g>
          ) : null}
        </svg>
      ) : null}

      {width > 0 && visible.length < 2 ? (
        <div className="absolute inset-0 flex items-center justify-center text-sm text-fg-3">{emptyLabel}</div>
      ) : null}

      {hovered ? (
        <div
          aria-hidden
          className="popup-surface pointer-events-none absolute top-1 z-10 min-w-40 px-3 py-2 text-xs"
          style={{ left: flip ? readoutLeft - 12 : readoutLeft + 12, transform: flip ? "translateX(-100%)" : undefined }}
        >
          <div className="mb-1.5 font-medium text-fg-2 tabular-nums">
            {multiDay ? `${formatShortDay(hovered.t)} · ` : ""}
            {formatTime(hovered.t, xMax - xMin < 3 * 3600e3)}
          </div>
          {keys.map((key) => (
            <div key={key} className="flex items-center justify-between gap-4 py-0.5">
              <span className="flex items-center gap-1.5 text-fg-2">
                <span className="size-2 rounded-full" style={{ background: COLORS[key] }} />
                {LABELS[key]}
              </span>
              <span className="font-semibold tabular-nums">{formatRate(hovered[key])}</span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}

export function Sparkline({
  data,
  keyName = "down",
  height = 36,
  className,
  domain,
}: {
  data: SeriesPoint[]
  keyName?: Key
  height?: number
  className?: string
  domain?: [number, number]
}) {
  const [ref, width] = useWidth<HTMLDivElement>()
  const uid = useId().replace(/:/g, "")
  const max = niceMax(Math.max(0, ...data.map((p) => p[keyName])))
  const xMin = domain?.[0] ?? data[0]?.t ?? 0
  const xMax = domain?.[1] ?? data.at(-1)?.t ?? 1
  const pts = data
    .filter((p) => p.t >= xMin)
    .map(
      (p) =>
        [((p.t - xMin) / Math.max(1, xMax - xMin)) * width, height - 2 - (p[keyName] / max) * (height - 4)] as [
          number,
          number,
        ],
    )
  const line = monotonePath(pts)
  const area = pts.length ? `${line}L${pts.at(-1)![0]},${height}L${pts[0][0]},${height}Z` : ""
  return (
    <div ref={ref} className={cn("w-full", className)} style={{ height }} aria-hidden>
      {width > 0 && pts.length > 1 ? (
        <svg width={width} height={height} className="block overflow-visible">
          <defs>
            <linearGradient id={`s-${uid}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={COLORS[keyName]} stopOpacity={0.28} />
              <stop offset="100%" stopColor={COLORS[keyName]} stopOpacity={0} />
            </linearGradient>
          </defs>
          <path d={area} fill={`url(#s-${uid})`} />
          <path d={line} fill="none" stroke={COLORS[keyName]} strokeWidth={1.5} strokeLinejoin="round" />
        </svg>
      ) : null}
    </div>
  )
}
