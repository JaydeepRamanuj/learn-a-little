'use client'

import { useT } from '@/components/shell/words'
import { useState } from 'react'
import { FormMessage } from '@/components/form-message'
import { Slider } from '@/components/ui/slider'
import { useSave } from '@/hooks/use-save'
import { GOAL } from '@/lib/progress/week'
import { saveWeeklyGoal } from '@/server/settings'

export function GoalChoice({ current }: { current: number }) {
  const t = useT()
  const [goal, setGoal] = useState(current)
  const [saved, setSaved] = useState(current)
  const { save, message } = useSave()
  return (
    <>
      <div className="flex items-baseline justify-between gap-4">
        <p id="goal-about" className="text-muted-foreground">
          {t('How much you’d like to watch')}
        </p>
        <span aria-hidden="true" className="text-xl font-semibold whitespace-nowrap tabular-nums">
          {goal} {t('min')}
        </span>
      </div>
      <Slider
        {...GOAL}
        largeStep={60}
        value={goal}
        onValueChange={(value) => setGoal(value as number)}
        onValueCommitted={(value) => {
          const wanted = value as number
          if (wanted === saved) return
          save(async () => {
            // Shown at once, and taken back when it didn't work.
            let worked = false
            try {
              const result = await saveWeeklyGoal(wanted)
              worked = result.ok
              return result
            } finally {
              if (worked) setSaved(wanted)
              else setGoal(saved)
            }
          })
        }}
        thumbProps={{
          'aria-labelledby': 'goal',
          'aria-describedby': 'goal-about',
          getAriaValueText: (_, value) => t('{value} minutes', { value }),
        }}
      />
      <FormMessage>{message}</FormMessage>
    </>
  )
}
