"use client"

import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible"
import { ArrowRight, Loader2, Sparkles } from "lucide-react"
import { useEffect, useState } from "react"

import { LogoMark } from "@/components/shell/logo"
import { Button } from "@/components/ui/button"
import { StatusDot } from "@/components/ui/card"
import { PasswordField, TextField } from "@/components/ui/field"
import { api, errorMessage } from "@/lib/api"

interface Probe {
  reachable: boolean
  url: string
  model?: string | null
  software?: string | null
}

const MODEL_NAMES: Record<string, string> = { "Livebox Fibre": "Livebox 5", "Livebox Nautilus": "Livebox S" }

function nextPath() {
  const next = new URLSearchParams(window.location.search).get("next")
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/"
}

export function LoginScreen() {
  const [probe, setProbe] = useState<Probe | null>(null)
  const [password, setPassword] = useState("")
  const [url, setUrl] = useState("")
  const [user, setUser] = useState("admin")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    api<{ authenticated: boolean }>("/api/session", { noRedirect: true })
      .then((s) => {
        if (!cancelled && s.authenticated) window.location.replace(nextPath())
      })
      .catch(() => undefined)
    api<Probe>("/api/probe", { noRedirect: true })
      .then((p) => {
        if (cancelled) return
        setProbe(p)
        setUrl((u) => u || p.url)
      })
      .catch(() => setProbe({ reachable: false, url: "" }))
    return () => {
      cancelled = true
    }
  }, [])

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (pending) return
    if (!password) {
      setError("Saisis le mot de passe administrateur de la Livebox.")
      return
    }
    setPending(true)
    setError(null)
    try {
      await api("/api/session", { method: "POST", json: { password, url: url || undefined, user }, noRedirect: true })
      window.location.replace(nextPath())
    } catch (e) {
      setError(errorMessage(e))
      setPending(false)
    }
  }

  async function demo() {
    await api("/api/session", { method: "POST", json: { demo: true }, noRedirect: true })
    window.location.replace("/")
  }

  const model = probe?.model ? (MODEL_NAMES[probe.model] ?? probe.model) : null

  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden px-4 py-10">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(60rem_40rem_at_50%_-10%,color-mix(in_oklab,#ff7a1f_16%,transparent),transparent_70%),radial-gradient(40rem_30rem_at_90%_110%,color-mix(in_oklab,var(--accent)_14%,transparent),transparent_70%)]"
      />
      <div className="relative w-full max-w-[25rem]">
        <div className="mb-7 flex flex-col items-center text-center">
          <LogoMark className="mb-4 size-14 drop-shadow-[0_10px_24px_rgb(255_100_31/0.5)]" />
          <h1 className="text-[26px] font-semibold tracking-[-0.025em]">Livebox Pulse</h1>
          <p className="mt-1 text-sm text-fg-2">Connecte-toi avec le mot de passe administrateur de ta box.</p>
        </div>

        <form onSubmit={submit} className="card flex flex-col gap-4 p-5 sm:p-6">
          <div className="flex items-center gap-2.5 rounded-xl bg-surface-2 px-3.5 py-2.5 text-[13px]" aria-live="polite">
            {probe === null ? (
              <>
                <Loader2 aria-hidden className="size-3.5 animate-spin text-fg-3" />
                <span className="text-fg-2">Recherche de la Livebox…</span>
              </>
            ) : probe.reachable ? (
              <>
                <StatusDot tone="ok" pulse />
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-medium">{model ?? "Livebox"}</span>
                  <span className="text-fg-3"> détectée · {probe.url.replace(/^https?:\/\//, "")}</span>
                </span>
              </>
            ) : (
              <>
                <StatusDot tone="warn" />
                <span className="text-fg-2">Aucune Livebox détectée. Vérifie l’adresse dans les options.</span>
              </>
            )}
          </div>

          <PasswordField
            label="Mot de passe administrateur"
            description="Les 8 premiers caractères de la clé Wi-Fi d’origine, sauf si tu l’as changé."
            value={password}
            onValueChange={setPassword}
            autoComplete="current-password"
            autoFocus
            error={error}
          />

          <Collapsible>
            <CollapsibleTrigger className="text-[13px] font-medium text-fg-2 hover:text-fg">Options avancées</CollapsibleTrigger>
            <CollapsiblePanel className="grid gap-3 pt-3">
              <TextField label="Adresse de la Livebox" value={url} onValueChange={setUrl} placeholder="http://192.168.1.1" inputMode="url" autoComplete="off" spellCheck={false} />
              <TextField label="Identifiant" value={user} onValueChange={setUser} autoComplete="username" />
            </CollapsiblePanel>
          </Collapsible>

          <Button type="submit" variant="primary" size="lg" className="mt-1 w-full" disabled={pending} focusableWhenDisabled>
            {pending ? <Loader2 aria-hidden className="animate-spin" /> : null}
            {pending ? "Connexion…" : "Se connecter"}
            {!pending ? <ArrowRight aria-hidden /> : null}
          </Button>
        </form>

        <div className="mt-5 flex justify-center">
          <Button variant="ghost" size="sm" onClick={demo}>
            <Sparkles aria-hidden />
            Explorer en mode démo
          </Button>
        </div>
        <p className="mt-6 text-center text-xs text-fg-3">
          Le mot de passe reste sur ton réseau : il est chiffré dans un cookie local et n’est envoyé qu’à ta Livebox.
        </p>
      </div>
    </div>
  )
}
