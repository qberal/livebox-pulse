import "server-only"

import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"

import { type LiveboxBackup, type SnapshotEntry, type SnapshotReason, summarize } from "@/lib/backup"

import { exportBackup } from "./backup"
import type { Provider } from "./provider"

/**
 * Copies of the whole configuration kept next to the app: one a day while the app is in use,
 * one before every restore, and the ones asked for. Stored in .data/backups/<box>/ (memory in demo mode).
 */

const ROOT = path.join(process.cwd(), ".data", "backups")
const KEEP = 30
const DAY = 24 * 3600 * 1000
const RETRY = 3600 * 1000
export const SNAPSHOT_ID = /^\d{8}-\d{6}-[0-9a-f]{4}$/

type Stored = SnapshotEntry & { hash: string }

const g = globalThis as unknown as {
  __lbhSnapshots?: {
    memory: Map<string, { index: Stored[]; files: Map<string, string> }>
    nextAuto: Map<string, number>
    inflight: Map<string, Promise<unknown>>
    locks: Map<string, Promise<unknown>>
  }
}
const state = (g.__lbhSnapshots ??= { memory: new Map(), nextAuto: new Map(), inflight: new Map(), locks: new Map() })

/** One write at a time per Livebox, so two copies never race on the index. */
function locked<T>(box: string, fn: () => Promise<T>): Promise<T> {
  const previous = state.locks.get(box) ?? Promise.resolve()
  const next = previous.catch(() => undefined).then(fn)
  state.locks.set(box, next)
  return next
}

const isDemo = (p: Provider) => p.boxKey === "demo"
const dirFor = (box: string) => path.join(ROOT, crypto.createHash("sha256").update(box).digest("hex").slice(0, 12))

export function snapshotFolder(p: Provider) {
  return isDemo(p) ? null : path.relative(process.cwd(), dirFor(p.boxKey))
}

function memory(box: string) {
  let m = state.memory.get(box)
  if (!m) {
    m = { index: [], files: new Map() }
    state.memory.set(box, m)
  }
  return m
}

function loadIndex(p: Provider): Stored[] {
  if (isDemo(p)) return memory(p.boxKey).index
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(dirFor(p.boxKey), "index.json"), "utf8")) as unknown
    return Array.isArray(parsed) ? (parsed as Stored[]).filter((e) => e && SNAPSHOT_ID.test(e.id)) : []
  } catch {
    return []
  }
}

function writeAtomic(file: string, content: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, content, { mode: 0o600 })
  fs.renameSync(tmp, file)
}

function saveIndex(p: Provider, entries: Stored[]) {
  if (isDemo(p)) {
    memory(p.boxKey).index = entries
    return
  }
  writeAtomic(path.join(dirFor(p.boxKey), "index.json"), JSON.stringify(entries, null, 2))
}

function writeSnapshot(p: Provider, id: string, content: string) {
  if (isDemo(p)) memory(p.boxKey).files.set(id, content)
  else writeAtomic(path.join(dirFor(p.boxKey), `${id}.json`), content)
}

function removeSnapshotFile(p: Provider, id: string) {
  if (isDemo(p)) memory(p.boxKey).files.delete(id)
  else fs.rmSync(path.join(dirFor(p.boxKey), `${id}.json`), { force: true })
}

const strip = (e: Stored): SnapshotEntry => ({
  id: e.id,
  createdAt: e.createdAt,
  checkedAt: e.checkedAt,
  reason: e.reason,
  summary: e.summary,
})

export function listSnapshots(p: Provider): SnapshotEntry[] {
  return loadIndex(p)
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(strip)
}

export function readSnapshot(p: Provider, id: string): LiveboxBackup | null {
  if (!SNAPSHOT_ID.test(id)) return null
  try {
    const raw = isDemo(p) ? memory(p.boxKey).files.get(id) : fs.readFileSync(path.join(dirFor(p.boxKey), `${id}.json`), "utf8")
    return raw ? (JSON.parse(raw) as LiveboxBackup) : null
  } catch {
    return null
  }
}

export function deleteSnapshot(p: Provider, id: string) {
  const entries = loadIndex(p)
  if (!entries.some((e) => e.id === id)) return false
  saveIndex(
    p,
    entries.filter((e) => e.id !== id),
  )
  removeSnapshotFile(p, id)
  return true
}

function newId(at: Date) {
  const pad = (n: number) => String(n).padStart(2, "0")
  const stamp = `${at.getFullYear()}${pad(at.getMonth() + 1)}${pad(at.getDate())}-${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}`
  return `${stamp}-${crypto.randomBytes(2).toString("hex")}`
}

export function takeSnapshot(p: Provider, reason: SnapshotReason): Promise<SnapshotEntry> {
  return locked(p.boxKey, () => snapshotNow(p, reason))
}

async function snapshotNow(p: Provider, reason: SnapshotReason): Promise<SnapshotEntry> {
  const backup = await exportBackup(p, { includeKeys: true })
  const { createdAt, ...content } = backup
  const hash = crypto.createHash("sha256").update(JSON.stringify(content)).digest("hex")
  const entries = loadIndex(p).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const latest = entries[0]

  // Nothing changed since the last copy: note that it was checked instead of keeping a duplicate.
  if (reason === "auto" && latest?.hash === hash) {
    latest.checkedAt = createdAt
    saveIndex(p, entries)
    return strip(latest)
  }

  const entry: Stored = { id: newId(new Date(createdAt)), createdAt, checkedAt: createdAt, reason, summary: summarize(backup), hash }
  writeSnapshot(p, entry.id, JSON.stringify(backup, null, 2))
  const next = [entry, ...entries]
  for (const old of next.splice(KEEP)) removeSnapshotFile(p, old.id)
  saveIndex(p, next)
  return strip(entry)
}

/** Daily copy, taken in the background while the app is open. Never throws. */
export function autoSnapshot(p: Provider) {
  const box = p.boxKey
  const now = Date.now()
  if (state.inflight.has(box)) return
  let due = state.nextAuto.get(box)
  if (due === undefined) {
    const last = loadIndex(p).reduce((max, e) => Math.max(max, Date.parse(e.checkedAt) || 0), 0)
    due = last + DAY
  }
  if (now < due) {
    state.nextAuto.set(box, due)
    return
  }
  const run = takeSnapshot(p, "auto")
    .then(() => state.nextAuto.set(box, Date.now() + DAY))
    .catch((error) => {
      state.nextAuto.set(box, Date.now() + RETRY)
      console.warn(`[backup] copie automatique impossible : ${(error as Error).message}`)
    })
    .finally(() => state.inflight.delete(box))
  state.inflight.set(box, run)
}
