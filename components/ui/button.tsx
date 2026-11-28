import { Button as SdkButton } from "@ui-sdk/react/button"
import type { ComponentProps } from "react"

import { cn } from "@/lib/format"

type Variant = "primary" | "secondary" | "ghost" | "danger" | "outline"
type Size = "sm" | "md" | "lg" | "icon" | "icon-sm"

const base =
  "inline-flex shrink-0 select-none items-center justify-center gap-2 rounded-[0.7rem] border-0 font-medium whitespace-nowrap transition-[background-color,color,box-shadow,opacity,scale] duration-150 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 data-disabled:cursor-not-allowed data-disabled:opacity-50 [&_svg]:size-4"

const variants: Record<Variant, string> = {
  primary: "bg-accent text-white shadow-[0_1px_2px_rgb(0_0_0/0.15)] hover:bg-[color-mix(in_oklab,var(--accent)_88%,black)]",
  secondary: "bg-surface-2 text-fg hover:bg-surface-3",
  ghost: "bg-transparent text-fg-2 hover:bg-surface-2 hover:text-fg",
  danger: "bg-[color-mix(in_oklab,var(--bad)_12%,transparent)] text-bad hover:bg-[color-mix(in_oklab,var(--bad)_18%,transparent)]",
  outline: "border border-line-strong bg-surface text-fg hover:bg-surface-2",
}

const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-[13px]",
  md: "h-9 px-3.5 text-sm",
  lg: "h-11 px-5 text-[15px]",
  icon: "size-9 p-0",
  "icon-sm": "size-8 p-0",
}

export function buttonClass(variant: Variant = "secondary", size: Size = "md", extra?: string) {
  return cn(base, variants[variant], sizes[size], extra)
}

type Props = Omit<ComponentProps<typeof SdkButton>, "className"> & {
  variant?: Variant
  size?: Size
  className?: string
}

export function Button({ variant = "secondary", size = "md", className, ...props }: Props) {
  return <SdkButton className={buttonClass(variant, size, className)} {...props} />
}
