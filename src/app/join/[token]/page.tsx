import { getT } from '@/server/words'
import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { JoinForm, JoinSignedIn } from '@/components/join/join-form'
import { Logo } from '@/components/shell/logo'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { readInvitation } from '@/server/member-rows'
import { currentPerson } from '@/server/person'

export const metadata: Metadata = {
  title: 'Invitation',
  // The address is a secret: it lets someone in.
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
}

export default async function JoinPage({ params }: PageProps<'/join/[token]'>) {
  const t = await getT()
  const { token } = await params
  const [invitation, person] = await Promise.all([readInvitation(token), currentPerson()])
  // Opened again by who used it.
  if (invitation?.acceptedBy && invitation.acceptedBy === person?.id) redirect(`/series/${invitation.slug}`)
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-8 px-4 py-10">
      <div className="flex justify-center">
        <Logo />
      </div>
      <Card className="text-base shadow-raised [--card-spacing:--spacing(6)]">
        <CardContent className="flex flex-col gap-6">
          {!invitation || invitation.acceptedBy ? (
            <>
              <div>
                <h1 className="mb-2.5 text-[1.75rem]">{t("This invitation doesn't work")}</h1>
                <p className="text-muted-foreground">
                  {t(
                    'It may have been used, replaced or taken back, or be older than 7 days. Ask the person who sent it for a new link.',
                  )}
                </p>
              </div>
              <Link href={person ? '/' : '/login'} className={cn(buttonVariants({ variant: 'outline' }))}>
                {person ? t('Go to the library') : t('Sign in')}
              </Link>
            </>
          ) : (
            <>
              <div>
                <p className="mb-1.5 text-muted-foreground">{t("You're invited to watch")}</p>
                <h1 className="text-[1.75rem] wrap-anywhere">{invitation.series}</h1>
              </div>
              {!person ? (
                <JoinForm token={token} email={invitation.email} hasAccount={invitation.hasAccount} />
              ) : person.email.toLowerCase() === invitation.email.toLowerCase() ? (
                <JoinSignedIn token={token} />
              ) : (
                <>
                  <p className="wrap-anywhere">
                    {t(
                      'This invitation is for {invited}, and you are signed in as {email}. Sign out in the library, then open this link again.',
                      { invited: invitation.email, email: person.email },
                    )}
                  </p>
                  <Link href="/" className={cn(buttonVariants({ variant: 'outline' }))}>
                    {t('Go to the library')}
                  </Link>
                </>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </main>
  )
}
