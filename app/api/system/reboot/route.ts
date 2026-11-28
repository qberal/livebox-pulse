import { withProvider } from "@/lib/livebox/context"

export async function POST() {
  return withProvider((p) => p.reboot())
}
