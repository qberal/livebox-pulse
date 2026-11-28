import type { Device, InterfaceInfo, TopoLink, TopoNode } from "@/lib/types"

import { bandFrom, bandLabel, categorize, str } from "./normalize"

type Raw = Record<string, unknown>

const tagsOf = (n: Raw) => String(n.Tags ?? "").split(/\s+/).filter(Boolean)
const childrenOf = (n: Raw) => (Array.isArray(n.Children) ? (n.Children as Raw[]) : [])

function countAll(node: TopoNode): number {
  return node.children.reduce((n, c) => n + (c.mac ? 1 : 0) + countAll(c), 0)
}

function countDevices(node: TopoNode): number {
  return node.children.reduce(
    (n, c) => n + (c.kind === "device" || c.kind === "repeater" || c.kind === "plc" ? (c.active ? 1 : 0) : 0) + countDevices(c),
    0,
  )
}

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`

export interface TopologyContext {
  devices: Device[]
  interfaces: InterfaceInfo[]
  boxLabel: string
  wanLabel: string
}

/** Turns `TopologyDiagnostics:buildTopology` into a tree of ports, Wi-Fi bands, powerline adapters, repeaters and devices. */
export function buildTopologyTree(raw: Raw, ctx: TopologyContext): TopoNode {
  const byMac = new Map(ctx.devices.map((d) => [d.mac, d]))
  const intfByKey = new Map(ctx.interfaces.map((i) => [i.key, i]))
  const seen = new Set<string>()
  const uid = (id: string) => {
    let out = id
    for (let i = 2; seen.has(out); i++) out = `${id}#${i}`
    seen.add(out)
    return out
  }

  function deviceNode(n: Raw, link: TopoLink): TopoNode | null {
    const mac = (str(n.Key) ?? "").toUpperCase()
    if (!/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(mac)) return null
    const d = byMac.get(mac)
    const tags = tagsOf(n)
    const rawType = str(n.DeviceType) ?? ""
    const name = d?.name ?? str(n.Name) ?? mac
    const category = d?.category ?? categorize(rawType, name)
    const isPlc = category === "plc" || /homeplug/i.test(`${rawType} ${n.InterfaceType ?? ""}`)
    const kind: TopoNode["kind"] = isPlc ? "plc" : tags.includes("ssw") || category === "repeater" ? "repeater" : "device"
    const node: TopoNode = {
      id: uid(`dev:${mac}`),
      kind,
      label: name,
      sub: d?.ipv4 ?? d?.vendor ?? null,
      mac,
      vendor: d?.vendor ?? null,
      intfKey: null,
      category: isPlc ? "plc" : category,
      active: d?.active ?? true,
      link,
      children: [],
    }
    for (const c of childrenOf(n)) {
      const ct = tagsOf(c)
      if (ct.includes("interface")) {
        const i = interfaceNode(c, mac)
        if (i) node.children.push(i)
      } else if (ct.includes("physical")) {
        const medium = String(c.InterfaceType ?? "")
        const childLink: TopoLink = /homeplug/i.test(medium) ? "plc" : /wi-?fi/i.test(medium) ? "wifi" : "ethernet"
        const dn = deviceNode(c, childLink)
        if (dn) node.children.push(dn)
      }
    }
    return node
  }

  function interfaceNode(n: Raw, ownerMac: string | null): TopoNode | null {
    const key = str(n.Key) ?? ""
    const tags = tagsOf(n)
    const base = ownerMac ? (key.split("_").pop() ?? key) : key
    const isWifi = tags.includes("wifi") || /^(vap|ep|wl)/i.test(base)
    const guest = /guest/i.test(base)
    const link: TopoLink = isWifi ? "wifi" : "ethernet"
    const devices = childrenOf(n)
      .filter((c) => tagsOf(c).includes("physical"))
      .map((c) => deviceNode(c, link))
      .filter((c): c is TopoNode => c !== null)

    const secondary = /(priv|guest)[1-9]\d*$/i.test(base) || /^ep/i.test(base)
    if (!devices.length && (ownerMac || secondary || guest)) return null

    const intf = ownerMac ? null : intfByKey.get(key)
    let label: string
    if (intf) label = intf.name
    else if (isWifi) label = `${guest ? "Invités" : bandLabel(bandFrom(base))}`
    else {
      const port = /(\d+)$/.exec(base)
      label = port ? `Ethernet ${Number(port[1]) + (ownerMac ? 1 : 0)}` : (str(n.Name) ?? base)
    }

    const node: TopoNode = {
      id: uid(`if:${key}`),
      kind: isWifi ? (guest ? "guest" : "wifi") : "port",
      label,
      sub: null,
      mac: null,
      vendor: null,
      intfKey: intf ? key : null,
      category: null,
      active: devices.some((d) => d.active),
      link: "internal",
      children: devices,
    }
    const count = countDevices(node)
    const offline = countAll(node) - count
    node.sub = count
      ? plural(count, "appareil")
      : offline
        ? `${offline} hors ligne`
        : isWifi
          ? "Aucun appareil"
          : "Libre"
    return node
  }

  const wanKey = ctx.interfaces.find((i) => i.kind === "wan")?.key ?? null
  const box: TopoNode = {
    id: uid("box"),
    kind: "box",
    label: ctx.boxLabel,
    sub: null,
    mac: null,
    vendor: null,
    intfKey: wanKey,
    category: null,
    active: true,
    link: "fiber",
    children: [],
  }

  for (const top of childrenOf(raw)) {
    const key = str(top.Key) ?? ""
    if (key !== "lan" && key !== "guest") continue
    for (const c of childrenOf(top)) {
      if (!tagsOf(c).includes("interface")) continue
      const node = interfaceNode(c, null)
      if (node) box.children.push(node)
    }
  }

  const order = (n: TopoNode) => (n.kind === "port" ? 0 : n.kind === "wifi" ? 1 : 2)
  box.children.sort((a, b) => order(a) - order(b) || a.label.localeCompare(b.label, "fr", { numeric: true }))

  const placed = new Set<string>()
  const walk = (n: TopoNode) => {
    if (n.mac) placed.add(n.mac)
    n.children.forEach(walk)
  }
  walk(box)
  const missing = ctx.devices.filter((d) => d.active && !placed.has(d.mac))
  if (missing.length) {
    box.children.push({
      id: uid("group:unplaced"),
      kind: "group",
      label: "Position inconnue",
      sub: plural(missing.length, "appareil"),
      mac: null,
      vendor: null,
      intfKey: null,
      category: null,
      active: true,
      link: "internal",
      children: missing.map((d) => ({
        id: uid(`dev:${d.mac}`),
        kind: d.category === "plc" ? "plc" : d.category === "repeater" ? "repeater" : "device",
        label: d.name,
        sub: d.ipv4,
        mac: d.mac,
        vendor: d.vendor,
        intfKey: null,
        category: d.category,
        active: d.active,
        link: d.link === "wifi" ? "wifi" : "ethernet",
        children: [],
      })),
    })
  }
  box.sub = plural(countDevices(box), "appareil")

  return {
    id: uid("internet"),
    kind: "internet",
    label: "Internet",
    sub: ctx.wanLabel,
    mac: null,
    vendor: null,
    intfKey: null,
    category: null,
    active: true,
    link: "internal",
    children: [box],
  }
}
