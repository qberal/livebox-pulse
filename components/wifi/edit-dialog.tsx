"use client"

import { Field, FieldDescription, FieldLabel } from "@ui-sdk/react/field"
import { toast } from "@ui-sdk/react/toast"
import { useState } from "react"
import { mutate } from "swr"

import { Button } from "@/components/ui/button"
import { ask } from "@/components/ui/confirm"
import { Modal, ModalBody, ModalFooter } from "@/components/ui/dialog"
import { PasswordField, TextField } from "@/components/ui/field"
import { Switch } from "@/components/ui/switch"
import { api, errorMessage } from "@/lib/api"
import type { WifiNetwork } from "@/lib/types"

function WifiEditForm({ targets, onDone }: { targets: WifiNetwork[]; onDone: () => void }) {
  const first = targets[0]
  const [ssid, setSsid] = useState(first?.ssid ?? "")
  const [password, setPassword] = useState(first?.password ?? "")
  const [broadcast, setBroadcast] = useState(first?.broadcast ?? true)
  const [error, setError] = useState<{ ssid?: string; password?: string; form?: string }>({})

  async function save() {
    if (!first) return
    const next: typeof error = {}
    if (!ssid.trim() || ssid.trim().length > 32) next.ssid = "Entre 1 et 32 caractères."
    if (password.length < 8 || password.length > 63) next.password = "Entre 8 et 63 caractères."
    setError(next)
    if (next.ssid || next.password) return

    const patch: Record<string, unknown> = {}
    if (targets.some((t) => t.ssid !== ssid.trim())) patch.ssid = ssid.trim()
    if (targets.some((t) => t.password !== password)) patch.password = password
    if (targets.some((t) => t.broadcast !== broadcast)) patch.broadcast = broadcast
    if (!Object.keys(patch).length) return onDone()

    const ok = await ask({
      title: "Appliquer les nouveaux réglages ?",
      description:
        "Les appareils connectés à ce réseau seront déconnectés quelques secondes et devront peut-être se reconnecter avec les nouveaux identifiants.",
      confirmLabel: "Appliquer",
      tone: "primary",
    })
    if (!ok) return
    try {
      const state = await api("/api/wifi", { method: "PATCH", json: { networks: { keys: targets.map((t) => t.key), patch } } })
      await mutate("/api/wifi", state, { revalidate: false })
      toast.success("Wi-Fi mis à jour", { description: `${ssid.trim()} · ${targets.length > 1 ? "toutes les bandes" : first.label}` })
      onDone()
    } catch (e) {
      setError({ form: errorMessage(e) })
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
          <TextField label="Nom du réseau (SSID)" value={ssid} onValueChange={(v) => setSsid(v)} maxLength={32} error={error.ssid} autoComplete="off" spellCheck={false} />
          <PasswordField
            label="Clé de sécurité"
            value={password}
            onValueChange={setPassword}
            autoComplete="new-password"
            error={error.password}
            description="Au moins 8 caractères. Mélange lettres, chiffres et symboles."
          />
          <Field className="flex-row items-center justify-between gap-4 rounded-xl bg-surface-2 px-3.5 py-3">
            <div className="flex flex-col">
              <FieldLabel className="text-sm text-fg">Réseau visible</FieldLabel>
              <FieldDescription>Désactivé, le nom n’apparaît plus dans la liste des réseaux.</FieldDescription>
            </div>
            <Switch checked={broadcast} onCheckedChange={(v) => setBroadcast(v)} />
          </Field>
        </div>
      </ModalBody>
      <ModalFooter>
        {error.form ? <p className="mr-auto text-[13px] text-bad">{error.form}</p> : null}
        <Button onClick={onDone}>Annuler</Button>
        <Button variant="primary" type="submit">
          Enregistrer
        </Button>
      </ModalFooter>
    </form>
  )
}

export function WifiEditDialog({
  targets,
  open,
  onOpenChange,
  title,
}: {
  targets: WifiNetwork[]
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
}) {
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={targets.length > 1 ? `S’applique à ${targets.map((t) => t.label.replace(/^Wi-Fi /, "")).join(", ")}.` : targets[0]?.label}
    >
      <WifiEditForm targets={targets} onDone={() => onOpenChange(false)} />
    </Modal>
  )
}
