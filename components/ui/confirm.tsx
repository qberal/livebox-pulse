"use client"

import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogClose,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  createConfirm,
} from "@ui-sdk/react/alert-dialog"
import { AlertTriangle } from "lucide-react"

import { buttonClass } from "./button"

export interface ConfirmPayload {
  title: string
  description?: string
  confirmLabel?: string
  cancelLabel?: string
  tone?: "danger" | "primary"
}

/** `if (await ask({ title: "Redémarrer ?" })) ...` from any client code. */
export const ask = createConfirm<ConfirmPayload>()

export function ConfirmHost() {
  return (
    <AlertDialog controller={ask.controller}>
      <AlertDialogBackdrop className="fade-anim" />
      <AlertDialogContent<ConfirmPayload> className="popup-surface dialog-anim fixed inset-0 m-auto h-fit w-[min(24rem,calc(100%-1.5rem))] p-5">
        {(state) => {
          const p = state.payload
          const danger = (p?.tone ?? "danger") === "danger"
          return (
            <>
              <div className="flex gap-3.5">
                {danger ? (
                  <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-[color-mix(in_oklab,var(--bad)_13%,transparent)] text-bad">
                    <AlertTriangle aria-hidden className="size-5" />
                  </span>
                ) : null}
                <div className="min-w-0 pt-0.5">
                  <AlertDialogTitle className="text-[16px] font-semibold">{p?.title}</AlertDialogTitle>
                  {p?.description ? (
                    <AlertDialogDescription className="mt-1.5 text-sm text-fg-2">{p.description}</AlertDialogDescription>
                  ) : null}
                </div>
              </div>
              <div className="mt-5 flex justify-end gap-2">
                <AlertDialogClose className={buttonClass("secondary", "md")}>{p?.cancelLabel ?? "Annuler"}</AlertDialogClose>
                <AlertDialogClose value="confirm" className={buttonClass(danger ? "danger" : "primary", "md")}>
                  {p?.confirmLabel ?? "Confirmer"}
                </AlertDialogClose>
              </div>
            </>
          )
        }}
      </AlertDialogContent>
    </AlertDialog>
  )
}
