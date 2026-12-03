"use client"

import { Checkbox, CheckboxIndicator } from "@ui-sdk/react/checkbox"
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible"
import { FileInput, FileInputDropzone, FileInputTrigger } from "@ui-sdk/react/file-input"
import { Progress, ProgressIndicator, ProgressTrack } from "@ui-sdk/react/progress"
import {
  ArchiveRestore,
  ArrowRightLeft,
  Check,
  CircleAlert,
  CircleCheck,
  FileJson,
  FileUp,
  Info,
  LoaderCircle,
  TriangleAlert,
  Wifi,
  X,
} from "lucide-react"
import { type ReactNode, useEffect, useState } from "react"
import { mutate } from "swr"

import { CATEGORY } from "@/components/devices/meta"
import { Button, buttonClass } from "@/components/ui/button"
import { Badge, IconTile } from "@/components/ui/card"
import { Modal, ModalBody, ModalFooter } from "@/components/ui/dialog"
import {
  changeCount,
  parseBackup,
  type RestoreAction,
  type RestoreEvent,
  type RestoreItem,
  type RestorePlan,
  type RestoreSection,
  type SectionId,
} from "@/lib/backup"
import { api, errorMessage } from "@/lib/api"
import { cn, formatDate } from "@/lib/format"

import { SectionIcon } from "./section-icon"

const MAX_SIZE = 5 * 1024 * 1024

type Status = "pending" | "running" | "ok" | "fail" | "unknown"
type Phase = "pick" | "loading" | "review" | "running" | "done"

const isChange = (i: RestoreItem) => i.action === "add" || i.action === "update"

const ACTION: Record<RestoreAction, { label: string; tone: "ok" | "accent" | "neutral" | "warn" }> = {
  add: { label: "Ajout", tone: "ok" },
  update: { label: "Modification", tone: "accent" },
  same: { label: "Identique", tone: "neutral" },
  skip: { label: "Ignoré", tone: "warn" },
}

function Notice({ tone = "neutral", icon, children }: { tone?: "neutral" | "accent" | "warn"; icon?: ReactNode; children: ReactNode }) {
  const color = tone === "accent" ? "var(--accent)" : tone === "warn" ? "var(--warn)" : "var(--fg-2)"
  return (
    <div
      className="flex gap-2.5 rounded-xl px-3 py-2.5 text-[13px] leading-snug [&>svg]:mt-px [&>svg]:size-4 [&>svg]:shrink-0"
      style={{ background: `color-mix(in oklab, ${color} 10%, transparent)` }}
    >
      <span style={{ color }} className="contents">
        {icon ?? <Info aria-hidden />}
      </span>
      <div className="min-w-0 text-fg">{children}</div>
    </div>
  )
}

function summaryLine(s: RestoreSection) {
  const count = (a: RestoreAction) => s.items.filter((i) => i.action === a).length
  const parts = [
    [count("add"), "ajout", "ajouts"],
    [count("update"), "modification", "modifications"],
    [count("same"), "identique", "identiques"],
    [count("skip"), "ignoré", "ignorés"],
  ] as const
  return parts
    .filter(([n]) => n > 0)
    .map(([n, one, many]) => `${n} ${n > 1 ? many : one}`)
    .join(" · ")
}

function ItemIcon({ item }: { item: RestoreItem }) {
  if (!item.icon) return null
  const meta = CATEGORY[item.icon] ?? CATEGORY.other
  const Icon = meta.icon
  return (
    <IconTile color={meta.color} className="size-7 rounded-lg [&_svg]:size-3.5">
      <Icon aria-hidden />
    </IconTile>
  )
}

function ItemRow({ item, status, message }: { item: RestoreItem; status?: Status; message?: string | null }) {
  const action = ACTION[item.action]
  return (
    <li className="flex items-start gap-2.5 py-2">
      <ItemIcon item={item} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13.5px] font-medium">{item.label}</p>
        {item.detail ? <p className="text-[12.5px] break-words text-fg-2">{item.detail}</p> : null}
        {item.note ? <p className="mt-0.5 text-[12px] text-fg-3">{item.note}</p> : null}
        {message ? <p className="mt-0.5 text-[12px] text-bad">{message}</p> : null}
      </div>
      {status ? <StatusIcon status={status} /> : <Badge tone={action.tone}>{action.label}</Badge>}
    </li>
  )
}

function StatusIcon({ status }: { status: Status }) {
  const label = { pending: "En attente", running: "En cours", ok: "Appliqué", fail: "Échec", unknown: "Non confirmé" }[status]
  return (
    <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center" title={label} aria-label={label} role="img">
      {status === "running" ? (
        <LoaderCircle aria-hidden className="size-4 animate-spin text-accent" />
      ) : status === "ok" ? (
        <span className="inline-flex size-5 items-center justify-center rounded-full bg-ok text-white">
          <Check aria-hidden className="size-3" strokeWidth={3} />
        </span>
      ) : status === "fail" ? (
        <span className="inline-flex size-5 items-center justify-center rounded-full bg-bad text-white">
          <X aria-hidden className="size-3" strokeWidth={3} />
        </span>
      ) : status === "unknown" ? (
        <CircleAlert aria-hidden className="size-4 text-warn" />
      ) : (
        <span aria-hidden className="size-2 rounded-full bg-surface-3" />
      )}
    </span>
  )
}

function SectionRow({
  section,
  checked,
  onCheckedChange,
}: {
  section: RestoreSection
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}) {
  const changes = changeCount(section)
  return (
    <li className={cn("rounded-2xl border transition-colors", checked ? "border-line-strong bg-surface" : "border-line bg-surface-2/40")}>
      <div className="flex items-center gap-3 px-3.5 pt-3 pb-2">
        <Checkbox
          checked={checked}
          disabled={!changes}
          onCheckedChange={(v) => onCheckedChange(v === true)}
          aria-label={`Restaurer : ${section.title}`}
        >
          <CheckboxIndicator />
        </Checkbox>
        <SectionIcon id={section.id} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14.5px] font-medium">{section.title}</p>
          <p className="truncate text-[12.5px] text-fg-2">{summaryLine(section)}</p>
        </div>
        <Badge tone={changes ? "accent" : "ok"}>{changes ? `${changes} à appliquer` : "À jour"}</Badge>
      </div>
      {checked && changes && section.warning ? (
        <p className="mx-3.5 mb-1 flex gap-2 text-[12.5px] text-fg-2">
          <TriangleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0 text-warn" />
          {section.warning}
        </p>
      ) : null}
      <Collapsible defaultOpen={changes > 0 && section.items.length <= 4} className="px-3.5 pb-2.5">
        <CollapsibleTrigger className="h-7 border-0 bg-transparent px-0 text-[12.5px] font-medium text-fg-2 hover:text-fg">
          Détails
        </CollapsibleTrigger>
        <CollapsiblePanel>
          <ul className="divide-y divide-line border-t border-line">
            {section.items.map((item) => (
              <ItemRow key={item.id} item={item} />
            ))}
          </ul>
        </CollapsiblePanel>
      </Collapsible>
    </li>
  )
}

export interface RestoreRequest {
  /** Restore one of the copies kept by the app instead of asking for a file */
  snapshotId?: string
}

export function RestoreDialog({
  request,
  onClose,
}: {
  request: RestoreRequest | null
  onClose: () => void
}) {
  const [busy, setBusy] = useState(false)
  return (
    <Modal
      open={request !== null}
      onOpenChange={(open) => {
        if (!open && !busy) onClose()
      }}
      title="Restaurer une sauvegarde"
      description="Remets ta configuration sur cette Livebox. Tu verras chaque changement avant de valider."
      className="w-[min(40rem,calc(100%-1.5rem))]"
      initialFocus="[data-slot=file-input-trigger], [data-autofocus]"
    >
      {request ? <RestoreFlow request={request} onClose={onClose} setBusy={setBusy} /> : null}
    </Modal>
  )
}

function RestoreFlow({
  request,
  onClose,
  setBusy,
}: {
  request: RestoreRequest
  onClose: () => void
  setBusy: (busy: boolean) => void
}) {
  const [phase, setPhase] = useState<Phase>(request.snapshotId ? "loading" : "pick")
  const [loadingLabel, setLoadingLabel] = useState("Lecture de la copie…")
  const [error, setError] = useState<string | null>(null)
  const [backup, setBackup] = useState<unknown>(null)
  const [plan, setPlan] = useState<RestorePlan | null>(null)
  const [selected, setSelected] = useState<SectionId[]>([])
  const [results, setResults] = useState<Record<string, { status: Status; message: string | null }>>({})
  const [snapshot, setSnapshot] = useState<{ id: string | null; error: string | null } | null>(null)
  const [wifiPhase, setWifiPhase] = useState(false)
  const [outcome, setOutcome] = useState<{ applied: number; failed: number; interrupted: boolean } | null>(null)

  async function loadPlan(raw: unknown) {
    setLoadingLabel("Comparaison avec ta Livebox…")
    setPhase("loading")
    setError(null)
    try {
      const next = await api<RestorePlan>("/api/backup/plan", { method: "POST", json: { backup: raw } })
      setBackup(raw)
      setPlan(next)
      setSelected(next.sections.filter((s) => changeCount(s) > 0).map((s) => s.id))
      setPhase("review")
    } catch (e) {
      setError(errorMessage(e))
      setPhase("pick")
    }
  }

  useEffect(() => {
    if (!request.snapshotId) return
    let cancelled = false
    void (async () => {
      try {
        const raw = await api<unknown>(`/api/backup/snapshots/${encodeURIComponent(request.snapshotId!)}`)
        if (!cancelled) await loadPlan(raw)
      } catch (e) {
        if (!cancelled) {
          setError(errorMessage(e))
          setPhase("pick")
        }
      }
    })()
    return () => {
      cancelled = true
    }
    // loadPlan only sets state; the copy to read is fixed for the dialog's lifetime.
  }, [request.snapshotId])

  async function onFile(file: File) {
    setError(null)
    let raw: unknown
    try {
      raw = JSON.parse(await file.text())
    } catch {
      setError("Ce fichier n’est pas lisible. Choisis le fichier .json exporté par Livebox Pulse.")
      return
    }
    try {
      parseBackup(raw)
    } catch (e) {
      setError(errorMessage(e))
      return
    }
    await loadPlan(raw)
  }

  const chosen = plan ? plan.sections.filter((s) => selected.includes(s.id)) : []
  const toApply = chosen.flatMap((s) => s.items.filter(isChange))
  const total = plan ? plan.sections.reduce((n, s) => n + changeCount(s), 0) : 0

  async function run() {
    if (!plan || !toApply.length) return
    setBusy(true)
    setPhase("running")
    setError(null)
    setResults(Object.fromEntries(toApply.map((i) => [i.id, { status: "pending" as Status, message: null }])))
    let wifiStarted = false
    let finished = false

    const mark = (ids: string[], status: Status, message: string | null = null) =>
      setResults((cur) => {
        const next = { ...cur }
        for (const id of ids) next[id] = { status, message }
        return next
      })

    const handle = (event: RestoreEvent) => {
      if (event.type === "snapshot") setSnapshot({ id: event.id, error: event.error })
      else if (event.type === "begin") {
        mark(event.ids, "running")
        if (event.wifi) {
          wifiStarted = true
          setWifiPhase(true)
        }
      } else if (event.type === "item") mark([event.id], event.ok ? "ok" : "fail", event.message)
      else if (event.type === "done") {
        finished = true
        setOutcome({ applied: event.applied, failed: event.failed, interrupted: false })
      } else if (event.type === "fatal") setError(event.message)
    }

    try {
      const res = await fetch("/api/backup/restore", {
        method: "POST",
        headers: { "X-Livebox-Hub": "1", "Content-Type": "application/json" },
        body: JSON.stringify({ backup, sections: selected }),
        cache: "no-store",
      })
      if (!res.ok || !res.body) {
        const body = (await res.json().catch(() => ({}))) as { error?: string }
        throw new Error(body.error ?? `Erreur ${res.status}`)
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
      let buffer = ""
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += value
        let nl = buffer.indexOf("\n")
        while (nl >= 0) {
          const line = buffer.slice(0, nl).trim()
          buffer = buffer.slice(nl + 1)
          if (line) handle(JSON.parse(line) as RestoreEvent)
          nl = buffer.indexOf("\n")
        }
      }
    } catch (e) {
      if (!wifiStarted) setError(errorMessage(e))
    } finally {
      if (!finished) {
        setResults((cur) =>
          Object.fromEntries(
            Object.entries(cur).map(([id, r]) => [id, r.status === "running" || r.status === "pending" ? { ...r, status: "unknown" as Status } : r]),
          ),
        )
        setOutcome((cur) => cur ?? { applied: 0, failed: 0, interrupted: true })
      }
      setBusy(false)
      setPhase("done")
      void mutate(() => true)
    }
  }

  if (phase === "pick" || phase === "loading") {
    return (
      <>
        <ModalBody>
          {phase === "loading" ? (
            <div className="flex flex-col items-center justify-center gap-3 py-14 text-center" data-autofocus tabIndex={-1}>
              <LoaderCircle aria-hidden className="size-6 animate-spin text-accent" />
              <p className="text-sm text-fg-2">{loadingLabel}</p>
            </div>
          ) : (
            <div className="grid gap-3">
              <FileInput
                className="max-w-none"
                accept=".json,application/json"
                maxSize={MAX_SIZE}
                onValueChange={(files) => {
                  if (files[0]) void onFile(files[0])
                }}
                onReject={() => setError("Choisis un fichier .json de moins de 5 Mo.")}
              >
                <FileInputDropzone className="rounded-2xl border-line-strong bg-surface-2/50 py-10 transition-colors data-dragging:border-accent data-dragging:bg-[color-mix(in_oklab,var(--accent)_8%,transparent)]">
                  <FileUp aria-hidden className="text-fg-3" />
                  <p>Dépose ta sauvegarde ici</p>
                  <p className="text-[13px]">Le fichier livebox-pulse-….json exporté depuis Livebox Pulse.</p>
                  <FileInputTrigger className={buttonClass("primary", "md")}>Choisir un fichier</FileInputTrigger>
                </FileInputDropzone>
              </FileInput>
              {error ? (
                <Notice tone="warn" icon={<TriangleAlert aria-hidden />}>
                  {error}
                </Notice>
              ) : null}
            </div>
          )}
        </ModalBody>
        <ModalFooter>
          <Button onClick={onClose}>Annuler</Button>
        </ModalFooter>
      </>
    )
  }

  if (!plan) return null

  if (phase === "review") {
    return (
      <>
        <ModalBody key="review">
          <div className="grid gap-3">
            <div className="flex items-center gap-3 rounded-2xl bg-surface-2 p-3.5">
              <IconTile color="#ff7a00">
                <FileJson aria-hidden />
              </IconTile>
              <div className="min-w-0">
                <p className="truncate text-[14.5px] font-medium">Sauvegarde du {formatDate(plan.backup.createdAt)}</p>
                <p className="truncate text-[12.5px] text-fg-2">
                  {plan.backup.model}
                  {plan.backup.software ? ` · logiciel ${plan.backup.software}` : ""}
                </p>
              </div>
            </div>
            {plan.remap ? (
              <Notice tone="accent" icon={<ArrowRightLeft aria-hidden />}>
                Ton ancien réseau était <span className="font-mono text-[12.5px]">{plan.remap.from}</span> : les adresses sont adaptées à{" "}
                <span className="font-mono text-[12.5px]">{plan.remap.to}</span>.
              </Notice>
            ) : null}
            {!plan.backup.includesKeys ? <Notice>Ce fichier ne contient pas les clés Wi-Fi : celles de cette Livebox sont gardées.</Notice> : null}
            {plan.ignored ? (
              <Notice tone="warn" icon={<TriangleAlert aria-hidden />}>
                {plan.ignored} entrée{plan.ignored > 1 ? "s" : ""} illisible{plan.ignored > 1 ? "s ont" : " a"} été ignorée{plan.ignored > 1 ? "s" : ""}.
              </Notice>
            ) : null}
            {total === 0 ? (
              <div className="flex flex-col items-center gap-2 py-8 text-center">
                <CircleCheck aria-hidden className="size-8 text-ok" />
                <p className="text-[15px] font-medium">Tout est déjà à jour</p>
                <p className="max-w-sm text-sm text-fg-2">Cette Livebox a déjà tous les réglages de la sauvegarde.</p>
              </div>
            ) : null}
            <ul className="grid gap-2">
              {plan.sections.map((s) => (
                <SectionRow
                  key={s.id}
                  section={s}
                  checked={selected.includes(s.id)}
                  onCheckedChange={(on) => setSelected((cur) => (on ? [...cur, s.id] : cur.filter((x) => x !== s.id)))}
                />
              ))}
            </ul>
            <p className="text-[12.5px] text-fg-3">
              Rien n’est supprimé : ce que la Livebox a en plus est conservé. Une copie de sa configuration actuelle est faite juste avant, pour
              pouvoir revenir en arrière.
            </p>
          </div>
        </ModalBody>
        <ModalFooter>
          <Button onClick={onClose}>{total ? "Annuler" : "Fermer"}</Button>
          {total ? (
            <Button variant="primary" disabled={!toApply.length} onClick={() => void run()}>
              <ArchiveRestore aria-hidden /> Restaurer {toApply.length} réglage{toApply.length > 1 ? "s" : ""}
            </Button>
          ) : null}
        </ModalFooter>
      </>
    )
  }

  const done = Object.values(results).filter((r) => r.status === "ok" || r.status === "fail").length
  const failures = toApply.filter((i) => results[i.id]?.status === "fail")
  const ssid = (() => {
    const wifi = plan.sections.find((s) => s.id === "wifi")
    const named = wifi?.items.find((i) => i.id.startsWith("wifi:main") && i.detail?.includes("→ « "))
    return named?.detail?.match(/→ « ([^»]+) »/)?.[1] ?? null
  })()

  return (
    <>
      <ModalBody key={phase}>
        <div className="grid gap-4">
          {phase === "running" ? (
            <div aria-live="polite">
              <div className="mb-2 flex items-center justify-between text-[13px]">
                <span className="flex items-center gap-2 font-medium">
                  <LoaderCircle aria-hidden className="size-4 animate-spin text-accent" />
                  {wifiPhase ? "Mise à jour du Wi-Fi…" : "Restauration en cours…"}
                </span>
                <span className="text-fg-2 tabular-nums">
                  {done} / {toApply.length}
                </span>
              </div>
              <Progress value={toApply.length ? Math.round((done / toApply.length) * 100) : 0} aria-label="Progression de la restauration">
                <ProgressTrack>
                  <ProgressIndicator className="bg-accent" />
                </ProgressTrack>
              </Progress>
              <p className="mt-2 text-[12.5px] text-fg-3">Garde cette fenêtre ouverte jusqu’à la fin.</p>
            </div>
          ) : outcome?.interrupted ? (
            <Notice tone="warn" icon={<Wifi aria-hidden />}>
              <p className="font-medium">La connexion a été coupée pendant la mise à jour du Wi-Fi.</p>
              <p className="mt-0.5 text-fg-2">
                C’est normal si cet ordinateur est en Wi-Fi : reconnecte-le{ssid ? ` au réseau « ${ssid} »` : ""}, puis recharge la page pour vérifier.
              </p>
            </Notice>
          ) : outcome ? (
            <div className="flex items-start gap-3">
              {outcome.failed ? (
                <CircleAlert aria-hidden className="mt-0.5 size-6 shrink-0 text-warn" />
              ) : (
                <CircleCheck aria-hidden className="mt-0.5 size-6 shrink-0 text-ok" />
              )}
              <div>
                <p className="text-[15px] font-semibold">{outcome.failed ? "Restauration terminée, avec des erreurs" : "Restauration terminée"}</p>
                <p className="text-sm text-fg-2">
                  {outcome.applied} réglage{outcome.applied > 1 ? "s" : ""} appliqué{outcome.applied > 1 ? "s" : ""}
                  {outcome.failed ? ` · ${failures.length || outcome.failed} en échec` : ""}.
                </p>
              </div>
            </div>
          ) : null}
          {error ? (
            <Notice tone="warn" icon={<TriangleAlert aria-hidden />}>
              {error}
            </Notice>
          ) : null}
          {phase === "done" && snapshot?.id ? (
            <Notice>La configuration d’avant est gardée dans les copies de cette page : tu peux y revenir à tout moment.</Notice>
          ) : null}
          {snapshot?.error ? (
            <Notice tone="warn" icon={<TriangleAlert aria-hidden />}>
              La copie de sécurité n’a pas pu être faite : {snapshot.error}
            </Notice>
          ) : null}
          <div className="grid gap-3">
            {chosen
              .filter((s) => changeCount(s) > 0)
              .map((s) => (
                <section key={s.id}>
                  <h3 className="flex items-center gap-2 text-[13px] font-semibold text-fg-2">
                    <SectionIcon id={s.id} small /> {s.title}
                  </h3>
                  <ul className="divide-y divide-line">
                    {s.items.filter(isChange).map((item) => (
                      <ItemRow key={item.id} item={item} status={results[item.id]?.status ?? "pending"} message={results[item.id]?.message} />
                    ))}
                  </ul>
                </section>
              ))}
          </div>
        </div>
      </ModalBody>
      <ModalFooter>
        <Button variant={phase === "done" ? "primary" : "secondary"} disabled={phase === "running"} onClick={onClose}>
          {phase === "running" ? "Restauration…" : "Fermer"}
        </Button>
      </ModalFooter>
    </>
  )
}
