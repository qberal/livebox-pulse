import { type NextRequest, NextResponse } from "next/server"

const SAFE = new Set(["GET", "HEAD", "OPTIONS"])

// Mutating API calls must come from the app itself: browsers can't add a custom
// header to a cross-site "simple" request, so a hostile page can't reboot the box.
export function proxy(request: NextRequest) {
  if (SAFE.has(request.method)) return NextResponse.next()
  const origin = request.headers.get("origin")
  const host = request.headers.get("host")
  const sameOrigin = !origin || (host !== null && new URL(origin).host === host)
  if (request.headers.get("x-livebox-hub") !== "1" || !sameOrigin) {
    return NextResponse.json({ error: "Requête refusée.", code: "forbidden" }, { status: 403 })
  }
  return NextResponse.next()
}

export const config = {
  matcher: "/api/:path*",
}
