'use client'

import { useT } from '@/components/shell/words'
import { Button } from '@/components/ui/button'

export default function AppError({ retry }: { error: Error; retry: () => void }) {
  const t = useT()
  return (
    <div className="flex flex-col items-start gap-4">
      <h1>{t("This page didn't load")}</h1>
      <p className="text-muted-foreground">{t('Your things are safe. Check your connection and try again.')}</p>
      <Button onClick={retry}>{t('Try again')}</Button>
    </div>
  )
}
