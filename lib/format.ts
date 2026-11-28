const nf1 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 })
const nf0 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 })
const nf2 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 })

/** bytes/s → "12,4 Mb/s" (network rates are shown in bits) */
export function formatRate(bytesPerSecond: number | null | undefined): string {
  const { value, unit } = splitRate(bytesPerSecond)
  return `${value} ${unit}`
}

export function splitRate(bytesPerSecond: number | null | undefined): { value: string; unit: string } {
  const bits = Math.max(0, (bytesPerSecond ?? 0) * 8)
  if (bits >= 1e9) return { value: nf2.format(bits / 1e9), unit: "Gb/s" }
  if (bits >= 1e6) return { value: (bits >= 1e8 ? nf0 : nf1).format(bits / 1e6), unit: "Mb/s" }
  if (bits >= 1e3) return { value: nf0.format(bits / 1e3), unit: "kb/s" }
  return { value: nf0.format(bits), unit: "b/s" }
}

export function formatMbps(mbps: number | null | undefined): string {
  if (!mbps) return "—"
  return mbps >= 1000 ? `${nf2.format(mbps / 1000)} Gb/s` : `${nf0.format(mbps)} Mb/s`
}

/** bytes → "1,3 Go" */
export function formatBytes(bytes: number | null | undefined): string {
  const b = Math.max(0, bytes ?? 0)
  const units = ["o", "Ko", "Mo", "Go", "To"]
  let i = 0
  let v = b
  while (v >= 1000 && i < units.length - 1) {
    v /= 1000
    i++
  }
  return `${(v >= 100 || i === 0 ? nf0 : nf1).format(v)} ${units[i]}`
}

export function formatDuration(seconds: number | null | undefined, compact = false): string {
  const s = Math.max(0, Math.round(seconds ?? 0))
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (compact) {
    if (d) return `${d} j ${h} h`
    if (h) return `${h} h ${m.toString().padStart(2, "0")}`
    if (m) return `${m} min`
    return `${s} s`
  }
  const parts: string[] = []
  if (d) parts.push(`${d} jour${d > 1 ? "s" : ""}`)
  if (h) parts.push(`${h} h`)
  if (!d && m) parts.push(`${m} min`)
  if (!parts.length) parts.push(`${s} s`)
  return parts.join(" ")
}

export function formatCallDuration(seconds: number): string {
  if (!seconds) return "—"
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return m ? `${m} min ${s.toString().padStart(2, "0")}` : `${s} s`
}

const rtf = new Intl.RelativeTimeFormat("fr-FR", { numeric: "auto" })

export function formatRelative(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "—"
  const t = Date.parse(iso)
  if (!Number.isFinite(t) || t < 86400000) return "—"
  const diff = (t - now) / 1000
  const abs = Math.abs(diff)
  if (abs < 60) return "à l’instant"
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute")
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour")
  if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), "day")
  if (abs < 86400 * 365) return rtf.format(Math.round(diff / (86400 * 30)), "month")
  return rtf.format(Math.round(diff / (86400 * 365)), "year")
}

const dateFmt = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" })
const timeFmt = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" })
const timeSecFmt = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })
const dayFmt = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" })
const shortDayFmt = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric" })

export const formatDate = (iso: string | number | null | undefined) => {
  if (iso === null || iso === undefined || iso === "") return "—"
  const t = typeof iso === "number" ? iso : Date.parse(iso)
  return Number.isFinite(t) && t > 86400000 ? dateFmt.format(t) : "—"
}
export const formatTime = (t: number, seconds = false) => (seconds ? timeSecFmt : timeFmt).format(t)
export const formatDay = (t: number) => dayFmt.format(t)
export const formatShortDay = (t: number) => shortDayFmt.format(t)
export const formatNumber = (n: number | null | undefined, digits = 0) =>
  n === null || n === undefined ? "—" : new Intl.NumberFormat("fr-FR", { maximumFractionDigits: digits }).format(n)

export function formatPhone(n: string): string {
  const digits = n.replace(/\s+/g, "")
  if (/^0\d{9}$/.test(digits)) return digits.replace(/(\d{2})(?=\d)/g, "$1 ").trim()
  if (/^\+33\d{9}$/.test(digits)) return `+33 ${digits.slice(3, 4)} ${digits.slice(4).replace(/(\d{2})(?=\d)/g, "$1 ")}`
  return n
}

export function cn(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ")
}
