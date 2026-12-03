import { withProvider } from "@/lib/livebox/context"
import { autoSnapshot } from "@/lib/livebox/snapshots"

export async function GET() {
  return withProvider(async (p) => {
    const overview = await p.overview()
    autoSnapshot(p)
    return overview
  })
}
