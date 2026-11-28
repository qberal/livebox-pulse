"use client"

import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/react/dialog"
import { X } from "lucide-react"
import type { ReactNode } from "react"

import { cn } from "@/lib/format"

import { buttonClass } from "./button"

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  className,
  initialFocus,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  /** Rendered only while open, so form state starts fresh each time. Use ModalBody and ModalFooter. */
  children: ReactNode
  className?: string
  initialFocus?: string
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => onOpenChange(next)}>
      <DialogBackdrop className="fade-anim" />
      <DialogContent
        initialFocus={initialFocus ?? 'input:not([type="hidden"]):not([hidden]):not([aria-hidden="true"]):not([readonly])'}
        className={cn(
          "popup-surface dialog-anim fixed inset-0 m-auto flex h-fit max-h-[calc(100dvh-2rem)] w-[min(30rem,calc(100%-1.5rem))] flex-col overflow-hidden p-0",
          className,
        )}
      >
        <div className="flex items-start justify-between gap-4 px-5 pt-5 pb-1">
          <div className="min-w-0">
            <DialogTitle className="text-[17px] font-semibold tracking-[-0.01em]">{title}</DialogTitle>
            {description ? (
              <DialogDescription className="mt-1 text-sm text-fg-2">{description}</DialogDescription>
            ) : null}
          </div>
          <DialogClose aria-label="Fermer" className={buttonClass("ghost", "icon-sm", "-mt-1 -mr-1.5 rounded-full")}>
            <X aria-hidden />
          </DialogClose>
        </div>
        {children}
      </DialogContent>
    </Dialog>
  )
}

export function ModalBody({ children }: { children: ReactNode }) {
  return <div className="min-h-0 overflow-y-auto px-5 py-4">{children}</div>
}

export function ModalFooter({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-surface-2/50 px-5 py-3.5">{children}</div>
  )
}
