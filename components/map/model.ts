import { CircleHelp, EthernetPort, Globe, Router, UsersRound, Wifi } from "lucide-react"
import type { ComponentType, SVGProps } from "react"

import { CATEGORY } from "@/components/devices/meta"
import { bandFrom } from "@/lib/livebox/normalize"
import type { LiveState } from "@/lib/live"
import type { TopoNode } from "@/lib/types"

type Icon = ComponentType<SVGProps<SVGSVGElement>>

export const NODE_W = 220
export const NODE_H = 52
export const COL = 284
export const ROW = 62
export const PAD = 28

const BAND_COLORS: Record<string, string> = { "2.4": "#f59e0b", "5": "#0a84ff", "6": "#a855f7" }

export function nodeVisual(n: TopoNode): { icon: Icon; color: string } {
  switch (n.kind) {
    case "internet":
      return { icon: Globe, color: "var(--accent)" }
    case "box":
      return { icon: Router, color: "#ff7a00" }
    case "port":
      return { icon: EthernetPort, color: "#64748b" }
    case "wifi":
      return { icon: Wifi, color: BAND_COLORS[bandFrom(n.label) ?? "5"] ?? "#0a84ff" }
    case "guest":
      return { icon: UsersRound, color: "#22c55e" }
    case "group":
      return { icon: CircleHelp, color: "#8e8e93" }
    default: {
      const meta = CATEGORY[n.category ?? "other"] ?? CATEGORY.other
      return { icon: meta.icon, color: meta.color }
    }
  }
}

const isInfra = (n: TopoNode) => n.kind !== "device"

/** Branches open at first: the path down to repeaters and powerline adapters, so the interesting wiring shows. */
export function defaultExpanded(root: TopoNode): string[] {
  const out: string[] = []
  const visit = (n: TopoNode): boolean => {
    let hasInfra = false
    for (const c of n.children) if (visit(c)) hasInfra = true
    const self = n.kind === "repeater" || n.kind === "plc"
    if (n.children.length && (n.kind === "internet" || n.kind === "box" || hasInfra || self)) out.push(n.id)
    return hasInfra || self
  }
  visit(root)
  return out
}

export function allBranches(root: TopoNode): string[] {
  const out: string[] = []
  const visit = (n: TopoNode) => {
    if (n.children.length) out.push(n.id)
    n.children.forEach(visit)
  }
  visit(root)
  return out
}

export function parentMap(root: TopoNode) {
  const map = new Map<string, string>()
  const visit = (n: TopoNode) => {
    for (const c of n.children) {
      map.set(c.id, n.id)
      visit(c)
    }
  }
  visit(root)
  return map
}

export function hasActive(n: TopoNode): boolean {
  return n.active || n.children.some(hasActive)
}

export function visibleChildren(n: TopoNode, showOffline: boolean) {
  return n.children.filter((c) => showOffline || isInfra(c) || c.active || c.children.some(hasActive))
}

export function countVisibleDevices(n: TopoNode, showOffline: boolean): number {
  return visibleChildren(n, showOffline).reduce((sum, c) => sum + (c.mac ? 1 : 0) + countVisibleDevices(c, showOffline), 0)
}

export function matches(n: TopoNode, q: string) {
  if (!q) return false
  const kind = n.category ? (CATEGORY[n.category]?.label ?? "") : ""
  const hay = `${n.label} ${n.sub ?? ""} ${n.mac ?? ""} ${n.vendor ?? ""} ${kind}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
  return q
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/\s+/)
    .every((p) => hay.includes(p))
}

export function findMatches(root: TopoNode, q: string): string[] {
  const out: string[] = []
  const visit = (n: TopoNode) => {
    if (matches(n, q)) out.push(n.id)
    n.children.forEach(visit)
  }
  if (q) visit(root)
  return out
}

/** bytes/s, down + up, for a node: its Livebox interface, or its Wi-Fi station when it's on the box's radio. */
export function nodeRate(n: TopoNode, live: LiveState): [number, number] | null {
  if (n.intfKey) {
    const r = live.points.at(-1)?.rates[n.intfKey]
    return r ?? null
  }
  if (n.mac) return live.stations[n.mac] ?? null
  return null
}

export interface Placed {
  node: TopoNode
  depth: number
  x: number
  y: number
  open: boolean
  childCount: number
  hidden: number
}

export function layout(root: TopoNode, expanded: Set<string>, showOffline: boolean) {
  const placed: Placed[] = []
  const edges: Array<{ from: Placed; to: Placed }> = []
  let row = 0
  let maxDepth = 0

  const visit = (n: TopoNode, depth: number): Placed => {
    maxDepth = Math.max(maxDepth, depth)
    const kids = visibleChildren(n, showOffline)
    const open = kids.length > 0 && expanded.has(n.id)
    const children: Placed[] = []
    let y: number
    if (open) {
      for (const k of kids) children.push(visit(k, depth + 1))
      // Top-aligned rather than centred, so the root stays in view on large networks.
      y = children[0].y
    } else {
      y = PAD + row * ROW
      row++
    }
    const p: Placed = {
      node: n,
      depth,
      x: PAD + depth * COL,
      y,
      open,
      childCount: kids.length,
      hidden: open ? 0 : countVisibleDevices(n, showOffline),
    }
    placed.push(p)
    for (const c of children) edges.push({ from: p, to: c })
    return p
  }

  visit(root, 0)
  return {
    placed,
    edges,
    width: PAD * 2 + maxDepth * COL + NODE_W + 24,
    height: PAD * 2 + Math.max(0, row - 1) * ROW + NODE_H,
  }
}
