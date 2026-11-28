import { withProvider } from "@/lib/livebox/context"
import type { NetworkPatch } from "@/lib/livebox/provider"
import { bad, body } from "@/lib/livebox/validate"

export async function GET() {
  return withProvider((p) => p.wifi())
}

interface WifiPatch {
  enabled?: boolean
  guest?: { enabled: boolean; hours?: number }
  networks?: { keys: string[]; patch: NetworkPatch }
}

export async function PATCH(request: Request) {
  return withProvider(async (p) => {
    const input = await body<WifiPatch>(request)
    if (typeof input.enabled === "boolean") await p.setWifiEnabled(input.enabled)
    if (input.guest) {
      const hours = Math.max(0, Math.min(Math.round(input.guest.hours ?? 0), 24 * 7))
      await p.setGuestEnabled(input.guest.enabled === true, hours)
    }
    if (input.networks) {
      const { keys, patch } = input.networks
      if (!Array.isArray(keys) || !keys.length) bad("Aucun réseau sélectionné.")
      if (patch.ssid !== undefined) {
        patch.ssid = patch.ssid.trim()
        if (patch.ssid.length < 1 || patch.ssid.length > 32) bad("Le nom du réseau doit faire entre 1 et 32 caractères.")
      }
      if (patch.password !== undefined && (patch.password.length < 8 || patch.password.length > 63)) {
        bad("La clé Wi-Fi doit faire entre 8 et 63 caractères.")
      }
      await p.updateWifiNetworks(keys, patch)
    }
    return p.wifi()
  })
}
