import { cn } from "@/lib/format"

/** The Livebox Pulse mark: a heartbeat line, the box's traffic in real time. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden className={cn("shrink-0", className)}>
      <defs>
        <linearGradient id="livebox-pulse-mark" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ff9a2e" />
          <stop offset="1" stopColor="#ff4f1f" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#livebox-pulse-mark)" />
      <path
        d="M11 34h9l5-11 8 22 6-15 3 4h11"
        fill="none"
        stroke="#fff"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
