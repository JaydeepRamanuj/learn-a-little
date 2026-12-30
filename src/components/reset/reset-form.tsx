'use client'

import { useState } from 'react'
import { FormMessage } from '@/components/form-message'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { NO_CONNECTION } from '@/hooks/use-save'
import { resetPassword } from '@/server/reset'

export function ResetForm({ token, username }: { token: string; username: string }) {
  const [password, setPassword] = useState('')
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState<string>()
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault()
        setPending(true)
        setMessage(undefined)
        const result = await resetPassword({ token, password }).catch(() => null)
        // A full load, so that nothing kept in memory for the last person is shown to this one.
        if (result?.ok) return window.location.replace(result.data.next)
        setMessage(result?.message ?? NO_CONNECTION)
        setPending(false)
      }}
    >
      <FieldGroup>
        <FormMessage>{message}</FormMessage>
        {/* So that a password manager knows whose password it is. */}
        <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
        <Field>
          <FieldLabel htmlFor="password" className="text-base font-semibold">
            New password
          </FieldLabel>
          <Input
            id="password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password"
            minLength={10}
            aria-describedby="password-about"
            required
          />
          <FieldDescription id="password-about">
            At least 10 characters. Every other device is signed out.
          </FieldDescription>
        </Field>
        <Button type="submit" disabled={pending}>
          {pending ? 'Saving…' : 'Save and sign in'}
        </Button>
      </FieldGroup>
    </form>
  )
}
