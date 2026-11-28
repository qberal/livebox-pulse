"use client"

import QRCode from "qrcode"
import { useEffect, useState } from "react"

const esc = (s: string) => s.replace(/([\;,:"])/g, "\\$1")

export function wifiQrPayload(ssid: string, password: string | null, security: string | null, hidden = false) {
  const type = !password ? "nopass" : /WEP/i.test(security ?? "") ? "WEP" : "WPA"
  return `WIFI:T:${type};S:${esc(ssid)};${password ? `P:${esc(password)};` : ""}${hidden ? "H:true;" : ""};`
}

export function WifiQr({ value, size = 168, label }: { value: string; size?: number; label: string }) {
  const [svg, setSvg] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    QRCode.toString(value, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#0f0f13", light: "#ffffff" } })
      .then((s) => {
        if (!cancelled) setSvg(s)
      })
      .catch(() => setSvg(null))
    return () => {
      cancelled = true
    }
  }, [value])
  return (
    <div
      role="img"
      aria-label={label}
      className="rounded-2xl bg-white p-3 shadow-card ring-1 ring-black/5 [&_svg]:block [&_svg]:h-full [&_svg]:w-full"
      style={{ width: size + 24, height: size + 24 }}
      dangerouslySetInnerHTML={svg ? { __html: svg } : undefined}
    />
  )
}
