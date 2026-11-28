"use client"

import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ui-sdk/react/menu"
import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs"
import { toast } from "@ui-sdk/react/toast"
import { ArrowRight, Bookmark, MoreHorizontal, Pencil, Plus, Shield, Trash2, Waypoints } from "lucide-react"
import { useState } from "react"
import { mutate } from "swr"

import { DeviceIcon } from "@/components/devices/meta"
import { ForwardDialog } from "@/components/network/forward-dialog"
import { LeaseDialog } from "@/components/network/lease-dialog"
import { PageHeader } from "@/components/shell/app-shell"
import { Button, buttonClass } from "@/components/ui/button"
import { Badge, Card, EmptyState, KeyValue, Skeleton } from "@/components/ui/card"
import { ask } from "@/components/ui/confirm"
import { popupItemClass } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { api, errorMessage, useDevices, useNetwork } from "@/lib/api"
import { formatDuration } from "@/lib/format"
import type { NetworkState, PortForward } from "@/lib/types"

const PROTO: Record<string, string> = { "6": "TCP", "17": "UDP", "6,17": "TCP + UDP", "17,6": "TCP + UDP" }
const normalizeProto = (p: string) => (/6/.test(p) && /17/.test(p) ? "6,17" : /17/.test(p) ? "17" : "6")
const FIREWALL: Record<string, string> = { Low: "Faible", Medium: "Moyen", High: "Élevé", Custom: "Personnalisé" }

export default function NetworkPage() {
  const { data, error } = useNetwork()
  const { data: devices } = useDevices()
  const [editing, setEditing] = useState<PortForward | null | undefined>(undefined)
  const [leasing, setLeasing] = useState(false)
  const byIp = new Map((devices ?? []).filter((d) => d.ipv4).map((d) => [d.ipv4!, d]))
  const byMac = new Map((devices ?? []).map((d) => [d.mac, d]))

  async function toggle(rule: PortForward, next: boolean) {
    try {
      await mutate<NetworkState>(
        "/api/network",
        async (cur) => {
          await api("/api/network/forwards", {
            method: "POST",
            json: {
              existingId: rule.fullId,
              input: {
                description: rule.description || rule.id,
                protocol: normalizeProto(rule.protocol),
                externalPort: rule.externalPort,
                internalPort: rule.internalPort,
                destinationIp: rule.destinationIp,
                enabled: next,
              },
            },
          })
          return cur
        },
        {
          optimisticData: (cur) =>
            cur ? { ...cur, forwards: cur.forwards.map((f) => (f.fullId === rule.fullId ? { ...f, enabled: next } : f)) } : cur!,
          rollbackOnError: true,
        },
      )
      toast.success(next ? "Redirection activée" : "Redirection désactivée", { description: rule.description || rule.id })
    } catch (e) {
      toast.error("Modification impossible", { description: errorMessage(e) })
    }
  }

  async function remove(rule: PortForward) {
    const ok = await ask({
      title: `Supprimer « ${rule.description || rule.id} » ?`,
      description: `Le port ${rule.externalPort} ne sera plus redirigé vers ${rule.destinationIp}.`,
      confirmLabel: "Supprimer",
    })
    if (!ok) return
    try {
      await api(`/api/network/forwards?id=${encodeURIComponent(rule.fullId)}`, { method: "DELETE" })
      await mutate("/api/network")
      toast.success("Redirection supprimée")
    } catch (e) {
      toast.error("Suppression impossible", { description: errorMessage(e) })
    }
  }

  async function removeLease(mac: string, label: string) {
    const ok = await ask({ title: `Libérer l’adresse de « ${label} » ?`, description: "L’appareil recevra une adresse automatique à sa prochaine connexion.", confirmLabel: "Libérer" })
    if (!ok) return
    try {
      await api(`/api/network/leases?mac=${encodeURIComponent(mac)}`, { method: "DELETE" })
      await mutate("/api/network")
      toast.success("Réservation supprimée")
    } catch (e) {
      toast.error("Suppression impossible", { description: errorMessage(e) })
    }
  }

  const tabClass = "text-fg-2 data-selected:text-fg"

  return (
    <>
      <PageHeader title="Réseau" subtitle={data ? `Réseau local ${data.lan.address ?? ""} · pare-feu ${FIREWALL[data.firewall.ipv4 ?? ""] ?? data.firewall.ipv4 ?? "—"}` : error ? errorMessage(error) : "Chargement…"} />

      <Tabs defaultValue="forwards">
        <TabsList aria-label="Sections réseau" className="relative mb-5 overflow-x-auto">
          <TabsTab value="forwards" className={tabClass}>
            Redirections de ports
          </TabsTab>
          <TabsTab value="leases" className={tabClass}>
            Adresses réservées
          </TabsTab>
          <TabsTab value="lan" className={tabClass}>
            Réseau local
          </TabsTab>
          <TabsIndicator />
        </TabsList>

        <TabsPanel value="forwards" className="pt-0">
          <Card className="p-2">
            <div className="flex items-center justify-between gap-3 px-3 pt-2 pb-2">
              <p className="text-[13px] text-fg-2">
                {data ? `${data.forwards.length} règle${data.forwards.length > 1 ? "s" : ""}${data.upnp ? ` · ${data.upnp} ouverte${data.upnp > 1 ? "s" : ""} par UPnP` : ""}` : " "}
              </p>
              <Button variant="primary" size="sm" onClick={() => setEditing(null)}>
                <Plus aria-hidden /> Ajouter
              </Button>
            </div>
            {!data ? (
              <div className="grid gap-2 p-2">
                <Skeleton className="h-14" />
                <Skeleton className="h-14" />
              </div>
            ) : data.forwards.length === 0 ? (
              <EmptyState icon={<Waypoints />} title="Aucune redirection">
                Ajoute une règle pour rendre un serveur ou un jeu accessible depuis Internet.
              </EmptyState>
            ) : (
              <ul className="divide-y divide-line">
                {data.forwards.map((rule) => {
                  const device = byIp.get(rule.destinationIp)
                  return (
                    <li key={rule.fullId} className="flex items-center gap-3 px-3 py-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-[14.5px] font-medium">{rule.description || rule.id}</span>
                          <Badge tone="accent">{PROTO[rule.protocol] ?? rule.protocol}</Badge>
                          {rule.sourcePrefix ? <Badge>Filtré : {rule.sourcePrefix}</Badge> : null}
                        </div>
                        <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[13px] text-fg-2 tabular-nums">
                          <span>Port {rule.externalPort}</span>
                          <ArrowRight aria-hidden className="size-3.5 text-fg-3" />
                          <span className="font-mono text-[12.5px]">
                            {rule.destinationIp}:{rule.internalPort}
                          </span>
                          {device ? <span className="text-fg-3">· {device.name}</span> : null}
                        </p>
                      </div>
                      <Switch aria-label={`Activer ${rule.description || rule.id}`} checked={rule.enabled} onCheckedChange={(v) => void toggle(rule, v)} />
                      <Menu>
                        <MenuTrigger aria-label={`Actions pour ${rule.description || rule.id}`} className={buttonClass("ghost", "icon-sm")}>
                          <MoreHorizontal aria-hidden />
                        </MenuTrigger>
                        <MenuContent align="end" className="popup-surface pop-anim min-w-44 p-1.5">
                          <MenuItem className={popupItemClass} onSelect={() => setEditing(rule)}>
                            <Pencil aria-hidden className="text-fg-3" /> Modifier
                          </MenuItem>
                          <MenuItem className={`${popupItemClass} text-bad`} destructive onSelect={() => void remove(rule)}>
                            <Trash2 aria-hidden /> Supprimer
                          </MenuItem>
                        </MenuContent>
                      </Menu>
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>
        </TabsPanel>

        <TabsPanel value="leases" className="pt-0">
          <Card className="p-2">
            <div className="flex items-center justify-between gap-3 px-3 pt-2 pb-2">
              <p className="text-[13px] text-fg-2">{data ? `${data.leases.length} adresse${data.leases.length > 1 ? "s" : ""} réservée${data.leases.length > 1 ? "s" : ""}` : " "}</p>
              <Button variant="primary" size="sm" onClick={() => setLeasing(true)}>
                <Plus aria-hidden /> Réserver
              </Button>
            </div>
            {!data ? (
              <Skeleton className="m-2 h-14" />
            ) : data.leases.length === 0 ? (
              <EmptyState icon={<Bookmark />} title="Aucune réservation">
                Réserve une adresse pour qu’un appareil garde toujours la même IP.
              </EmptyState>
            ) : (
              <ul className="divide-y divide-line">
                {[...data.leases]
                  .sort((a, b) => a.ip.localeCompare(b.ip, "en", { numeric: true }))
                  .map((lease) => {
                    const device = byMac.get(lease.mac)
                    const label = lease.name ?? device?.name ?? lease.mac
                    return (
                      <li key={lease.mac} className="flex items-center gap-3 px-3 py-2.5">
                        <DeviceIcon device={device ?? { category: "other", active: false }} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[14.5px] font-medium">{label}</p>
                          <p className="truncate font-mono text-[12px] text-fg-3">{lease.mac}</p>
                        </div>
                        <span className="font-mono text-[13px]">{lease.ip}</span>
                        <Button variant="ghost" size="icon-sm" aria-label={`Libérer ${label}`} onClick={() => void removeLease(lease.mac, label)}>
                          <Trash2 aria-hidden />
                        </Button>
                      </li>
                    )
                  })}
              </ul>
            )}
          </Card>
        </TabsPanel>

        <TabsPanel value="lan" className="pt-0">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="px-5 py-2">
              <h2 className="pt-3 pb-1 text-[15px] font-semibold">Réseau local & DHCP</h2>
              <dl className="divide-y divide-line">
                <KeyValue label="Adresse de la Livebox" mono>{data?.lan.address ?? "—"}</KeyValue>
                <KeyValue label="Masque" mono>{data?.lan.netmask ?? "—"}</KeyValue>
                <KeyValue label="Serveur DHCP">{data?.lan.dhcpEnabled === null || !data ? "—" : data.lan.dhcpEnabled ? <Badge tone="ok">Activé</Badge> : <Badge>Désactivé</Badge>}</KeyValue>
                <KeyValue label="Plage distribuée" mono>{data?.lan.dhcpStart ? `${data.lan.dhcpStart} → ${data.lan.dhcpEnd}` : "—"}</KeyValue>
                <KeyValue label="Durée des baux">{data?.lan.leaseTime ? formatDuration(data.lan.leaseTime) : "—"}</KeyValue>
              </dl>
            </Card>
            <Card className="px-5 py-2">
              <h2 className="flex items-center gap-2 pt-3 pb-1 text-[15px] font-semibold">
                <Shield aria-hidden className="size-4 text-fg-3" /> Sécurité
              </h2>
              <dl className="divide-y divide-line">
                <KeyValue label="Pare-feu IPv4">{FIREWALL[data?.firewall.ipv4 ?? ""] ?? data?.firewall.ipv4 ?? "—"}</KeyValue>
                <KeyValue label="Pare-feu IPv6">{FIREWALL[data?.firewall.ipv6 ?? ""] ?? data?.firewall.ipv6 ?? "—"}</KeyValue>
                <KeyValue label="Règles UPnP actives">{data ? data.upnp : "—"}</KeyValue>
                <KeyValue label="DMZ">
                  {data ? (data.dmz.length ? data.dmz.map((d) => `${d.ip}${d.enabled ? "" : " (inactive)"}`).join(", ") : "Aucune") : "—"}
                </KeyValue>
              </dl>
            </Card>
          </div>
        </TabsPanel>
      </Tabs>

      <ForwardDialog open={editing !== undefined} onOpenChange={(o) => !o && setEditing(undefined)} rule={editing ?? null} devices={devices ?? []} />
      <LeaseDialog open={leasing} onOpenChange={setLeasing} devices={devices ?? []} network={data} />
    </>
  )
}
