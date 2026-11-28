import { cn } from "@/lib/format"

/** The Lucarne mark: a dormer window, "a small window onto your box". */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden className={cn("shrink-0", className)}>
      <defs>
        <linearGradient id="lucarne-mark" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ff9a2e" />
          <stop offset="1" stopColor="#ff4f1f" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#lucarne-mark)" />
      <path
        d="M19 49V31a13 13 0 0 1 26 0v18z"
        fill="#fff"
        fillOpacity=".16"
        stroke="#fff"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path d="M32 18.5V49M19 34.5h26" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" />
    </svg>
  )
}
