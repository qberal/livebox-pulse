import { isDeviceCategory } from "@/lib/device-icons"
import type { DeviceCategory, WifiBand } from "@/lib/types"

/** Shared by the browser and the server: the backup file format, the restore plan and its events. */

export const BACKUP_FORMAT = "livebox-pulse-backup"
export const BACKUP_VERSION = 1

export interface BackupWifiNetwork {
  band: WifiBand | null
  guest: boolean
  ssid: string
  /** null when the file was saved without the Wi-Fi keys */
  password: string | null
  security: string | null
  enabled: boolean
  broadcast: boolean
  wps: boolean | null
}

export interface DeviceSchedule {
  base: string
  def: string
  enable: boolean
  /** "Disable" cuts Internet now, whatever the time slots say */
  override: string
  schedule: Array<{ begin: number; end: number; state: string }>
}

export interface BackupDevice {
  mac: string
  /** Name at the time of the backup, for display */
  label: string
  /** Custom name to restore, if any */
  name: string | null
  /** Custom icon to restore, if any */
  icon: DeviceCategory | null
  schedule: DeviceSchedule | null
}

export interface BackupForward {
  id: string
  description: string
  protocol: string
  externalPort: string
  internalPort: string
  destinationIp: string
  sourcePrefix: string
  enabled: boolean
}

export interface BackupPinhole {
  id: string
  description: string
  protocol: string
  sourcePort: string
  destinationPort: string
  destinationIp: string
  sourcePrefix: string
  enabled: boolean
}

export interface BackupConfig {
  wifi: { enabled: boolean; networks: BackupWifiNetwork[] } | null
  lan: { address: string; netmask: string; dhcpEnabled: boolean | null; dhcpStart: string | null; dhcpEnd: string | null } | null
  leases: Array<{ mac: string; ip: string; name: string | null }>
  forwards: BackupForward[]
  pinholes: BackupPinhole[]
  dmz: { ip: string; enabled: boolean } | null
  firewall: { ipv4: string | null; ipv6: string | null; ping: { ipv4: boolean; ipv6: boolean } | null } | null
  devices: BackupDevice[]
}

export interface LiveboxBackup extends BackupConfig {
  format: typeof BACKUP_FORMAT
  version: number
  createdAt: string
  source: { model: string; software: string | null }
  includesKeys: boolean
}

export interface BackupSummary {
  model: string
  networks: number
  ssids: string[]
  includesKeys: boolean
  names: number
  access: number
  leases: number
  forwards: number
  firewall: string | null
  dhcp: string | null
}

export type SnapshotReason = "auto" | "manual" | "before-restore"

export interface SnapshotEntry {
  id: string
  createdAt: string
  /** Last time the daily check found the configuration unchanged */
  checkedAt: string
  reason: SnapshotReason
  summary: BackupSummary
}

export interface BackupOverview {
  current: BackupSummary
  snapshots: SnapshotEntry[]
  /** Where snapshots are kept, shown to the user; null in demo mode */
  folder: string | null
}

export type SectionId = "wifi" | "devices" | "access" | "leases" | "forwards" | "firewall" | "dhcp"

export const SECTIONS: Array<{ id: SectionId; title: string; hint: string }> = [
  { id: "wifi", title: "Wi-Fi", hint: "Noms des réseaux, clés, bandes, invités" },
  { id: "devices", title: "Noms et icônes", hint: "Les noms donnés à tes appareils" },
  { id: "access", title: "Accès Internet coupé", hint: "Appareils bloqués et plages horaires" },
  { id: "leases", title: "Adresses IP réservées", hint: "Les IP fixes de tes appareils" },
  { id: "forwards", title: "Redirections de ports", hint: "Règles IPv4 et ouvertures IPv6" },
  { id: "firewall", title: "Pare-feu et DMZ", hint: "Niveaux, réponse au ping, DMZ" },
  { id: "dhcp", title: "Serveur DHCP", hint: "Plage d’adresses distribuées" },
]

export const isSectionId = (v: unknown): v is SectionId => SECTIONS.some((s) => s.id === v)

export type RestoreAction = "add" | "update" | "same" | "skip"

export interface RestoreItem {
  id: string
  label: string
  detail: string | null
  action: RestoreAction
  note: string | null
  icon: DeviceCategory | null
}

export interface RestoreSection {
  id: SectionId
  title: string
  items: RestoreItem[]
  warning: string | null
}

export interface RestorePlan {
  backup: { createdAt: string; model: string; software: string | null; includesKeys: boolean }
  /** Old LAN rewritten to the current one, when the home network changed */
  remap: { from: string; to: string } | null
  ignored: number
  sections: RestoreSection[]
}

export type RestoreEvent =
  | { type: "start"; total: number }
  | { type: "snapshot"; id: string | null; error: string | null }
  | { type: "begin"; ids: string[]; wifi: boolean }
  | { type: "item"; id: string; ok: boolean; message: string | null }
  | { type: "done"; applied: number; failed: number }
  | { type: "fatal"; message: string }

export const changeCount = (s: RestoreSection) => s.items.filter((i) => i.action === "add" || i.action === "update").length

/* ----------------------------------------------------------------------------------------------
 * Reading a backup file. Anything odd is dropped rather than sent to the Livebox.
 * --------------------------------------------------------------------------------------------- */

export class BackupFormatError extends Error {}

type Obj = Record<string, unknown>

const MAC = /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/
const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/
const IPV6 = /^[0-9a-f:.]{2,45}$/i
const PORTS = /^\d{1,5}(-\d{1,5})?$/
const PROTOCOL = /^\d{1,3}(,\d{1,3}){0,3}$/
const LEVELS = new Set(["Low", "Medium", "High", "Custom"])

const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null)
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v.slice(0, 500) : [])
const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback)
const text = (v: unknown, max: number) => (typeof v === "string" && v.length <= max && !/[\u0000-\u001f]/.test(v) ? v : null)
const ip4 = (v: unknown) => (typeof v === "string" && IPV4.test(v) ? v : null)
const mac = (v: unknown) => (typeof v === "string" && MAC.test(v.toUpperCase()) ? v.toUpperCase() : null)
const ports = (v: unknown) => (typeof v === "string" && (v === "" || PORTS.test(v)) ? v : null)
const prefix = (v: unknown) => (typeof v === "string" && /^[0-9a-fA-F.:/, ]{0,200}$/.test(v) ? v : null)

export function parseBackup(input: unknown): LiveboxBackup & { ignored: number } {
  const root = obj(input)
  if (!root || root.format !== BACKUP_FORMAT) {
    throw new BackupFormatError("Ce fichier n’est pas une sauvegarde Livebox Pulse.")
  }
  if (typeof root.version !== "number" || root.version > BACKUP_VERSION) {
    throw new BackupFormatError("Cette sauvegarde vient d’une version plus récente de Livebox Pulse. Mets l’app à jour pour la lire.")
  }
  let ignored = 0
  const keep = <T,>(items: unknown[], read: (o: Obj) => T | null): T[] => {
    const out: T[] = []
    for (const item of items) {
      const o = obj(item)
      const value = o ? read(o) : null
      if (value === null) ignored++
      else out.push(value)
    }
    return out
  }

  const wifiRoot = obj(root.wifi)
  const wifi = wifiRoot
    ? {
        enabled: bool(wifiRoot.enabled, true),
        networks: keep(list(wifiRoot.networks), (n) => {
          const ssid = text(n.ssid, 32)
          const band: WifiBand | null = n.band === "2.4" || n.band === "5" || n.band === "6" ? n.band : null
          if (!ssid || !band) return null
          const password = n.password === null ? null : text(n.password, 64)
          return {
            band,
            guest: bool(n.guest, false),
            ssid,
            password: password && password.length >= 8 ? password : null,
            security: typeof n.security === "string" && /^[A-Za-z0-9-]{1,40}$/.test(n.security) ? n.security : null,
            enabled: bool(n.enabled, true),
            broadcast: bool(n.broadcast, true),
            wps: typeof n.wps === "boolean" ? n.wps : null,
          }
        }),
      }
    : null

  const lanRoot = obj(root.lan)
  const lan =
    lanRoot && ip4(lanRoot.address) && ip4(lanRoot.netmask)
      ? {
          address: ip4(lanRoot.address)!,
          netmask: ip4(lanRoot.netmask)!,
          dhcpEnabled: typeof lanRoot.dhcpEnabled === "boolean" ? lanRoot.dhcpEnabled : null,
          dhcpStart: ip4(lanRoot.dhcpStart),
          dhcpEnd: ip4(lanRoot.dhcpEnd),
        }
      : null

  const leases = keep(list(root.leases), (l) => {
    const m = mac(l.mac)
    const ip = ip4(l.ip)
    return m && ip ? { mac: m, ip, name: text(l.name, 64) } : null
  })

  const forwards = keep(list(root.forwards), (f) => {
    const id = text(f.id, 64)
    const description = text(f.description, 64) ?? ""
    const protocol = typeof f.protocol === "string" && PROTOCOL.test(f.protocol) ? f.protocol : null
    const externalPort = ports(f.externalPort ?? "")
    const internalPort = ports(f.internalPort ?? "")
    const destinationIp = ip4(f.destinationIp)
    const sourcePrefix = prefix(f.sourcePrefix ?? "")
    if (!id || !protocol || externalPort === null || internalPort === null || !destinationIp || sourcePrefix === null) return null
    return { id, description, protocol, externalPort, internalPort, destinationIp, sourcePrefix, enabled: bool(f.enabled, true) }
  })

  const pinholes = keep(list(root.pinholes), (p) => {
    const id = text(p.id, 64)
    const protocol = typeof p.protocol === "string" && PROTOCOL.test(p.protocol) ? p.protocol : null
    const destinationIp = typeof p.destinationIp === "string" && IPV6.test(p.destinationIp) ? p.destinationIp : null
    const sourcePort = ports(p.sourcePort ?? "")
    const destinationPort = ports(p.destinationPort)
    const sourcePrefix = prefix(p.sourcePrefix ?? "")
    if (!id || !protocol || !destinationIp || sourcePort === null || !destinationPort || sourcePrefix === null) return null
    return {
      id,
      description: text(p.description, 64) ?? "",
      protocol,
      sourcePort,
      destinationPort,
      destinationIp,
      sourcePrefix,
      enabled: bool(p.enabled, true),
    }
  })

  const dmzRoot = obj(root.dmz)
  const dmz = dmzRoot && ip4(dmzRoot.ip) ? { ip: ip4(dmzRoot.ip)!, enabled: bool(dmzRoot.enabled, true) } : null

  const fwRoot = obj(root.firewall)
  const pingRoot = obj(fwRoot?.ping)
  const firewall = fwRoot
    ? {
        ipv4: typeof fwRoot.ipv4 === "string" && LEVELS.has(fwRoot.ipv4) ? fwRoot.ipv4 : null,
        ipv6: typeof fwRoot.ipv6 === "string" && LEVELS.has(fwRoot.ipv6) ? fwRoot.ipv6 : null,
        ping: pingRoot ? { ipv4: bool(pingRoot.ipv4, false), ipv6: bool(pingRoot.ipv6, false) } : null,
      }
    : null

  const devices = keep(list(root.devices), (d) => {
    const m = mac(d.mac)
    if (!m) return null
    const name = d.name === null || d.name === undefined ? null : text(d.name, 64)?.trim() || null
    const icon = isDeviceCategory(d.icon) ? d.icon : null
    const schedule = readSchedule(d.schedule)
    if (!name && !icon && !schedule) return null
    return { mac: m, label: text(d.label, 64) ?? name ?? m, name, icon, schedule }
  })

  const source = obj(root.source)
  return {
    format: BACKUP_FORMAT,
    version: root.version,
    createdAt: typeof root.createdAt === "string" && !Number.isNaN(Date.parse(root.createdAt)) ? root.createdAt : new Date(0).toISOString(),
    source: { model: text(source?.model, 64) ?? "Livebox", software: text(source?.software, 64) },
    includesKeys: bool(root.includesKeys, false),
    wifi,
    lan,
    leases,
    forwards,
    pinholes,
    dmz,
    firewall,
    devices,
    ignored,
  }
}

function readSchedule(v: unknown): DeviceSchedule | null {
  const s = obj(v)
  if (!s) return null
  const base = text(s.base, 20)
  const def = s.def === "Enable" || s.def === "Disable" ? s.def : null
  const override = s.override === "" || s.override === "Enable" || s.override === "Disable" ? s.override : null
  if (!base || !/^[A-Za-z]+$/.test(base) || !def || override === null) return null
  const slots: DeviceSchedule["schedule"] = []
  for (const x of list(s.schedule).slice(0, 200)) {
    const o = obj(x)
    if (!o || typeof o.begin !== "number" || typeof o.end !== "number") return null
    if (o.state !== "Enable" && o.state !== "Disable") return null
    slots.push({ begin: o.begin, end: o.end, state: o.state })
  }
  return { base, def, enable: bool(s.enable, true), override, schedule: slots }
}

/** A schedule worth keeping: Internet cut now, or time slots. */
export const meaningfulSchedule = (s: DeviceSchedule | null | undefined) =>
  !!s && (s.override === "Disable" || s.schedule.length > 0)

export function summarize(b: BackupConfig & { source: { model: string }; includesKeys: boolean }): BackupSummary {
  const networks = b.wifi?.networks ?? []
  return {
    model: b.source.model,
    networks: networks.length,
    ssids: [...new Set(networks.filter((n) => !n.guest).map((n) => n.ssid))],
    includesKeys: b.includesKeys && networks.some((n) => n.password),
    names: b.devices.filter((d) => d.name || d.icon).length,
    access: b.devices.filter((d) => meaningfulSchedule(d.schedule)).length,
    leases: b.leases.length,
    forwards: b.forwards.length + b.pinholes.length,
    firewall: b.firewall?.ipv4 ?? null,
    dhcp: b.lan?.dhcpStart && b.lan.dhcpEnd ? `${b.lan.dhcpStart} → ${b.lan.dhcpEnd}` : null,
  }
}

export function backupFileName(createdAt: string) {
  const d = new Date(createdAt)
  const pad = (n: number) => String(n).padStart(2, "0")
  return `livebox-pulse-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`
}
