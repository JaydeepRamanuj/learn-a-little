import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { RegisterForm } from '@/components/register/register-form'
import { Logo } from '@/components/shell/logo'
import { Card, CardContent } from '@/components/ui/card'
import { currentPerson } from '@/server/person'

export const metadata: Metadata = {
  title: 'Make an account',
  // A code in the address lets someone in.
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
}

export default async function RegisterPage({ searchParams }: PageProps<'/register'>) {
  if (await currentPerson()) redirect('/')
  const { code } = await searchParams
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-8 px-4 py-10">
      <div className="flex justify-center">
        <Logo />
      </div>
      <Card className="text-base shadow-raised [--card-spacing:--spacing(6)]">
        <CardContent className="flex flex-col gap-6">
          <div>
            <h1 className="mb-2.5 text-[1.75rem]">Make an account</h1>
            <p className="text-muted-foreground">With the invite code you were given.</p>
          </div>
          <RegisterForm code={typeof code === 'string' ? code.slice(0, 30) : ''} />
          <p className="text-center text-muted-foreground">
            Have an account?{' '}
            <Link
              href="/login"
              className="inline-flex min-h-(--control) items-center font-semibold text-primary underline-offset-4 hover:underline"
            >
              Sign in
            </Link>
          </p>
        </CardContent>
      </Card>
    </main>
  )
}
