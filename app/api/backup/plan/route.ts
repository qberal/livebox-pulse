import { buildPlan, readBackup } from "@/lib/livebox/backup"
import { withProvider } from "@/lib/livebox/context"
import { body } from "@/lib/livebox/validate"

export async function POST(request: Request) {
  return withProvider(async (p) => {
    const { backup } = await body<{ backup?: unknown }>(request)
    return (await buildPlan(p, readBackup(backup))).plan
  })
}
