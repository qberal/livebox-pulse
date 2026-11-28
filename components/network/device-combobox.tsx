"use client"

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemIndicator,
  ComboboxLabel,
  ComboboxList,
  ComboboxTrigger,
} from "@ui-sdk/react/combobox"
import { Check, ChevronsUpDown } from "lucide-react"

import { popupItemClass } from "@/components/ui/select"
import type { Device } from "@/lib/types"

export interface PickerOption {
  value: string
  label: string
  hint: string
  active: boolean
}

export function DeviceCombobox({
  label,
  devices,
  by,
  value,
  onChange,
  allowCustomValue,
  placeholder,
}: {
  label: string
  devices: Device[]
  by: "ip" | "mac"
  value: string | null
  onChange: (value: string | null) => void
  allowCustomValue?: boolean
  placeholder?: string
}) {
  const options: PickerOption[] = devices
    .filter((d) => (by === "ip" ? !!d.ipv4 : true))
    .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, "fr"))
    .map((d) => ({
      value: by === "ip" ? d.ipv4! : d.mac,
      label: d.name,
      hint: by === "ip" ? d.ipv4! : d.reservedIp ? `${d.reservedIp} · fixe` : (d.ipv4 ?? d.mac),
      active: d.active,
    }))

  return (
    <Combobox
      items={options.map((o) => ({ value: o.value, label: o.label, keywords: [o.hint, o.value] }))}
      value={value}
      onValueChange={(v) => onChange((v as string | null) ?? null)}
      allowCustomValue={allowCustomValue}
      itemToLabel={(v) => options.find((o) => o.value === v)?.label ?? String(v ?? "")}
      autoHighlight
    >
      <div className="flex flex-col gap-1.5">
        <ComboboxLabel className="text-[13px] font-medium text-fg-2">{label}</ComboboxLabel>
        <div className="flex h-10 items-center rounded-[0.625rem] border border-line bg-surface-2 pr-1 focus-within:border-accent focus-within:ring-4 focus-within:ring-[var(--ui-ring)]">
          <ComboboxInput placeholder={placeholder} className="h-full min-w-0 flex-1 border-0 bg-transparent px-2.5 text-sm outline-none focus-visible:outline-none" />
          <ComboboxTrigger aria-label="Afficher les appareils" className="inline-flex size-8 items-center justify-center rounded-md text-fg-3 before:hidden after:hidden hover:bg-surface-3">
            <ChevronsUpDown aria-hidden className="size-4" />
          </ComboboxTrigger>
        </div>
      </div>
      <ComboboxContent sideOffset={6} className="popup-surface pop-anim max-h-(--available-height) w-(--anchor-width) overflow-y-auto p-1.5">
        <ComboboxEmpty className="px-3 py-6 text-center text-sm text-fg-3 empty:hidden">
          {allowCustomValue ? "Aucun appareil : la valeur saisie sera utilisée." : "Aucun appareil trouvé."}
        </ComboboxEmpty>
        <ComboboxList>
          {(state) =>
            (state.items as Array<{ value: string; label: string }>).map((item) => {
              const o = options.find((x) => x.value === item.value)
              return (
                <ComboboxItem key={item.value} value={item.value} label={item.label} className={popupItemClass}>
                  <span
                    aria-hidden
                    className="size-1.5 shrink-0 rounded-full"
                    style={{ background: o?.active ? "var(--ok)" : "var(--surface-3)" }}
                  />
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                  <span className="font-mono text-xs text-fg-3">{o?.hint}</span>
                  <ComboboxItemIndicator className="text-accent before:hidden">
                    <Check aria-hidden />
                  </ComboboxItemIndicator>
                </ComboboxItem>
              )
            })
          }
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}
