import "server-only"

import type { BackupPinhole, DeviceSchedule } from "@/lib/backup"
import type {
  Device,
  DeviceDetail,
  HistoryPoint,
  InterfaceInfo,
  NetworkState,
  Overview,
  PhoneState,
  PortForward,
  TopoNode,
  WifiBand,
  WifiState,
} from "@/lib/types"

export interface CounterSample {
  /** interface key -> cumulative bytes [down, up] */
  interfaces: Record<string, [number, number]>
  /** station MAC -> cumulative bytes [down, up] */
  stations: Record<string, [number, number]>
}

export interface ForwardInput {
  /** Rule id to use for a new rule (restores keep the original one) */
  id?: string
  sourcePrefix?: string
  description: string
  protocol: "6" | "17" | "6,17"
  externalPort: string
  internalPort: string
  destinationIp: string
  enabled: boolean
}

export interface NetworkPatch {
  ssid?: string
  password?: string
  enabled?: boolean
  broadcast?: boolean
}

export interface ConfigWifiNetwork {
  key: string
  band: WifiBand | null
  guest: boolean
  secondary: boolean
  ssid: string
  password: string | null
  security: string | null
  /** Security modes this network accepts, when the Livebox says */
  securityModes: string[] | null
  enabled: boolean
  broadcast: boolean
  wps: boolean | null
}

export interface ConfigPinhole extends BackupPinhole {
  fullId: string
  origin: string
}

/** Everything a backup saves, read strictly: a failed read throws instead of looking empty. */
export interface BoxConfig {
  model: string
  software: string | null
  wifi: { enabled: boolean; networks: ConfigWifiNetwork[] } | null
  network: NetworkState
  pinholes: ConfigPinhole[]
  ping: { ipv4: boolean; ipv6: boolean } | null
  ipv6Prefix: string | null
  devices: Device[]
  /** Names and types given on the Livebox itself (Orange web UI or Livebox Pulse), by MAC */
  liveboxCustom: Record<string, { name: boolean; type: boolean }>
  /** Internet access schedules, by MAC */
  schedules: Record<string, DeviceSchedule>
}

export interface WifiChange {
  key: string
  ssid?: string
  password?: string
  security?: string
  enabled?: boolean
  broadcast?: boolean
  wps?: boolean
}

export interface DhcpInput {
  address: string
  netmask: string
  dhcpEnabled: boolean
  dhcpStart: string
  dhcpEnd: string
}

export interface Provider {
  readonly id: string
  /** Stable key for data saved per Livebox (custom names and icons) */
  readonly boxKey: string
  overview(): Promise<Overview>
  interfaces(): Promise<InterfaceInfo[]>
  devices(): Promise<Device[]>
  device(mac: string): Promise<DeviceDetail>
  renameDevice(mac: string, name: string): Promise<void>
  /** Drops the name given through the web UI so the Livebox goes back to the device's own name */
  resetDeviceName(mac: string): Promise<void>
  setDeviceType(mac: string, type: string): Promise<void>
  setDeviceBlocked(mac: string, blocked: boolean): Promise<void>
  wakeDevice(mac: string): Promise<void>
  forgetDevice(mac: string): Promise<void>
  deviceHistory(mac: string, hours: number): Promise<HistoryPoint[]>
  sampleCounters(interfaces: InterfaceInfo[]): Promise<CounterSample>
  interfaceHistory(key: string, hours: number): Promise<HistoryPoint[]>
  wifi(): Promise<WifiState>
  setWifiEnabled(enabled: boolean): Promise<void>
  setGuestEnabled(enabled: boolean, hours: number): Promise<void>
  updateWifiNetworks(keys: string[], patch: NetworkPatch): Promise<void>
  network(): Promise<NetworkState>
  addLease(mac: string, ip: string): Promise<void>
  deleteLease(mac: string): Promise<void>
  saveForward(input: ForwardInput, existing?: PortForward): Promise<void>
  deleteForward(rule: PortForward): Promise<void>
  readConfig(): Promise<BoxConfig>
  applyWifi(input: { enabled?: boolean; networks: WifiChange[] }): Promise<void>
  setSchedule(mac: string, schedule: DeviceSchedule): Promise<void>
  savePinhole(rule: BackupPinhole): Promise<void>
  setDmz(ip: string, enabled: boolean, existingId?: string): Promise<void>
  setFirewallLevel(version: 4 | 6, level: string): Promise<void>
  setPing(value: { ipv4: boolean; ipv6: boolean }): Promise<void>
  setDhcp(input: DhcpInput): Promise<void>
  phone(): Promise<PhoneState>
  topology(): Promise<TopoNode>
  reboot(): Promise<void>
}
