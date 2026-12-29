import { Skeleton } from '@/components/ui/skeleton'

export default function Loading() {
  return (
    <div role="status" aria-label="Loading">
      <Skeleton className="h-11 w-48" />
      <div className="mt-8 grid gap-3.5 md:grid-cols-3 md:gap-5.5">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-24 rounded-xl md:aspect-16/10 md:h-auto" />
        ))}
      </div>
    </div>
  )
}
