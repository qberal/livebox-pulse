"use client"

import { Field, FieldLabel } from "@ui-sdk/react/field"
import { ChevronsDownUp, ChevronsUpDown, ListTree, Maximize2, Share2, ZoomIn, ZoomOut } from "lucide-react"
import { useDeferredValue, useMemo, useState } from "react"

import { DeviceDrawer } from "@/components/devices/device-drawer"
import { allBranches, defaultExpanded, findMatches, layout, parentMap } from "@/components/map/model"
import { NetworkGraph } from "@/components/map/network-graph"
import { NetworkTree } from "@/components/map/network-tree"
import { LeaseDialog } from "@/components/network/lease-dialog"
import { PageHeader } from "@/components/shell/app-shell"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/card"
import { SearchInput } from "@/components/ui/field"
import { Segmented } from "@/components/ui/segmented"
import { Switch } from "@/components/ui/switch"
import { Tip } from "@/components/ui/tip"
import { errorMessage, useDevices, useNetwork, useTopology } from "@/lib/api"
import { useLive } from "@/lib/live"
import { selectDevice, useSelectedDevice } from "@/lib/selection"
import type { TopoNode } from "@/lib/types"
import { useMedia } from "@/lib/use-media"

const STORAGE_KEY = "lbh-map-expanded"
const ZOOMS = [0.5, 0.65, 0.8, 1, 1.15, 1.3]

function readStored(): string[] | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : null
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : null
  } catch {
    return null
  }
}

function store(ids: string[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ids))
  } catch {
    // Private mode or blocked storage: the map just won't remember what was open.
  }
}

function count(root: TopoNode) {
  let devices = 0
  let repeaters = 0
  let plc = 0
  const visit = (n: TopoNode) => {
    if (n.mac && n.active) devices++
    if (n.kind === "repeater" && n.active) repeaters++
    if (n.kind === "plc" && n.active) plc++
    n.children.forEach(visit)
  }
  visit(root)
  return { devices, repeaters, plc }
}

function Legend() {
  const items: Array<{ label: string; stroke: string; dash?: string; width: number; cap?: "round" }> = [
    { label: "Fibre", stroke: "var(--accent)", width: 2.5 },
    { label: "Ethernet", stroke: "var(--fg-3)", width: 2 },
    { label: "Wi-Fi", stroke: "var(--fg-3)", width: 2, dash: "5 5" },
    { label: "CPL", stroke: "#d97706", width: 2.5, dash: "0.5 6", cap: "round" },
  ]
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-fg-2">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-2">
          <svg width="28" height="8" aria-hidden>
            <line x1="1" x2="27" y1="4" y2="4" stroke={i.stroke} strokeWidth={i.width} strokeDasharray={i.dash} strokeLinecap={i.cap} />
          </svg>
          {i.label}
        </span>
      ))}
      <span className="flex items-center gap-2">
        <svg width="28" height="8" aria-hidden>
          <line x1="1" x2="27" y1="4" y2="4" stroke="var(--down)" strokeWidth={2} strokeDasharray="4 8" className="flow-line" style={{ animationDuration: "1s" }} />
        </svg>
        Trafic en direct
      </span>
      <span className="text-fg-3">Clique sur un appareil pour sa fiche · glisse le fond pour te déplacer</span>
    </div>
  )
}

export default function MapPage() {
  const { data: root, error } = useTopology()
  const { data: devices } = useDevices()
  const { data: network } = useNetwork()
  const live = useLive()
  const selected = useSelectedDevice()
  const desktop = useMedia("(min-width: 768px)", true)

  const [view, setView] = useState<"graph" | "list" | null>(null)
  const [expandedState, setExpandedState] = useState<string[] | null>(null)
  const [showOffline, setShowOffline] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [query, setQuery] = useState("")
  const [leaseMac, setLeaseMac] = useState<string | null>(null)
  const q = useDeferredValue(query.trim())
  const activeView = view ?? (desktop ? "graph" : "list")

  const baseExpanded = useMemo(() => {
    if (expandedState) return expandedState
    if (!root) return []
    return readStored() ?? defaultExpanded(root)
  }, [expandedState, root])

  const matchIds = useMemo(() => (root ? findMatches(root, q) : []), [root, q])
  const expanded = useMemo(() => {
    if (!root || !matchIds.length) return baseExpanded
    const parents = parentMap(root)
    const out = new Set(baseExpanded)
    for (const id of matchIds) {
      let p = parents.get(id)
      while (p) {
        out.add(p)
        p = parents.get(p)
      }
    }
    return [...out]
  }, [root, matchIds, baseExpanded])
  const expandedSet = useMemo(() => new Set(expanded), [expanded])
  const highlight = useMemo(() => new Set(matchIds), [matchIds])

  function setExpanded(next: string[]) {
    setExpandedState(next)
    store(next)
  }

  function toggle(id: string) {
    setExpanded(expandedSet.has(id) ? baseExpanded.filter((x) => x !== id) : [...baseExpanded, id])
  }

  function open(n: TopoNode) {
    if (n.mac) selectDevice(n.mac)
  }

  function fit() {
    if (!root) return
    const { width } = layout(root, expandedSet, showOffline)
    const available = (document.querySelector("[data-graph-viewport]")?.clientWidth ?? 1000) - 16
    setZoom(Math.max(0.45, Math.min(1, available / width)))
  }

  const stats = root ? count(root) : null

  return (
    <>
      <PageHeader
        title="Carte du réseau"
        subtitle={
          stats
            ? `${stats.devices} appareils en ligne${stats.repeaters ? ` · ${stats.repeaters} répéteur${stats.repeaters > 1 ? "s" : ""}` : ""}${stats.plc ? ` · ${stats.plc} CPL` : ""}`
            : error
              ? errorMessage(error)
              : "Construction de la carte…"
        }
        actions={
          <Segmented<"graph" | "list">
            label="Affichage"
            value={activeView}
            onChange={setView}
            options={[
              { value: "graph", label: <><Share2 aria-hidden /> Graphe</> },
              { value: "list", label: <><ListTree aria-hidden /> Liste</> },
            ]}
          />
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchInput label="Trouver un appareil sur la carte" placeholder="Trouver un appareil…" value={query} onChange={setQuery} className="w-full sm:w-72" />
        <Field className="h-9 flex-row items-center gap-2 rounded-[0.7rem] border border-line bg-surface px-3">
          <Switch checked={showOffline} onCheckedChange={(v) => setShowOffline(v)} />
          <FieldLabel className="text-[13px] text-fg-2">Hors ligne</FieldLabel>
        </Field>
        <div className="flex items-center gap-1">
          <Tip label="Tout déplier">
            <Button variant="outline" size="icon" aria-label="Tout déplier" onClick={() => root && setExpanded(allBranches(root))}>
              <ChevronsUpDown aria-hidden />
            </Button>
          </Tip>
          <Tip label="Tout replier">
            <Button variant="outline" size="icon" aria-label="Tout replier" onClick={() => root && setExpanded(root.children.map((c) => c.id).concat(root.id))}>
              <ChevronsDownUp aria-hidden />
            </Button>
          </Tip>
        </div>
        {activeView === "graph" ? (
          <div className="flex items-center gap-1 sm:ml-auto">
            <Tip label="Dézoomer">
              <Button
                variant="outline"
                size="icon"
                aria-label="Dézoomer"
                disabled={zoom <= ZOOMS[0]}
                onClick={() => setZoom((z) => [...ZOOMS].reverse().find((s) => s < z - 0.01) ?? z)}
              >
                <ZoomOut aria-hidden />
              </Button>
            </Tip>
            <span className="w-12 text-center text-[13px] text-fg-2 tabular-nums">{Math.round(zoom * 100)} %</span>
            <Tip label="Zoomer">
              <Button
                variant="outline"
                size="icon"
                aria-label="Zoomer"
                disabled={zoom >= ZOOMS.at(-1)!}
                onClick={() => setZoom((z) => ZOOMS.find((s) => s > z + 0.01) ?? z)}
              >
                <ZoomIn aria-hidden />
              </Button>
            </Tip>
            <Tip label="Ajuster à la largeur">
              <Button variant="outline" size="icon" aria-label="Ajuster à la largeur" onClick={fit}>
                <Maximize2 aria-hidden />
              </Button>
            </Tip>
          </div>
        ) : null}
      </div>

      {q && !matchIds.length ? <p className="mb-3 text-sm text-fg-3">Aucun appareil ne correspond à « {q} ».</p> : null}

      {!root ? (
        <Skeleton className="h-[calc(100dvh-15rem)] min-h-[28rem] rounded-[1.125rem]" />
      ) : activeView === "graph" ? (
        <>
          <NetworkGraph
            root={root}
            expanded={expandedSet}
            showOffline={showOffline}
            live={live}
            zoom={zoom}
            highlight={highlight}
            focusId={matchIds[0] ?? null}
            onToggle={toggle}
            onOpen={open}
          />
          <Legend />
        </>
      ) : (
        <NetworkTree
          root={root}
          expanded={expanded}
          onExpandedChange={setExpanded}
          showOffline={showOffline}
          live={live}
          highlight={highlight}
          onOpen={open}
        />
      )}

      <DeviceDrawer mac={selected} onClose={() => selectDevice(null)} onEditLease={setLeaseMac} />
      <LeaseDialog
        key={leaseMac ?? "none"}
        open={!!leaseMac}
        onOpenChange={(o) => !o && setLeaseMac(null)}
        devices={devices ?? []}
        network={network}
        initialMac={leaseMac ?? undefined}
      />
    </>
  )
}
