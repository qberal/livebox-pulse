import type { DeviceCategory } from "@/lib/types"

/** Icons offered in the picker, in display order. */
export const ICON_CHOICES: DeviceCategory[] = [
  "phone",
  "tablet",
  "laptop",
  "computer",
  "server",
  "tv",
  "decoder",
  "console",
  "speaker",
  "headphones",
  "printer",
  "camera",
  "nas",
  "repeater",
  "plc",
  "watch",
  "ebook",
  "car",
  "bulb",
  "plug",
  "thermostat",
  "appliance",
  "vacuum",
  "smart-home",
  "other",
]

/** Livebox `DeviceType` values (from LiveboxMonitor's list) so the Orange UI shows a matching icon. */
export const LIVEBOX_TYPES: Partial<Record<DeviceCategory, string>> = {
  phone: "Mobile",
  tablet: "Tablet",
  laptop: "Laptop",
  computer: "Desktop",
  server: "Desktop Linux",
  tv: "TV",
  decoder: "Set-top Box",
  console: "Game Console",
  speaker: "HiFi",
  printer: "Printer",
  camera: "IP Camera",
  nas: "Nas",
  repeater: "WiFiExtender",
  plc: "HomePlug",
  bulb: "Dimmable Color Bulb",
  plug: "Smart Plug",
  vacuum: "Domestic Robot",
}

export const isDeviceCategory = (v: unknown): v is DeviceCategory =>
  typeof v === "string" && (ICON_CHOICES as string[]).includes(v)
