import type { ReactNode } from "react"

import { cn } from "@/lib/format"

export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("card", className)} {...rest}>
      {children}
    </div>
  )
}

export function CardHeader({
  title,
  subtitle,
  icon,
  actions,
  className,
}: {
  title: ReactNode
  subtitle?: ReactNode
  icon?: ReactNode
  actions?: ReactNode
  className?: string
}) {
  return (
    <div className={cn("flex items-start justify-between gap-3 px-5 pt-4.5", className)}>
      <div className="flex min-w-0 items-center gap-3">
        {icon}
        <div className="min-w-0">
          <h2 className="truncate text-[15px] font-semibold tracking-[-0.01em]">{title}</h2>
          {subtitle ? <p className="mt-0.5 truncate text-[13px] text-fg-2">{subtitle}</p> : null}
        </div>
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  )
}

export function IconTile({ children, color, className }: { children: ReactNode; color: string; className?: string }) {
  return (
    <span
      className={cn("inline-flex size-9 shrink-0 items-center justify-center rounded-[0.7rem] [&_svg]:size-[18px]", className)}
      style={{ color, background: `color-mix(in oklab, ${color} 14%, transparent)` }}
    >
      {children}
    </span>
  )
}

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode
  tone?: "neutral" | "ok" | "warn" | "bad" | "accent" | "down" | "up"
  className?: string
}) {
  const color =
    tone === "neutral" ? "var(--fg-2)" : tone === "accent" ? "var(--accent)" : `var(--${tone})`
  return (
    <span
      className={cn(
        "inline-flex h-5.5 items-center gap-1 rounded-full px-2 text-[11.5px] font-medium whitespace-nowrap [&_svg]:size-3",
        className,
      )}
      style={{ color, background: `color-mix(in oklab, ${color} ${tone === "neutral" ? 10 : 13}%, transparent)` }}
    >
      {children}
    </span>
  )
}

export function StatusDot({ tone = "ok", pulse = false }: { tone?: "ok" | "warn" | "bad" | "off"; pulse?: boolean }) {
  const color = tone === "off" ? "var(--fg-3)" : `var(--${tone})`
  return (
    <span
      aria-hidden
      className={cn("inline-block size-2 shrink-0 rounded-full", pulse && "live-dot")}
      style={{ background: color, color }}
    />
  )
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("skeleton", className)} />
}

export function KeyValue({ label, children, mono }: { label: ReactNode; children: ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5 text-sm">
      <dt className="shrink-0 text-fg-2">{label}</dt>
      <dd className={cn("min-w-0 truncate text-right", mono && "font-mono text-[13px]")}>{children}</dd>
    </div>
  )
}

export function EmptyState({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      <span className="mb-1 inline-flex size-11 items-center justify-center rounded-2xl bg-surface-2 text-fg-3 [&_svg]:size-5">
        {icon}
      </span>
      <p className="text-[15px] font-medium">{title}</p>
      {children ? <div className="max-w-sm text-sm text-fg-2">{children}</div> : null}
    </div>
  )
}
