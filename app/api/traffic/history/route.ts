import { withProvider } from "@/lib/livebox/context"
import { bad, hoursParam } from "@/lib/livebox/validate"

export async function GET(request: Request) {
  const key = new URL(request.url).searchParams.get("key")
  return withProvider(async (p) => {
    if (!key) bad("Interface manquante.")
    return p.interfaceHistory(key, hoursParam(request.url))
  })
}
