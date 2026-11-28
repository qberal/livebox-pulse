import {
  BookOpen,
  Bot,
  Camera,
  Car,
  Cpu,
  Gamepad2,
  HardDrive,
  Headphones,
  HouseWifi,
  Laptop,
  Lightbulb,
  Monitor,
  Plug,
  PlugZap,
  Printer,
  Radio,
  Server,
  Smartphone,
  Speaker,
  Tablet,
  Thermometer,
  Tv,
  WashingMachine,
  Watch,
  Wifi,
} from "lucide-react"
import type { ComponentType, SVGProps } from "react"

import { IconTile } from "@/components/ui/card"
import type { Device, DeviceCategory } from "@/lib/types"

type Icon = ComponentType<SVGProps<SVGSVGElement>>

export const CATEGORY: Record<DeviceCategory, { label: string; icon: Icon; color: string }> = {
  phone: { label: "Smartphone", icon: Smartphone, color: "#0a84ff" },
  tablet: { label: "Tablette", icon: Tablet, color: "#5e5ce6" },
  laptop: { label: "Portable", icon: Laptop, color: "#6366f1" },
  computer: { label: "Ordinateur", icon: Monitor, color: "#64748b" },
  server: { label: "Serveur", icon: Server, color: "#0891b2" },
  tv: { label: "TV", icon: Tv, color: "#af52de" },
  decoder: { label: "Décodeur", icon: Radio, color: "#ff7a00" },
  console: { label: "Console", icon: Gamepad2, color: "#ff375f" },
  speaker: { label: "Enceinte", icon: Speaker, color: "#0fb5a6" },
  headphones: { label: "Casque", icon: Headphones, color: "#14b8a6" },
  printer: { label: "Imprimante", icon: Printer, color: "#8e8e93" },
  camera: { label: "Caméra", icon: Camera, color: "#ef4444" },
  nas: { label: "Stockage", icon: HardDrive, color: "#4b5563" },
  repeater: { label: "Répéteur", icon: Wifi, color: "#06b6d4" },
  plc: { label: "CPL", icon: PlugZap, color: "#d97706" },
  network: { label: "Réseau", icon: Wifi, color: "#06b6d4" },
  watch: { label: "Montre", icon: Watch, color: "#22c55e" },
  ebook: { label: "Liseuse", icon: BookOpen, color: "#a16207" },
  car: { label: "Voiture", icon: Car, color: "#dc2626" },
  bulb: { label: "Éclairage", icon: Lightbulb, color: "#eab308" },
  plug: { label: "Prise", icon: Plug, color: "#f59e0b" },
  thermostat: { label: "Thermostat", icon: Thermometer, color: "#f97316" },
  appliance: { label: "Électroménager", icon: WashingMachine, color: "#3b82f6" },
  vacuum: { label: "Robot", icon: Bot, color: "#8b5cf6" },
  "smart-home": { label: "Maison connectée", icon: HouseWifi, color: "#f59e0b" },
  other: { label: "Autre", icon: Cpu, color: "#8e8e93" },
}

export function DeviceIcon({ device, size = "md" }: { device: Pick<Device, "category" | "active">; size?: "md" | "lg" }) {
  const meta = CATEGORY[device.category] ?? CATEGORY.other
  const Icon = meta.icon
  return (
    <IconTile
      color={device.active ? meta.color : "var(--fg-3)"}
      className={size === "lg" ? "size-12 rounded-2xl [&_svg]:size-6" : undefined}
    >
      <Icon aria-hidden />
    </IconTile>
  )
}

export function signalQuality(signal: number | null): { bars: number; label: string; tone: "ok" | "warn" | "bad" } {
  if (signal === null) return { bars: 0, label: "—", tone: "warn" }
  if (signal >= -55) return { bars: 4, label: "Excellent", tone: "ok" }
  if (signal >= -65) return { bars: 3, label: "Bon", tone: "ok" }
  if (signal >= -75) return { bars: 2, label: "Moyen", tone: "warn" }
  return { bars: 1, label: "Faible", tone: "bad" }
}

export function SignalBars({ signal, className }: { signal: number | null; className?: string }) {
  const q = signalQuality(signal)
  const color = `var(--${q.tone})`
  return (
    <span className={`inline-flex items-end gap-[2px] ${className ?? ""}`} role="img" aria-label={`Signal ${q.label} (${signal ?? "?"} dBm)`}>
      {[1, 2, 3, 4].map((b) => (
        <span
          key={b}
          className="w-[3px] rounded-[1px]"
          style={{ height: 3 + b * 2.5, background: b <= q.bars ? color : "var(--surface-3)" }}
        />
      ))}
    </span>
  )
}
