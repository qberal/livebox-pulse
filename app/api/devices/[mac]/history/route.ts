import { withProvider } from "@/lib/livebox/context"
import { hoursParam, macParam } from "@/lib/livebox/validate"

export async function GET(request: Request, ctx: RouteContext<"/api/devices/[mac]/history">) {
  const { mac } = await ctx.params
  return withProvider((p) => p.deviceHistory(macParam(mac), hoursParam(request.url, 6)))
}
