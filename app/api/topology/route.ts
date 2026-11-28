import { withProvider } from "@/lib/livebox/context"

export async function GET() {
  return withProvider((p) => p.topology())
}
