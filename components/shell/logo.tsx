import { cn } from "@/lib/format"

/** The Livebox Pulse mark: a heartbeat line, the box's traffic in real time. */
export function LogoMark({ className }: { className?: string }) {
  // The gradient is CSS, not an SVG <linearGradient>: an id shared by several marks breaks
  // when the first one sits in a hidden subtree (the sidebar on mobile).
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-[25%] bg-[linear-gradient(135deg,#ff9a2e,#ff4f1f)]",
        className,
      )}
    >
      <svg viewBox="0 0 64 64" className="size-full">
        <path
          d="M11 34h9l5-11 8 22 6-15 3 4h11"
          fill="none"
          stroke="#fff"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  )
}
