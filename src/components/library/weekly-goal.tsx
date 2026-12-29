import { Progress } from '@/components/ui/progress'
import { weekShown } from '@/lib/progress/week'

/** A gentle target. Past it the number goes on; nothing is said about weeks that were missed. */
export function WeeklyGoal({ seconds, goal }: { seconds: number; goal: number }) {
  const { minutes, percent } = weekShown(seconds, goal)
  const text = `${minutes} of ${goal} minutes`
  return (
    <section aria-label="Weekly goal" className="mt-9 flex flex-wrap items-center gap-x-4 gap-y-2.5 md:mt-13">
      <p>
        <strong className="font-semibold tabular-nums">{text}</strong>{' '}
        <span className="text-muted-foreground">this week</span>
      </p>
      <Progress
        value={percent}
        aria-label="Weekly goal"
        aria-valuetext={text}
        className="min-w-40 flex-1 **:data-[slot=progress-track]:h-1.5"
      />
    </section>
  )
}
