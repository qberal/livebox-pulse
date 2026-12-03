import { withProvider } from "@/lib/livebox/context"
import { takeSnapshot } from "@/lib/livebox/snapshots"

export async function POST() {
  return withProvider((p) => takeSnapshot(p, "manual"))
}
