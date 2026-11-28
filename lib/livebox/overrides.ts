import "server-only"

import fs from "node:fs"
import path from "node:path"

import { isDeviceCategory } from "@/lib/device-icons"
import type { Device, DeviceCategory } from "@/lib/types"

export interface DeviceOverride {
  name?: string
  icon?: DeviceCategory
  updatedAt: number
}

type Data = Record<string, Record<string, DeviceOverride>>

const FILE = path.join(process.cwd(), ".data", "device-overrides.json")

const g = globalThis as unknown as { __lbhOverrides?: Data }

function load(): Data {
  if (g.__lbhOverrides) return g.__lbhOverrides
  let data: Data = {}
  try {
    const parsed = JSON.parse(fs.readFileSync(FILE, "utf8")) as unknown
    if (parsed && typeof parsed === "object") data = parsed as Data
  } catch {
    // No file yet, or unreadable: start empty rather than failing every device request.
  }
  g.__lbhOverrides = data
  return data
}

function save(data: Data) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true })
  const tmp = `${FILE}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 })
  fs.renameSync(tmp, FILE)
}

export function overridesFor(box: string): Record<string, DeviceOverride> {
  return load()[box] ?? {}
}

/** `null` removes a field; the entry disappears once it holds nothing. */
export function patchOverride(box: string, mac: string, patch: { name?: string | null; icon?: DeviceCategory | null }) {
  const data = load()
  const key = mac.toUpperCase()
  const current: DeviceOverride = { ...(data[box]?.[key] ?? { updatedAt: 0 }) }
  if (patch.name === null) delete current.name
  else if (patch.name !== undefined) current.name = patch.name
  if (patch.icon === null) delete current.icon
  else if (patch.icon !== undefined) current.icon = patch.icon
  current.updatedAt = Date.now()

  const boxData = { ...(data[box] ?? {}) }
  if (current.name === undefined && current.icon === undefined) delete boxData[key]
  else boxData[key] = current
  const next = { ...data, [box]: boxData }
  save(next)
  g.__lbhOverrides = next
  return current
}

export function applyOverride(device: Device, o: DeviceOverride | undefined): Device {
  if (!o) return device
  const icon = isDeviceCategory(o.icon) ? o.icon : undefined
  return {
    ...device,
    name: o.name ?? device.name,
    category: icon ?? device.category,
    custom: { name: o.name !== undefined, icon: icon !== undefined },
  }
}
