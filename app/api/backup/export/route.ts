import { backupFileName } from "@/lib/backup"
import { exportBackup } from "@/lib/livebox/backup"
import { withProvider } from "@/lib/livebox/context"

export async function GET(request: Request) {
  const keys = new URL(request.url).searchParams.get("keys") !== "0"
  return withProvider(async (p) => {
    const backup = await exportBackup(p, { includeKeys: keys })
    return new Response(JSON.stringify(backup, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${backupFileName(backup.createdAt)}"`,
        "Cache-Control": "no-store",
      },
    })
  })
}
