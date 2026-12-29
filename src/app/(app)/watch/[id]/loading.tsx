import { Skeleton } from '@/components/ui/skeleton'

export default function Loading() {
  return (
    <div
      role="status"
      aria-label="Loading"
      data-watching=""
      className="mx-auto md:max-w-[max(32rem,calc((100dvh-15.5rem)*16/9))]"
    >
      <Skeleton className="-mx-4 aspect-video rounded-none md:mx-0 md:rounded-2xl" />
      <Skeleton className="mt-6 h-13" />
      <Skeleton className="mt-6 h-9 w-2/3" />
    </div>
  )
}
