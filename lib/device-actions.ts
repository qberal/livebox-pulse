"use client"

import { toast } from "@ui-sdk/react/toast"
import { mutate } from "swr"

import { ask } from "@/components/ui/confirm"
import type { Device } from "@/lib/types"

import { api, errorMessage } from "./api"

const enc = encodeURIComponent

export async function refreshDevice(mac: string) {
  await Promise.all([mutate("/api/devices"), mutate(`/api/devices/${enc(mac)}`), mutate("/api/network")])
}

export async function setBlocked(device: Pick<Device, "mac" | "name">, block: boolean) {
  if (block) {
    const ok = await ask({
      title: `Couper Internet pour « ${device.name} » ?`,
      description: "L’appareil reste connecté au réseau local (imprimante, partage…) mais ne peut plus aller sur Internet.",
      confirmLabel: "Couper Internet",
    })
    if (!ok) return false
  }
  try {
    await api(`/api/devices/${enc(device.mac)}`, { method: "POST", json: { action: block ? "block" : "unblock" } })
    await refreshDevice(device.mac)
    toast.success(block ? "Internet coupé" : "Internet rétabli", { description: device.name })
    return true
  } catch (e) {
    toast.error("Action impossible", { description: errorMessage(e) })
    return false
  }
}

interface LeaseResult {
  unchanged: boolean
  replaced: string | null
}

export async function reserveIp(device: Pick<Device, "mac" | "name">, ip: string) {
  const res = await api<LeaseResult>("/api/network/leases", { method: "POST", json: { mac: device.mac, ip } })
  await refreshDevice(device.mac)
  if (res.unchanged) toast.info("Adresse déjà fixe", { description: `${device.name} garde ${ip}.` })
  else if (res.replaced) toast.success("Adresse fixe modifiée", { description: `${device.name} : ${res.replaced} → ${ip}` })
  else toast.success("Adresse IP fixée", { description: `${device.name} aura toujours ${ip}.` })
  return res
}

export async function quickReserve(device: Pick<Device, "mac" | "name" | "ipv4">) {
  if (!device.ipv4) {
    toast.error("Aucune adresse IPv4", { description: "L’appareil doit être connecté pour fixer son adresse actuelle." })
    return
  }
  try {
    await reserveIp(device, device.ipv4)
  } catch (e) {
    toast.error("Impossible de fixer l’adresse", { description: errorMessage(e) })
  }
}

export async function releaseIp(device: Pick<Device, "mac" | "name" | "reservedIp">) {
  const ok = await ask({
    title: `Libérer l’adresse de « ${device.name} » ?`,
    description: `${device.reservedIp ?? "Son adresse"} ne lui sera plus réservée : il recevra une adresse automatique à sa prochaine connexion.`,
    confirmLabel: "Libérer",
    tone: "primary",
  })
  if (!ok) return
  try {
    await api(`/api/network/leases?mac=${enc(device.mac)}`, { method: "DELETE" })
    await refreshDevice(device.mac)
    toast.success("Adresse libérée", { description: device.name })
  } catch (e) {
    toast.error("Action impossible", { description: errorMessage(e) })
  }
}

export async function wakeDevice(device: Pick<Device, "mac" | "name">) {
  try {
    await api(`/api/devices/${enc(device.mac)}`, { method: "POST", json: { action: "wake" } })
    toast.success("Signal de réveil envoyé", { description: device.name })
  } catch (e) {
    toast.error("Action impossible", { description: errorMessage(e) })
  }
}

export function copyText(text: string, label: string) {
  void navigator.clipboard?.writeText(text).then(
    () => toast.success(`${label} copiée`, { description: text }),
    () => toast.error("Copie impossible"),
  )
}
