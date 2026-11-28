"use client"

import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control"

import { cn } from "@/lib/format"

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
  size = "md",
}: {
  value: T
  onChange: (value: T) => void
  options: ReadonlyArray<{ value: T; label: React.ReactNode }>
  label: string
  className?: string
  size?: "sm" | "md"
}) {
  return (
    <SegmentedControl
      aria-label={label}
      value={value}
      onValueChange={(v) => {
        if (v) onChange(v as T)
      }}
      className={cn("max-w-full overflow-x-auto", className)}
    >
      <SegmentedControlIndicator />
      {options.map((o) => (
        <SegmentedControlItem
          key={o.value}
          value={o.value}
          className={cn(size === "sm" && "h-7! px-2.5! text-[12.5px]!", "flex-none gap-1.5 [&_svg]:size-3.5")}
        >
          {o.label}
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  )
}
