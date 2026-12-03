import { isSectionId, type RestoreEvent } from "@/lib/backup"
import { buildPlan, readBackup, runPlan } from "@/lib/livebox/backup"
import { withProvider } from "@/lib/livebox/context"
import { takeSnapshot } from "@/lib/livebox/snapshots"
import { bad, body } from "@/lib/livebox/validate"

/** Applies a backup and streams one JSON line per step, so the page can tick items off as they land. */
export async function POST(request: Request) {
  return withProvider(async (p) => {
    const input = await body<{ backup?: unknown; sections?: unknown }>(request)
    const backup = readBackup(input.backup)
    const sections = (Array.isArray(input.sections) ? input.sections : []).filter(isSectionId)
    if (!sections.length) bad("Choisis au moins une partie à restaurer.")
    const built = await buildPlan(p, backup)

    const encoder = new TextEncoder()
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (event: RestoreEvent) => {
          try {
            controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`))
          } catch {
            // The page went away; keep applying so the Livebox doesn't end up half-restored.
          }
        }
        try {
          await runPlan(built, sections, send, async () => (await takeSnapshot(p, "before-restore")).id)
        } catch (error) {
          send({ type: "fatal", message: (error as Error).message })
        } finally {
          try {
            controller.close()
          } catch {
            // Already closed by the client.
          }
        }
      },
    })
    return new Response(stream, {
      headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
    })
  })
}
