'use client'

import { useT } from '@/components/shell/words'
import { useTheme } from 'next-themes'
import { useSyncExternalStore } from 'react'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

const THEMES = [
  { value: 'system', label: 'Same as device' as const },
  { value: 'light', label: 'Light' as const },
  { value: 'dark', label: 'Dark' as const },
]
const never = () => () => {}

/** Kept on this device only. The button in the top bar chooses light or dark; here it can also follow the device again. */
export function ThemeChoice() {
  const t = useT()
  const { theme, setTheme } = useTheme()
  // The server doesn't know the theme, so nothing is chosen in its version of the page.
  const inBrowser = useSyncExternalStore(
    never,
    () => true,
    () => false,
  )
  return (
    <ToggleGroup
      aria-labelledby="theme"
      variant="outline"
      className="flex-wrap"
      value={inBrowser && theme ? [theme] : []}
      onValueChange={([value]) => {
        // Pressing the chosen one again keeps it.
        if (value) setTheme(value)
      }}
    >
      {THEMES.map(({ value, label }) => (
        <ToggleGroupItem key={value} value={value}>
          {t(label)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
