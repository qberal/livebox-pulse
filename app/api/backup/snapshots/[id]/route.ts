import { backupFileName } from "@/lib/backup"
import { withProvider } from "@/lib/livebox/context"
import { deleteSnapshot, readSnapshot } from "@/lib/livebox/snapshots"
import { LiveboxError } from "@/lib/livebox/session"

const notFound = () => new LiveboxError("Copie introuvable.", "api", 404)

export async function GET(request: Request, ctx: RouteContext<"/api/backup/snapshots/[id]">) {
  const { id } = await ctx.params
  const download = new URL(request.url).searchParams.get("download") === "1"
  return withProvider(async (p) => {
    const backup = readSnapshot(p, id)
    if (!backup) throw notFound()
    return new Response(JSON.stringify(backup, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        ...(download ? { "Content-Disposition": `attachment; filename="${backupFileName(backup.createdAt)}"` } : {}),
      },
    })
  })
}

export async function DELETE(_request: Request, ctx: RouteContext<"/api/backup/snapshots/[id]">) {
  const { id } = await ctx.params
  return withProvider(async (p) => {
    if (!deleteSnapshot(p, id)) throw notFound()
  })
}
