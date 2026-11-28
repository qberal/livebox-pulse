"use client"

import { toast } from "@ui-sdk/react/toast"
import { mutate } from "swr"

import { ask } from "@/components/ui/confirm"

import { api, errorMessage } from "./api"

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function reachable() {
  try {
    const p = await api<{ reachable: boolean }>("/api/probe", { noRedirect: true })
    return p.reachable
  } catch {
    return false
  }
}

async function waitForReboot(demo: boolean) {
  const started = Date.now()
  if (!demo) {
    while (Date.now() - started < 90_000 && (await reachable())) await sleep(3000)
  }
  while (Date.now() - started < 6 * 60_000) {
    if (demo || (await reachable())) {
      await sleep(demo ? 1500 : 8000)
      await mutate(() => true)
      toast.update("reboot", { title: "La Livebox est de retour", description: "Tous les services redémarrent.", type: "success", duration: 6000 })
      return
    }
    await sleep(4000)
  }
  toast.update("reboot", { title: "La Livebox ne répond toujours pas", description: "Vérifie ses voyants et réessaie dans un instant.", type: "warning", duration: Infinity })
}

export async function rebootLivebox(demo = false) {
  const ok = await ask({
    title: "Redémarrer la Livebox ?",
    description: "Internet, le Wi-Fi, la TV et le téléphone seront coupés pendant 2 à 4 minutes.",
    confirmLabel: "Redémarrer",
  })
  if (!ok) return
  try {
    await api("/api/system/reboot", { method: "POST" })
  } catch (error) {
    toast.error("Échec du redémarrage", { description: errorMessage(error) })
    return
  }
  toast.loading("Redémarrage en cours…", { id: "reboot", description: "Cette page se reconnectera toute seule." })
  void waitForReboot(demo)
}
