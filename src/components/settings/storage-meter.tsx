import { formatDistance } from 'date-fns'
import { TriangleAlert } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Skeleton } from '@/components/ui/skeleton'
import { shareUsed, WARN_AT } from '@/lib/storage/types'
import { formatCredits, formatSize } from '@/lib/uploads/size'
import type { StorageReport } from '@/server/storage-usage'

export function StorageMeter({ report, now }: { report: StorageReport | null; now: Date }) {
  if (!report)
    return (
      <p className="text-muted-foreground">
        Couldn&rsquo;t find out how much is used. Your videos are fine. Open this page again in a few minutes.
      </p>
    )
  const { usage, fetchedAt, old } = report
  const { creditsUsed, creditsLimit, storageCredits, bandwidthCredits } = usage
  const share = shareUsed(usage)
  // Mostly the small fee for each upload.
  const other = Math.max(0, creditsUsed - storageCredits - bandwidthCredits)
  const parts = [
    { credits: storageCredits, color: 'bg-primary', text: `${formatSize(usage.storageBytes)} stored` },
    {
      credits: bandwidthCredits,
      color: 'bg-primary/45',
      text: `${formatSize(usage.bandwidthBytes)} streamed, last 30 days`,
    },
    ...(other >= 0.05
      ? [{ credits: other, color: 'bg-muted-foreground', text: `${formatCredits(other)} credits for other things` }]
      : []),
  ]
  const free = Math.max(0, creditsLimit - creditsUsed)
  return (
    <>
      <p className="text-muted-foreground">
        {formatCredits(creditsUsed)} of {formatCredits(creditsLimit)} credits used on Cloudinary
      </p>
      <div
        role="img"
        aria-label={`${parts.map((part) => part.text).join(', ')}, ${formatCredits(free)} credits free`}
        className="mt-4.5 mb-3 flex h-3.5 gap-0.75"
      >
        {parts.map(
          ({ credits, color, text }) =>
            credits > 0 && (
              <span key={text} className={`min-w-1 rounded-sm ${color}`} style={{ flex: `${credits} 0 0` }} />
            ),
        )}
        {free > 0 && <span className="rounded-sm bg-border" style={{ flex: `${free} 0 0` }} />}
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {parts.map(({ color, text }) => (
          <li key={text} className="flex items-center gap-1.75">
            <span className={`size-2.75 rounded-xs ${color}`} aria-hidden="true" />
            {text}
          </li>
        ))}
      </ul>
      {old && (
        <p className="mt-3 text-sm text-muted-foreground">
          Cloudinary doesn&rsquo;t answer right now. This is from {formatDistance(fetchedAt, now)} ago.
        </p>
      )}
      {share >= WARN_AT && (
        <Alert variant="destructive" className="mt-4 border-destructive/30 bg-destructive-soft">
          <TriangleAlert />
          <AlertTitle>{share >= 1 ? 'All credits are used' : `Storage is ${Math.floor(share * 100)}% used`}</AlertTitle>
          <AlertDescription className="text-destructive">
            {share >= 1 ? 'Videos may stop playing' : 'Once all credits are used, videos may stop playing'}. Delete
            episodes you don&rsquo;t need any more, or watch less for some days: streaming counts for 30 days.
          </AlertDescription>
        </Alert>
      )}
    </>
  )
}

export function StorageMeterWaiting() {
  return (
    <div role="status">
      <span className="sr-only">Looking up how much is used</span>
      <Skeleton className="h-6 w-60 max-w-full" />
      <Skeleton className="mt-4.5 mb-3 h-3.5" />
      <Skeleton className="h-5.5 w-72 max-w-full" />
    </div>
  )
}
