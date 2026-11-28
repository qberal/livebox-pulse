"use client"

import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-sdk/react/tooltip"
import type { ReactElement, ReactNode } from "react"

/** Wraps a focusable element (usually a ui-sdk Button) with a text tooltip. */
export function Tip({ label, children, side = "top" }: { label: string; children: ReactElement; side?: "top" | "bottom" | "left" | "right" }) {
  return (
    <Tooltip delay={350}>
      <TooltipTrigger render={children} />
      <TooltipContent side={side} sideOffset={6} className="fade-anim">
        {label}
      </TooltipContent>
    </Tooltip>
  )
}

export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Tooltip delay={200} toggleable>
      <TooltipTrigger aria-label={label} className="inline-flex cursor-help items-center text-fg-3 hover:text-fg-2">
        {children}
      </TooltipTrigger>
      <TooltipContent sideOffset={6} className="fade-anim max-w-64">
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
