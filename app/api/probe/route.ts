import { defaultUrl } from "@/lib/livebox/context"
import { probeLivebox } from "@/lib/livebox/session"

export async function GET(request: Request) {
  const url = new URL(request.url).searchParams.get("url") || defaultUrl()
  try {
    const info = await probeLivebox(url)
    return Response.json({ reachable: true, url, ...info }, { headers: { "Cache-Control": "no-store" } })
  } catch {
    return Response.json({ reachable: false, url }, { headers: { "Cache-Control": "no-store" } })
  }
}
