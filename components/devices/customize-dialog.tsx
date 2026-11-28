"use client"

import { Field, FieldLabel } from "@ui-sdk/react/field"
import { Radio, RadioGroup } from "@ui-sdk/react/radio"
import { toast } from "@ui-sdk/react/toast"
import { Check, RotateCcw } from "lucide-react"
import { useState } from "react"
import { mutate } from "swr"

import { Button } from "@/components/ui/button"
import { IconTile } from "@/components/ui/card"
import { Modal, ModalBody, ModalFooter } from "@/components/ui/dialog"
import { TextField } from "@/components/ui/field"
import { api, errorMessage } from "@/lib/api"
import { ICON_CHOICES } from "@/lib/device-icons"
import type { Device, DeviceCategory } from "@/lib/types"

import { CATEGORY } from "./meta"

interface SaveResult {
  ok: boolean
  synced: boolean
  warning: string | null
}

async function refresh(mac: string) {
  await Promise.all([mutate("/api/devices"), mutate(`/api/devices/${encodeURIComponent(mac)}`), mutate("/api/network")])
}

function CustomizeForm({ device, onDone }: { device: Device; onDone: () => void }) {
  const [name, setName] = useState(device.name)
  const [icon, setIcon] = useState<DeviceCategory>(device.category === "network" ? "repeater" : device.category)
  const [error, setError] = useState<string | null>(null)
  const meta = CATEGORY[icon] ?? CATEGORY.other
  const Preview = meta.icon
  const customised = device.custom.name || device.custom.icon

  async function save() {
    const clean = name.trim()
    if (!clean) return setError("Le nom ne peut pas être vide.")
    const patch: { name?: string; icon?: DeviceCategory } = {}
    if (clean !== device.name) patch.name = clean
    if (icon !== device.category) patch.icon = icon
    if (!patch.name && !patch.icon) return onDone()
    try {
      const res = await api<SaveResult>(`/api/devices/${encodeURIComponent(device.mac)}`, { method: "PATCH", json: patch })
      await refresh(device.mac)
      if (res.synced) toast.success("Appareil personnalisé", { description: `${clean} · ${meta.label}` })
      else
        toast.warning("Enregistré dans Livebox Pulse", {
          description: "La Livebox n’a pas accepté la modification. Livebox Pulse garde ton choix et réessaiera tout seul.",
        })
      onDone()
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  async function reset() {
    try {
      await api<SaveResult>(`/api/devices/${encodeURIComponent(device.mac)}`, { method: "PATCH", json: { reset: true } })
      await refresh(device.mac)
      toast.success("Nom et icône d’origine rétablis")
      onDone()
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  return (
    <form
      className="flex min-h-0 flex-col"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <ModalBody>
        <div className="mb-5 flex items-center gap-3.5 rounded-2xl bg-surface-2 p-3.5">
          <IconTile color={meta.color} className="size-12 rounded-2xl [&_svg]:size-6">
            <Preview aria-hidden />
          </IconTile>
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold">{name.trim() || "Sans nom"}</p>
            <p className="truncate text-xs text-fg-3">
              {meta.label} · {device.mac}
            </p>
          </div>
        </div>

        <TextField label="Nom" value={name} onValueChange={(v) => setName(v)} maxLength={64} autoFocus error={error} />
        {device.custom.name && device.originalName !== device.name ? (
          <p className="mt-1.5 text-xs text-fg-3">Nom d’origine : {device.originalName}</p>
        ) : null}

        <Field className="mt-5 gap-2">
          <FieldLabel>Icône</FieldLabel>
          <RadioGroup<DeviceCategory>
            value={icon}
            onValueChange={(v) => v && setIcon(v)}
            className="grid grid-cols-4 gap-2 sm:grid-cols-6"
          >
            {ICON_CHOICES.map((c) => {
              const m = CATEGORY[c]
              const Icon = m.icon
              return (
                <Radio
                  key={c}
                  value={c}
                  className="group relative flex h-auto w-auto flex-col items-center justify-center gap-1.5 rounded-xl border border-line bg-surface-2 px-1 py-2.5 text-[11px] leading-tight text-fg-2 outline-offset-2 transition-colors hover:bg-surface-3 data-checked:border-2 data-checked:border-accent data-checked:bg-[color-mix(in_oklab,var(--accent)_14%,transparent)] data-checked:font-medium data-checked:text-fg"
                >
                  <Icon aria-hidden className="size-5" style={{ color: m.color }} />
                  <span className="max-w-full truncate">{m.label}</span>
                  <span
                    aria-hidden
                    className="absolute -top-1.5 -right-1.5 hidden size-4.5 items-center justify-center rounded-full bg-accent text-white group-data-checked:flex"
                  >
                    <Check className="size-3" strokeWidth={3} />
                  </span>
                </Radio>
              )
            })}
          </RadioGroup>
        </Field>
        <p className="mt-3 text-xs text-fg-3">
          Enregistré dans Livebox Pulse et envoyé à la Livebox. Si la box l’oublie (réinitialisation, appareil supprimé),
          Livebox Pulse le remet tout seul.
        </p>
      </ModalBody>
      <ModalFooter>
        {customised ? (
          <Button variant="ghost" className="mr-auto" onClick={reset}>
            <RotateCcw aria-hidden /> Rétablir l’original
          </Button>
        ) : null}
        <Button onClick={onDone}>Annuler</Button>
        <Button variant="primary" type="submit">
          Enregistrer
        </Button>
      </ModalFooter>
    </form>
  )
}

export function CustomizeDialog({ device, open, onOpenChange }: { device: Device; open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Personnaliser l’appareil"
      description="Choisis le nom et l’icône affichés partout."
      className="w-[min(34rem,calc(100%-1.5rem))]"
    >
      <CustomizeForm device={device} onDone={() => onOpenChange(false)} />
    </Modal>
  )
}
