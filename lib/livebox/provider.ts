import "server-only"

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
  WifiState,
} from "@/lib/types"

export interface CounterSample {
  /** interface key -> cumulative bytes [down, up] */
  interfaces: Record<string, [number, number]>
  /** station MAC -> cumulative bytes [down, up] */
  stations: Record<string, [number, number]>
}

export interface ForwardInput {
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
  phone(): Promise<PhoneState>
  topology(): Promise<TopoNode>
  reboot(): Promise<void>
}
