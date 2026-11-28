"use client"

import { useMemo, useSyncExternalStore } from "react"

import type { InterfaceInfo, LiveSnapshot } from "@/lib/types"

import { api, useInterfaceHistory } from "./api"

const KEEP_MS = 30 * 60 * 1000

export interface LiveState {
  status: "idle" | "loading" | "ready" | "error"
  error: string | null
  interfaces: InterfaceInfo[]
  points: LiveSnapshot["points"]
  stations: LiveSnapshot["stations"]
  intervalMs: number
  updatedAt: number
}

const initial: LiveState = {
  status: "idle",
  error: null,
  interfaces: [],
  points: [],
  stations: {},
  intervalMs: 3000,
  updatedAt: 0,
}

let state = initial
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setTimeout> | null = null
let inFlight = false

function emit(next: Partial<LiveState>) {
  state = { ...state, ...next }
  for (const l of listeners) l()
}

async function poll() {
  timer = null
  if (!listeners.size) return
  if (typeof document !== "undefined" && document.hidden) {
    timer = setTimeout(poll, 1000)
    return
  }
  if (inFlight) return
  inFlight = true
  if (state.status === "idle") emit({ status: "loading" })
  const last = state.points.at(-1)?.t ?? 0
  try {
    const snap = await api<LiveSnapshot>(`/api/traffic/live?since=${last}`)
    const cutoff = snap.t - KEEP_MS
    const merged = [...state.points.filter((p) => p.t >= cutoff), ...snap.points.filter((p) => p.t > last)]
    emit({
      status: "ready",
      error: null,
      interfaces: snap.interfaces,
      points: merged,
      stations: snap.stations,
      intervalMs: snap.intervalMs,
      updatedAt: snap.t,
    })
  } catch (error) {
    emit({ status: state.points.length ? "ready" : "error", error: (error as Error).message })
  } finally {
    inFlight = false
  }
  if (listeners.size) timer = setTimeout(poll, state.error ? 5000 : state.intervalMs)
}

function onVisible() {
  if (!document.hidden && listeners.size && !inFlight) {
    if (timer) clearTimeout(timer)
    void poll()
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  if (listeners.size === 1) {
    document.addEventListener("visibilitychange", onVisible)
    if (!timer && !inFlight) void poll()
  }
  return () => {
    listeners.delete(listener)
    if (!listeners.size) {
      document.removeEventListener("visibilitychange", onVisible)
      if (timer) clearTimeout(timer)
      timer = null
    }
  }
}

export function useLive(): LiveState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => initial,
  )
}

export interface RatePoint {
  t: number
  down: number
  up: number
}

export function useLiveSeries(key: string | null | undefined, windowMs = KEEP_MS) {
  const live = useLive()
  const series = useMemo<RatePoint[]>(() => {
    if (!key) return []
    const from = (live.points.at(-1)?.t ?? 0) - windowMs
    const out: RatePoint[] = []
    for (const p of live.points) {
      if (p.t < from) continue
      const r = p.rates[key]
      if (r) out.push({ t: p.t, down: r[0], up: r[1] })
    }
    return out
  }, [live.points, key, windowMs])
  const current = series.at(-1) ?? null
  return { live, series, current }
}

export function wanKey(interfaces: InterfaceInfo[]) {
  return interfaces.find((i) => i.kind === "wan")?.key ?? null
}

/** Live series, with the Livebox's own 30 s history filling the window until enough live samples exist. */
export function useBackfilledSeries(intf: InterfaceInfo | null | undefined, windowMs: number) {
  const { live, series, current } = useLiveSeries(intf?.key, windowMs)
  const now = live.points.at(-1)?.t ?? 0
  const first = series[0]?.t ?? Number.POSITIVE_INFINITY
  const needs = !!intf?.historyId && live.status === "ready" && first - (now - windowMs) > 45_000
  const hours = Math.max(0.25, windowMs / 3_600_000)
  const { data: history } = useInterfaceHistory(needs ? intf!.key : null, hours)
  const merged = useMemo(() => {
    if (!needs || !history?.length) return series
    const from = now - windowMs
    return [...history.filter((p) => p.t >= from && p.t < first - 1000), ...series]
  }, [needs, history, series, now, windowMs, first])
  return { live, series: merged, current }
}
