'use client'

import { Button } from '@/components/ui/button'

export default function AppError({ retry }: { error: Error; retry: () => void }) {
  return (
    <div className="flex flex-col items-start gap-4">
      <h1>This page didn&apos;t load</h1>
      <p className="text-muted-foreground">Your things are safe. Check your connection and try again.</p>
      <Button onClick={retry}>Try again</Button>
    </div>
  )
}
