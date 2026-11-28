import "server-only"

import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"

import { cookies } from "next/headers"

import { DemoProvider } from "./demo"
import type { Provider } from "./provider"
import { RealProvider } from "./real"
import { type Credentials, LiveboxError, LiveboxSession, normalizeUrl } from "./session"

const COOKIE = "lbh_session"
const MAX_AGE = 60 * 60 * 24 * 30

type Payload = { demo: true } | { demo?: false; url: string; user: string; password: string }

const g = globalThis as unknown as {
  __lbhKey?: Buffer
  __lbhPool?: Map<string, RealProvider & { session: LiveboxSession }>
  __lbhDemo?: DemoProvider
}

function secretKey(): Buffer {
  if (g.__lbhKey) return g.__lbhKey
  let secret = process.env.APP_SECRET
  if (!secret) {
    const file = path.join(process.cwd(), ".data", "app-secret")
    try {
      secret = fs.readFileSync(file, "utf8").trim()
    } catch {
      secret = crypto.randomBytes(32).toString("hex")
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true })
        fs.writeFileSync(file, secret, { mode: 0o600 })
      } catch {
        // Read-only filesystem: sessions simply won't survive a restart.
      }
    }
  }
  g.__lbhKey = crypto.createHash("sha256").update(secret).digest()
  return g.__lbhKey
}

function seal(payload: Payload): string {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv("aes-256-gcm", secretKey(), iv)
  const body = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url")
}

function unseal(token: string | undefined): Payload | null {
  if (!token) return null
  try {
    const raw = Buffer.from(token, "base64url")
    const decipher = crypto.createDecipheriv("aes-256-gcm", secretKey(), raw.subarray(0, 12))
    decipher.setAuthTag(raw.subarray(12, 28))
    const text = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8")
    return JSON.parse(text) as Payload
  } catch {
    return null
  }
}

export function envCredentials(): Credentials | null {
  const password = process.env.LIVEBOX_PASSWORD
  if (!password) return null
  return {
    url: normalizeUrl(process.env.LIVEBOX_URL ?? "http://192.168.1.1"),
    user: process.env.LIVEBOX_USER ?? "admin",
    password,
  }
}

export const defaultUrl = () => normalizeUrl(process.env.LIVEBOX_URL ?? "http://192.168.1.1")

function poolKey(c: Credentials) {
  return crypto.createHash("sha256").update(`${c.url}\n${c.user}\n${c.password}`).digest("hex").slice(0, 24)
}

function providerFor(c: Credentials) {
  const pool = (g.__lbhPool ??= new Map())
  const key = poolKey(c)
  let provider = pool.get(key)
  if (!provider) {
    const session = new LiveboxSession(c)
    provider = Object.assign(new RealProvider(session, key), { session })
    pool.set(key, provider)
  }
  return provider
}

export function demoProvider() {
  return (g.__lbhDemo ??= new DemoProvider())
}

export async function currentProvider(): Promise<Provider | null> {
  const env = envCredentials()
  if (env) return providerFor(env)
  if (process.env.LIVEBOX_DEMO === "1") return demoProvider()
  const payload = unseal((await cookies()).get(COOKIE)?.value)
  if (!payload) return null
  if (payload.demo) return demoProvider()
  return providerFor(payload)
}

export async function currentSessionKind() {
  if (envCredentials()) return { kind: "env" as const, url: envCredentials()!.url }
  if (process.env.LIVEBOX_DEMO === "1") return { kind: "demo" as const, url: null }
  const payload = unseal((await cookies()).get(COOKIE)?.value)
  if (!payload) return { kind: "none" as const, url: null }
  if (payload.demo) return { kind: "demo" as const, url: null }
  return { kind: "cookie" as const, url: payload.url }
}

async function writeCookie(payload: Payload) {
  ;(await cookies()).set(COOKIE, seal(payload), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
    secure: process.env.COOKIE_SECURE === "1",
  })
}

export async function signIn(input: { url?: string; user?: string; password: string }) {
  const creds: Credentials = {
    url: normalizeUrl(input.url || defaultUrl()),
    user: input.user?.trim() || "admin",
    password: input.password,
  }
  const provider = providerFor(creds)
  try {
    await provider.session.login()
  } catch (error) {
    g.__lbhPool?.delete(provider.id)
    throw error
  }
  await writeCookie({ url: creds.url, user: creds.user, password: creds.password })
  return provider
}

export async function signInDemo() {
  await writeCookie({ demo: true })
}

export async function signOut() {
  const payload = unseal((await cookies()).get(COOKIE)?.value)
  if (payload && !payload.demo) {
    const key = poolKey(payload)
    const provider = g.__lbhPool?.get(key)
    if (provider) {
      await provider.session.logout()
      g.__lbhPool?.delete(key)
    }
  }
  ;(await cookies()).delete(COOKIE)
}

export function errorResponse(error: unknown) {
  if (error instanceof LiveboxError) {
    return Response.json({ error: error.message, code: error.code }, { status: error.status })
  }
  console.error(error)
  return Response.json({ error: "Erreur interne inattendue.", code: "internal" }, { status: 500 })
}

export async function withProvider(fn: (p: Provider) => Promise<unknown>): Promise<Response> {
  const provider = await currentProvider()
  if (!provider) return Response.json({ error: "Non connecté.", code: "unauthenticated" }, { status: 401 })
  try {
    const result = await fn(provider)
    if (result instanceof Response) return result
    return Response.json(result ?? { ok: true }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    return errorResponse(error)
  }
}
