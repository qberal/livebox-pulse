import "server-only"

const APP_NAME = "so_sdkut"
const DEFAULT_TIMEOUT = 8000
const MAX_IN_FLIGHT = 4

export class LiveboxError extends Error {
  constructor(
    message: string,
    readonly code: "unreachable" | "auth" | "timeout" | "api" | "bad-response",
    readonly status = code === "auth" ? 401 : code === "api" ? 502 : 504,
  ) {
    super(message)
  }
}

interface SahError {
  error?: number
  description?: string
  info?: string
}

interface SahReply {
  status?: unknown
  data?: Record<string, unknown>
  errors?: SahError[]
  result?: SahReply
  error?: number
  description?: string
}

export interface Credentials {
  url: string
  user: string
  password: string
}

const KNOWN_ERRORS: Array<[RegExp, string]> = [
  [/ip address already reserved/i, "Cette adresse IP est déjà réservée."],
  [/mac address already (reserved|exists)/i, "Cet appareil a déjà une adresse réservée."],
  [/permission denied|access denied/i, "La Livebox a refusé l’accès."],
  [/object or parameter not found|not found/i, "Élément introuvable sur la Livebox."],
  [/invalid (value|argument|parameter)|bad value/i, "La Livebox a refusé une valeur."],
  [/already exists/i, "Cet élément existe déjà sur la Livebox."],
  [/out of range|not in (the )?pool|not in subnet/i, "Valeur hors de la plage acceptée par la Livebox."],
]

const loggedErrors = new Set<string>()

/** Turns a Livebox error list into one readable sentence: drops "Success" entries and the generic wrapper. */
function errorText(errors: SahError[]): string {
  const meaningful = errors.filter((e) => !/^success$/i.test(e.description ?? ""))
  const specific = meaningful.filter((e) => !/function execution failed/i.test(e.description ?? ""))
  const list = specific.length ? specific : meaningful
  const parts = list.map((e) => {
    const raw = [e.description, e.info].filter(Boolean).join(" ")
    return KNOWN_ERRORS.find(([re]) => re.test(raw))?.[1] ?? (e.description || e.info || "")
  })
  return [...new Set(parts.filter(Boolean))].join(" ")
}

function isPermissionError(errors: SahError[]): boolean {
  return errors.some(
    (e) => e.error === 13 || /permission|denied|unauthori/i.test(`${e.description} ${e.info}`),
  )
}

export function normalizeUrl(url: string): string {
  let u = url.trim()
  if (!/^https?:\/\//i.test(u)) u = `http://${u}`
  return u.replace(/\/+$/, "")
}

export class LiveboxSession {
  readonly url: string
  private contextId: string | null = null
  private cookies = new Map<string, string>()
  private loginPromise: Promise<void> | null = null
  private inFlight = 0
  private queue: Array<() => void> = []
  private inflightReads = new Map<string, Promise<SahReply>>()
  private readCache = new Map<string, { at: number; value: SahReply }>()

  constructor(private readonly creds: Credentials) {
    this.url = normalizeUrl(creds.url)
  }

  get isSignedIn() {
    return this.contextId !== null
  }

  private cookieHeader() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ")
  }

  private storeCookies(res: Response) {
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(";")
      const eq = pair.indexOf("=")
      if (eq > 0) this.cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim())
    }
  }

  private async acquire() {
    if (this.inFlight < MAX_IN_FLIGHT) {
      this.inFlight++
      return
    }
    await new Promise<void>((resolve) => this.queue.push(resolve))
    this.inFlight++
  }

  private release() {
    this.inFlight--
    this.queue.shift()?.()
  }

  private async post(body: unknown, headers: Record<string, string>, timeout: number) {
    let res: Response
    try {
      res = await fetch(`${this.url}/ws`, {
        method: "POST",
        headers: { Accept: "*/*", ...headers, ...(this.cookies.size ? { Cookie: this.cookieHeader() } : {}) },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeout),
        cache: "no-store",
      })
    } catch (error) {
      const name = (error as Error)?.name
      if (name === "TimeoutError" || name === "AbortError") {
        throw new LiveboxError("La Livebox ne répond pas (délai dépassé).", "timeout")
      }
      throw new LiveboxError(`Livebox injoignable à ${this.url}.`, "unreachable")
    }
    this.storeCookies(res)
    const text = await res.text()
    if (res.status === 401 || res.status === 403) {
      throw new LiveboxError("Session refusée par la Livebox.", "auth")
    }
    try {
      return JSON.parse(text.replace(/\[,\]/g, "[]")) as SahReply
    } catch {
      throw new LiveboxError(`Réponse illisible de la Livebox (HTTP ${res.status}).`, "bad-response")
    }
  }

  async login(): Promise<void> {
    this.loginPromise ??= (async () => {
      this.contextId = null
      this.cookies.clear()
      const reply = await this.post(
        {
          service: "sah.Device.Information",
          method: "createContext",
          parameters: { applicationName: APP_NAME, username: this.creds.user, password: this.creds.password },
        },
        { Authorization: "X-Sah-Login", "Content-Type": "application/x-sah-ws-4-call+json" },
        DEFAULT_TIMEOUT,
      )
      const contextId = (reply.data?.contextID ?? reply.result?.data?.contextID) as string | undefined
      if (!contextId) {
        const errors = reply.errors ?? reply.result?.errors ?? []
        const text = errorText(errors)
        if (/many|attempt|delay|wait/i.test(text)) {
          throw new LiveboxError(
            "Trop de tentatives : la Livebox bloque temporairement la connexion. Réessaie dans quelques instants.",
            "auth",
            429,
          )
        }
        throw new LiveboxError("Identifiant ou mot de passe incorrect.", "auth")
      }
      this.contextId = contextId
    })().finally(() => {
      this.loginPromise = null
    })
    return this.loginPromise
  }

  private async raw(service: string, method: string, parameters: unknown, timeout: number): Promise<SahReply> {
    if (!this.contextId) await this.login()
    const send = () =>
      this.post(
        { service: `sysbus.${service}`, method, parameters: parameters ?? {} },
        {
          Authorization: `X-Sah ${this.contextId}`,
          "Content-Type": "application/x-sah-ws-4-call+json; charset=UTF-8",
          "X-Context": this.contextId ?? "",
        },
        timeout,
      )

    await this.acquire()
    try {
      let reply: SahReply
      try {
        reply = await send()
      } catch (error) {
        if (error instanceof LiveboxError && error.code === "auth") {
          await this.login()
          reply = await send()
        } else throw error
      }
      if (reply.result && typeof reply.result === "object") reply = reply.result
      const errors = reply.errors ?? []
      if (errors.length && isPermissionError(errors)) {
        await this.login()
        reply = await send()
        if (reply.result && typeof reply.result === "object") reply = reply.result
      }
      return reply
    } finally {
      this.release()
    }
  }

  /** Returns the full reply ({ status, data }) and throws on Livebox errors. */
  async call(
    service: string,
    method: string,
    parameters?: unknown,
    options: { timeout?: number; cacheMs?: number } = {},
  ): Promise<SahReply> {
    const timeout = options.timeout ?? DEFAULT_TIMEOUT
    const key = options.cacheMs ? `${service}:${method}:${JSON.stringify(parameters ?? {})}` : null

    if (key) {
      const hit = this.readCache.get(key)
      if (hit && Date.now() - hit.at < options.cacheMs!) return hit.value
      const pending = this.inflightReads.get(key)
      if (pending) return pending
    }

    const run = (async () => {
      const reply = await this.raw(service, method, parameters, timeout)
      const errors = reply.errors ?? []
      if (errors.length) {
        const text = errorText(errors)
        const signature = `${service}:${method} ${JSON.stringify(errors)}`
        if (!loggedErrors.has(signature)) {
          loggedErrors.add(signature)
          console.warn(`[livebox] ${signature}`)
        }
        throw new LiveboxError(text || `La Livebox a refusé l’opération (${service}:${method}).`, "api")
      }
      if (typeof reply.error === "number") {
        throw new LiveboxError(reply.description || `La Livebox a refusé l’opération (${service}:${method}).`, "api")
      }
      if (key) this.readCache.set(key, { at: Date.now(), value: reply })
      return reply
    })()

    if (!key) return run
    this.inflightReads.set(key, run)
    try {
      return await run
    } finally {
      this.inflightReads.delete(key)
    }
  }

  /** Returns the `status` field of the reply. */
  async status<T = unknown>(
    service: string,
    method: string,
    parameters?: unknown,
    options?: { timeout?: number; cacheMs?: number },
  ): Promise<T> {
    return (await this.call(service, method, parameters, options)).status as T
  }

  /** Returns the `data` field of the reply. */
  async data<T = Record<string, unknown>>(
    service: string,
    method: string,
    parameters?: unknown,
    options?: { timeout?: number; cacheMs?: number },
  ): Promise<T> {
    return ((await this.call(service, method, parameters, options)).data ?? {}) as T
  }

  invalidate(prefix?: string) {
    if (!prefix) return this.readCache.clear()
    for (const key of this.readCache.keys()) if (key.startsWith(prefix)) this.readCache.delete(key)
  }

  async logout() {
    if (!this.contextId) return
    try {
      await this.post(
        { service: "sah.Device.Information", method: "releaseContext", parameters: { applicationName: APP_NAME } },
        {
          Authorization: `X-Sah ${this.contextId}`,
          "Content-Type": "application/x-sah-ws-4-call+json; charset=UTF-8",
          "X-Context": this.contextId,
        },
        3000,
      )
    } catch {
      // The Livebox often answers "access denied" here, like its own web UI does.
    }
    this.contextId = null
    this.cookies.clear()
  }
}

/** Unauthenticated probe: DeviceInfo:get works without a session. */
export async function probeLivebox(url: string) {
  const res = await fetch(`${normalizeUrl(url)}/ws`, {
    method: "POST",
    headers: { Accept: "*/*", "Content-Type": "application/x-sah-ws-4-call+json" },
    body: JSON.stringify({ service: "sysbus.DeviceInfo", method: "get", parameters: {} }),
    signal: AbortSignal.timeout(2500),
    cache: "no-store",
  })
  const json = (await res.json()) as { status?: Record<string, string> }
  const s = json.status ?? {}
  return {
    model: s.ProductClass ?? null,
    software: s.SoftwareVersion ?? null,
    mac: s.BaseMAC ?? null,
  }
}
