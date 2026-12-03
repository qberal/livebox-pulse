import { Activity, ArchiveRestore, LayoutGrid, MonitorSmartphone, Network, Phone, Router, Share2, Wifi } from "lucide-react"

export const NAV = [
  { href: "/", label: "Vue d’ensemble", icon: LayoutGrid },
  { href: "/devices", label: "Appareils", icon: MonitorSmartphone },
  { href: "/map", label: "Carte du réseau", icon: Share2 },
  { href: "/traffic", label: "Trafic", icon: Activity },
  { href: "/wifi", label: "Wi-Fi", icon: Wifi },
  { href: "/network", label: "Réseau", icon: Network },
  { href: "/phone", label: "Téléphone", icon: Phone },
  { href: "/system", label: "Livebox", icon: Router },
  { href: "/backup", label: "Sauvegarde", icon: ArchiveRestore },
] as const

export const isActive = (pathname: string, href: string) =>
  href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`)
