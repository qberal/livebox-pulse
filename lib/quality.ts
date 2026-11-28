export type Tone = "ok" | "warn" | "bad"

export function rxQuality(v: number | null, linkType: string | null): { tone: Tone; label: string } | null {
  if (v === null) return null
  const xgs = linkType === "XGS-PON"
  const [badLo, warnLo, warnHi, badHi] = xgs ? [-28, -24, -13, -9] : [-30, -26, -12, -8]
  if (v < badLo || v > badHi) return { tone: "bad", label: "Hors norme" }
  if (v < warnLo || v > warnHi) return { tone: "warn", label: "Limite" }
  return { tone: "ok", label: "Bon" }
}

export function txQuality(v: number | null, linkType: string | null): { tone: Tone; label: string } | null {
  if (v === null) return null
  const xgs = linkType === "XGS-PON"
  const [badLo, warnLo, warnHi, badHi] = xgs ? [4, 4.5, 8.5, 9] : [0.5, 1, 4.5, 5]
  if (v < badLo || v > badHi) return { tone: "bad", label: "Hors norme" }
  if (v < warnLo || v > warnHi) return { tone: "warn", label: "Limite" }
  return { tone: "ok", label: "Bon" }
}

export function tempQuality(v: number | null): { tone: Tone; label: string } | null {
  if (v === null) return null
  if (v < -40 || v > 100) return { tone: "bad", label: "Critique" }
  if (v < -10 || v > 70) return { tone: "warn", label: "Élevée" }
  return { tone: "ok", label: "Normale" }
}
