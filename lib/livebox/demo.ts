import "server-only"

import type { BackupPinhole, DeviceSchedule } from "@/lib/backup"
import type {
  Device,
  DeviceCategory,
  DeviceDetail,
  HistoryPoint,
  InterfaceInfo,
  NetworkState,
  Overview,
  PhoneState,
  PortForward,
  TopoNode,
  WifiState,
} from "@/lib/types"

import { applyOverride, overridesFor } from "./overrides"
import { buildTopologyTree } from "./topology"
import type {
  BoxConfig,
  ConfigPinhole,
  CounterSample,
  DhcpInput,
  ForwardInput,
  NetworkPatch,
  Provider,
  WifiChange,
} from "./provider"
import { LiveboxError } from "./session"

const MB = 1024 * 1024

const INTERFACES: InterfaceInfo[] = [
  { key: "veip0", name: "Internet", kind: "wan", historyId: "WAN_XGSPON" },
  { key: "bridge", name: "Réseau local", kind: "lan", historyId: null },
  { key: "eth1", name: "Ethernet 1", kind: "eth", historyId: "eth1" },
  { key: "eth2", name: "Ethernet 2", kind: "eth", historyId: "eth2" },
  { key: "eth3", name: "Ethernet 3", kind: "eth", historyId: "eth3" },
  { key: "eth4", name: "Ethernet 2,5 Gb/s", kind: "eth", historyId: "LAN-2.5G" },
  { key: "wl0", name: "Wi-Fi 2,4 GHz", kind: "wifi", historyId: "2.4GHz-Private_SSID" },
  { key: "eth6", name: "Wi-Fi 5 GHz", kind: "wifi", historyId: "5GHz-Private_SSID" },
  { key: "eth7", name: "Wi-Fi 6 GHz", kind: "wifi", historyId: "6GHz-Private_SSID" },
  { key: "wlguest2", name: "Invités 2,4 GHz", kind: "guest", historyId: "2.4GHz-Guest_SSID" },
  { key: "wlguest5", name: "Invités 5 GHz", kind: "guest", historyId: "5GHz-Guest_SSID" },
]

interface Seed {
  name: string
  type: string
  category: DeviceCategory
  vendor: string
  link: "wifi" | "ethernet"
  band?: "2.4" | "5" | "6"
  intf: string
  active: boolean
  signal?: number
  weight: number
  guest?: boolean
  /** Reached through the Wi-Fi repeater behind the powerline adapters */
  viaRepeater?: boolean
}

const SEEDS: Seed[] = [
  { name: "iPhone de Camille", type: "Mobile iOS", category: "phone", vendor: "Apple, Inc.", link: "wifi", band: "6", intf: "eth7", active: true, signal: -48, weight: 0.9 },
  { name: "MacBook Pro", type: "Laptop iOS", category: "laptop", vendor: "Apple, Inc.", link: "wifi", band: "6", intf: "eth7", active: true, signal: -52, weight: 3.2 },
  { name: "iPad Salon", type: "Tablet iOS", category: "tablet", vendor: "Apple, Inc.", link: "wifi", band: "5", intf: "eth6", active: true, signal: -61, weight: 0.8 },
  { name: "Décodeur TV UHD", type: "Set-top Box TV UHD", category: "decoder", vendor: "Sagemcom", link: "ethernet", intf: "eth1", active: true, weight: 2.6 },
  { name: "PlayStation 5", type: "Game Console", category: "console", vendor: "Sony Interactive", link: "ethernet", intf: "eth4", active: true, weight: 4.1 },
  { name: "NAS Synology", type: "Nas", category: "nas", vendor: "Synology Inc.", link: "ethernet", intf: "eth2", active: true, weight: 1.4 },
  { name: "Pixel 9 de Léo", type: "Mobile Android", category: "phone", vendor: "Google, Inc.", link: "wifi", band: "5", intf: "eth6", active: true, signal: -67, weight: 0.7 },
  { name: "Samsung QLED", type: "TV", category: "tv", vendor: "Samsung Electronics", link: "wifi", band: "5", intf: "eth6", active: true, signal: -58, weight: 2.2 },
  { name: "Sonos Arc", type: "HiFi", category: "speaker", vendor: "Sonos, Inc.", link: "wifi", band: "2.4", intf: "wl0", active: true, signal: -63, weight: 0.3 },
  { name: "Imprimante HP", type: "Printer", category: "printer", vendor: "HP Inc.", link: "wifi", band: "2.4", intf: "wl0", active: true, signal: -71, weight: 0.02 },
  { name: "Caméra entrée", type: "IP Camera", category: "camera", vendor: "Netatmo", link: "wifi", band: "2.4", intf: "wl0", active: true, signal: -62, weight: 0.4, viaRepeater: true },
  { name: "Thermostat", type: "Smart Plug", category: "thermostat", vendor: "tado GmbH", link: "wifi", band: "2.4", intf: "wl0", active: true, signal: -58, weight: 0.01, viaRepeater: true },
  { name: "Pont Hue", type: "Dimmable Color Bulb", category: "bulb", vendor: "Signify", link: "ethernet", intf: "eth3", active: true, weight: 0.01 },
  { name: "Répéteur Wi-Fi 6", type: "SAH AP", category: "repeater", vendor: "Arcadyan", link: "ethernet", intf: "eth3", active: true, weight: 0.6 },
  { name: "Apple Watch", type: "Watch", category: "watch", vendor: "Apple, Inc.", link: "wifi", band: "2.4", intf: "wl0", active: true, signal: -66, weight: 0.05 },
  { name: "PC Bureau", type: "Desktop Windows", category: "computer", vendor: "ASUSTek", link: "ethernet", intf: "eth4", active: false, weight: 2 },
  { name: "Galaxy Tab", type: "Tablet Android", category: "tablet", vendor: "Samsung Electronics", link: "wifi", band: "5", intf: "eth6", active: false, weight: 0.5 },
  { name: "Nintendo Switch", type: "Game Console", category: "console", vendor: "Nintendo Co., Ltd", link: "wifi", band: "5", intf: "eth6", active: false, weight: 0.8 },
  { name: "Téléphone invité", type: "Mobile Android", category: "phone", vendor: "Xiaomi", link: "wifi", band: "5", intf: "wlguest5", active: true, signal: -70, weight: 0.4, guest: true },
  { name: "Kindle", type: "Tablet", category: "ebook", vendor: "Amazon Technologies", link: "wifi", band: "2.4", intf: "wl0", active: false, weight: 0.05 },
  { name: "CPL Salon", type: "HomePlug", category: "plc", vendor: "devolo AG", link: "ethernet", intf: "eth3", active: true, weight: 0.01 },
  { name: "CPL Garage", type: "HomePlug", category: "plc", vendor: "devolo AG", link: "ethernet", intf: "eth3", active: true, weight: 0.01 },
  { name: "Vélo d’appartement", type: "Generic", category: "smart-home", vendor: "Espressif", link: "wifi", band: "5", intf: "eth6", active: true, signal: -64, weight: 0.05, viaRepeater: true },
]

function mac(i: number) {
  const h = (n: number) => n.toString(16).padStart(2, "0").toUpperCase()
  return ["3C", "22", "FB", h((i * 37) % 256), h((i * 91 + 17) % 256), h((i * 53 + 101) % 256)].join(":")
}

const iso = (msAgo: number) => new Date(Date.now() - msAgo).toISOString().replace(/\.\d+Z$/, "Z")

function wave(t: number, seed: number) {
  const s = t / 1000
  return (
    0.55 +
    0.25 * Math.sin(s / 7 + seed) +
    0.15 * Math.sin(s / 2.3 + seed * 2) +
    0.1 * Math.sin(s / 31 + seed * 3) +
    (Math.sin(s / 13 + seed) > 0.93 ? 1.6 : 0)
  )
}

function dailyShape(t: number) {
  const h = new Date(t).getHours() + new Date(t).getMinutes() / 60
  const evening = Math.exp(-((h - 21) ** 2) / 6)
  const noon = 0.5 * Math.exp(-((h - 12.5) ** 2) / 3)
  const night = h < 7 ? 0.08 : 0.2
  return night + evening + noon
}

export class DemoProvider implements Provider {
  readonly id = "demo"
  readonly boxKey = "demo"
  private devicesState: Device[]
  private blocked = new Set<string>()
  private wifiEnabled = true
  private guestEnabled = true
  private guestUntil = Date.now() + 6 * 3600 * 1000
  private networks: WifiState["networks"]
  private leases: NetworkState["leases"]
  private forwards: PortForward[]
  private pinholes: ConfigPinhole[]
  private schedules = new Map<string, DeviceSchedule>()
  private lan = { address: "192.168.1.1", netmask: "255.255.255.0", dhcpEnabled: true, dhcpStart: "192.168.1.10", dhcpEnd: "192.168.1.150" }
  private firewall = { ipv4: "Medium", ipv6: "Medium" }
  private ping = { ipv4: false, ipv6: false }
  private dmz: { id: string; ip: string; enabled: boolean } | null = null
  private counters = new Map<string, [number, number]>()
  private lastCount = Date.now()
  private bootedAt = Date.now() - (12 * 86400 + 7 * 3600 + 42 * 60) * 1000

  constructor() {
    this.devicesState = SEEDS.map((s, i) => {
      const m = mac(i + 1)
      const intf = INTERFACES.find((x) => x.key === s.intf)!
      return {
        key: m,
        mac: m,
        name: s.name,
        originalName: s.name,
        category: s.category,
        custom: { name: false, icon: false },
        blocked: false,
        reservedIp: null,
        rawType: s.type,
        active: s.active,
        ipv4: `192.168.${s.guest ? 144 : 1}.${10 + i * 3}`,
        ipv4Reserved: i === 5 || i === 3,
        ipv6: s.active && i % 3 === 0 ? [`2001:db8:1a2b:3c00::${(i + 10).toString(16)}`] : [],
        link: s.link,
        band: s.band ?? null,
        guest: s.guest === true,
        interfaceLabel: s.viaRepeater ? `${intf.name} · répéteur` : intf.name,
        interfaceKey: s.viaRepeater ? null : intf.key,
        signal: s.signal ?? null,
        snr: s.signal ? Math.round(95 + s.signal) : null,
        linkRate: s.link === "wifi" ? (s.band === "6" ? 2402 : s.band === "5" ? 1201 : 144) : null,
        standard: s.link === "wifi" ? (s.band === "2.4" ? "n" : "ax") : null,
        vendor: s.vendor,
        firstSeen: iso((200 + i * 23) * 86400000),
        lastConnection: iso(s.active ? (i + 1) * 3600000 : (i + 2) * 86400000),
        lastChanged: iso((i + 1) * 1800000),
      }
    })
    this.networks = [
      { key: "vap2g0priv", radioKey: "wl0", band: "2.4", label: "Wi-Fi 2,4 GHz", ssid: "Livebox-DEMO", enabled: true, active: true, broadcast: true, security: "WPA2-WPA3-Personal", securityModes: ["WPA2-Personal", "WPA2-WPA3-Personal", "WPA3-Personal"], password: "Fibre-Maison-2026!", channel: 6, autoChannel: true, bandwidth: "20MHz", standard: "bgnax", clients: 0, guest: false, secondary: false, wps: false },
      { key: "vap5g0priv", radioKey: "wl1", band: "5", label: "Wi-Fi 5 GHz", ssid: "Livebox-DEMO", enabled: true, active: true, broadcast: true, security: "WPA2-WPA3-Personal", securityModes: ["WPA2-Personal", "WPA2-WPA3-Personal", "WPA3-Personal"], password: "Fibre-Maison-2026!", channel: 44, autoChannel: true, bandwidth: "160MHz", standard: "anacax", clients: 0, guest: false, secondary: false, wps: false },
      { key: "vap6g0priv", radioKey: "wl2", band: "6", label: "Wi-Fi 6 GHz", ssid: "Livebox-DEMO", enabled: true, active: true, broadcast: true, security: "WPA3-Personal", securityModes: ["WPA3-Personal"], password: "Fibre-Maison-2026!", channel: 37, autoChannel: true, bandwidth: "320MHz", standard: "axbe", clients: 0, guest: false, secondary: false, wps: false },
      { key: "vap2g0guest", radioKey: "wl0", band: "2.4", label: "Invités 2,4 GHz", ssid: "Livebox-Invites", enabled: true, active: true, broadcast: true, security: "WPA2-Personal", securityModes: ["WPA2-Personal", "WPA2-WPA3-Personal"], password: "bienvenue-chez-nous", channel: 6, autoChannel: true, bandwidth: "20MHz", standard: "bgnax", clients: 0, guest: true, secondary: false, wps: null },
      { key: "vap5g0guest", radioKey: "wl1", band: "5", label: "Invités 5 GHz", ssid: "Livebox-Invites", enabled: true, active: true, broadcast: true, security: "WPA2-Personal", securityModes: ["WPA2-Personal", "WPA2-WPA3-Personal"], password: "bienvenue-chez-nous", channel: 44, autoChannel: true, bandwidth: "80MHz", standard: "anacax", clients: 0, guest: true, secondary: false, wps: null },
    ]
    this.leases = [
      { mac: this.devicesState[3].mac, ip: this.devicesState[3].ipv4!, name: this.devicesState[3].name },
      { mac: this.devicesState[5].mac, ip: this.devicesState[5].ipv4!, name: this.devicesState[5].name },
    ]
    this.forwards = [
      { id: "Plex", fullId: "webui_Plex", origin: "webui", description: "Plex", enabled: true, protocol: "6", externalPort: "32400", internalPort: "32400", destinationIp: this.devicesState[5].ipv4!, sourcePrefix: "" },
      { id: "Minecraft", fullId: "webui_Minecraft", origin: "webui", description: "Minecraft", enabled: false, protocol: "6,17", externalPort: "25565", internalPort: "25565", destinationIp: "192.168.1.40", sourcePrefix: "" },
    ]
    this.pinholes = [
      { id: "NAS_HTTPS", fullId: "webui_NAS_HTTPS", origin: "webui", description: "NAS HTTPS", protocol: "6", sourcePort: "", destinationPort: "443", destinationIp: "2001:db8:1a2b:3c00::f", sourcePrefix: "", enabled: true },
    ]
    // Weeknight time slots on the console, like a parental schedule (seconds from Monday 00:00).
    const night = (day: number) => ({ begin: day * 86400 + 21 * 3600, end: day * 86400 + 24 * 3600, state: "Disable" })
    this.schedules.set(this.devicesState[17].mac, {
      base: "Weekly",
      def: "Enable",
      enable: true,
      override: "",
      schedule: [0, 1, 2, 3].map(night),
    })
  }

  async interfaces() {
    return INTERFACES
  }

  private rates(t: number): Map<string, [number, number]> {
    const out = new Map<string, [number, number]>()
    let wanDown = 0
    let wanUp = 0
    const add = (key: string, d: number, u: number) => {
      const cur = out.get(key) ?? [0, 0]
      out.set(key, [cur[0] + d, cur[1] + u])
    }
    this.devicesState.forEach((d, i) => {
      if (!d.active || this.blocked.has(d.mac)) return
      const seed = SEEDS[i]
      const down = seed.weight * MB * wave(t, i * 1.7) * (0.6 + dailyShape(t))
      const up = down * (0.08 + 0.05 * Math.sin(t / 9000 + i))
      add(seed.intf, down, up)
      add(`sta:${d.mac}`, down, up)
      wanDown += down
      wanUp += up
    })
    add("veip0", wanDown * 1.03, wanUp * 1.05)
    add("bridge", wanDown, wanUp)
    return out
  }

  async sampleCounters(): Promise<CounterSample> {
    const now = Date.now()
    const dt = (now - this.lastCount) / 1000
    this.lastCount = now
    for (const [key, [d, u]] of this.rates(now)) {
      const cur = this.counters.get(key) ?? [0, 0]
      this.counters.set(key, [cur[0] + d * dt, cur[1] + u * dt])
    }
    const sample: CounterSample = { interfaces: {}, stations: {} }
    for (const [key, value] of this.counters) {
      if (key.startsWith("sta:")) {
        const m = key.slice(4)
        if (this.devicesState.find((d) => d.mac === m)?.link === "wifi") sample.stations[m] = value
      } else sample.interfaces[key] = value
    }
    for (const i of INTERFACES) sample.interfaces[i.key] ??= [0, 0]
    return sample
  }

  private series(hours: number, scale: number, seed: number): HistoryPoint[] {
    const step = hours <= 6 ? 30_000 : hours <= 24 ? 120_000 : 600_000
    const end = Date.now()
    const points: HistoryPoint[] = []
    for (let t = end - hours * 3600_000; t <= end; t += step) {
      const v = scale * MB * (0.15 + dailyShape(t)) * (0.7 + 0.3 * Math.sin(t / 600_000 + seed) + 0.2 * Math.sin(t / 97_000 + seed * 2))
      const burst = Math.sin(t / 1_300_000 + seed) > 0.96 ? scale * MB * 1.2 : 0
      points.push({ t, down: Math.max(0, v + burst), up: Math.max(0, v * 0.12 + burst * 0.05) })
    }
    return points
  }

  async interfaceHistory(key: string, hours: number) {
    const scales: Record<string, number> = { veip0: 18, eth1: 2.6, eth2: 1.4, eth3: 0.01, eth4: 4, wl0: 0.8, eth6: 4.5, eth7: 4, wlguest2: 0.05, wlguest5: 0.4 }
    if (!(key in scales)) return []
    return this.series(hours, scales[key], key.length)
  }

  async deviceHistory(macAddr: string, hours: number) {
    const i = this.devicesState.findIndex((d) => d.mac === macAddr)
    if (i < 0) return []
    return this.series(hours, SEEDS[i].weight, i)
  }

  private withState(d: Device): Device {
    const lease = this.leases.find((l) => l.mac === d.mac)
    return applyOverride(
      { ...d, blocked: this.blocked.has(d.mac), reservedIp: lease?.ip ?? null, ipv4Reserved: !!lease && lease.ip === d.ipv4 },
      overridesFor(this.boxKey)[d.mac],
    )
  }

  async devices() {
    return this.devicesState.map((d) => this.withState(d))
  }

  async device(macAddr: string): Promise<DeviceDetail> {
    const found = this.devicesState.find((x) => x.mac === macAddr)
    if (!found) throw new LiveboxError("Appareil introuvable.", "api", 404)
    const d = this.withState(found)
    return {
      ...d,
      dnsName: d.name.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-"),
      ipSource: d.ipv4Reserved ? "Static" : "DHCP",
      raw: { DeviceType: d.rawType, PhysAddress: d.mac, Active: d.active },
    }
  }

  async renameDevice(macAddr: string, name: string) {
    const d = this.devicesState.find((x) => x.mac === macAddr)
    if (d) d.name = name
  }

  async resetDeviceName(macAddr: string) {
    const i = this.devicesState.findIndex((x) => x.mac === macAddr)
    if (i >= 0) this.devicesState[i].name = SEEDS[i]?.name ?? this.devicesState[i].name
  }

  async setDeviceType(macAddr: string, type: string) {
    const d = this.devicesState.find((x) => x.mac === macAddr)
    if (d) d.rawType = type
  }

  async setDeviceBlocked(macAddr: string, blocked: boolean) {
    if (blocked) this.blocked.add(macAddr)
    else this.blocked.delete(macAddr)
    const current = this.schedules.get(macAddr)
    if (current || blocked) {
      this.schedules.set(macAddr, { base: "Weekly", def: "Enable", enable: true, schedule: [], ...current, override: blocked ? "Disable" : "Enable" })
    }
  }

  async wakeDevice() {}

  async forgetDevice(macAddr: string) {
    this.devicesState = this.devicesState.filter((d) => d.mac !== macAddr)
  }

  async overview(): Promise<Overview> {
    const active = this.devicesState.filter((d) => d.active)
    const t = Date.now()
    return {
      box: {
        model: "Livebox 7",
        rawModel: "Livebox 7",
        software: "SG70-fr-G08.R03.C02_12",
        serial: "DEMO000001",
        hardware: "SG_LB7_1.1.3",
        uptime: Math.round((t - this.bootedAt) / 1000),
        reboots: 14,
        mac: "02:00:5E:00:B0:01",
        status: "Up",
        memory: { total: 2_097_152, free: 1_063_420 + Math.round(30_000 * Math.sin(t / 20000)) },
        time: new Date(t).toUTCString(),
      },
      wan: {
        connected: true,
        state: "Connected",
        linkType: "SFP",
        linkState: "up",
        protocol: "dhcp",
        ipv4: "203.0.113.58",
        ipv6: "2001:db8:1a2b:3c00::1",
        ipv6Prefix: "2001:db8:1a2b:3c00::/56",
        gateway: "203.0.113.1",
        dns: ["192.0.2.53", "192.0.2.54"],
        lastError: "None",
        mode: "XGSPON_DHCP",
        offer: "Livebox Max Fibre",
        downMaxMbps: 8000,
        upMaxMbps: 1000,
      },
      optical: {
        rxPower: -17.4 + 0.15 * Math.sin(t / 30000),
        txPower: 6.2,
        temperature: 48 + Math.round(Math.sin(t / 60000) * 2),
        voltage: 3.29,
        bias: 7.6,
        state: "O5_Operation",
        maxRate: 10000,
        linkType: "XGS-PON",
        downRateMbps: 9953,
        upRateMbps: 9953,
      },
      wifi: { enabled: this.wifiEnabled, guestEnabled: this.guestEnabled },
      services: { internet: true, tv: true, phone: true },
      devices: {
        total: this.devicesState.length,
        active: active.length,
        wifi: active.filter((d) => d.link === "wifi").length,
        ethernet: active.filter((d) => d.link === "ethernet").length,
      },
    }
  }

  async wifi(): Promise<WifiState> {
    const active = this.devicesState.filter((d) => d.active && d.link === "wifi")
    return {
      enabled: this.wifiEnabled,
      guestEnabled: this.guestEnabled,
      guestTimerSeconds: this.guestEnabled ? Math.max(0, Math.round((this.guestUntil - Date.now()) / 1000)) : 0,
      unifiedSsid: new Set(this.networks.filter((n) => !n.guest).map((n) => n.ssid)).size === 1,
      networks: this.networks.map((n) => ({
        ...n,
        active: n.enabled && this.wifiEnabled && (!n.guest || this.guestEnabled),
        clients: active.filter((d) => d.band === n.band && d.guest === n.guest).length,
      })),
    }
  }

  async setWifiEnabled(enabled: boolean) {
    this.wifiEnabled = enabled
  }

  async setGuestEnabled(enabled: boolean, hours: number) {
    this.guestEnabled = enabled
    this.guestUntil = Date.now() + (hours || 24) * 3600 * 1000
  }

  async updateWifiNetworks(keys: string[], patch: NetworkPatch) {
    for (const n of this.networks) {
      if (!keys.includes(n.key)) continue
      if (patch.ssid !== undefined) n.ssid = patch.ssid
      if (patch.password !== undefined) n.password = patch.password
      if (patch.enabled !== undefined) n.enabled = patch.enabled
      if (patch.broadcast !== undefined) n.broadcast = patch.broadcast
    }
  }

  async network(): Promise<NetworkState> {
    return {
      lan: { ...this.lan, leaseTime: 86400 },
      leases: this.leases.map((l) => ({ ...l, name: this.devicesState.find((d) => d.mac === l.mac)?.name ?? null })),
      forwards: this.forwards.map((f) => ({ ...f })),
      dmz: this.dmz ? [{ ...this.dmz }] : [],
      firewall: { ...this.firewall },
      upnp: 3,
    }
  }

  async addLease(macAddr: string, ip: string) {
    if (this.leases.some((l) => l.ip === ip)) throw new LiveboxError("Cette adresse IP est déjà réservée.", "api")
    this.leases = [...this.leases.filter((l) => l.mac !== macAddr), { mac: macAddr, ip, name: null }]
  }

  async deleteLease(macAddr: string) {
    this.leases = this.leases.filter((l) => l.mac !== macAddr)
  }

  async saveForward(input: ForwardInput, existing?: PortForward) {
    const id = existing?.id ?? input.id ?? (input.description.replace(/[^a-zA-Z0-9]+/g, "_") || `regle_${Date.now()}`)
    const rule: PortForward = {
      id,
      fullId: `webui_${id}`,
      origin: "webui",
      description: input.description,
      enabled: input.enabled,
      protocol: input.protocol,
      externalPort: input.externalPort,
      internalPort: input.internalPort,
      destinationIp: input.destinationIp,
      sourcePrefix: input.sourcePrefix ?? existing?.sourcePrefix ?? "",
    }
    if (existing && existing.fullId !== rule.fullId) this.forwards = this.forwards.filter((f) => f.fullId !== existing.fullId)
    this.forwards = [...this.forwards.filter((f) => f.fullId !== rule.fullId), rule]
  }

  async deleteForward(rule: PortForward) {
    this.forwards = this.forwards.filter((f) => f.fullId !== rule.fullId)
  }

  /** Names the demo pretends were given in the Orange web interface. */
  private static NAMED = new Set([0, 2, 6, 10, 20, 21, 22])

  async readConfig(): Promise<BoxConfig> {
    const devices = await this.devices()
    const liveboxCustom: BoxConfig["liveboxCustom"] = {}
    this.devicesState.forEach((d, i) => {
      if (DemoProvider.NAMED.has(i) || d.name !== (SEEDS[i]?.name ?? d.name)) liveboxCustom[d.mac] = { name: true, type: false }
    })
    const schedules: BoxConfig["schedules"] = {}
    for (const [m, sch] of this.schedules) schedules[m] = structuredClone(sch)
    const wifi = await this.wifi()
    return {
      model: "Livebox 7",
      software: "SG70-fr-G08.R03.C02_12",
      wifi: { enabled: this.wifiEnabled, networks: wifi.networks.map((n) => ({ ...n })) },
      network: await this.network(),
      pinholes: this.pinholes.map((p) => ({ ...p })),
      ping: { ...this.ping },
      ipv6Prefix: "2001:db8:1a2b:3c00::/56",
      devices,
      liveboxCustom,
      schedules,
    }
  }

  async applyWifi(input: { enabled?: boolean; networks: WifiChange[] }) {
    await new Promise((r) => setTimeout(r, 1200))
    for (const c of input.networks) {
      const n = this.networks.find((x) => x.key === c.key)
      if (!n) throw new LiveboxError("Réseau Wi-Fi introuvable.", "api", 404)
      if (c.ssid !== undefined) n.ssid = c.ssid
      if (c.password !== undefined) n.password = c.password
      if (c.security !== undefined) n.security = c.security
      if (c.enabled !== undefined) n.enabled = c.enabled
      if (c.broadcast !== undefined) n.broadcast = c.broadcast
      if (c.wps !== undefined) n.wps = c.wps
    }
    if (input.enabled !== undefined) this.wifiEnabled = input.enabled
  }

  async setSchedule(macAddr: string, schedule: DeviceSchedule) {
    this.schedules.set(macAddr, structuredClone(schedule))
    if (schedule.override === "Disable") this.blocked.add(macAddr)
    else this.blocked.delete(macAddr)
  }

  async savePinhole(rule: BackupPinhole) {
    this.pinholes = [...this.pinholes.filter((p) => p.id !== rule.id), { ...rule, fullId: `webui_${rule.id}`, origin: "webui" }]
  }

  async setDmz(ip: string, enabled: boolean, existingId?: string) {
    this.dmz = { id: existingId ?? "webui", ip, enabled }
  }

  async setFirewallLevel(version: 4 | 6, level: string) {
    if (version === 4) this.firewall.ipv4 = level
    else this.firewall.ipv6 = level
  }

  async setPing(value: { ipv4: boolean; ipv6: boolean }) {
    this.ping = { ...value }
  }

  async setDhcp(input: DhcpInput) {
    this.lan = { ...input }
  }

  async phone(): Promise<PhoneState> {
    const h = 3600_000
    const calls: PhoneState["calls"] = [
      { id: "1", number: "0639981234", name: "Maman", type: "incoming", at: iso(2 * h), duration: 754 },
      { id: "2", number: "0199001122", name: null, type: "missed", at: iso(5 * h), duration: 0 },
      { id: "3", number: "0639985678", name: "Julien", type: "outgoing", at: iso(26 * h), duration: 312 },
      { id: "4", number: "0199003344", name: "Service client", type: "outgoing", at: iso(30 * h), duration: 1460 },
      { id: "5", number: "0639981234", name: "Maman", type: "incoming", at: iso(50 * h), duration: 1820 },
      { id: "6", number: "0199005566", name: null, type: "missed", at: iso(74 * h), duration: 0 },
      { id: "7", number: "0199007788", name: "Cabinet médical", type: "incoming", at: iso(98 * h), duration: 95 },
    ]
    return { lines: [{ name: "Ligne 1", number: "+33 1 99 00 12 34", enabled: true, status: "Up" }], calls }
  }

  async topology(): Promise<TopoNode> {
    const devices = await this.devices()
    const raw = (d: Device, medium: string, extra = "") => ({
      Key: d.mac,
      Name: d.name,
      DeviceType: d.rawType,
      InterfaceType: medium,
      Tags: `physical ${medium === "Wi-Fi" ? "wifi" : "eth"} ${extra}`.trim(),
      Children: [] as unknown[],
    })
    const named = (n: string) => devices.find((d) => d.name === n || d.originalName === n)!
    const viaRep = SEEDS.map((s, i) => (s.viaRepeater ? this.devicesState[i].mac : null)).filter(Boolean)
    const infraNames = new Set(["CPL Salon", "CPL Garage", "Répéteur Wi-Fi 6"])
    const onIntf = (key: string) =>
      devices
        .filter((d, i) => SEEDS[i]?.intf === key && !viaRep.includes(d.mac) && !infraNames.has(SEEDS[i].name))
        .map((d) => raw(d, d.link === "wifi" ? "Wi-Fi" : "Ethernet"))

    const rep = { ...raw(named("Répéteur Wi-Fi 6"), "", "ssw wifi") }
    const repMac = rep.Key
    rep.Children = [
      {
        Key: `_${repMac}_vap5g0priv`,
        Tags: "wifi interface",
        Children: devices.filter((d) => viaRep.includes(d.mac) && d.band === "5").map((d) => raw(d, "Wi-Fi")),
      },
      {
        Key: `_${repMac}_vap2g0priv`,
        Tags: "wifi interface",
        Children: devices.filter((d) => viaRep.includes(d.mac) && d.band === "2.4").map((d) => raw(d, "Wi-Fi")),
      },
      { Key: `_${repMac}_eth0`, Tags: "eth interface", InterfaceType: "Ethernet", Children: [] },
    ]
    const cplB = { ...raw(named("CPL Garage"), "HomePlug"), Children: [rep] }
    const cplA = { ...raw(named("CPL Salon"), "Ethernet"), Children: [cplB] }

    const lan = INTERFACES.filter((i) => i.kind === "eth" || i.kind === "wifi").map((i) => ({
      Key: i.key,
      Tags: i.kind === "wifi" ? "self wifi interface" : "self eth interface",
      InterfaceType: i.kind === "wifi" ? "" : "Ethernet",
      Children: i.key === "eth3" ? [...onIntf(i.key), cplA] : onIntf(i.key),
    }))
    const guest = INTERFACES.filter((i) => i.kind === "guest").map((i) => ({
      Key: i.key,
      Tags: "self wifi interface",
      Children: onIntf(i.key),
    }))
    return buildTopologyTree(
      {
        Key: "HGW",
        Tags: "self physical hgw",
        Children: [
          { Key: "lan", Tags: "self interface", Children: lan },
          { Key: "guest", Tags: "self interface", Children: guest },
        ],
      },
      { devices, interfaces: INTERFACES, boxLabel: "Livebox 7", wanLabel: "Fibre XGS-PON" },
    )
  }

  async reboot() {
    this.bootedAt = Date.now()
  }
}
