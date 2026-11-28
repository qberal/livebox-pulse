"use client"

import { usePreference } from "@ui-sdk/react/preferences"
import { Monitor, Moon, Sun } from "lucide-react"

import { Segmented } from "@/components/ui/segmented"
import { colorScheme } from "@/lib/preferences"

type Scheme = "system" | "light" | "dark"

export function ThemeToggle() {
  const { value } = usePreference(colorScheme)
  return (
    <Segmented<Scheme>
      label="Apparence"
      size="sm"
      value={(value as Scheme) ?? "system"}
      onChange={(v) => colorScheme.set(v)}
      className="w-full [&>[data-slot=segmented-control-item]]:flex-1!"
      options={[
        { value: "system", label: <Monitor aria-label="Système" /> },
        { value: "light", label: <Sun aria-label="Clair" /> },
        { value: "dark", label: <Moon aria-label="Sombre" /> },
      ]}
    />
  )
}
