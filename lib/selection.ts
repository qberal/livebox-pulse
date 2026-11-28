"use client"

import { useSyncExternalStore } from "react"

let selected: string | null = null
const listeners = new Set<() => void>()

export function selectDevice(mac: string | null) {
  selected = mac
  for (const l of listeners) l()
}

export function useSelectedDevice() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => selected,
    () => null,
  )
}
