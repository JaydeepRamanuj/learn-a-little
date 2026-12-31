'use client'

import { useT } from '@/components/shell/words'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { FormMessage } from '@/components/form-message'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { NO_CONNECTION } from '@/hooks/use-save'
import { join, joinSignedIn } from '@/server/join'

/** Lets someone in, and goes on to the series. Not `useSave`: the button stays busy until the next page takes over. */
function useJoin(onRefused?: () => void) {
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState<string>()
  const go = async (action: () => ReturnType<typeof join>) => {
    setPending(true)
    setMessage(undefined)
    const result = await action().catch(() => null)
    // A full load, so that nothing kept in memory for the last person is shown to this one.
    if (result?.ok) return window.location.replace(result.data.next)
    setMessage(result?.message ?? NO_CONNECTION)
    setPending(false)
    if (result) onRefused?.()
  }
  return { go, pending, message }
}

export function JoinForm({ token, email, hasAccount }: { token: string; email: string; hasAccount: boolean }) {
  const t = useT()
  const router = useRouter()
  // The account may have been made before something else went wrong. Then the form must ask for its password.
  const { go, pending, message } = useJoin(() => router.refresh())
  const [password, setPassword] = useState('')
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        void go(() => join({ token, password }))
      }}
    >
      <FieldGroup>
        <FormMessage>{message}</FormMessage>
        <Field>
          <FieldLabel htmlFor="email" className="text-base font-semibold">
            {t('Email')}
          </FieldLabel>
          {/* So that a password manager knows whose password it is. */}
          <Input id="email" type="email" autoComplete="username" value={email} readOnly />
        </Field>
        <Field>
          <FieldLabel htmlFor="password" className="text-base font-semibold">
            {hasAccount ? t('Password') : t('Choose a password')}
          </FieldLabel>
          <Input
            id="password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={hasAccount ? 'current-password' : 'new-password'}
            minLength={hasAccount ? undefined : 10}
            aria-describedby="password-about"
            required
          />
          <FieldDescription id="password-about">
            {hasAccount
              ? t('You already have an account here. Use its password.')
              : t('At least 10 characters. You sign in with it next time.')}
          </FieldDescription>
        </Field>
        <Button type="submit" disabled={pending}>
          {pending ? t('One moment…') : hasAccount ? t('Sign in and watch') : t('Start watching')}
        </Button>
      </FieldGroup>
    </form>
  )
}

export function JoinSignedIn({ token }: { token: string }) {
  const t = useT()
  const { go, pending, message } = useJoin()
  return (
    <>
      <FormMessage>{message}</FormMessage>
      <Button disabled={pending} onClick={() => go(() => joinSignedIn(token))}>
        {pending ? t('One moment…') : t('Start watching')}
      </Button>
    </>
  )
}
