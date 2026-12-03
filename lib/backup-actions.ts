"use client"

import { toast } from "@ui-sdk/react/toast"

import { ApiError, errorMessage } from "@/lib/api"

async function download(url: string, fallbackName: string) {
  const res = await fetch(url, { headers: { "X-Livebox-Hub": "1" }, cache: "no-store" })
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string; code?: string }
    throw new ApiError(body.error ?? `Erreur ${res.status}`, res.status, body.code)
  }
  const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? fallbackName
  const blob = await res.blob()
  const href = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = href
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(href), 10_000)
  return name
}

/** Saves the whole Livebox configuration as a .json file. */
export async function downloadBackup(includeKeys = true) {
  const id = toast.loading("Lecture de la configuration…")
  try {
    const name = await download(`/api/backup/export?keys=${includeKeys ? 1 : 0}`, "livebox-pulse.json")
    toast.success("Sauvegarde téléchargée", {
      id,
      description: includeKeys ? `${name} · contient tes clés Wi-Fi, garde-le en lieu sûr.` : name,
    })
  } catch (error) {
    toast.error("Export impossible", { id, description: errorMessage(error) })
  }
}

export async function downloadSnapshot(snapshotId: string) {
  try {
    await download(`/api/backup/snapshots/${encodeURIComponent(snapshotId)}?download=1`, "livebox-pulse.json")
  } catch (error) {
    toast.error("Téléchargement impossible", { description: errorMessage(error) })
  }
}
