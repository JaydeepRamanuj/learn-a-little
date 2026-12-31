'use client'

import { useT } from '@/components/shell/words'
import { useState } from 'react'
import { FormMessage } from '@/components/form-message'
import { Switch } from '@/components/ui/switch'
import { useSave } from '@/hooks/use-save'
import { savePauseWhileTyping } from '@/server/settings'

export function TypingChoice({ current }: { current: boolean }) {
  const t = useT()
  const [on, setOn] = useState(current)
  const { save, message } = useSave()
  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <p id="typing-about" className="text-muted-foreground">
          {t('The video waits when you start a note, and goes on when you save it or leave the box')}
        </p>
        <Switch
          aria-labelledby="typing"
          aria-describedby="typing-about"
          checked={on}
          onCheckedChange={(wanted) => {
            setOn(wanted)
            save(async () => {
              // Shown at once, and taken back when it didn't work.
              let worked = false
              try {
                const result = await savePauseWhileTyping(wanted)
                worked = result.ok
                return result
              } finally {
                if (!worked) setOn(!wanted)
              }
            })
          }}
        />
      </div>
      <FormMessage>{message}</FormMessage>
    </>
  )
}
