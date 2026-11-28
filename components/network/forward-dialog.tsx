"use client"

import { Field, FieldLabel } from "@ui-sdk/react/field"
import { toast } from "@ui-sdk/react/toast"
import { useState } from "react"
import { mutate } from "swr"

import { Button } from "@/components/ui/button"
import { Modal, ModalBody, ModalFooter } from "@/components/ui/dialog"
import { TextField } from "@/components/ui/field"
import { Segmented } from "@/components/ui/segmented"
import { Switch } from "@/components/ui/switch"
import { api, errorMessage } from "@/lib/api"
import type { Device, PortForward } from "@/lib/types"

import { DeviceCombobox } from "./device-combobox"

type Proto = "6" | "17" | "6,17"
const PORTS = /^\d{1,5}(-\d{1,5})?$/
const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/

const protoOf = (p: string): Proto => (/6/.test(p) && /17/.test(p) ? "6,17" : /17/.test(p) ? "17" : "6")

function ForwardForm({ rule, devices, onDone }: { rule: PortForward | null; devices: Device[]; onDone: () => void }) {
  const [name, setName] = useState(rule?.description || rule?.id || "")
  const [proto, setProto] = useState<Proto>(protoOf(rule?.protocol ?? "6"))
  const [ext, setExt] = useState(rule?.externalPort ?? "")
  const [int, setInt] = useState(rule?.internalPort ?? "")
  const [ip, setIp] = useState<string | null>(rule?.destinationIp ?? null)
  const [enabled, setEnabled] = useState(rule?.enabled ?? true)
  const [errors, setErrors] = useState<Record<string, string>>({})

  async function save() {
    const e: Record<string, string> = {}
    if (!name.trim()) e.name = "Donne un nom à la règle."
    if (!PORTS.test(ext)) e.ext = "Port (ex. 443) ou plage (ex. 5000-5010)."
    const internal = int || ext
    if (!PORTS.test(internal)) e.int = "Port (ex. 443) ou plage (ex. 5000-5010)."
    if (!ip || !IPV4.test(ip)) e.ip = "Choisis un appareil ou saisis une adresse IPv4."
    setErrors(e)
    if (Object.keys(e).length) return
    try {
      await api("/api/network/forwards", {
        method: "POST",
        json: {
          existingId: rule?.fullId,
          input: { description: name.trim(), protocol: proto, externalPort: ext, internalPort: internal, destinationIp: ip, enabled },
        },
      })
      await mutate("/api/network")
      toast.success(rule ? "Règle mise à jour" : "Règle ajoutée", { description: `${name.trim()} · port ${ext}` })
      onDone()
    } catch (err) {
      setErrors({ form: errorMessage(err) })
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
        <div className="grid gap-4">
          <TextField label="Nom" placeholder="Serveur web, Plex, Minecraft…" value={name} onValueChange={(v) => setName(v)} error={errors.name} maxLength={40} />
          <Field className="gap-1.5">
            <FieldLabel>Protocole</FieldLabel>
            <Segmented<Proto>
              label="Protocole"
              value={proto}
              onChange={setProto}
              className="w-full [&>[data-slot=segmented-control-item]]:flex-1!"
              options={[
                { value: "6", label: "TCP" },
                { value: "17", label: "UDP" },
                { value: "6,17", label: "TCP + UDP" },
              ]}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Port externe" inputMode="numeric" placeholder="443" value={ext} onValueChange={(v) => setExt(v.trim())} error={errors.ext} />
            <TextField label="Port interne" inputMode="numeric" placeholder={ext || "443"} value={int} onValueChange={(v) => setInt(v.trim())} error={errors.int} />
          </div>
          <div>
            <DeviceCombobox label="Appareil de destination" devices={devices} by="ip" value={ip} onChange={setIp} allowCustomValue placeholder="Nom ou adresse IP" />
            {errors.ip ? <p className="mt-1.5 text-xs text-bad">{errors.ip}</p> : null}
          </div>
          <Field className="flex-row items-center justify-between rounded-xl bg-surface-2 px-3.5 py-3">
            <FieldLabel className="text-sm text-fg">Règle active</FieldLabel>
            <Switch checked={enabled} onCheckedChange={(v) => setEnabled(v)} />
          </Field>
        </div>
      </ModalBody>
      <ModalFooter>
        {errors.form ? <p className="mr-auto text-[13px] text-bad">{errors.form}</p> : null}
        <Button onClick={onDone}>Annuler</Button>
        <Button variant="primary" type="submit">
          {rule ? "Enregistrer" : "Ajouter"}
        </Button>
      </ModalFooter>
    </form>
  )
}

export function ForwardDialog({
  open,
  onOpenChange,
  rule,
  devices,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  rule: PortForward | null
  devices: Device[]
}) {
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={rule ? "Modifier la redirection" : "Nouvelle redirection de port"}
      description="Rends un service de ton réseau accessible depuis Internet."
    >
      <ForwardForm rule={rule} devices={devices} onDone={() => onOpenChange(false)} />
    </Modal>
  )
}
