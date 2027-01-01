'use client'

import { useT } from '@/components/shell/words'
import { Moon, Sun } from 'lucide-react'
import { useTheme } from 'next-themes'
import { Button } from '@/components/ui/button'

export function ThemeSwitch() {
  const t = useT()
  const { resolvedTheme, setTheme } = useTheme()
  return (
    <Button
      variant="ghost"
      size="icon"
      className="text-muted-foreground"
      aria-label={t('Switch light or dark theme')}
      onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
    >
      {/* The server doesn't know the theme, so CSS picks the icon. */}
      <Moon className="dark:hidden" />
      <Sun className="hidden dark:block" />
      <span aria-hidden="true" className="icon-label" data-label={t('Theme')} />
    </Button>
  )
}
