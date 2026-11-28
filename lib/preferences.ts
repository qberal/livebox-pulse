import { createColorScheme, createLocalStorage } from "@ui-sdk/core"

export const colorScheme = createColorScheme({
  storage: createLocalStorage("lbh-color-scheme"),
  global: true,
})
