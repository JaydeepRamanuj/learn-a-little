'use client'

import { Moon, Sun } from 'lucide-react'
import { useTheme } from 'next-themes'
import { Button } from '@/components/ui/button'

export function ThemeSwitch() {
  const { resolvedTheme, setTheme } = useTheme()
  return (
    <Button
      variant="ghost"
      size="icon"
      className="text-muted-foreground"
      aria-label="Switch light or dark theme"
      onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
    >
      {/* The server doesn't know the theme, so CSS picks the icon. */}
      <Moon className="dark:hidden" />
      <Sun className="hidden dark:block" />
      <span aria-hidden="true" className="icon-label">
        Theme
      </span>
    </Button>
  )
}
