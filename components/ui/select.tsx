"use client"

import { Select, SelectContent, SelectItem, SelectItemIndicator, SelectTrigger, SelectValue } from "@ui-sdk/react/select"
import { Check, ChevronsUpDown } from "lucide-react"

import { cn } from "@/lib/format"

export const popupItemClass =
  "flex cursor-default items-center gap-2.5 rounded-[0.55rem] px-2.5 py-2 text-sm outline-none select-none data-highlighted:bg-surface-2 data-disabled:opacity-45 [&_svg]:size-4"

export function AppSelect<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
  name,
}: {
  value: T
  onChange: (value: T) => void
  options: ReadonlyArray<{ value: T; label: string; hint?: string }>
  label: string
  className?: string
  name?: string
}) {
  return (
    <Select<T>
      items={options.map((o) => ({ value: o.value, label: o.label }))}
      value={value}
      name={name}
      onValueChange={(v) => {
        if (v) onChange(v)
      }}
    >
      <SelectTrigger
        aria-label={label}
        className={cn(
          "inline-flex h-9 min-w-36 items-center justify-between gap-2 rounded-[0.7rem] border border-line bg-surface-2 px-3 text-sm font-medium before:hidden after:hidden hover:bg-surface-3 data-open:bg-surface-3",
          className,
        )}
      >
        <span className="truncate">
          <SelectValue />
        </span>
        <ChevronsUpDown aria-hidden className="size-3.5 text-fg-3" />
      </SelectTrigger>
      <SelectContent
        sideOffset={6}
        className="popup-surface pop-anim max-h-(--available-height) min-w-(--anchor-width) overflow-y-auto p-1.5"
      >
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} label={o.label} className={popupItemClass}>
            <span className="flex-1 truncate">{o.label}</span>
            {o.hint ? <span className="text-xs text-fg-3">{o.hint}</span> : null}
            <SelectItemIndicator className="text-accent before:hidden">
              <Check aria-hidden />
            </SelectItemIndicator>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
