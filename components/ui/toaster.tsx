"use client"

import { Toast, ToastAction, ToastClose, ToastDescription, ToastRegion, ToastTitle } from "@ui-sdk/react/toast"
import { CheckCircle2, Info, Loader2, TriangleAlert, X, XCircle } from "lucide-react"

const ICONS = {
  success: <CheckCircle2 aria-hidden className="size-[18px] text-ok" />,
  error: <XCircle aria-hidden className="size-[18px] text-bad" />,
  warning: <TriangleAlert aria-hidden className="size-[18px] text-warn" />,
  info: <Info aria-hidden className="size-[18px] text-accent" />,
  loading: <Loader2 aria-hidden className="size-[18px] animate-spin text-fg-2" />,
  default: <Info aria-hidden className="size-[18px] text-fg-2" />,
}

export function Toaster() {
  return (
    <ToastRegion side="bottom" align="end" maxVisible={3}>
      {(toast) => (
        <Toast className="popup-surface flex items-start gap-3 p-3.5 pr-2.5 text-sm">
          <span className="mt-px shrink-0">{ICONS[(toast.type as keyof typeof ICONS) ?? "default"] ?? ICONS.default}</span>
          <div className="min-w-0 flex-1">
            <ToastTitle className="font-medium" />
            <ToastDescription className="mt-0.5 text-[13px] text-fg-2" />
          </div>
          <ToastAction className="shrink-0 rounded-md px-2 py-1 text-[13px] font-medium text-accent hover:bg-surface-2" />
          <ToastClose aria-label="Fermer" className="-mt-0.5 shrink-0 rounded-md p-1 text-fg-3 before:hidden hover:bg-surface-2 hover:text-fg">
            <X aria-hidden className="size-4" />
          </ToastClose>
        </Toast>
      )}
    </ToastRegion>
  )
}
