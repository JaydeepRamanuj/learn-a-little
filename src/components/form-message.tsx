'use client'

import { usePrefs } from '@/components/shell/prefs'
import { translateKnown } from '@/lib/i18n'
import { CircleAlert } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'

/** Why a form wasn't saved. */
export function FormMessage({ children }: { children: string | undefined }) {
  const { language } = usePrefs()
  if (!children) return null
  return (
    <Alert variant="destructive" className="border-destructive/30 bg-destructive-soft">
      <CircleAlert />
      <AlertDescription className="text-destructive">{translateKnown(language, children)}</AlertDescription>
    </Alert>
  )
}
