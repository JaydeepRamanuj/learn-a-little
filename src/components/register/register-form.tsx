'use client'

import { useState } from 'react'
import { FormMessage } from '@/components/form-message'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { NO_CONNECTION } from '@/hooks/use-save'
import { register } from '@/server/register'

/** Not `useSave`: the button stays busy until the library takes over. */
export function RegisterForm({ code: given }: { code: string }) {
  const [form, setForm] = useState({ code: given, email: '', username: '', password: '' })
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState<string>()
  const field = (name: keyof typeof form) => ({
    id: name,
    name,
    value: form[name],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [name]: event.target.value }),
  })
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault()
        setPending(true)
        setMessage(undefined)
        const result = await register(form).catch(() => null)
        // A full load, so that nothing kept in memory for the last person is shown to this one.
        if (result?.ok) return window.location.replace(result.data.next)
        setMessage(result?.message ?? NO_CONNECTION)
        setPending(false)
      }}
    >
      <FieldGroup>
        <FormMessage>{message}</FormMessage>
        <Field>
          <FieldLabel htmlFor="code" className="text-base font-semibold">
            Invite code
          </FieldLabel>
          <Input
            {...field('code')}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="XXXX-XXXX-XXXX"
            maxLength={30}
            required
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="email" className="text-base font-semibold">
            Email
          </FieldLabel>
          <Input {...field('email')} type="email" autoComplete="email" maxLength={320} required />
          <FieldDescription>You sign in with it. Nobody else sees it but the admin.</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="username" className="text-base font-semibold">
            Username
          </FieldLabel>
          <Input
            {...field('username')}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            pattern="[a-z0-9_]{3,20}"
            maxLength={20}
            aria-describedby="username-about"
            required
          />
          <FieldDescription id="username-about">
            3 to 20 small letters, digits or _. Others share series with you by it.
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="password" className="text-base font-semibold">
            Choose a password
          </FieldLabel>
          <Input
            {...field('password')}
            type="password"
            autoComplete="new-password"
            minLength={10}
            aria-describedby="password-about"
            required
          />
          <FieldDescription id="password-about">At least 10 characters.</FieldDescription>
        </Field>
        <Button type="submit" disabled={pending}>
          {pending ? 'Making your account…' : 'Make my account'}
        </Button>
      </FieldGroup>
    </form>
  )
}
