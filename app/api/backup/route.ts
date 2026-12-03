import { type BackupOverview, summarize } from "@/lib/backup"
import { exportBackup } from "@/lib/livebox/backup"
import { withProvider } from "@/lib/livebox/context"
import { autoSnapshot, listSnapshots, snapshotFolder } from "@/lib/livebox/snapshots"

export async function GET() {
  return withProvider(async (p): Promise<BackupOverview> => {
    const current = summarize(await exportBackup(p, { includeKeys: true }))
    autoSnapshot(p)
    return { current, snapshots: listSnapshots(p), folder: snapshotFolder(p) }
  })
}
