import type { Device, DeviceCategory, InterfaceInfo, WifiBand } from "@/lib/types"

type Raw = Record<string, unknown>

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null)
const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v) : v
  return typeof n === "number" && Number.isFinite(n) ? n : null
}

const CATEGORY_RULES: Array<[RegExp, DeviceCategory]> = [
  [/homeplug|devolo|\bcpl\b|powerline|tp-?link pa|liveplug(?!wifi)/i, "plc"],
  [/sah ap|repeteur|repeater|wifiextender|extenderwifi|liveplugwifi|access.?point|acces point|airport|onhub|switch\d|femtocell|airbox|router|routeur/i, "repeater"],
  [/set-top|tvkey|extendertv|decod|mltv/i, "decoder"],
  [/watch/i, "watch"],
  [/kindle|kobo|ebook|liseuse/i, "ebook"],
  [/tablet|ipad/i, "tablet"],
  [/mobile|smartphone|iphone|android|galaxy|pixel|hammerhead/i, "phone"],
  [/laptop|notebook|macbook|\bair\b|thinkpad/i, "laptop"],
  [/apple tv|chromecast|mediarenderer|\btv\b|television|fire.?stick|roku|shield|hyperhdr/i, "tv"],
  [/console|playstation|\bps[45]\b|xbox|nintendo/i, "console"],
  [/headphone|airpods|casque|buds/i, "headphones"],
  [/speaker|hifi|liveradio|djingo|sonos|homepod|\becho\b|nest audio/i, "speaker"],
  [/printer|imprimante|epson|brother|canon/i, "printer"],
  [/camera|\bcam\b|reolink|tapo_c|ring-/i, "camera"],
  [/\bnas\b|disk|time capsule|homelibrary|synology|qnap|truenas/i, "nas"],
  [/proxmox|docker|server|serveur|homeassistant|home-assistant|homebridge|jellyfin|plex|pihole|pi-hole|unraid|vm-|kubernetes|k8s/i, "server"],
  [/tesla|voiture|\bcar\b/i, "car"],
  [/robot|roomba|roborock|dreame|aspirateur|vacuum/i, "vacuum"],
  [/thermostat|tado|netatmo/i, "thermostat"],
  [/bulb|ampoule|\bhue\b|lamp/i, "bulb"],
  [/plug|outlet|prise|tapo_p|shelly/i, "plug"],
  [/electrolux|siemens|bosch|thermomix|miele|washing|lave|refrigerator|frigo|appliance|hob\b/i, "appliance"],
  [/sensor|detector|button|power meter|homepoint|homelive|domino|esp[_-]|tapo|tuya|sonoff|lwip|winc|wilc|haa-|garmin/i, "smart-home"],
  [/desktop|computer|imac|mac mini|^mac$|\bpc\b|msft/i, "computer"],
  [/old phone|^phone$/i, "phone"],
]

const GENERIC_TYPES = new Set(["", "computer", "generic", "unknown", "default"])

export function categorize(rawType: string, name: string, vendorClass = ""): DeviceCategory {
  const generic = GENERIC_TYPES.has(rawType.toLowerCase())
  if (!generic) for (const [re, cat] of CATEGORY_RULES) if (re.test(rawType)) return cat
  for (const [re, cat] of CATEGORY_RULES) if (re.test(name)) return cat
  if (/android/i.test(vendorClass)) return "phone"
  if (/msft/i.test(vendorClass)) return "computer"
  if (generic && rawType) return "computer"
  for (const [re, cat] of CATEGORY_RULES) if (re.test(rawType)) return cat
  return "other"
}

export function bandFrom(value: unknown): WifiBand | null {
  const s = String(value ?? "").toLowerCase()
  if (/6\s?ghz|vap6g|6g/.test(s)) return "6"
  if (/5\s?ghz|vap5g|5g/.test(s)) return "5"
  if (/2\.4\s?ghz|vap2g|2g|2\.4/.test(s)) return "2.4"
  return null
}

export const bandLabel = (band: WifiBand | null) => (band ? `Wi-Fi ${band.replace(".", ",")} GHz` : "Wi-Fi")

function pickIpv4(raw: Raw): { address: string | null; reserved: boolean } {
  const list = Array.isArray(raw.IPv4Address) ? (raw.IPv4Address as Raw[]) : []
  const ref = str(raw.IPAddress)
  const isV4 = (ip: string | null) => !!ip && /^\d+\.\d+\.\d+\.\d+$/.test(ip)
  const match =
    (isV4(ref) && list.find((a) => a.Address === ref)) ||
    list.find((a) => a.Status === "reachable") ||
    list[0]
  if (match) return { address: str(match.Address), reserved: match.Reserved === true }
  return { address: isV4(ref) ? ref : null, reserved: false }
}

export function normalizeDevice(raw: Raw, interfaces: Map<string, InterfaceInfo>): Device {
  const mac = (str(raw.PhysAddress) ?? str(raw.Key) ?? "").toUpperCase()
  const name = str(raw.Name) ?? mac
  const rawType = str(raw.DeviceType) ?? ""
  const tags = String(raw.Tags ?? "").split(/\s+/)
  const l2 = str(raw.Layer2Interface) ?? ""
  const ifName = str(raw.InterfaceName) ?? ""
  const intf =
    interfaces.get(ifName) ?? interfaces.get(ifName.toLowerCase()) ?? interfaces.get(l2) ?? interfaces.get(l2.toLowerCase()) ?? null

  const signal = num(raw.SignalStrength)
  const wifiHint =
    tags.includes("wifi") ||
    /vap|wl\d|wlan|wifi|guest/i.test(`${l2} ${ifName}`) ||
    intf?.kind === "wifi" ||
    intf?.kind === "guest" ||
    !!str(raw.OperatingFrequencyBand) ||
    (signal !== null && signal !== 0)
  const ethHint = /eth|lan|sw/i.test(l2) || tags.includes("eth") || intf?.kind === "eth"
  const link: Device["link"] = wifiHint ? "wifi" : ethHint ? "ethernet" : "unknown"

  const band =
    link === "wifi" ? (bandFrom(raw.OperatingFrequencyBand) ?? bandFrom(ifName) ?? bandFrom(intf?.historyId)) : null
  const guest = /guest/i.test(`${l2} ${ifName}`) || intf?.kind === "guest"
  // Wi-Fi clients of an Orange repeater show up on the Ethernet port the repeater is plugged into.
  const viaRepeater = link === "wifi" && intf?.kind === "eth"
  const ip = pickIpv4(raw)
  const ipv6 = (Array.isArray(raw.IPv6Address) ? (raw.IPv6Address as Raw[]) : [])
    .filter((a) => a.Scope !== "link")
    .map((a) => str(a.Address))
    .filter((a): a is string => !!a)

  const rateKbps = num(raw.LastDataDownlinkRate)

  return {
    key: str(raw.Key) ?? mac,
    mac,
    name,
    originalName: name,
    category: categorize(rawType, name, str(raw.VendorClassID) ?? ""),
    custom: { name: false, icon: false },
    blocked: false,
    reservedIp: null,
    rawType,
    active: raw.Active === true,
    ipv4: ip.address,
    ipv4Reserved: ip.reserved,
    ipv6,
    link,
    band,
    guest,
    interfaceLabel:
      link === "wifi"
        ? `${bandLabel(band)}${guest ? " · invités" : ""}${viaRepeater ? " · répéteur" : ""}`
        : (intf?.name ?? (link === "ethernet" ? "Ethernet" : null)),
    interfaceKey: intf?.key ?? (ifName || null),
    signal: link === "wifi" && signal ? signal : null,
    snr: link === "wifi" ? num(raw.SignalNoiseRatio) || null : null,
    linkRate: rateKbps ? Math.round(rateKbps / 1000) : null,
    standard: str(raw.OperatingStandard),
    vendor: str(raw.MACVendor) ?? str(raw.Manufacturer),
    firstSeen: str(raw.FirstSeen),
    lastConnection: str(raw.LastConnection),
    lastChanged: str(raw.LastChanged),
  }
}

const FRIENDLY: Record<string, string> = {
  WAN_Ethernet: "WAN Ethernet",
  WAN_GPON: "Fibre (GPON)",
  WAN_XGSPON: "Fibre (XGS-PON)",
  "2.4GHz-Private_SSID": "Wi-Fi 2,4 GHz",
  "5GHz-Private_SSID": "Wi-Fi 5 GHz",
  "6GHz-Private_SSID": "Wi-Fi 6 GHz",
  "2.4GHz-Guest_SSID": "Invités 2,4 GHz",
  "5GHz-Guest_SSID": "Invités 5 GHz",
  "6GHz-Guest_SSID": "Invités 6 GHz",
  "LAN-2.5G": "Ethernet 2,5 Gb/s",
  "LAN-10G": "Ethernet 10 Gb/s",
}

export function friendlyInterfaceName(name: string): string {
  if (FRIENDLY[name]) return FRIENDLY[name]
  const eth = /^eth(\d+)$/i.exec(name)
  if (eth) return `Ethernet ${eth[1]}`
  return name
}

/** Mirrors LiveboxMonitor's IntfApi.build_list ordering: WAN, LAN bridge, Ethernet, Wi-Fi, guest. */
export function buildInterfaceList(homeLan: Record<string, Raw>): InterfaceInfo[] {
  const wan: InterfaceInfo[] = []
  const ont: InterfaceInfo[] = []
  const eth: InterfaceInfo[] = []
  const wifi: InterfaceInfo[] = []
  const guest: InterfaceInfo[] = []
  for (const [key, entry] of Object.entries(homeLan ?? {})) {
    if (!entry || typeof entry !== "object") continue
    const alias = str(entry.Alias)
    const friendly = str(entry.FriendlyName) ?? key
    if (alias === "Eth") {
      eth.push({ key, name: friendlyInterfaceName(friendly), kind: "eth", historyId: friendly })
    } else if (alias === "WiFi") {
      const info: InterfaceInfo = {
        key,
        name: friendlyInterfaceName(friendly),
        kind: /guest/i.test(friendly) ? "guest" : "wifi",
        historyId: friendly,
      }
      ;(info.kind === "guest" ? guest : wifi).push(info)
    } else if (friendly === "WAN_Ethernet") {
      wan.push({ key, name: "Internet", kind: "wan", historyId: friendly })
    } else if (friendly === "WAN_GPON" || friendly === "WAN_XGSPON") {
      ont.push({ key, name: "Internet", kind: "wan", historyId: friendly })
    }
  }
  const bandOrder = (i: InterfaceInfo) => ({ "2.4": 0, "5": 1, "6": 2 })[bandFrom(i.historyId) ?? "6"] ?? 3
  wifi.sort((a, b) => bandOrder(a) - bandOrder(b))
  guest.sort((a, b) => bandOrder(a) - bandOrder(b))
  eth.sort((a, b) => a.name.localeCompare(b.name, "fr", { numeric: true }))
  return [
    ...(ont.length ? ont : wan),
    { key: "bridge", name: "Réseau local", kind: "lan", historyId: null },
    ...eth,
    ...wifi,
    ...guest,
  ]
}

export const swapsStats = (kind: InterfaceInfo["kind"]) => kind !== "wan"

export { num, str }
