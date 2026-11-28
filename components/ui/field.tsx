"use client"

import { Field, FieldDescription, FieldError, FieldLabel } from "@ui-sdk/react/field"
import { Input, InputClear, InputGroup } from "@ui-sdk/react/input"
import { PasswordInput, PasswordInputControl, PasswordInputToggle } from "@ui-sdk/react/password-input"
import { Eye, EyeOff, Search, X } from "lucide-react"
import type { ComponentProps, ReactNode } from "react"

import { cn } from "@/lib/format"

export function TextField({
  label,
  description,
  error,
  className,
  ...input
}: { label: string; description?: ReactNode; error?: string | null; className?: string } & ComponentProps<typeof Input>) {
  return (
    <Field invalid={error ? true : undefined} className={cn("gap-1.5", className)}>
      <FieldLabel>{label}</FieldLabel>
      <Input {...input} />
      {description ? <FieldDescription>{description}</FieldDescription> : null}
      {error ? <FieldError match>{error}</FieldError> : null}
    </Field>
  )
}

export function PasswordField({
  label,
  description,
  error,
  value,
  onValueChange,
  autoComplete = "current-password",
  placeholder,
  readOnly,
  name,
  required,
  minLength,
  autoFocus,
}: {
  label: string
  description?: ReactNode
  error?: string | null
  value?: string
  onValueChange?: (value: string) => void
  autoComplete?: string
  placeholder?: string
  readOnly?: boolean
  name?: string
  required?: boolean
  minLength?: number
  autoFocus?: boolean
}) {
  return (
    <Field invalid={error ? true : undefined} className="gap-1.5">
      <FieldLabel>{label}</FieldLabel>
      <PasswordInput
        name={name}
        value={value}
        onValueChange={onValueChange ? (v) => onValueChange(v) : undefined}
        autoComplete={autoComplete}
        readOnly={readOnly}
        required={required}
      >
        <PasswordInputControl placeholder={placeholder} minLength={minLength} autoFocus={autoFocus} className="font-mono" />
        <PasswordInputToggle
          aria-label="Afficher le mot de passe"
          render={(props, state) => (
            <button {...props}>{state.visible ? <EyeOff aria-hidden className="size-4" /> : <Eye aria-hidden className="size-4" />}</button>
          )}
        />
      </PasswordInput>
      {description ? <FieldDescription>{description}</FieldDescription> : null}
      {error ? <FieldError match>{error}</FieldError> : null}
    </Field>
  )
}

export function SearchInput({
  value,
  onChange,
  placeholder,
  label,
  className,
}: {
  value: string
  onChange: (v: string) => void
  placeholder: string
  label: string
  className?: string
}) {
  return (
    <InputGroup className={cn("h-9! gap-2 text-fg-3", className)}>
      <Search aria-hidden className="size-4 shrink-0" />
      <Input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onValueChange={(v) => onChange(v)}
        className="text-fg placeholder:text-fg-3 [&::-webkit-search-cancel-button]:hidden"
      />
      <InputClear aria-label="Effacer la recherche">
        <X aria-hidden className="size-3.5" />
      </InputClear>
    </InputGroup>
  )
}
