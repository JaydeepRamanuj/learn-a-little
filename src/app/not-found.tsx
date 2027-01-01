'use client'

import { useT } from '@/components/shell/words'
import Link from 'next/link'
import { buttonVariants } from '@/components/ui/button'

export default function NotFound() {
  const t = useT()
  return (
    <main className="mx-auto flex max-w-310 flex-col items-start gap-4 px-4 py-16 md:px-6">
      <h1>{t("This page doesn't exist")}</h1>
      <p className="text-muted-foreground">{t('It may have been deleted, or the address may be mistyped.')}</p>
      <Link href="/" className={buttonVariants()}>
        {t('Go to the library')}
      </Link>
    </main>
  )
}
