import { withProvider } from "@/lib/livebox/context"
import { bad, body, conflict, IPV4_RE, ipToInt, macParam, subnetInfo } from "@/lib/livebox/validate"

export async function POST(request: Request) {
  return withProvider(async (p) => {
    const input = await body<{ mac?: string; ip?: string }>(request)
    const ip = input.ip?.trim() ?? ""
    if (!IPV4_RE.test(ip)) bad("Adresse IP invalide.")
    const mac = macParam(input.mac ?? "")

    const [net, devices] = await Promise.all([p.network(), p.devices()])
    const nameOf = (m: string) => devices.find((d) => d.mac === m)?.name ?? m

    const { address, netmask } = net.lan
    if (address && netmask) {
      const subnet = subnetInfo(address, netmask)
      if (!subnet.contains(ip)) bad(`Choisis une adresse de ton réseau local (comme ${address.replace(/\.\d+$/, ".x")}).`)
      const n = ipToInt(ip)
      if (n === subnet.network || n === subnet.broadcast) bad("Cette adresse est réservée au réseau, choisis-en une autre.")
      if (ip === address) bad("C’est l’adresse de la Livebox, choisis-en une autre.")
    }

    const mine = net.leases.find((l) => l.mac === mac)
    if (mine?.ip === ip) return { ok: true, unchanged: true, replaced: null }

    const taken = net.leases.find((l) => l.ip === ip && l.mac !== mac)
    if (taken) conflict(`L’adresse ${ip} est déjà réservée pour « ${nameOf(taken.mac)} ».`)
    const user = devices.find((d) => d.active && d.ipv4 === ip && d.mac !== mac)
    if (user) conflict(`L’adresse ${ip} est utilisée en ce moment par « ${user.name} ». Choisis-en une autre.`)

    if (mine) await p.deleteLease(mac)
    try {
      await p.addLease(mac, ip)
    } catch (error) {
      if (mine) await p.addLease(mac, mine.ip).catch(() => undefined)
      throw error
    }
    return { ok: true, unchanged: false, replaced: mine?.ip ?? null }
  })
}

export async function DELETE(request: Request) {
  const mac = new URL(request.url).searchParams.get("mac") ?? ""
  return withProvider((p) => p.deleteLease(macParam(mac)))
}
