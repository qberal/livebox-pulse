export type DeviceCategory =
  | "phone"
  | "tablet"
  | "laptop"
  | "computer"
  | "server"
  | "tv"
  | "decoder"
  | "console"
  | "speaker"
  | "headphones"
  | "printer"
  | "camera"
  | "nas"
  | "repeater"
  | "plc"
  | "network"
  | "watch"
  | "ebook"
  | "car"
  | "bulb"
  | "plug"
  | "thermostat"
  | "appliance"
  | "vacuum"
  | "smart-home"
  | "other"

export type WifiBand = "2.4" | "5" | "6"
export type LinkKind = "ethernet" | "wifi" | "unknown"

export interface Device {
  key: string
  mac: string
  name: string
  /** Name reported by the Livebox, before Livebox Pulse's saved name is applied */
  originalName: string
  category: DeviceCategory
  /** Name and icon saved in Livebox Pulse, which win over the Livebox's own data */
  custom: { name: boolean; icon: boolean }
  /** Internet access blocked through the Livebox scheduler */
  blocked: boolean
  /** IPv4 address reserved for this device in the DHCP server */
  reservedIp: string | null
  rawType: string
  active: boolean
  ipv4: string | null
  ipv4Reserved: boolean
  ipv6: string[]
  link: LinkKind
  band: WifiBand | null
  guest: boolean
  interfaceLabel: string | null
  /** HomeLan interface the device is attached to (e.g. vap5g0priv0, ETH2) */
  interfaceKey: string | null
  signal: number | null
  snr: number | null
  /** Mbit/s, last negotiated rate (Wi-Fi) */
  linkRate: number | null
  standard: string | null
  vendor: string | null
  firstSeen: string | null
  lastConnection: string | null
  lastChanged: string | null
}

export interface DeviceDetail extends Device {
  dnsName: string | null
  ipSource: string | null
  raw: Record<string, unknown>
}

export interface InterfaceInfo {
  key: string
  name: string
  kind: "wan" | "lan" | "eth" | "wifi" | "guest"
  /** Friendly name used by HomeLan history queries */
  historyId: string | null
}

export interface InterfaceSample {
  key: string
  /** bytes/s toward the home (download) */
  down: number
  /** bytes/s toward the internet (upload) */
  up: number
}

export interface LiveSnapshot {
  t: number
  interfaces: InterfaceInfo[]
  /** one point per sample: t (ms) + per interface rates */
  points: Array<{ t: number; rates: Record<string, [number, number]> }>
  /** per device (MAC) live Wi-Fi rates, bytes/s [down, up] */
  stations: Record<string, [number, number]>
  intervalMs: number
}

export interface HistoryPoint {
  t: number
  down: number
  up: number
}

export interface OpticalInfo {
  rxPower: number | null
  txPower: number | null
  temperature: number | null
  voltage: number | null
  bias: number | null
  state: string | null
  maxRate: number | null
  linkType: string | null
  downRateMbps: number | null
  upRateMbps: number | null
}

export interface Overview {
  box: {
    model: string
    rawModel: string
    software: string
    serial: string | null
    hardware: string | null
    uptime: number
    reboots: number | null
    mac: string | null
    status: string | null
    memory: { total: number; free: number } | null
    time: string | null
  }
  wan: {
    connected: boolean
    state: string
    linkType: string | null
    linkState: string | null
    protocol: string | null
    ipv4: string | null
    ipv6: string | null
    ipv6Prefix: string | null
    gateway: string | null
    dns: string[]
    lastError: string | null
    mode: string | null
    offer: string | null
    downMaxMbps: number | null
    upMaxMbps: number | null
  }
  optical: OpticalInfo | null
  wifi: { enabled: boolean; guestEnabled: boolean }
  services: { internet: boolean | null; tv: boolean | null; phone: boolean | null }
  devices: { total: number; active: number; wifi: number; ethernet: number }
}

export interface WifiNetwork {
  key: string
  radioKey: string | null
  band: WifiBand | null
  label: string
  ssid: string
  enabled: boolean
  active: boolean
  broadcast: boolean
  security: string | null
  /** Security modes the network accepts (WPA2-Personal, WPA3-Personal…), when known */
  securityModes: string[] | null
  password: string | null
  channel: number | null
  autoChannel: boolean | null
  bandwidth: string | null
  standard: string | null
  clients: number
  guest: boolean
  /** extra SSIDs on the same radio (mesh backhaul, etc.) */
  secondary: boolean
  wps: boolean | null
}

export interface WifiState {
  enabled: boolean
  guestEnabled: boolean
  guestTimerSeconds: number | null
  unifiedSsid: boolean | null
  networks: WifiNetwork[]
}

export interface StaticLease {
  mac: string
  ip: string
  name: string | null
}

export interface PortForward {
  id: string
  fullId: string
  origin: string
  description: string
  enabled: boolean
  protocol: string
  externalPort: string
  internalPort: string
  destinationIp: string
  sourcePrefix: string
}

export interface NetworkState {
  lan: {
    address: string | null
    netmask: string | null
    dhcpEnabled: boolean | null
    dhcpStart: string | null
    dhcpEnd: string | null
    leaseTime: number | null
  }
  leases: StaticLease[]
  forwards: PortForward[]
  dmz: Array<{ id: string; ip: string; enabled: boolean }>
  firewall: { ipv4: string | null; ipv6: string | null }
  upnp: number
}

export interface CallEntry {
  id: string
  number: string
  name: string | null
  type: "incoming" | "outgoing" | "missed"
  at: string
  duration: number
}

export interface PhoneState {
  lines: Array<{ name: string; number: string | null; enabled: boolean; status: string | null }>
  calls: CallEntry[]
}

export interface SessionInfo {
  authenticated: boolean
  demo: boolean
  url: string | null
  model: string | null
  envManaged: boolean
}

export type TopoKind = "internet" | "box" | "port" | "wifi" | "guest" | "device" | "repeater" | "plc" | "group"
export type TopoLink = "fiber" | "ethernet" | "wifi" | "plc" | "internal"

export interface TopoNode {
  id: string
  kind: TopoKind
  label: string
  sub: string | null
  mac: string | null
  vendor: string | null
  /** Livebox interface key, for live rates */
  intfKey: string | null
  category: DeviceCategory | null
  active: boolean
  /** How this node reaches its parent */
  link: TopoLink
  children: TopoNode[]
}
