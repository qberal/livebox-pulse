import { LiveboxError } from "./session"

export const MAC_RE = /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/i
export const IPV4_RE = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/
export const PORTS_RE = /^\d{1,5}(-\d{1,5})?$/

export function bad(message: string): never {
  throw new LiveboxError(message, "api", 400)
}

export function macParam(value: string) {
  const mac = decodeURIComponent(value).toUpperCase()
  if (!MAC_RE.test(mac)) bad("Adresse MAC invalide.")
  return mac
}

export function hoursParam(url: string, fallback = 24) {
  const h = Number(new URL(url).searchParams.get("hours") ?? fallback)
  return Number.isFinite(h) ? Math.min(Math.max(h, 0.25), 24 * 7) : fallback
}

export async function body<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T
  } catch {
    bad("Requête invalide.")
  }
}

export function checkPorts(value: string, label: string) {
  if (!PORTS_RE.test(value)) bad(`${label} : un port (ex. 8080) ou une plage (ex. 5000-5010).`)
  const [a, b] = value.split("-").map(Number)
  if (a < 1 || a > 65535 || (b !== undefined && (b < a || b > 65535))) bad(`${label} hors limites (1-65535).`)
}

export function conflict(message: string): never {
  throw new LiveboxError(message, "api", 409)
}

export const ipToInt = (ip: string) => ip.split(".").reduce((acc, part) => acc * 256 + Number(part), 0)

export function subnetInfo(address: string, netmask: string) {
  const mask = ipToInt(netmask)
  const network = (ipToInt(address) & mask) >>> 0
  const broadcast = (network | (~mask >>> 0)) >>> 0
  return { network, broadcast, contains: (ip: string) => ((ipToInt(ip) & mask) >>> 0) === network }
}
