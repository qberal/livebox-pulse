import "server-only"

import {
  BACKUP_FORMAT,
  BackupFormatError,
  BACKUP_VERSION,
  type BackupDevice,
  type DeviceSchedule,
  type LiveboxBackup,
  meaningfulSchedule,
  parseBackup,
  type RestoreEvent,
  type RestoreItem,
  type RestorePlan,
  type RestoreSection,
  SECTIONS,
  type SectionId,
} from "@/lib/backup"
import { isDeviceCategory, LIVEBOX_TYPES } from "@/lib/device-icons"
import type { DeviceCategory, NetworkState } from "@/lib/types"

import { overridesFor, patchOverride } from "./overrides"
import type { BoxConfig, ForwardInput, Provider, WifiChange } from "./provider"
import { bad, ipToInt, subnetInfo } from "./validate"

/** Reads an uploaded backup, turning format problems into a 400 for the page to show. */
export function readBackup(input: unknown) {
  try {
    return parseBackup(input)
  } catch (error) {
    if (error instanceof BackupFormatError) bad(error.message)
    throw error
  }
}

/* ----------------------------------------------------------------------------------------------
 * Export
 * --------------------------------------------------------------------------------------------- */

export async function exportBackup(p: Provider, opts: { includeKeys: boolean }, given?: BoxConfig): Promise<LiveboxBackup> {
  const cfg = given ?? (await p.readConfig())
  const net = cfg.network
  const overrides = overridesFor(p.boxKey)
  const byMac = new Map(cfg.devices.map((d) => [d.mac, d]))
  const leaseName = new Map(net.leases.map((l) => [l.mac, l.name]))

  const macs = new Set([...cfg.devices.map((d) => d.mac), ...Object.keys(overrides), ...Object.keys(cfg.schedules)])
  const devices: BackupDevice[] = []
  for (const mac of macs) {
    const d = byMac.get(mac)
    const o = overrides[mac]
    const custom = cfg.liveboxCustom[mac]
    const name = o?.name ?? (d && custom?.name ? d.originalName : null)
    const icon = (isDeviceCategory(o?.icon) ? o.icon : null) ?? (d && custom?.type ? d.category : null)
    const schedule = meaningfulSchedule(cfg.schedules[mac]) ? cfg.schedules[mac] : null
    if (!name && !icon && !schedule) continue
    devices.push({ mac, label: d?.name ?? o?.name ?? leaseName.get(mac) ?? mac, name, icon, schedule })
  }
  devices.sort((a, b) => a.label.localeCompare(b.label, "fr"))

  const dmz = net.dmz[0]
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: new Date().toISOString(),
    source: { model: cfg.model, software: cfg.software },
    includesKeys: opts.includeKeys,
    wifi: cfg.wifi
      ? {
          enabled: cfg.wifi.enabled,
          networks: cfg.wifi.networks
            .filter((n) => !n.secondary && n.band)
            .map((n) => ({
              band: n.band,
              guest: n.guest,
              ssid: n.ssid,
              password: opts.includeKeys ? n.password : null,
              security: n.security,
              enabled: n.enabled,
              broadcast: n.broadcast,
              wps: n.wps,
            })),
        }
      : null,
    lan:
      net.lan.address && net.lan.netmask
        ? {
            address: net.lan.address,
            netmask: net.lan.netmask,
            dhcpEnabled: net.lan.dhcpEnabled,
            dhcpStart: net.lan.dhcpStart,
            dhcpEnd: net.lan.dhcpEnd,
          }
        : null,
    leases: net.leases
      .map((l) => ({ mac: l.mac, ip: l.ip, name: byMac.get(l.mac)?.name ?? l.name }))
      .sort((a, b) => ipToInt(a.ip) - ipToInt(b.ip)),
    forwards: net.forwards
      .filter((f) => f.origin === "webui")
      .map((f) => ({
        id: f.id,
        description: f.description,
        protocol: f.protocol,
        externalPort: f.externalPort,
        internalPort: f.internalPort,
        destinationIp: f.destinationIp,
        sourcePrefix: f.sourcePrefix,
        enabled: f.enabled,
      })),
    pinholes: cfg.pinholes.map((r) => ({
      id: r.id,
      description: r.description,
      protocol: r.protocol,
      sourcePort: r.sourcePort,
      destinationPort: r.destinationPort,
      destinationIp: r.destinationIp,
      sourcePrefix: r.sourcePrefix,
      enabled: r.enabled,
    })),
    dmz: dmz ? { ip: dmz.ip, enabled: dmz.enabled } : null,
    firewall: { ipv4: net.firewall.ipv4, ipv6: net.firewall.ipv6, ping: cfg.ping },
    devices,
  }
}

/* ----------------------------------------------------------------------------------------------
 * Restore plan: what the file would change on this Livebox. Nothing is ever deleted.
 * --------------------------------------------------------------------------------------------- */

interface Op {
  section: SectionId
  ids: string[]
  run: () => Promise<void>
}

export interface BuiltPlan {
  plan: RestorePlan
  ops: Op[]
}

const APPLY_ORDER: SectionId[] = ["devices", "access", "leases", "forwards", "firewall", "dhcp", "wifi"]
const FIREWALL: Record<string, string> = { Low: "Faible", Medium: "Moyen", High: "Élevé", Custom: "Personnalisé" }
const SECURITY: Record<string, string> = {
  None: "aucune",
  "WPA2-Personal": "WPA2",
  "WPA2-WPA3-Personal": "WPA2/WPA3",
  "WPA3-Personal": "WPA3",
  "WPA-WPA2-Personal": "WPA/WPA2",
}
const PROTO: Record<string, string> = { "6": "TCP", "17": "UDP", "6,17": "TCP + UDP", "17,6": "TCP + UDP" }

const intToIp = (n: number) => [24, 16, 8, 0].map((s) => (n >>> s) & 255).join(".")
const prefixLength = (mask: string) => mask.split(".").reduce((n, x) => n + (Number(x) >>> 0).toString(2).replace(/0/g, "").length, 0)
const normProto = (p: string) => (p === "17,6" ? "6,17" : p)
const protoOverlap = (a: string, b: string) => a.split(",").some((x) => b.split(",").includes(x))
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const bandName = (band: string | null) => (band ? `${band.replace(".", ",")} GHz` : "")

/** Rewrites addresses from the backup's home network to this one, when only the network part changed. */
function lanMapper(from: LiveboxBackup["lan"], to: NetworkState["lan"]) {
  if (!to.address || !to.netmask) {
    return { map: (ip: string) => ip, contains: () => true, remap: null, reserved: () => false }
  }
  const cur = subnetInfo(to.address, to.netmask)
  const reserved = (ip: string) => ip === to.address || ipToInt(ip) === cur.network || ipToInt(ip) === cur.broadcast
  if (!from || from.netmask !== to.netmask) return { map: (ip: string) => ip, contains: cur.contains, remap: null, reserved }
  const old = subnetInfo(from.address, from.netmask)
  if (old.network === cur.network) return { map: (ip: string) => ip, contains: cur.contains, remap: null, reserved }
  const host = ~ipToInt(to.netmask) >>> 0
  const bits = prefixLength(to.netmask)
  return {
    map: (ip: string) => (old.contains(ip) ? intToIp((cur.network | (ipToInt(ip) & host)) >>> 0) : ip),
    contains: cur.contains,
    remap: { from: `${intToIp(old.network)}/${bits}`, to: `${intToIp(cur.network)}/${bits}` },
    reserved,
  }
}

function ipv6ToBig(ip: string): bigint | null {
  const [head, tail, extra] = ip.toLowerCase().split("::")
  if (extra !== undefined) return null
  const left = head ? head.split(":") : []
  const right = tail !== undefined && tail ? tail.split(":") : []
  const missing = 8 - left.length - right.length
  if (missing < 0 || (tail === undefined && missing !== 0)) return null
  const groups = [...left, ...Array(missing).fill("0"), ...right]
  let out = BigInt(0)
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null
    out = (out << BigInt(16)) + BigInt(parseInt(g, 16))
  }
  return out
}

/** Whether an IPv6 address sits in the delegated prefix ("2a01:cb00:1234:5600::/56"). Unknown counts as yes. */
function inPrefix(ip: string, prefix: string | null) {
  if (!prefix) return true
  const [net, len] = prefix.split("/")
  const bits = Number(len)
  const a = ipv6ToBig(ip)
  const b = ipv6ToBig(net)
  if (a === null || b === null || !Number.isInteger(bits) || bits < 1 || bits > 128) return true
  const shift = BigInt(128 - bits)
  return a >> shift === b >> shift
}

const sameSchedule = (a: DeviceSchedule, b: DeviceSchedule) =>
  a.base === b.base &&
  a.def === b.def &&
  a.enable === b.enable &&
  (a.override || "Enable") === (b.override || "Enable") &&
  JSON.stringify(a.schedule) === JSON.stringify(b.schedule)

export async function buildPlan(p: Provider, backup: LiveboxBackup & { ignored?: number }): Promise<BuiltPlan> {
  const cfg = await p.readConfig()
  const net = cfg.network
  const lan = lanMapper(backup.lan, net.lan)
  const byMac = new Map(cfg.devices.map((d) => [d.mac, d]))
  const backupByMac = new Map(backup.devices.map((d) => [d.mac, d]))
  const nameOf = (mac: string, fallback?: string | null) =>
    byMac.get(mac)?.name ?? backupByMac.get(mac)?.label ?? fallback ?? mac
  const iconOf = (mac: string): DeviceCategory => byMac.get(mac)?.category ?? backupByMac.get(mac)?.icon ?? "other"

  const sections = new Map<SectionId, RestoreSection>()
  const ops: Op[] = []
  const section = (id: SectionId, warning: string | null = null) => {
    let s = sections.get(id)
    if (!s) {
      s = { id, title: SECTIONS.find((x) => x.id === id)!.title, items: [], warning }
      sections.set(id, s)
    }
    return s
  }
  const add = (sid: SectionId, item: Omit<RestoreItem, "icon" | "note" | "detail"> & Partial<RestoreItem>, run?: () => Promise<void>) => {
    section(sid).items.push({ detail: null, note: null, icon: null, ...item })
    if (run && (item.action === "add" || item.action === "update")) ops.push({ section: sid, ids: [item.id], run })
  }

  // Wi-Fi: one call for every network, so the "same name on every band" mode is set once.
  if (backup.wifi?.networks.length && cfg.wifi) {
    section(
      "wifi",
      "Les appareils en Wi-Fi vont se reconnecter avec ces réglages. Si cet ordinateur est en Wi-Fi, la page peut perdre la connexion un instant.",
    )
    const changes: WifiChange[] = []
    const ids: string[] = []
    let enabled: boolean | undefined
    if (backup.wifi.enabled !== cfg.wifi.enabled) {
      enabled = backup.wifi.enabled
      ids.push("wifi:global")
      add("wifi", { id: "wifi:global", label: "Wi-Fi", detail: enabled ? "Activé" : "Désactivé", action: "update" })
    }
    for (const b of backup.wifi.networks) {
      const id = `wifi:${b.guest ? "guest" : "main"}:${b.band}`
      const label = `${b.guest ? "Invités" : "Wi-Fi"} ${bandName(b.band)}`
      const cur = cfg.wifi.networks.find((n) => !n.secondary && n.guest === b.guest && n.band === b.band)
      if (!cur) {
        add("wifi", { id, label, detail: `« ${b.ssid} »`, action: "skip", note: `Cette Livebox n’a pas de réseau ${bandName(b.band)}.` })
        continue
      }
      const change: WifiChange = { key: cur.key }
      const diffs: string[] = []
      const notes: string[] = []
      if (b.ssid !== cur.ssid) {
        change.ssid = b.ssid
        diffs.push(`nom « ${cur.ssid} » → « ${b.ssid} »`)
      }
      if (b.password && b.password !== cur.password) {
        change.password = b.password
        diffs.push("clé")
      }
      if (b.security && b.security !== cur.security) {
        if (!cur.securityModes || cur.securityModes.includes(b.security)) {
          change.security = b.security
          diffs.push(`sécurité ${SECURITY[b.security] ?? b.security}`)
        } else {
          notes.push(`${SECURITY[b.security] ?? b.security} n’est pas proposé ici : sécurité actuelle gardée.`)
        }
      }
      if (!b.guest && b.enabled !== cur.enabled) {
        change.enabled = b.enabled
        diffs.push(b.enabled ? "activé" : "désactivé")
      }
      if (b.broadcast !== cur.broadcast) {
        change.broadcast = b.broadcast
        diffs.push(b.broadcast ? "visible" : "masqué")
      }
      if (b.wps !== null && cur.wps !== null && b.wps !== cur.wps) {
        change.wps = b.wps
        diffs.push(b.wps ? "WPS activé" : "WPS désactivé")
      }
      if (!b.password) notes.push("Clé absente du fichier : celle de cette Livebox est gardée.")
      const action = diffs.length ? "update" : "same"
      add("wifi", { id, label, detail: diffs.length ? cap(diffs.join(", ")) : `« ${b.ssid} »`, action, note: notes.join(" ") || null })
      if (diffs.length) {
        changes.push(change)
        ids.push(id)
      }
    }
    if (ids.length) ops.push({ section: "wifi", ids, run: () => p.applyWifi({ enabled, networks: changes }) })
  }

  // Names and icons: saved in Livebox Pulse first, so they show up even for devices the box hasn't met yet.
  const overrides = overridesFor(p.boxKey)
  for (const b of backup.devices) {
    if (!b.name && !b.icon) continue
    const cur = byMac.get(b.mac)
    const o = overrides[b.mac]
    const effName = cur?.name ?? o?.name ?? null
    const effIcon = cur?.category ?? o?.icon ?? null
    const nameOk = !b.name || effName === b.name
    const iconOk = !b.icon || effIcon === b.icon
    const details = cur
      ? [b.name && !nameOk ? `« ${cur.name} » → « ${b.name} »` : null, b.icon && !iconOk ? "nouvelle icône" : null].filter(Boolean)
      : [b.mac]
    add(
      "devices",
      {
        id: `devices:${b.mac}`,
        label: b.name ?? cur?.name ?? b.label,
        detail: details.length ? cap(details.join(", ")) : b.mac,
        action: nameOk && iconOk ? "same" : cur ? "update" : "add",
        note: !cur && !(nameOk && iconOk) ? "Pas encore vu par cette Livebox : appliqué dès sa connexion." : null,
        icon: b.icon ?? cur?.category ?? "other",
      },
      async () => {
        patchOverride(p.boxKey, b.mac, { name: b.name ?? undefined, icon: b.icon ?? undefined })
        if (!cur) return
        // The name is saved either way; Livebox Pulse puts it back on the box later if this fails.
        if (b.name && cur.originalName !== b.name) await p.renameDevice(b.mac, b.name).catch(() => undefined)
        const type = b.icon ? LIVEBOX_TYPES[b.icon] : undefined
        if (type && cur.rawType !== type) await p.setDeviceType(b.mac, type).catch(() => undefined)
      },
    )
  }

  // Internet access schedules (blocked devices, time slots).
  for (const b of backup.devices) {
    if (!b.schedule || !meaningfulSchedule(b.schedule)) continue
    const schedule = b.schedule
    const cur = cfg.schedules[b.mac]
    const known = byMac.has(b.mac)
    const same = !!cur && sameSchedule(cur, schedule)
    add(
      "access",
      {
        id: `access:${b.mac}`,
        label: nameOf(b.mac),
        detail:
          schedule.override === "Disable"
            ? "Internet coupé"
            : schedule.schedule.length > 1
              ? `${schedule.schedule.length} plages horaires`
              : "1 plage horaire",
        action: same ? "same" : cur ? "update" : "add",
        note: !known && !same ? "Pas encore vu par cette Livebox : la règle s’appliquera dès sa connexion." : null,
        icon: iconOf(b.mac),
      },
      () => p.setSchedule(b.mac, schedule),
    )
  }

  // Reserved addresses.
  const takenBy = new Map(net.leases.map((l) => [l.ip, l.mac]))
  for (const b of backup.leases) {
    const ip = lan.map(b.ip)
    const id = `leases:${b.mac}`
    const label = nameOf(b.mac, b.name)
    const icon = iconOf(b.mac)
    if (!lan.contains(ip) || lan.reserved(ip)) {
      add("leases", { id, label, detail: ip, action: "skip", note: `${ip} n’est pas utilisable sur le réseau de cette Livebox.`, icon })
      continue
    }
    const mine = net.leases.find((l) => l.mac === b.mac)
    if (mine?.ip === ip) {
      add("leases", { id, label, detail: ip, action: "same", icon })
      continue
    }
    const owner = takenBy.get(ip)
    if (owner && owner !== b.mac) {
      add("leases", { id, label, detail: ip, action: "skip", note: `Déjà réservée pour « ${nameOf(owner)} ».`, icon })
      continue
    }
    takenBy.set(ip, b.mac)
    add(
      "leases",
      { id, label, detail: mine ? `${mine.ip} → ${ip}` : ip, action: mine ? "update" : "add", icon },
      async () => {
        if (mine) await p.deleteLease(b.mac)
        try {
          await p.addLease(b.mac, ip)
        } catch (error) {
          if (mine) await p.addLease(b.mac, mine.ip).catch(() => undefined)
          throw error
        }
      },
    )
  }

  // Port forwarding (IPv4) and pinholes (IPv6).
  const webui = net.forwards.filter((f) => f.origin === "webui")
  for (const b of backup.forwards) {
    const dest = lan.map(b.destinationIp)
    const id = `forwards:${b.id}`
    const label = b.description || b.id
    const detail = `Port ${b.externalPort || "—"} → ${dest}${b.internalPort ? `:${b.internalPort}` : ""} · ${PROTO[b.protocol] ?? `protocole ${b.protocol}`}`
    if (!lan.contains(dest)) {
      add("forwards", { id, label, detail, action: "skip", note: `${dest} n’est pas sur le réseau de cette Livebox.` })
      continue
    }
    const existing =
      webui.find((f) => f.id === b.id) ??
      (b.externalPort ? webui.find((f) => f.externalPort === b.externalPort && protoOverlap(f.protocol, b.protocol)) : undefined)
    const same =
      !!existing &&
      normProto(existing.protocol) === normProto(b.protocol) &&
      existing.externalPort === b.externalPort &&
      existing.internalPort === b.internalPort &&
      existing.destinationIp === dest &&
      existing.enabled === b.enabled &&
      (existing.sourcePrefix || "") === (b.sourcePrefix || "") &&
      (existing.description || existing.id) === label
    const input: ForwardInput = {
      id: b.id,
      description: label,
      protocol: normProto(b.protocol) as ForwardInput["protocol"],
      externalPort: b.externalPort,
      internalPort: b.internalPort,
      destinationIp: dest,
      enabled: b.enabled,
      sourcePrefix: b.sourcePrefix,
    }
    add(
      "forwards",
      {
        id,
        label,
        detail: `${detail}${b.enabled ? "" : " · désactivée"}`,
        action: same ? "same" : existing ? "update" : "add",
        note: existing && !same && existing.id !== b.id ? `Remplace « ${existing.description || existing.id} », sur le même port.` : null,
      },
      () => p.saveForward(input, existing),
    )
  }
  for (const b of backup.pinholes) {
    const id = `forwards:v6:${b.id}`
    const label = b.description || b.id
    const detail = `IPv6 · port ${b.destinationPort} → ${b.destinationIp}`
    if (!inPrefix(b.destinationIp, cfg.ipv6Prefix)) {
      add("forwards", {
        id,
        label,
        detail,
        action: "skip",
        note: "Adresse IPv6 de l’ancienne connexion : recrée cette règle avec la nouvelle adresse de l’appareil.",
      })
      continue
    }
    const existing = cfg.pinholes.find((x) => x.id === b.id)
    const same =
      !!existing &&
      existing.destinationIp === b.destinationIp &&
      existing.destinationPort === b.destinationPort &&
      (existing.sourcePort || "") === (b.sourcePort || "") &&
      normProto(existing.protocol) === normProto(b.protocol) &&
      existing.enabled === b.enabled &&
      (existing.sourcePrefix || "") === (b.sourcePrefix || "")
    add("forwards", { id, label, detail, action: same ? "same" : existing ? "update" : "add" }, () => p.savePinhole(b))
  }

  // Firewall, ping and DMZ.
  const fw = backup.firewall
  for (const [version, wanted, current] of [
    [4, fw?.ipv4 ?? null, net.firewall.ipv4],
    [6, fw?.ipv6 ?? null, net.firewall.ipv6],
  ] as const) {
    if (!wanted) continue
    const id = `firewall:ipv${version}`
    const label = `Pare-feu IPv${version}`
    if (wanted === current) {
      add("firewall", { id, label, detail: FIREWALL[wanted] ?? wanted, action: "same" })
    } else if (wanted === "Custom") {
      add("firewall", { id, label, detail: "Personnalisé", action: "skip", note: "Les règles d’un pare-feu personnalisé ne sont pas sauvegardées." })
    } else {
      add(
        "firewall",
        { id, label, detail: `${FIREWALL[current ?? ""] ?? current ?? "—"} → ${FIREWALL[wanted] ?? wanted}`, action: "update" },
        () => p.setFirewallLevel(version, wanted),
      )
    }
  }
  if (fw?.ping && cfg.ping) {
    const ping = fw.ping
    const same = ping.ipv4 === cfg.ping.ipv4 && ping.ipv6 === cfg.ping.ipv6
    const yesNo = (v: boolean) => (v ? "oui" : "non")
    add(
      "firewall",
      { id: "firewall:ping", label: "Réponse au ping", detail: `IPv4 ${yesNo(ping.ipv4)} · IPv6 ${yesNo(ping.ipv6)}`, action: same ? "same" : "update" },
      () => p.setPing(ping),
    )
  }
  if (backup.dmz) {
    const ip = lan.map(backup.dmz.ip)
    const enabled = backup.dmz.enabled
    const cur = net.dmz[0]
    if (!lan.contains(ip) || lan.reserved(ip)) {
      add("firewall", { id: "firewall:dmz", label: "DMZ", detail: ip, action: "skip", note: `${ip} n’est pas sur le réseau de cette Livebox.` })
    } else {
      const same = !!cur && cur.ip === ip && cur.enabled === enabled
      add(
        "firewall",
        { id: "firewall:dmz", label: "DMZ", detail: `${ip}${enabled ? "" : " · désactivée"}`, action: same ? "same" : cur ? "update" : "add" },
        () => p.setDmz(ip, enabled, cur?.id),
      )
    }
  }

  // DHCP server. The box's own address is never changed: the app would lose it.
  const bl = backup.lan
  if (bl && net.lan.address && net.lan.netmask) {
    section("dhcp", "Le réseau local peut se couper quelques secondes.")
    if (bl.address !== net.lan.address) {
      add("dhcp", {
        id: "dhcp:address",
        label: "Adresse de la Livebox",
        detail: `${bl.address} dans la sauvegarde`,
        action: "skip",
        note: `Elle reste ${net.lan.address} : la changer couperait la connexion. Change-la dans l’interface Orange si besoin, puis restaure à nouveau.`,
      })
    }
    const start = bl.dhcpStart ? lan.map(bl.dhcpStart) : null
    const end = bl.dhcpEnd ? lan.map(bl.dhcpEnd) : null
    if (start && end && bl.dhcpEnabled !== null) {
      const detail = `${bl.dhcpEnabled ? "Activé" : "Désactivé"} · ${start} → ${end}`
      if (!lan.contains(start) || !lan.contains(end) || ipToInt(start) > ipToInt(end)) {
        add("dhcp", { id: "dhcp:range", label: "Plage DHCP", detail, action: "skip", note: "Cette plage ne correspond pas au réseau de cette Livebox." })
      } else {
        const same = net.lan.dhcpEnabled === bl.dhcpEnabled && net.lan.dhcpStart === start && net.lan.dhcpEnd === end
        const address = net.lan.address
        const netmask = net.lan.netmask
        const dhcpEnabled = bl.dhcpEnabled
        add("dhcp", { id: "dhcp:range", label: "Plage DHCP", detail, action: same ? "same" : "update" }, () =>
          p.setDhcp({ address, netmask, dhcpEnabled, dhcpStart: start, dhcpEnd: end }),
        )
      }
    }
    if (!section("dhcp").items.length) sections.delete("dhcp")
  }

  return {
    plan: {
      backup: { createdAt: backup.createdAt, model: backup.source.model, software: backup.source.software, includesKeys: backup.includesKeys },
      remap: lan.remap,
      ignored: backup.ignored ?? 0,
      sections: SECTIONS.map((s) => sections.get(s.id)).filter((s): s is RestoreSection => !!s && s.items.length > 0),
    },
    ops,
  }
}

export async function runPlan(
  built: BuiltPlan,
  selected: SectionId[],
  send: (event: RestoreEvent) => void,
  snapshot: () => Promise<string>,
) {
  const ops = built.ops
    .filter((op) => selected.includes(op.section))
    .sort((a, b) => APPLY_ORDER.indexOf(a.section) - APPLY_ORDER.indexOf(b.section))
  send({ type: "start", total: ops.reduce((n, op) => n + op.ids.length, 0) })
  try {
    send({ type: "snapshot", id: await snapshot(), error: null })
  } catch (error) {
    send({ type: "snapshot", id: null, error: (error as Error).message })
  }
  let applied = 0
  let failed = 0
  for (const op of ops) {
    send({ type: "begin", ids: op.ids, wifi: op.section === "wifi" })
    try {
      await op.run()
      for (const id of op.ids) send({ type: "item", id, ok: true, message: null })
      applied += op.ids.length
    } catch (error) {
      const message = (error as Error).message || "Erreur inconnue."
      for (const id of op.ids) send({ type: "item", id, ok: false, message })
      failed += op.ids.length
    }
  }
  send({ type: "done", applied, failed })
}
