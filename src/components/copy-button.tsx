'use client'

import { useT } from '@/components/shell/words'
import { Check, Copy, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'

/** Says on the button itself how it went: a message elsewhere could cover what is below it. */
export function CopyButton({ text, label, iconOnly = false }: { text: string; label: string; iconOnly?: boolean }) {
  const t = useT()
  const [result, setResult] = useState<'Copied' | "Couldn't copy">()
  useEffect(() => {
    if (!result) return
    const timer = setTimeout(() => setResult(undefined), 2500)
    return () => clearTimeout(timer)
  }, [result])

  const Icon = result === 'Copied' ? Check : result ? X : Copy
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size={iconOnly ? 'icon' : 'default'}
        disabled={!text.trim()}
        aria-label={iconOnly ? label : undefined}
        onClick={() =>
          // Missing altogether on a page that isn't served over https.
          Promise.resolve()
            .then(() => navigator.clipboard.writeText(text))
            .then(
              () => setResult('Copied'),
              () => setResult("Couldn't copy"),
            )
        }
      >
        <Icon data-icon={iconOnly ? undefined : 'inline-start'} />
        {!iconOnly && (result ? t(result) : label)}
      </Button>
      <span role="status" className="sr-only">
        {result && t(result)}
      </span>
    </>
  )
}
