import { withProvider } from "@/lib/livebox/context"
import { samplerFor } from "@/lib/livebox/sampler"

export async function GET(request: Request) {
  const since = Number(new URL(request.url).searchParams.get("since") ?? 0) || 0
  return withProvider((p) => samplerFor(p).snapshot(since))
}
