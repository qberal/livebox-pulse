"use client"

import { Tree, TreeGroup, TreeItem, TreeItemIndicator, TreeItemLabel, type TreeItemData } from "@ui-sdk/react/tree"
import { ChevronDown } from "lucide-react"
import { useMemo } from "react"

import { cn, formatRate } from "@/lib/format"
import type { LiveState } from "@/lib/live"
import type { TopoNode } from "@/lib/types"

import { nodeRate, nodeVisual, visibleChildren } from "./model"

const LINK_LABEL: Record<TopoNode["link"], string | null> = {
  fiber: "Fibre",
  ethernet: "Ethernet",
  wifi: "Wi-Fi",
  plc: "CPL",
  internal: null,
}

function toItems(n: TopoNode, showOffline: boolean): TreeItemData {
  const kids = visibleChildren(n, showOffline)
  return { value: n.id, label: n.label, ...(kids.length ? { children: kids.map((k) => toItems(k, showOffline)) } : {}) }
}

function Rows({
  nodes,
  showOffline,
  live,
  highlight,
}: {
  nodes: TopoNode[]
  showOffline: boolean
  live: LiveState
  highlight: Set<string>
}) {
  return nodes.map((n) => {
    const kids = visibleChildren(n, showOffline)
    const { icon: Icon, color } = nodeVisual(n)
    const rate = nodeRate(n, live)
    const total = rate ? rate[0] + rate[1] : 0
    const link = n.mac ? LINK_LABEL[n.link] : null
    return (
      <TreeItem key={n.id} value={n.id} label={n.label}>
        <TreeItemLabel
          className={cn(
            "flex min-h-11 w-full cursor-default items-center gap-2.5 rounded-xl py-1.5 pr-3 pl-[calc((var(--tree-level)-1)*1.15rem+0.5rem)] outline-none select-none hover:bg-surface-2 data-selected:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent",
            highlight.has(n.id) && "bg-[color-mix(in_oklab,var(--accent)_12%,transparent)]",
          )}
        >
          {kids.length ? (
            <TreeItemIndicator className="inline-flex size-5 shrink-0 items-center justify-center rounded-md text-fg-3 transition-[rotate] duration-150">
              <ChevronDown aria-hidden className="size-4" />
            </TreeItemIndicator>
          ) : (
            <span className="size-5 shrink-0" />
          )}
          <span
            className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg"
            style={{
              color: n.active || !n.mac ? color : "var(--fg-3)",
              background: `color-mix(in oklab, ${n.active || !n.mac ? color : "var(--fg-3)"} 14%, transparent)`,
            }}
          >
            <Icon aria-hidden className="size-3.5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className={cn("block truncate text-sm font-medium", !n.active && n.mac && "text-fg-2")}>{n.label}</span>
            <span className="block truncate text-xs text-fg-3">
              {[link, !n.active && n.mac ? "Hors ligne" : n.sub].filter(Boolean).join(" · ")}
            </span>
          </span>
          {total >= 1000 ? (
            <span className="shrink-0 text-right text-[11.5px] text-fg-2 tabular-nums">
              ↓ {formatRate(rate![0])}
              <br />↑ {formatRate(rate![1])}
            </span>
          ) : null}
        </TreeItemLabel>
        {kids.length ? (
          <TreeGroup>
            <Rows nodes={kids} showOffline={showOffline} live={live} highlight={highlight} />
          </TreeGroup>
        ) : null}
      </TreeItem>
    )
  })
}

export function NetworkTree({
  root,
  expanded,
  onExpandedChange,
  showOffline,
  live,
  highlight,
  onOpen,
}: {
  root: TopoNode
  expanded: string[]
  onExpandedChange: (expanded: string[]) => void
  showOffline: boolean
  live: LiveState
  highlight: Set<string>
  onOpen: (n: TopoNode) => void
}) {
  const items = useMemo(() => [toItems(root, showOffline)], [root, showOffline])
  const byId = useMemo(() => {
    const map = new Map<string, TopoNode>()
    const visit = (n: TopoNode) => {
      map.set(n.id, n)
      n.children.forEach(visit)
    }
    visit(root)
    return map
  }, [root])

  return (
    <div className="card p-2">
      <Tree
        aria-label="Carte du réseau"
        items={items}
        expanded={expanded}
        onExpandedChange={(next) => onExpandedChange(next)}
        onAction={(value) => {
          const n = byId.get(value)
          if (n?.mac) onOpen(n)
        }}
        className="flex flex-col gap-0.5"
      >
        <Rows nodes={[root]} showOffline={showOffline} live={live} highlight={highlight} />
      </Tree>
    </div>
  )
}
