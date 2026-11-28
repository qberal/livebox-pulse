import { currentProvider, currentSessionKind, errorResponse, signIn, signInDemo, signOut } from "@/lib/livebox/context"
import { body } from "@/lib/livebox/validate"
import type { SessionInfo } from "@/lib/types"

export async function GET() {
  const kind = await currentSessionKind()
  const info: SessionInfo = {
    authenticated: kind.kind !== "none",
    demo: kind.kind === "demo",
    url: kind.url,
    model: null,
    envManaged: kind.kind === "env",
  }
  if (info.authenticated && !info.demo) {
    const provider = await currentProvider()
    try {
      const overview = await provider?.overview()
      info.model = overview?.box.model ?? null
    } catch {
      // Overview failures are reported by the pages; the session itself stays valid.
    }
  }
  return Response.json(info, { headers: { "Cache-Control": "no-store" } })
}

export async function POST(request: Request) {
  try {
    const input = await body<{ demo?: boolean; url?: string; user?: string; password?: string }>(request)
    if (input.demo) {
      await signInDemo()
      return Response.json({ ok: true })
    }
    if (!input.password) return Response.json({ error: "Mot de passe requis.", code: "auth" }, { status: 400 })
    await signIn({ url: input.url, user: input.user, password: input.password })
    return Response.json({ ok: true })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function DELETE() {
  await signOut()
  return Response.json({ ok: true })
}
