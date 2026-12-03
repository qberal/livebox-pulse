import "server-only"

import type {
  CallEntry,
  Device,
  DeviceDetail,
  HistoryPoint,
  InterfaceInfo,
  NetworkState,
  OpticalInfo,
  Overview,
  PhoneState,
  PortForward,
  TopoNode,
  WifiNetwork,
  WifiState,
} from "@/lib/types"

import { type BackupPinhole, type DeviceSchedule, meaningfulSchedule } from "@/lib/backup"
import { LIVEBOX_TYPES } from "@/lib/device-icons"

import { bandFrom, bandLabel, buildInterfaceList, normalizeDevice, num, str, swapsStats } from "./normalize"
import { applyOverride, type DeviceOverride, overridesFor } from "./overrides"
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
import { LiveboxError, type LiveboxSession } from "./session"

type Raw = Record<string, unknown>

const MODEL_NAMES: Record<string, string> = {
  "Livebox Fibre": "Livebox 5",
  "Livebox Nautilus": "Livebox S",
}

async function safe<T>(promise: Promise<T>): Promise<T | null> {
  try {
    return await promise
  } catch (error) {
    if (error instanceof LiveboxError && (error.code === "unreachable" || error.code === "auth")) throw error
    return null
  }
}

const asRecord = (v: unknown): Raw => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {})
const asArray = (v: unknown): Raw[] => (Array.isArray(v) ? (v as Raw[]) : [])
const toMs = (t: number) => (t < 1e12 ? t * 1000 : t)

const RESYNC_EVERY_MS = 30 * 60 * 1000

export class RealProvider implements Provider {
  readonly boxKey: string

  constructor(
    private readonly s: LiveboxSession,
    readonly id: string,
  ) {
    this.boxKey = `real:${s.url}`
  }

  private resynced = new Map<string, number>()

  private intfPromise: Promise<InterfaceInfo[]> | null = null
  private boxMac: string | null = null

  async interfaces(): Promise<InterfaceInfo[]> {
    this.intfPromise ??= this.s
      .status<Record<string, Raw>>("HomeLan.Interface", "get", undefined, { timeout: 10000 })
      .then((d) => buildInterfaceList(asRecord(d) as Record<string, Raw>))
      .catch((error) => {
        this.intfPromise = null
        throw error
      })
    return this.intfPromise
  }

  private async interfaceMap() {
    const list = await safe(this.interfaces())
    const map = new Map<string, InterfaceInfo>()
    for (const i of list ?? []) {
      map.set(i.key, i)
      map.set(i.key.toLowerCase(), i)
    }
    return map
  }

  private async rawDevices(): Promise<Raw[]> {
    const d = await this.s.status("Devices", "get", { expression: "physical and !self and !voice" }, {
      timeout: 12000,
      cacheMs: 2500,
    })
    return asArray(d).filter((dev) => !(dev.Active === true && !str(dev.Layer2Interface)))
  }

  private async blockedSet(): Promise<Set<string>> {
    const reply = await this.s.call("Scheduler", "getCompleteSchedules", { type: "ToD" }, { cacheMs: 4000 })
    const list = asArray(asRecord(reply.data).scheduleInfo)
    return new Set(
      list.filter((x) => x.override === "Disable" && x.value === "Disable").map((x) => String(x.ID ?? "").toUpperCase()),
    )
  }

  private async leaseMap(): Promise<Map<string, string>> {
    const d = await this.s.status("DHCPv4.Server.Pool.default", "getStaticLeases", undefined, { cacheMs: 4000 })
    return new Map(asArray(d).map((x) => [(str(x.MACAddress) ?? "").toUpperCase(), str(x.IPAddress) ?? ""]))
  }

  async devices(): Promise<Device[]> {
    const [raw, map, blocked, leases] = await Promise.all([
      this.rawDevices(),
      this.interfaceMap(),
      safe(this.blockedSet()),
      safe(this.leaseMap()),
    ])
    const overrides = overridesFor(this.boxKey)
    this.resync(raw, overrides)
    return raw.map((r) => {
      const d = normalizeDevice(r, map)
      return applyOverride(
        { ...d, blocked: blocked?.has(d.mac) ?? false, reservedIp: leases?.get(d.mac) || null },
        overrides[d.mac],
      )
    })
  }

  /** Puts saved names and icons back on the Livebox when it lost them (reset, forgotten device…). */
  private resync(raw: Raw[], overrides: Record<string, DeviceOverride>) {
    const now = Date.now()
    for (const r of raw) {
      const mac = (str(r.PhysAddress) ?? str(r.Key) ?? "").toUpperCase()
      const o = overrides[mac]
      if (!o) continue
      const name = o.name !== undefined && str(r.Name) !== o.name ? o.name : null
      const type = o.icon ? LIVEBOX_TYPES[o.icon] : undefined
      const typeToSet = type && str(r.DeviceType) !== type ? type : null
      if (!name && !typeToSet) continue
      if (now - (this.resynced.get(mac) ?? 0) < RESYNC_EVERY_MS) continue
      this.resynced.set(mac, now)
      const key = str(r.Key) ?? mac
      void (async () => {
        try {
          if (name) await this.s.call(`Devices.Device.${key}`, "setName", { name })
          if (typeToSet) await this.s.call(`Devices.Device.${key}`, "setType", { type: typeToSet })
          this.s.invalidate("Devices")
        } catch {
          // Best effort: Livebox Pulse keeps showing the saved values either way.
        }
      })()
    }
  }

  private async deviceInfo() {
    const d = asRecord(await this.s.status("DeviceInfo", "get", undefined, { cacheMs: 5000 }))
    this.boxMac = (str(d.BaseMAC) ?? "").toUpperCase() || null
    return d
  }

  private async optical(): Promise<OpticalInfo | null> {
    const list = await this.interfaces()
    const wan = list.find((i) => i.kind === "wan" && /PON/i.test(i.historyId ?? ""))
    if (!wan) return null
    const mibs = asRecord(await this.s.status(`NeMo.Intf.${wan.key}`, "getMIBs", { mibs: "gpon" }, { cacheMs: 5000 }))
    const g = asRecord(asRecord(mibs.gpon)[wan.key])
    if (!Object.keys(g).length) return null
    const rx = num(g.SignalRxPower)
    const tx = num(g.SignalTxPower)
    const voltage = num(g.Voltage)
    const bias = num(g.Bias)
    return {
      rxPower: rx === null ? null : rx / 1000,
      txPower: tx === null ? null : tx / 1000,
      temperature: num(g.Temperature),
      voltage: voltage === null ? null : voltage / 10000,
      bias: bias === null ? null : bias > 1000 ? bias / 10000 : bias,
      downRateMbps: num(g.DownstreamCurrRate) ? Math.round(num(g.DownstreamCurrRate)! / 1000) : null,
      upRateMbps: num(g.UpstreamCurrRate) ? Math.round(num(g.UpstreamCurrRate)! / 1000) : null,
      state: str(g.OnuState) ?? str(g.ONUState),
      maxRate: num(g.MaxBitRateSupported),
      linkType: /XGS/i.test(wan.historyId ?? "") ? "XGS-PON" : "GPON",
    }
  }

  async overview(): Promise<Overview> {
    const info = await this.deviceInfo()
    const [wan, nmc, memory, time, box, optical, wifi, power, guest, devices] = await Promise.all([
      safe(this.s.data("NMC", "getWANStatus", undefined, { cacheMs: 3000 })),
      safe(this.s.status<Raw>("NMC", "get", undefined, { cacheMs: 10000 })),
      safe(this.s.status<Raw>("DeviceInfo.MemoryStatus", "get", undefined, { cacheMs: 5000 })),
      safe(this.s.data("Time", "getTime")),
      this.boxMac ? safe(this.s.status<Raw>(`Devices.Device.${this.boxMac}`, "get", undefined, { cacheMs: 5000 })) : null,
      safe(this.optical()),
      safe(this.s.status<Raw>("NMC.Wifi", "get", undefined, { timeout: 15000, cacheMs: 3000 })),
      safe(this.s.status<Raw>("PowerManagement", "getProfiles", { profiles: ["WiFi"] }, { cacheMs: 3000 })),
      safe(this.s.status<Raw>("NMC.Guest", "get", undefined, { timeout: 15000, cacheMs: 3000 })),
      safe(this.devices()),
    ])
    const w = asRecord(wan)
    const n = asRecord(nmc)
    const b = asRecord(box)
    const rawModel = str(info.ProductClass) ?? "Livebox"
    const active = (devices ?? []).filter((d) => d.active)
    const wifiPower = asRecord(asRecord(power).WiFi)
    const linkState = str(w.LinkState)
    const connection = str(w.ConnectionState) ?? str(w.WanState) ?? "unknown"

    return {
      box: {
        model: MODEL_NAMES[rawModel] ?? rawModel,
        rawModel,
        software: str(info.SoftwareVersion) ?? "",
        serial: str(info.SerialNumber),
        hardware: str(info.HardwareVersion),
        uptime: num(info.UpTime) ?? 0,
        reboots: num(info.NumberOfReboots),
        mac: this.boxMac,
        status: str(info.DeviceStatus),
        memory: memory ? { total: num(memory.Total) ?? 0, free: num(memory.Free) ?? 0 } : null,
        time: str(asRecord(time).time),
      },
      wan: {
        connected: /^(bound|connected|up)$/i.test(connection) || str(w.WanState) === "up",
        state: connection,
        linkType: str(w.LinkType),
        linkState,
        protocol: str(w.Protocol),
        ipv4: str(w.IPAddress) ?? str(info.ExternalIPAddress),
        ipv6: str(w.IPv6Address),
        ipv6Prefix: str(w.IPv6DelegatedPrefix),
        gateway: str(w.RemoteGateway),
        dns: (str(w.DNSServers) ?? "").split(",").map((x) => x.trim()).filter(Boolean),
        lastError: str(w.LastConnectionError),
        mode: str(n.WanMode),
        offer: str(n.OfferName) ?? str(n.OfferType),
        downMaxMbps: num(b.DownstreamMaxBitRate),
        upMaxMbps: num(b.UpstreamMaxBitRate),
      },
      optical,
      wifi: {
        enabled: asRecord(wifi).Enable === true && wifiPower.Enable !== false,
        guestEnabled: asRecord(guest).Status === "Enabled" || asRecord(guest).Enable === true,
      },
      services: {
        internet: typeof b.Internet === "boolean" ? b.Internet : null,
        tv: typeof b.IPTV === "boolean" ? b.IPTV : null,
        phone: typeof b.Telephony === "boolean" ? b.Telephony : null,
      },
      devices: {
        total: devices?.length ?? 0,
        active: active.length,
        wifi: active.filter((d) => d.link === "wifi").length,
        ethernet: active.filter((d) => d.link === "ethernet").length,
      },
    }
  }

  private async schedule(mac: string) {
    try {
      const reply = await this.s.call("Scheduler", "getSchedule", { type: "ToD", ID: mac })
      if (!reply.status) return null
      return asRecord(asRecord(reply.data).scheduleInfo)
    } catch {
      return null
    }
  }

  async device(mac: string): Promise<DeviceDetail> {
    const [raw, map, schedule, leases] = await Promise.all([
      this.s.status<Raw>(`Devices.Device.${mac}`, "get"),
      this.interfaceMap(),
      this.schedule(mac),
      safe(this.leaseMap()),
    ])
    const r = asRecord(raw)
    const base = applyOverride(normalizeDevice(r, map), overridesFor(this.boxKey)[mac.toUpperCase()])
    const names = asArray(r.Names)
    return {
      ...base,
      reservedIp: leases?.get(base.mac) || null,
      blocked: schedule?.override === "Disable" && schedule?.value === "Disable",
      dnsName: str(names.find((x) => x.Source === "dns")?.Name),
      ipSource: str(r.IPAddressSource),
      raw: r,
    }
  }

  async renameDevice(mac: string, name: string) {
    await this.s.call(`Devices.Device.${mac}`, "setName", { name })
    this.s.invalidate("Devices")
  }

  async resetDeviceName(mac: string) {
    await this.s.call(`Devices.Device.${mac}`, "removeName", { source: "webui" })
    this.s.invalidate("Devices")
  }

  async setDeviceType(mac: string, type: string) {
    await this.s.call(`Devices.Device.${mac}`, "setType", { type })
    this.s.invalidate("Devices")
  }

  async setDeviceBlocked(mac: string, blocked: boolean) {
    const schedule = await this.schedule(mac)
    if (schedule) {
      await this.s.call("Scheduler", "overrideSchedule", {
        type: "ToD",
        ID: mac,
        override: blocked ? "Disable" : "Enable",
      })
    } else if (blocked) {
      await this.s.call("Scheduler", "addSchedule", {
        type: "ToD",
        info: { base: "Weekly", def: "Enable", schedule: [], enable: true, override: "Disable", ID: mac },
      })
    }
    this.s.invalidate("Scheduler")
  }

  async wakeDevice(mac: string) {
    await this.s.call("WOL", "sendWakeOnLan", { hostID: mac, broadcast: true })
  }

  async forgetDevice(mac: string) {
    await this.s.call("Devices", "destroyDevice", { key: mac })
    this.s.invalidate("Devices")
  }

  private async readingInterval(method: "getReadingInterval" | "getDevicesReadingInterval") {
    const v = await safe(this.s.status("HomeLan", method, undefined, { cacheMs: 600000 }))
    return Math.max(1, num(v) ?? 30)
  }

  private traffic(entries: Raw[], swap: boolean, interval: number): HistoryPoint[] {
    return entries
      .map((e) => {
        const t = num(e.Timestamp)
        if (t === null) return null
        const rx = num(e.Rx_Counter) ?? 0
        const tx = num(e.Tx_Counter) ?? 0
        const down = swap ? tx : rx
        const up = swap ? rx : tx
        return { t: toMs(t), down: down / 8 / interval, up: up / 8 / interval }
      })
      .filter((p): p is HistoryPoint => p !== null)
      .sort((a, b) => a.t - b.t)
  }

  private range(hours: number) {
    const end = Math.floor(Date.now() / 1000)
    return { BeginTrafficTimestamp: end - Math.round(hours * 3600), EndTrafficTimestamp: end }
  }

  async interfaceHistory(key: string, hours: number): Promise<HistoryPoint[]> {
    const intf = (await this.interfaces()).find((i) => i.key === key)
    if (!intf?.historyId) return []
    const [reply, interval] = await Promise.all([
      this.s.status<Raw>("HomeLan", "getResults", { InterfaceName: intf.historyId, ...this.range(hours) }, {
        timeout: 20000,
        cacheMs: 15000,
      }),
      this.readingInterval("getReadingInterval"),
    ])
    const entry = asRecord(asRecord(reply)[intf.historyId])
    return this.traffic(asArray(entry.Traffic), swapsStats(intf.kind), interval)
  }

  async deviceHistory(mac: string, hours: number): Promise<HistoryPoint[]> {
    const interval = await this.readingInterval("getDevicesReadingInterval")
    for (const id of [mac.toUpperCase(), mac.toLowerCase()]) {
      const reply = await safe(
        this.s.status<Raw>("HomeLan", "getDeviceResults", { DeviceName: id, ...this.range(hours) }, {
          timeout: 20000,
          cacheMs: 15000,
        }),
      )
      const entry = asRecord(asRecord(reply)[id])
      const points = this.traffic(asArray(entry.Traffic), false, interval)
      if (points.length) return points
    }
    return []
  }

  async sampleCounters(interfaces: InterfaceInfo[]): Promise<CounterSample> {
    const sample: CounterSample = { interfaces: {}, stations: {} }
    await Promise.all([
      ...interfaces.map(async (intf) => {
        const d = asRecord(await safe(this.s.status(`NeMo.Intf.${intf.key}`, "getNetDevStats", undefined, { timeout: 4000 })))
        const rx = num(d.RxBytes)
        const tx = num(d.TxBytes)
        if (rx === null || tx === null) return
        sample.interfaces[intf.key] = swapsStats(intf.kind) ? [tx, rx] : [rx, tx]
      }),
      ...interfaces
        .filter((i) => i.kind === "wifi" || i.kind === "guest")
        .map(async (intf) => {
          const list = asArray(await safe(this.s.status(`NeMo.Intf.${intf.key}`, "getStationStats", undefined, { timeout: 4000 })))
          for (const st of list) {
            const mac = (str(st.MACAddress) ?? "").toUpperCase()
            const rx = num(st.RxBytes)
            const tx = num(st.TxBytes)
            if (mac && rx !== null && tx !== null) sample.stations[mac] = [tx, rx]
          }
        }),
    ])
    return sample
  }

  private async wifiMibs(intf: "lan" | "guest") {
    const d = asRecord(
      await this.s.status(`NeMo.Intf.${intf}`, "getMIBs", { mibs: "base wlanradio wlanvap" }, { timeout: 25000, cacheMs: 4000 }),
    )
    return { base: asRecord(d.base), radio: asRecord(d.wlanradio), vap: asRecord(d.wlanvap) }
  }

  async wifi(): Promise<WifiState> {
    const [status, power, guest, timer, lan, guestMibs, devices] = await Promise.all([
      this.s.status<Raw>("NMC.Wifi", "get", undefined, { timeout: 15000, cacheMs: 3000 }),
      safe(this.s.status<Raw>("PowerManagement", "getProfiles", { profiles: ["WiFi"] }, { cacheMs: 3000 })),
      safe(this.s.status<Raw>("NMC.Guest", "get", undefined, { timeout: 15000, cacheMs: 3000 })),
      safe(this.s.status("NMC.WlanTimer", "getActivationTimer", { InterfaceName: "guest" }, { cacheMs: 3000 })),
      this.wifiMibs("lan"),
      safe(this.wifiMibs("guest")),
      safe(this.devices()),
    ])

    const networks: WifiNetwork[] = []
    const seen = new Set<string>()
    const collect = (m: { base: Raw; radio: Raw; vap: Raw }, guestSet: boolean) => {
      for (const [key, vapValue] of Object.entries(m.vap)) {
        if (seen.has(key)) continue
        const vap = asRecord(vapValue)
        const base = asRecord(m.base[key])
        const radioKey = Object.keys(asRecord(base.LLIntf))[0] ?? null
        const radio = asRecord(radioKey ? m.radio[radioKey] : null)
        if (!radioKey || !Object.keys(radio).length) continue
        seen.add(key)
        const band = bandFrom(radio.OperatingFrequencyBand) ?? bandFrom(key)
        const isGuest = guestSet || /guest/i.test(key)
        const security = asRecord(vap.Security)
        networks.push({
          key,
          radioKey,
          band,
          label: `${isGuest ? "Invités" : "Wi-Fi"} ${band ? `${band.replace(".", ",")} GHz` : key}`,
          ssid: str(vap.SSID) ?? "",
          enabled: base.Enable === true,
          active: base.Status === true || vap.VAPStatus === "Up",
          broadcast: vap.SSIDAdvertisementEnabled !== false,
          security: str(security.ModeEnabled),
          securityModes: str(security.ModesAvailable)?.split(",").map((m) => m.trim()).filter(Boolean) ?? null,
          password: str(security.KeyPassPhrase),
          channel: num(radio.Channel),
          autoChannel: typeof radio.AutoChannelEnable === "boolean" ? radio.AutoChannelEnable : null,
          bandwidth: str(radio.CurrentOperatingChannelBandwidth) ?? str(radio.OperatingChannelBandwidth),
          standard: str(radio.OperatingStandards),
          clients: (devices ?? []).filter((d) => d.active && d.interfaceKey === key).length,
          secondary: /(priv|guest)[1-9]\d*$/.test(key),
          guest: isGuest,
          wps: typeof asRecord(vap.WPS).Enable === "boolean" ? (asRecord(vap.WPS).Enable as boolean) : null,
        })
      }
    }
    if (guestMibs) collect(guestMibs, true)
    collect(lan, false)
    const order = (n: WifiNetwork) => (n.guest ? 10 : 0) + ({ "2.4": 0, "5": 1, "6": 2 }[n.band ?? "6"] ?? 3)
    networks.sort((a, b) => order(a) - order(b))

    const g = asRecord(guest)
    return {
      enabled: status.Enable === true && asRecord(asRecord(power).WiFi).Enable !== false,
      guestEnabled: g.Status === "Enabled" || g.Enable === true,
      guestTimerSeconds: num(timer),
      unifiedSsid: typeof status.ConfigurationMode === "boolean" ? status.ConfigurationMode : null,
      networks,
    }
  }

  async setWifiEnabled(enabled: boolean) {
    await safe(this.s.call("PowerManagement", "setProfiles", { profiles: [{ profile: "WiFi", enable: enabled }] }))
    await this.s.call("NMC.Wifi", "set", { Enable: enabled, Status: enabled })
    this.s.invalidate()
  }

  async setGuestEnabled(enabled: boolean, hours: number) {
    await this.s.call("NMC.Guest", "set", { Enable: enabled })
    if (enabled) {
      await safe(this.s.call("NMC.WlanTimer", "setActivationTimer", { Timeout: hours, InterfaceName: "guest" }))
    } else {
      await safe(this.s.call("NMC.WlanTimer", "disableActivationTimer", { InterfaceName: "guest" }))
    }
    this.s.invalidate()
  }

  async updateWifiNetworks(keys: string[], patch: NetworkPatch) {
    const state = await this.wifi()
    const targets = state.networks.filter((n) => keys.includes(n.key))
    if (!targets.length) throw new LiveboxError("Réseau Wi-Fi introuvable.", "api", 404)

    if (patch.ssid !== undefined) {
      const privates = state.networks.filter((n) => !n.guest && !n.secondary)
      const before = new Set(privates.map((n) => n.ssid)).size <= 1
      const after =
        new Set(privates.map((n) => (keys.includes(n.key) ? patch.ssid : n.ssid))).size <= 1
      if (before !== after && targets.some((t) => !t.guest)) {
        await this.s.call("NMC.Wifi", "set", { ConfigurationMode: after })
      }
    }

    const wlanvap: Raw = {}
    const penable: Raw = {}
    for (const t of targets) {
      const v: Raw = {}
      if (patch.ssid !== undefined && patch.ssid !== t.ssid) v.SSID = patch.ssid
      if (patch.broadcast !== undefined && patch.broadcast !== t.broadcast) v.SSIDAdvertisementEnabled = patch.broadcast
      if (patch.password !== undefined && patch.password !== t.password) v.Security = { KeyPassPhrase: patch.password }
      if (Object.keys(v).length) wlanvap[t.key] = v
      if (patch.enabled !== undefined && patch.enabled !== t.enabled) {
        penable[t.key] = { Enable: patch.enabled, PersistentEnable: patch.enabled, Status: patch.enabled }
      }
    }
    if (Object.keys(wlanvap).length || Object.keys(penable).length) {
      await this.s.call(
        "NeMo.Intf.lan",
        "setWLANConfig",
        { mibs: { penable, ...(Object.keys(wlanvap).length ? { wlanvap } : {}) } },
        { timeout: 35000 },
      )
    }
    this.s.invalidate()
  }

  async network(): Promise<NetworkState> {
    return this.readNetwork(false)
  }

  /** `strict` throws when a read fails instead of showing that part as empty (backups must not miss anything). */
  private async readNetwork(strict: boolean): Promise<NetworkState> {
    const get = <T,>(promise: Promise<T>) => (strict ? promise : safe(promise))
    const [lan, leases, forwards, dmz, fw4, fw6, devices] = await Promise.all([
      get(this.s.data("NMC", "getLANIP", undefined, { cacheMs: 5000 })),
      get(this.s.status("DHCPv4.Server.Pool.default", "getStaticLeases", undefined, { cacheMs: 3000 })),
      get(this.s.status("Firewall", "getPortForwarding", {}, { cacheMs: 3000 })),
      get(this.s.status("Firewall", "getDMZ", undefined, { cacheMs: 3000 })),
      safe(this.s.status("Firewall", "getFirewallLevel", undefined, { cacheMs: 10000 })),
      safe(this.s.status("Firewall", "getFirewallIPv6Level", undefined, { cacheMs: 10000 })),
      safe(this.devices()),
    ])
    const l = asRecord(lan)
    const byMac = new Map((devices ?? []).map((d) => [d.mac, d.name]))
    const rules = Object.values(asRecord(forwards)).map(asRecord)
    const toRule = (r: Raw): PortForward => {
      const origin = str(r.Origin) ?? "webui"
      const fullId = str(r.Id) ?? ""
      return {
        id: fullId.startsWith(`${origin}_`) ? fullId.slice(origin.length + 1) : fullId,
        fullId,
        origin,
        description: str(r.Description) ?? (fullId.startsWith(`${origin}_`) ? fullId.slice(origin.length + 1) : fullId).replace(/_([^_]+)_$/, "($1)").replace(/_/g, " ").trim(),
        enabled: r.Enable === true,
        protocol: String(r.Protocol ?? ""),
        externalPort: String(r.ExternalPort ?? ""),
        internalPort: String(r.InternalPort ?? ""),
        destinationIp: str(r.DestinationIPAddress) ?? "",
        sourcePrefix: str(r.SourcePrefix) ?? "",
      }
    }
    return {
      lan: {
        address: str(l.Address),
        netmask: str(l.Netmask),
        dhcpEnabled: typeof l.DHCPEnable === "boolean" ? l.DHCPEnable : null,
        dhcpStart: str(l.DHCPMinAddress),
        dhcpEnd: str(l.DHCPMaxAddress),
        leaseTime: num(l.LeaseTime),
      },
      leases: asArray(leases).map((x) => {
        const mac = (str(x.MACAddress) ?? "").toUpperCase()
        return { mac, ip: str(x.IPAddress) ?? "", name: byMac.get(mac) ?? null }
      }),
      forwards: rules.filter((r) => str(r.Origin) !== "upnp").map(toRule),
      upnp: rules.filter((r) => str(r.Origin) === "upnp").length,
      dmz: Object.entries(asRecord(dmz)).map(([id, v]) => ({
        id,
        ip: str(asRecord(v).DestinationIPAddress) ?? "",
        enabled: asRecord(v).Enable === true,
      })),
      firewall: { ipv4: str(fw4), ipv6: str(fw6) },
    }
  }

  async addLease(mac: string, ip: string) {
    await this.s.call("DHCPv4.Server.Pool.default", "addStaticLease", { MACAddress: mac, IPAddress: ip })
    this.s.invalidate()
  }

  async deleteLease(mac: string) {
    await this.s.call("DHCPv4.Server.Pool.default", "deleteStaticLease", { MACAddress: mac })
    this.s.invalidate()
  }

  async saveForward(input: ForwardInput, existing?: PortForward) {
    const id =
      existing?.id ??
      input.id ??
      (input.description
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .replace(/[^a-zA-Z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 32) || `regle_${Date.now()}`)
    if (existing && existing.destinationIp !== input.destinationIp) {
      await this.deleteForward(existing)
    }
    await this.s.call("Firewall", "setPortForwarding", {
      id,
      internalPort: input.internalPort,
      externalPort: input.externalPort,
      destinationIPAddress: input.destinationIp,
      enable: input.enabled,
      persistent: true,
      protocol: input.protocol,
      description: input.description,
      sourceInterface: "data",
      origin: "webui",
      destinationMACAddress: "",
      ...((input.sourcePrefix ?? existing?.sourcePrefix) ? { sourcePrefix: input.sourcePrefix ?? existing?.sourcePrefix } : {}),
    })
    this.s.invalidate()
  }

  async deleteForward(rule: PortForward) {
    await this.s.call("Firewall", "deletePortForwarding", {
      id: rule.fullId,
      destinationIPAddress: rule.destinationIp,
      origin: rule.origin,
    })
    this.s.invalidate()
  }

  async readConfig(): Promise<BoxConfig> {
    const [info, wifi, network, raw, devices, schedules, pinholes, ping, wan] = await Promise.all([
      this.deviceInfo(),
      this.wifi(),
      this.readNetwork(true),
      this.rawDevices(),
      this.devices(),
      this.s.call("Scheduler", "getCompleteSchedules", { type: "ToD" }),
      safe(this.s.status("Firewall", "getPinhole", {})),
      safe(this.s.status("Firewall", "getRespondToPing", { sourceInterface: "data" })),
      safe(this.s.data("NMC", "getWANStatus", undefined, { cacheMs: 3000 })),
    ])

    const liveboxCustom: BoxConfig["liveboxCustom"] = {}
    for (const r of raw) {
      const mac = (str(r.PhysAddress) ?? str(r.Key) ?? "").toUpperCase()
      const webName = asArray(r.Names).filter((n) => n.Source === "webui").at(-1)
      const name = !!webName && str(webName.Name) === str(r.Name)
      const type = asArray(r.DeviceTypes).some((t) => t.Source === "webui")
      if (mac && (name || type)) liveboxCustom[mac] = { name, type }
    }

    const scheduleMap: BoxConfig["schedules"] = {}
    for (const x of asArray(asRecord(schedules.data).scheduleInfo)) {
      const id = (str(x.ID) ?? "").toUpperCase()
      if (!id) continue
      const schedule: DeviceSchedule = {
        base: str(x.base) ?? "Weekly",
        def: str(x.def) ?? "Enable",
        enable: x.enable !== false,
        override: str(x.override) ?? "",
        schedule: asArray(x.schedule).map((slot) => ({
          begin: num(slot.begin) ?? 0,
          end: num(slot.end) ?? 0,
          state: str(slot.state) ?? "Disable",
        })),
      }
      if (meaningfulSchedule(schedule) || x.override === "Enable") scheduleMap[id] = schedule
    }

    const holes: ConfigPinhole[] = Object.values(asRecord(pinholes))
      .map(asRecord)
      .filter((r) => str(r.Origin) === "webui" && Number(r.IPVersion ?? 6) === 6)
      .map((r) => {
        const fullId = str(r.Id) ?? ""
        const origin = str(r.Origin) ?? "webui"
        return {
          id: fullId.startsWith(`${origin}_`) ? fullId.slice(origin.length + 1) : fullId,
          fullId,
          origin,
          description: str(r.Description) ?? "",
          protocol: String(r.Protocol ?? "6"),
          sourcePort: String(r.SourcePort ?? ""),
          destinationPort: String(r.DestinationPort ?? ""),
          destinationIp: str(r.DestinationIPAddress) ?? "",
          sourcePrefix: str(r.SourcePrefix) ?? "",
          enabled: r.Enable === true,
        }
      })
      .filter((r) => r.destinationIp && r.destinationPort)

    const p = asRecord(ping)
    const rawModel = str(info.ProductClass) ?? "Livebox"
    return {
      model: MODEL_NAMES[rawModel] ?? rawModel,
      software: str(info.SoftwareVersion),
      wifi: { enabled: wifi.enabled, networks: wifi.networks.map((n) => ({ ...n })) },
      network,
      pinholes: holes,
      ping: typeof p.enableIPv4 === "boolean" ? { ipv4: p.enableIPv4, ipv6: p.enableIPv6 === true } : null,
      ipv6Prefix: str(asRecord(wan).IPv6DelegatedPrefix),
      devices,
      liveboxCustom,
      schedules: scheduleMap,
    }
  }

  async applyWifi(input: { enabled?: boolean; networks: WifiChange[] }) {
    if (input.networks.length) {
      const state = await this.wifi()
      const privates = state.networks.filter((n) => !n.guest && !n.secondary)
      const ssidAfter = (key: string, ssid: string) => input.networks.find((c) => c.key === key)?.ssid ?? ssid
      const before = new Set(privates.map((n) => n.ssid)).size <= 1
      const after = new Set(privates.map((n) => ssidAfter(n.key, n.ssid))).size <= 1
      if (before !== after) await this.s.call("NMC.Wifi", "set", { ConfigurationMode: after })

      const wlanvap: Raw = {}
      const penable: Raw = {}
      for (const c of input.networks) {
        const current = state.networks.find((n) => n.key === c.key)
        const v: Raw = {}
        if (c.ssid !== undefined) v.SSID = c.ssid
        if (c.broadcast !== undefined) v.SSIDAdvertisementEnabled = c.broadcast
        if (c.security !== undefined) {
          v.Security = { ModeEnabled: c.security, KeyPassPhrase: c.password ?? current?.password ?? "" }
        } else if (c.password !== undefined) {
          v.Security = { KeyPassPhrase: c.password }
        }
        if (c.wps !== undefined) v.WPS = { Enable: c.wps }
        if (Object.keys(v).length) wlanvap[c.key] = v
        if (c.enabled !== undefined) penable[c.key] = { Enable: c.enabled, PersistentEnable: c.enabled, Status: c.enabled }
      }
      if (Object.keys(wlanvap).length || Object.keys(penable).length) {
        await this.s.call(
          "NeMo.Intf.lan",
          "setWLANConfig",
          { mibs: { penable, ...(Object.keys(wlanvap).length ? { wlanvap } : {}) } },
          { timeout: 45000 },
        )
      }
    }
    if (input.enabled !== undefined) await this.setWifiEnabled(input.enabled)
    this.s.invalidate()
  }

  async setSchedule(mac: string, schedule: DeviceSchedule) {
    await this.s.call("Scheduler", "addSchedule", { type: "ToD", info: { ...schedule, ID: mac } })
    this.s.invalidate("Scheduler")
  }

  async savePinhole(rule: BackupPinhole) {
    await this.s.call("Firewall", "setPinhole", {
      id: rule.id,
      origin: "webui",
      sourceInterface: "data",
      sourcePort: rule.sourcePort,
      destinationPort: rule.destinationPort,
      destinationIPAddress: rule.destinationIp,
      sourcePrefix: rule.sourcePrefix,
      protocol: rule.protocol,
      ipversion: 6,
      enable: rule.enabled,
      persistent: true,
      description: rule.description,
      destinationMACAddress: "",
    })
    this.s.invalidate("Firewall")
  }

  async setDmz(ip: string, enabled: boolean, existingId?: string) {
    await this.s.call("Firewall", "setDMZ", {
      id: existingId ?? "webui",
      sourceInterface: "data",
      destinationIPAddress: ip,
      enable: enabled,
    })
    this.s.invalidate("Firewall")
  }

  async setFirewallLevel(version: 4 | 6, level: string) {
    await this.s.call("Firewall", version === 4 ? "setFirewallLevel" : "setFirewallIPv6Level", { level })
    this.s.invalidate("Firewall")
  }

  async setPing(value: { ipv4: boolean; ipv6: boolean }) {
    await this.s.call("Firewall", "setRespondToPing", {
      sourceInterface: "data",
      service_enable: { enableIPv4: value.ipv4, enableIPv6: value.ipv6 },
    })
    this.s.invalidate("Firewall")
  }

  async setDhcp(input: DhcpInput) {
    const prefixLength = input.netmask
      .split(".")
      .reduce((n, part) => n + (Number(part) >>> 0).toString(2).replace(/0/g, "").length, 0)
    await this.s.call(
      "NetMaster.LAN.default.Bridge.lan",
      "setIPv4",
      {
        Address: input.address,
        Netmask: input.netmask,
        DHCPEnable: input.dhcpEnabled,
        DHCPMinAddress: input.dhcpStart,
        DHCPMaxAddress: input.dhcpEnd,
        PrefixLength: prefixLength,
      },
      { timeout: 30000 },
    )
    this.s.invalidate()
  }

  async phone(): Promise<PhoneState> {
    const [trunks, calls] = await Promise.all([
      safe(this.s.status("VoiceService.VoiceApplication", "listTrunks", undefined, { cacheMs: 10000 })),
      safe(this.s.status("VoiceService.VoiceApplication", "getCallList", undefined, { timeout: 10000, cacheMs: 5000 })),
    ])
    const lines = asArray(trunks).flatMap((t) =>
      asArray(t.trunk_lines).map((l) => ({
        name: str(l.name) ?? "Ligne",
        number: str(l.directoryNumber),
        enabled: l.enable === "Enabled" || l.enable === true,
        status: str(l.status),
      })),
    )
    const entries: CallEntry[] = asArray(calls).map((c) => {
      const ok = c.callType === "succeeded"
      const local = c.callOrigin === "local"
      return {
        id: String(c.callId ?? `${c.startTime}-${c.remoteNumber}`),
        number: !str(c.remoteNumber) || /^(private|anonymous|unknown|restricted)$/i.test(String(c.remoteNumber)) ? "Numéro masqué" : String(c.remoteNumber),
        name: str(c.remoteName),
        type: local ? "outgoing" : ok ? "incoming" : "missed",
        at: str(c.startTime) ?? "",
        duration: num(c.duration) ?? 0,
      }
    })
    entries.sort((a, b) => b.at.localeCompare(a.at))
    return { lines, calls: entries }
  }

  async topology(): Promise<TopoNode> {
    const [raw, devices, interfaces, info, wan] = await Promise.all([
      this.s.status("TopologyDiagnostics", "buildTopology", { SendXmlFile: "false" }, { timeout: 25000, cacheMs: 10000 }),
      this.devices(),
      this.interfaces(),
      this.deviceInfo(),
      safe(this.s.data("NMC", "getWANStatus", undefined, { cacheMs: 3000 })),
    ])
    const rawModel = str(info.ProductClass) ?? "Livebox"
    const linkType = str(asRecord(wan).LinkType)
    return buildTopologyTree(asArray(raw)[0] ?? {}, {
      devices,
      interfaces,
      boxLabel: MODEL_NAMES[rawModel] ?? rawModel,
      wanLabel: linkType && /pon/i.test(linkType) ? `Fibre ${linkType.toUpperCase()}` : "Connexion Internet",
    })
  }

  async reboot() {
    await this.s.call("NMC", "reboot", { reason: "GUI_Reboot" })
  }
}

export { bandLabel }
