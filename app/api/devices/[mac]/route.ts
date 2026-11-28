import { isDeviceCategory, LIVEBOX_TYPES } from "@/lib/device-icons"
import { withProvider } from "@/lib/livebox/context"
import { patchOverride } from "@/lib/livebox/overrides"
import type { DeviceCategory } from "@/lib/types"
import { bad, body, macParam } from "@/lib/livebox/validate"

export async function GET(_request: Request, ctx: RouteContext<"/api/devices/[mac]">) {
  const { mac } = await ctx.params
  return withProvider((p) => p.device(macParam(mac)))
}

export async function PATCH(request: Request, ctx: RouteContext<"/api/devices/[mac]">) {
  const { mac } = await ctx.params
  return withProvider(async (p) => {
    const key = macParam(mac)
    const input = await body<{ name?: string; icon?: string; reset?: boolean }>(request)
    const failures: string[] = []
    const attempt = async (label: string, fn: () => Promise<void>) => {
      try {
        await fn()
      } catch (error) {
        failures.push(`${label} : ${(error as Error).message}`)
      }
    }

    if (input.reset) {
      patchOverride(p.boxKey, key, { name: null, icon: null })
      await attempt("nom", () => p.resetDeviceName(key))
      return { ok: true, synced: failures.length === 0, warning: failures.join(" · ") || null }
    }

    const name = input.name?.trim()
    if (input.name !== undefined) {
      if (!name) bad("Le nom ne peut pas être vide.")
      if (name.length > 64) bad("Nom trop long (64 caractères max).")
    }
    if (input.icon !== undefined && !isDeviceCategory(input.icon)) bad("Icône inconnue.")
    if (!name && !input.icon) bad("Rien à enregistrer.")

    patchOverride(p.boxKey, key, { name: name || undefined, icon: input.icon as DeviceCategory | undefined })
    if (name) await attempt("nom", () => p.renameDevice(key, name))
    const type = input.icon ? LIVEBOX_TYPES[input.icon as DeviceCategory] : undefined
    if (type) await attempt("type", () => p.setDeviceType(key, type))
    return { ok: true, synced: failures.length === 0, warning: failures.join(" · ") || null }
  })
}

export async function POST(request: Request, ctx: RouteContext<"/api/devices/[mac]">) {
  const { mac } = await ctx.params
  return withProvider(async (p) => {
    const { action } = await body<{ action?: string }>(request)
    const key = macParam(mac)
    if (action === "block") return p.setDeviceBlocked(key, true)
    if (action === "unblock") return p.setDeviceBlocked(key, false)
    if (action === "wake") return p.wakeDevice(key)
    bad("Action inconnue.")
  })
}

export async function DELETE(_request: Request, ctx: RouteContext<"/api/devices/[mac]">) {
  const { mac } = await ctx.params
  return withProvider((p) => p.forgetDevice(macParam(mac)))
}
