import { Ban, Bookmark, Network, Shield, Tag, Waypoints, Wifi } from "lucide-react"

import { IconTile } from "@/components/ui/card"
import type { SectionId } from "@/lib/backup"

export const SECTION_VISUAL: Record<SectionId, { icon: typeof Wifi; color: string }> = {
  wifi: { icon: Wifi, color: "#0a84ff" },
  devices: { icon: Tag, color: "#a855f7" },
  access: { icon: Ban, color: "#ef4444" },
  leases: { icon: Bookmark, color: "#f59e0b" },
  forwards: { icon: Waypoints, color: "#22c55e" },
  firewall: { icon: Shield, color: "#64748b" },
  dhcp: { icon: Network, color: "#0ea5e9" },
}

export function SectionIcon({ id, small }: { id: SectionId; small?: boolean }) {
  const { icon: Icon, color } = SECTION_VISUAL[id]
  if (small) return <Icon aria-hidden className="size-3.5" style={{ color }} />
  return (
    <IconTile color={color}>
      <Icon aria-hidden />
    </IconTile>
  )
}
