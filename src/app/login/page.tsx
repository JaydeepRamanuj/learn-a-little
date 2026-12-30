import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { FormMessage } from '@/components/form-message'
import { LoginForm } from '@/components/login/login-form'
import { Logo } from '@/components/shell/logo'
import { Card, CardContent } from '@/components/ui/card'
import { safeNext } from '@/lib/safe-next'
import { currentPerson } from '@/server/person'

export const metadata: Metadata = { title: 'Sign in' }

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const asked = await searchParams
  const next = safeNext(asked.next)
  if (await currentPerson()) redirect(next)
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-8 px-4 py-10">
      <div className="flex justify-center">
        <Logo />
      </div>
      <Card className="text-base shadow-raised [--card-spacing:--spacing(6)]">
        <CardContent className="flex flex-col gap-6">
          <h1 className="text-[1.75rem]">Sign in</h1>
          {asked.disabled !== undefined && (
            <FormMessage>This account is turned off. Ask the admin if you think it shouldn’t be.</FormMessage>
          )}
          <LoginForm next={next} />
          <p className="text-center text-muted-foreground">
            New here?{' '}
            <Link
              href="/register"
              className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline"
            >
              I have a code
            </Link>
          </p>
        </CardContent>
      </Card>
    </main>
  )
}
