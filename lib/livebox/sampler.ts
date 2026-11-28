import "server-only"

import type { InterfaceInfo, LiveSnapshot } from "@/lib/types"

import type { CounterSample, Provider } from "./provider"

const INTERVAL_MS = 3000
const KEEP_MS = 30 * 60 * 1000
const IDLE_STOP_MS = 90 * 1000
const WRAP = 2 ** 32
// 10 Gbit/s: anything faster between two samples is a counter reset, not traffic.
const MAX_RATE = 10e9 / 8

function rate(cur: number, prev: number, seconds: number) {
  let delta = cur - prev
  if (delta < 0) delta = prev < WRAP ? cur + WRAP - prev : 0
  const r = delta / seconds
  return r > MAX_RATE ? 0 : Math.round(r)
}

class LiveSampler {
  private points: LiveSnapshot["points"] = []
  private stations: LiveSnapshot["stations"] = {}
  private prev: { t: number; sample: CounterSample } | null = null
  private interfaces: InterfaceInfo[] | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private lastRequest = 0
  private firstSample: Promise<void> | null = null

  constructor(private readonly provider: Provider) {}

  private schedule(delay: number) {
    this.timer = setTimeout(() => void this.tick(), delay)
  }

  private async tick() {
    if (Date.now() - this.lastRequest > IDLE_STOP_MS) {
      this.timer = null
      this.prev = null
      return
    }
    try {
      await this.sample()
    } catch {
      // Keep the loop alive: the next tick retries, and the route reports errors on its own calls.
    }
    this.schedule(INTERVAL_MS)
  }

  private async sample() {
    this.interfaces ??= await this.provider.interfaces()
    const sample = await this.provider.sampleCounters(this.interfaces)
    const t = Date.now()
    const prev = this.prev
    this.prev = { t, sample }
    if (!prev) return
    const seconds = (t - prev.t) / 1000
    if (seconds <= 0) return

    const rates: Record<string, [number, number]> = {}
    for (const [key, [down, up]] of Object.entries(sample.interfaces)) {
      const p = prev.sample.interfaces[key]
      if (p) rates[key] = [rate(down, p[0], seconds), rate(up, p[1], seconds)]
    }
    this.points.push({ t, rates })
    const cutoff = t - KEEP_MS
    while (this.points.length && this.points[0].t < cutoff) this.points.shift()

    const stations: Record<string, [number, number]> = {}
    for (const [mac, [down, up]] of Object.entries(sample.stations)) {
      const p = prev.sample.stations[mac]
      if (p) stations[mac] = [rate(down, p[0], seconds), rate(up, p[1], seconds)]
    }
    this.stations = stations
  }

  async snapshot(since = 0): Promise<LiveSnapshot> {
    this.lastRequest = Date.now()
    if (!this.timer) {
      this.firstSample ??= (async () => {
        await this.sample().catch(() => undefined)
        await new Promise((r) => setTimeout(r, 1000))
        await this.sample().catch(() => undefined)
      })().finally(() => {
        this.firstSample = null
      })
      await this.firstSample
      if (!this.timer) this.schedule(INTERVAL_MS)
    }
    this.interfaces ??= await this.provider.interfaces()
    return {
      t: Date.now(),
      interfaces: this.interfaces,
      points: since ? this.points.filter((p) => p.t > since) : this.points,
      stations: this.stations,
      intervalMs: INTERVAL_MS,
    }
  }
}

const globalSamplers = globalThis as unknown as { __lbhSamplers?: Map<string, LiveSampler> }

export function samplerFor(provider: Provider) {
  const map = (globalSamplers.__lbhSamplers ??= new Map())
  let sampler = map.get(provider.id)
  if (!sampler) {
    sampler = new LiveSampler(provider)
    map.set(provider.id, sampler)
  }
  return sampler
}
