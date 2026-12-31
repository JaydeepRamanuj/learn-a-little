import type { Metadata } from 'next'
import Link from 'next/link'
import { ResetForm } from '@/components/reset/reset-form'
import { Logo } from '@/components/shell/logo'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { readReset } from '@/server/reset'

export const metadata: Metadata = {
  title: 'New password',
  // The address is a secret: it sets a password.
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
}

export default async function ResetPage({ params }: PageProps<'/reset/[token]'>) {
  const { token } = await params
  const reset = await readReset(token)
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-8 px-4 py-10">
      <div className="flex justify-center">
        <Logo />
      </div>
      <Card className="text-base shadow-raised [--card-spacing:--spacing(6)]">
        <CardContent className="flex flex-col gap-6">
          {reset ? (
            <>
              <div>
                <h1 className="mb-2.5 text-[1.75rem]">Choose a new password</h1>
                <p className="wrap-anywhere text-muted-foreground">For {reset.username}.</p>
              </div>
              <ResetForm token={token} username={reset.username} />
            </>
          ) : (
            <>
              <div>
                <h1 className="mb-2.5 text-[1.75rem]">This link doesn&apos;t work</h1>
                <p className="text-muted-foreground">
                  It may have been used or replaced, or be older than 24 hours. Ask the admin for a new one.
                </p>
              </div>
              <Link href="/login" className={cn(buttonVariants({ variant: 'outline' }))}>
                Sign in
              </Link>
            </>
          )}
        </CardContent>
      </Card>
    </main>
  )
}
