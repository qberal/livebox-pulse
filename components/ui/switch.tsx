"use client"

import { Switch as SdkSwitch, SwitchThumb } from "@ui-sdk/react/switch"
import type { ComponentProps } from "react"

export function Switch(props: Omit<ComponentProps<typeof SdkSwitch>, "children">) {
  return (
    <SdkSwitch {...props}>
      <SwitchThumb />
    </SdkSwitch>
  )
}
