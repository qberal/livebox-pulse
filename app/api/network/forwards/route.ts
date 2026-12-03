import { withProvider } from "@/lib/livebox/context"
import type { ForwardInput } from "@/lib/livebox/provider"
import { bad, body, checkPorts, IPV4_RE } from "@/lib/livebox/validate"
import type { PortForward } from "@/lib/types"

export async function POST(request: Request) {
  return withProvider(async (p) => {
    const { input, existingId } = await body<{ input: ForwardInput; existingId?: string }>(request)
    if (!input?.description?.trim()) bad("Donne un nom à la règle.")
    if (!["6", "17", "6,17"].includes(input.protocol)) bad("Protocole invalide.")
    checkPorts(input.externalPort, "Port externe")
    checkPorts(input.internalPort, "Port interne")
    if (!IPV4_RE.test(input.destinationIp)) bad("Adresse IP de destination invalide.")
    const existing = existingId ? (await p.network()).forwards.find((f) => f.fullId === existingId) : undefined
    if (existingId && !existing) bad("Règle introuvable.")
    await p.saveForward(
      {
        description: input.description.trim(),
        protocol: input.protocol,
        externalPort: input.externalPort,
        internalPort: input.internalPort,
        destinationIp: input.destinationIp,
        enabled: input.enabled !== false,
      },
      existing,
    )
  })
}

export async function DELETE(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? ""
  return withProvider(async (p) => {
    const rule: PortForward | undefined = (await p.network()).forwards.find((f) => f.fullId === id)
    if (!rule) bad("Règle introuvable.")
    await p.deleteForward(rule)
  })
}
