"use client"

import useSWR, { type SWRConfiguration } from "swr"

import type { BackupOverview } from "@/lib/backup"
import type {
  Device,
  DeviceDetail,
  HistoryPoint,
  NetworkState,
  Overview,
  PhoneState,
  SessionInfo,
  TopoNode,
  WifiState,
} from "@/lib/types"

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message)
  }
}

let redirecting = false

function toLogin() {
  if (redirecting || typeof window === "undefined") return
  if (window.location.pathname.startsWith("/login")) return
  redirecting = true
  window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`)
}

export async function api<T = unknown>(
  path: string,
  init?: RequestInit & { json?: unknown; noRedirect?: boolean },
): Promise<T> {
  const { json, noRedirect, ...rest } = init ?? {}
  let res: Response
  try {
    res = await fetch(path, {
      ...rest,
      body: json !== undefined ? JSON.stringify(json) : rest.body,
      headers: {
        "X-Livebox-Hub": "1",
        ...(json !== undefined ? { "Content-Type": "application/json" } : {}),
        ...rest.headers,
      },
      cache: "no-store",
    })
  } catch {
    throw new ApiError("Impossible de joindre le serveur de l’application.", 0, "network")
  }
  const text = await res.text()
  let data: unknown = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = null
  }
  if (!res.ok) {
    const body = (data ?? {}) as { error?: string; code?: string }
    if (!noRedirect && res.status === 401) toLogin()
    throw new ApiError(body.error ?? `Erreur ${res.status}`, res.status, body.code)
  }
  return data as T
}

const fetcher = (path: string) => api(path)

export function useApi<T>(path: string | null, config?: SWRConfiguration<T>) {
  return useSWR<T>(path, fetcher as (p: string) => Promise<T>, {
    keepPreviousData: true,
    revalidateOnFocus: true,
    errorRetryInterval: 4000,
    shouldRetryOnError: (err) => !(err instanceof ApiError && err.status === 401),
    ...config,
  })
}

export const useSession = () => useApi<SessionInfo>("/api/session", { revalidateOnFocus: false })
export const useOverview = () => useApi<Overview>("/api/overview", { refreshInterval: 10000 })
export const useDevices = () => useApi<Device[]>("/api/devices", { refreshInterval: 10000 })
export const useDevice = (mac: string | null) =>
  useApi<DeviceDetail>(mac ? `/api/devices/${encodeURIComponent(mac)}` : null, { refreshInterval: 15000 })
export const useDeviceHistory = (mac: string | null, hours: number) =>
  useApi<HistoryPoint[]>(mac ? `/api/devices/${encodeURIComponent(mac)}/history?hours=${hours}` : null, {
    refreshInterval: 60000,
  })
export const useInterfaceHistory = (key: string | null, hours: number) =>
  useApi<HistoryPoint[]>(key ? `/api/traffic/history?key=${encodeURIComponent(key)}&hours=${hours}` : null, {
    refreshInterval: 30000,
  })
export const useWifi = () => useApi<WifiState>("/api/wifi", { refreshInterval: 15000 })
export const useNetwork = () => useApi<NetworkState>("/api/network", { refreshInterval: 30000 })
export const useTopology = () => useApi<TopoNode>("/api/topology", { refreshInterval: 30000 })
export const useBackup = () =>
  useApi<BackupOverview>("/api/backup", {
    revalidateOnFocus: false,
    // The first daily copy is taken in the background: look again until it shows up.
    refreshInterval: (data) => (data && data.snapshots.length === 0 ? 4000 : 0),
  })
export const usePhone = () => useApi<PhoneState>("/api/phone", { refreshInterval: 60000 })

export function errorMessage(error: unknown) {
  if (error instanceof Error) return error.message
  return "Une erreur inattendue s’est produite."
}
