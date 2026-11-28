import type { ReactNode } from "react"

export interface DonutSegment {
  key: string
  label: string
  value: number
  color: string
}

export function Donut({
  segments,
  size = 148,
  thickness = 16,
  center,
  ariaLabel,
}: {
  segments: DonutSegment[]
  size?: number
  thickness?: number
  center?: ReactNode
  ariaLabel: string
}) {
  const r = (size - thickness) / 2
  const c = 2 * Math.PI * r
  const total = segments.reduce((s, x) => s + x.value, 0)
  const gap = segments.filter((s) => s.value > 0).length > 1 ? 3 : 0
  let offset = 0
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={ariaLabel} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-2)" strokeWidth={thickness} />
        {total > 0
          ? segments.map((s) => {
              const len = (s.value / total) * c
              const dash = Math.max(0, len - gap)
              const el = (
                <circle
                  key={s.key}
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={thickness}
                  strokeDasharray={`${dash} ${c - dash}`}
                  strokeDashoffset={-offset}
                  strokeLinecap="butt"
                  style={{ transition: "stroke-dasharray 500ms ease, stroke-dashoffset 500ms ease" }}
                />
              )
              offset += len
              return el
            })
          : null}
      </svg>
      {center ? <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{center}</div> : null}
    </div>
  )
}
