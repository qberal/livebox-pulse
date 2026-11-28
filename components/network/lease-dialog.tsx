"use client"

import { Info } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Modal, ModalBody, ModalFooter } from "@/components/ui/dialog"
import { TextField } from "@/components/ui/field"
import { errorMessage } from "@/lib/api"
import { reserveIp } from "@/lib/device-actions"
import type { Device, NetworkState } from "@/lib/types"

import { DeviceCombobox } from "./device-combobox"

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/

function precheck(ip: string, mac: string, devices: Device[], network?: NetworkState): string | null {
  if (!IPV4.test(ip)) return "Adresse IPv4 invalide (ex. 192.168.1.50)."
  if (network?.lan.address && ip === network.lan.address) return "C’est l’adresse de la Livebox, choisis-en une autre."
  const prefix = network?.lan.address?.replace(/\.\d+$/, ".")
  if (prefix && network?.lan.netmask === "255.255.255.0" && !ip.startsWith(prefix)) {
    return `Choisis une adresse de ton réseau local (${prefix}x).`
  }
  const taken = network?.leases.find((l) => l.ip === ip && l.mac !== mac)
  if (taken) return `Déjà réservée pour « ${devices.find((d) => d.mac === taken.mac)?.name ?? taken.name ?? taken.mac} ».`
  const user = devices.find((d) => d.active && d.ipv4 === ip && d.mac !== mac)
  if (user) return `Utilisée en ce moment par « ${user.name} ».`
  return null
}

function LeaseForm({
  devices,
  network,
  initialMac,
  onDone,
}: {
  devices: Device[]
  network?: NetworkState
  initialMac?: string
  onDone: () => void
}) {
  const initial = devices.find((d) => d.mac === initialMac)
  const [mac, setMac] = useState<string | null>(initial?.mac ?? null)
  const [ip, setIp] = useState(initial?.reservedIp ?? initial?.ipv4 ?? "")
  const [errors, setErrors] = useState<Record<string, string>>({})
  const device = devices.find((d) => d.mac === mac)

  async function save() {
    const e: Record<string, string> = {}
    if (!mac || !device) e.mac = "Choisis un appareil."
    const ipError = mac ? precheck(ip, mac, devices, network) : null
    if (ipError) e.ip = ipError
    setErrors(e)
    if (Object.keys(e).length || !device) return
    try {
      await reserveIp(device, ip)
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
          {initialMac ? null : (
            <div>
              <DeviceCombobox
                label="Appareil"
                devices={devices}
                by="mac"
                value={mac}
                onChange={(m) => {
                  setMac(m)
                  const d = devices.find((x) => x.mac === m)
                  setIp(d?.reservedIp ?? d?.ipv4 ?? "")
                  setErrors({})
                }}
                placeholder="Rechercher un appareil"
              />
              {errors.mac ? <p className="mt-1.5 text-xs text-bad">{errors.mac}</p> : null}
            </div>
          )}
          <TextField
            label="Adresse IP"
            inputMode="decimal"
            placeholder={network?.lan.address ? network.lan.address.replace(/\.\d+$/, ".50") : "192.168.1.50"}
            value={ip}
            onValueChange={(v) => {
              setIp(v.trim())
              if (errors.ip) setErrors((x) => ({ ...x, ip: "" }))
            }}
            error={errors.ip || null}
            className="font-mono"
            description={device?.ipv4 && !device.reservedIp ? `Adresse actuelle : ${device.ipv4}` : undefined}
          />
          {device?.reservedIp && device.reservedIp !== ip ? (
            <p className="flex gap-2 rounded-xl bg-surface-2 px-3 py-2.5 text-[13px] text-fg-2">
              <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-accent" />
              {device.name} a déjà l’adresse fixe {device.reservedIp}. Elle sera remplacée par celle-ci.
            </p>
          ) : null}
          {errors.form ? <p className="text-[13px] text-bad">{errors.form}</p> : null}
        </div>
      </ModalBody>
      <ModalFooter>
        <Button onClick={onDone}>Annuler</Button>
        <Button variant="primary" type="submit">
          {device?.reservedIp ? "Enregistrer" : "Fixer l’adresse"}
        </Button>
      </ModalFooter>
    </form>
  )
}

export function LeaseDialog({
  open,
  onOpenChange,
  devices,
  network,
  initialMac,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  devices: Device[]
  network?: NetworkState
  initialMac?: string
}) {
  const device = devices.find((d) => d.mac === initialMac)
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={device ? `Adresse fixe de « ${device.name} »` : "Réserver une adresse IP"}
      description="L’appareil recevra toujours cette adresse sur ton réseau."
    >
      <LeaseForm devices={devices} network={network} initialMac={initialMac} onDone={() => onOpenChange(false)} />
    </Modal>
  )
}
