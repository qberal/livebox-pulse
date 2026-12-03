"use client"

import { Field, FieldDescription, FieldLabel } from "@ui-sdk/react/field"
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ui-sdk/react/menu"
import { toast } from "@ui-sdk/react/toast"
import {
  ArchiveRestore,
  Bookmark,
  CalendarClock,
  Download,
  History,
  MoreHorizontal,
  Plus,
  ShieldCheck,
  Trash2,
  Truck,
  Upload,
} from "lucide-react"
import { type ReactNode, useState } from "react"

import { RestoreDialog, type RestoreRequest } from "@/components/backup/restore-dialog"
import { SECTION_VISUAL } from "@/components/backup/section-icon"
import { PageHeader } from "@/components/shell/app-shell"
import { Button, buttonClass } from "@/components/ui/button"
import { Badge, Card, CardHeader, EmptyState, IconTile, Skeleton } from "@/components/ui/card"
import { ask } from "@/components/ui/confirm"
import { popupItemClass } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import type { BackupSummary, SectionId, SnapshotEntry, SnapshotReason } from "@/lib/backup"
import { downloadBackup, downloadSnapshot } from "@/lib/backup-actions"
import { api, errorMessage, useBackup } from "@/lib/api"
import { formatDate, formatRelative } from "@/lib/format"

const FIREWALL: Record<string, string> = { Low: "Faible", Medium: "Moyen", High: "Élevé", Custom: "Personnalisé" }
const REASON: Record<SnapshotReason, { label: string; icon: typeof History; tone: "neutral" | "accent" | "ok" }> = {
  auto: { label: "Automatique", icon: CalendarClock, tone: "neutral" },
  manual: { label: "Manuelle", icon: Bookmark, tone: "accent" },
  "before-restore": { label: "Avant restauration", icon: ShieldCheck, tone: "ok" },
}

const count = (n: number, one: string, many: string, none = "Aucun") => (n ? `${n} ${n > 1 ? many : one}` : none)

function Tile({ id, title, value, hint }: { id: SectionId; title: string; value: ReactNode; hint?: ReactNode }) {
  const { icon: Icon, color } = SECTION_VISUAL[id]
  return (
    <div className="flex items-start gap-3 rounded-2xl bg-surface-2 p-3.5">
      <IconTile color={color}>
        <Icon aria-hidden />
      </IconTile>
      <div className="min-w-0">
        <p className="text-[12.5px] text-fg-2">{title}</p>
        <p className="truncate text-[15px] font-semibold tracking-[-0.01em]">{value}</p>
        {hint ? <p className="truncate text-[12px] text-fg-3">{hint}</p> : null}
      </div>
    </div>
  )
}

function Contents({ s }: { s: BackupSummary }) {
  return (
    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
      <Tile
        id="wifi"
        title="Wi-Fi"
        value={s.ssids.length ? s.ssids.map((x) => `« ${x} »`).join(", ") : "—"}
        hint={`${count(s.networks, "réseau", "réseaux")}${s.networks ? (s.includesKeys ? " · clés comprises" : " · sans les clés") : ""}`}
      />
      <Tile id="devices" title="Noms et icônes" value={count(s.names, "appareil", "appareils")} hint="Donnés ici ou dans l’interface Orange" />
      <Tile id="access" title="Accès Internet coupé" value={count(s.access, "appareil", "appareils")} hint="Blocages et plages horaires" />
      <Tile id="leases" title="Adresses IP réservées" value={count(s.leases, "adresse", "adresses", "Aucune")} />
      <Tile id="forwards" title="Redirections de ports" value={count(s.forwards, "règle", "règles", "Aucune")} hint="IPv4 et IPv6" />
      <Tile id="firewall" title="Pare-feu" value={s.firewall ? (FIREWALL[s.firewall] ?? s.firewall) : "—"} hint="Niveaux, ping et DMZ" />
      <Tile id="dhcp" title="Serveur DHCP" value={<span className="font-mono text-[13.5px]">{s.dhcp ?? "—"}</span>} />
    </div>
  )
}

function SnapshotRow({ entry, onRestore, onDelete }: { entry: SnapshotEntry; onRestore: () => void; onDelete: () => void }) {
  const reason = REASON[entry.reason] ?? REASON.auto
  const Icon = reason.icon
  const s = entry.summary
  const checkedLater = Date.parse(entry.checkedAt) - Date.parse(entry.createdAt) > 3600_000
  const parts = [
    s.model,
    count(s.networks, "réseau Wi-Fi", "réseaux Wi-Fi"),
    s.names ? count(s.names, "nom", "noms") : null,
    s.leases ? count(s.leases, "IP réservée", "IP réservées") : null,
    s.forwards ? count(s.forwards, "redirection", "redirections") : null,
  ].filter(Boolean)
  return (
    <li className="flex items-center gap-3 px-3 py-3">
      <IconTile color={reason.tone === "ok" ? "var(--ok)" : reason.tone === "accent" ? "var(--accent)" : "var(--fg-3)"}>
        <Icon aria-hidden />
      </IconTile>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[14.5px] font-medium">{formatDate(entry.createdAt)}</span>
          <Badge tone={reason.tone}>{reason.label}</Badge>
        </div>
        <p className="mt-0.5 truncate text-[12.5px] text-fg-2">{parts.join(" · ")}</p>
        {checkedLater ? <p className="truncate text-[12px] text-fg-3">Toujours identique {formatRelative(entry.checkedAt)}</p> : null}
      </div>
      <Button variant="ghost" size="sm" className="hidden sm:inline-flex" onClick={onRestore}>
        <ArchiveRestore aria-hidden /> Restaurer
      </Button>
      <Menu>
        <MenuTrigger aria-label={`Actions pour la copie du ${formatDate(entry.createdAt)}`} className={buttonClass("ghost", "icon-sm")}>
          <MoreHorizontal aria-hidden />
        </MenuTrigger>
        <MenuContent align="end" className="popup-surface pop-anim min-w-48 p-1.5">
          <MenuItem className={`${popupItemClass} sm:hidden`} onSelect={onRestore}>
            <ArchiveRestore aria-hidden className="text-fg-3" /> Restaurer
          </MenuItem>
          <MenuItem className={popupItemClass} onSelect={() => void downloadSnapshot(entry.id)}>
            <Download aria-hidden className="text-fg-3" /> Télécharger le fichier
          </MenuItem>
          <MenuItem className={`${popupItemClass} text-bad`} destructive onSelect={onDelete}>
            <Trash2 aria-hidden /> Supprimer
          </MenuItem>
        </MenuContent>
      </Menu>
    </li>
  )
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-[12px] font-semibold text-white tabular-nums">
        {n}
      </span>
      <div className="min-w-0 pb-1">
        <p className="text-[14px] font-medium">{title}</p>
        <p className="text-[13px] text-fg-2">{children}</p>
      </div>
    </li>
  )
}

export default function BackupPage() {
  const { data, error, mutate } = useBackup()
  const [includeKeys, setIncludeKeys] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [restore, setRestore] = useState<RestoreRequest | null>(null)

  async function exportNow() {
    setExporting(true)
    await downloadBackup(includeKeys)
    setExporting(false)
  }

  async function snapshotNow() {
    setSaving(true)
    try {
      await api("/api/backup/snapshots", { method: "POST" })
      await mutate()
      toast.success("Copie enregistrée", { description: "Elle apparaît dans la liste des copies." })
    } catch (e) {
      toast.error("Copie impossible", { description: errorMessage(e) })
    } finally {
      setSaving(false)
    }
  }

  async function remove(entry: SnapshotEntry) {
    const ok = await ask({ title: "Supprimer cette copie ?", description: `Copie du ${formatDate(entry.createdAt)}.`, confirmLabel: "Supprimer" })
    if (!ok) return
    try {
      await api(`/api/backup/snapshots/${encodeURIComponent(entry.id)}`, { method: "DELETE" })
      await mutate()
      toast.success("Copie supprimée")
    } catch (e) {
      toast.error("Suppression impossible", { description: errorMessage(e) })
    }
  }

  const snapshots = data?.snapshots ?? []

  return (
    <>
      <PageHeader
        title="Sauvegarde"
        subtitle={error && !data ? errorMessage(error) : "Toute la configuration de ta Livebox dans un fichier, prête à être remise sur une autre box."}
        actions={
          <>
            <Button onClick={() => setRestore({})}>
              <Upload aria-hidden /> Restaurer un fichier
            </Button>
            <Button variant="primary" disabled={exporting} onClick={() => void exportNow()}>
              <Download aria-hidden /> Exporter
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            icon={
              <IconTile color="#ff7a00">
                <ArchiveRestore aria-hidden />
              </IconTile>
            }
            title="Ce que contient une sauvegarde"
            subtitle={data ? `Lu sur ta ${data.current.model} à l’instant` : "Lecture de la configuration…"}
          />
          <div className="p-5">{data ? <Contents s={data.current} /> : <Skeleton className="h-64" />}</div>
          <div className="flex flex-wrap items-center gap-4 border-t border-line px-5 py-4">
            <Field className="min-w-0 flex-1 flex-row items-start gap-3">
              <Switch checked={includeKeys} onCheckedChange={(v) => setIncludeKeys(v)} className="mt-0.5" />
              <span className="grid min-w-0 gap-0.5">
                <FieldLabel className="text-[14px] font-medium">Inclure les clés Wi-Fi</FieldLabel>
                <FieldDescription className="text-[12.5px] text-fg-2">
                  {includeKeys
                    ? "Tes appareils retrouveront le Wi-Fi tout seuls. Le fichier contient les clés : garde-le en lieu sûr."
                    : "Il faudra retaper les clés après la restauration, puis reconnecter chaque appareil."}
                </FieldDescription>
              </span>
            </Field>
            <Button variant="primary" disabled={exporting} onClick={() => void exportNow()}>
              <Download aria-hidden /> Exporter
            </Button>
          </div>
        </Card>

        <Card>
          <CardHeader
            icon={
              <IconTile color="var(--accent)">
                <Truck aria-hidden />
              </IconTile>
            }
            title="Tu déménages ?"
            subtitle="Ou tu changes de box"
          />
          <ol className="grid gap-3.5 px-5 pt-4 pb-5">
            <Step n={1} title="Exporte avant de rendre la box">
              Le fichier garde le Wi-Fi, les noms des appareils, les IP réservées, les redirections et le pare-feu.
            </Step>
            <Step n={2} title="Branche la nouvelle Livebox">
              Connecte-toi à Livebox Pulse avec son mot de passe administrateur.
            </Step>
            <Step n={3} title="Restaure le fichier">
              Tu vois chaque changement avant de valider. Rien n’est supprimé, et les adresses s’adaptent si le réseau a changé.
            </Step>
          </ol>
          <p className="border-t border-line px-5 py-3.5 text-[12.5px] text-fg-3">
            Le mot de passe administrateur de la box et la ligne téléphonique ne font pas partie de la sauvegarde.
          </p>
        </Card>

        <Card className="p-2 lg:col-span-3">
          <div className="flex flex-wrap items-center justify-between gap-3 px-3 pt-2 pb-2">
            <div className="min-w-0">
              <h2 className="flex items-center gap-2 text-[15px] font-semibold">
                <History aria-hidden className="size-4 text-fg-3" /> Copies automatiques
              </h2>
              <p className="mt-0.5 text-[13px] text-fg-2">
                Une par jour tant que l’app tourne, et une avant chaque restauration. Les 30 dernières sont gardées
                {data?.folder ? (
                  <>
                    {" "}
                    dans <code className="font-mono text-[12px]">{data.folder}</code>
                  </>
                ) : (
                  " en mémoire, le temps de la démo"
                )}
                .
              </p>
            </div>
            <Button size="sm" disabled={saving || !data} onClick={() => void snapshotNow()}>
              <Plus aria-hidden /> Copier maintenant
            </Button>
          </div>
          {!data ? (
            <div className="grid gap-2 p-2">
              <Skeleton className="h-14" />
              <Skeleton className="h-14" />
            </div>
          ) : snapshots.length === 0 ? (
            <EmptyState icon={<CalendarClock />} title="Pas encore de copie">
              La première se fait toute seule dans quelques instants.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {snapshots.map((entry) => (
                <SnapshotRow key={entry.id} entry={entry} onRestore={() => setRestore({ snapshotId: entry.id })} onDelete={() => void remove(entry)} />
              ))}
            </ul>
          )}
        </Card>
      </div>

      <RestoreDialog
        request={restore}
        onClose={() => {
          setRestore(null)
          void mutate()
        }}
      />
    </>
  )
}
