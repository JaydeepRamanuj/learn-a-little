'use client'

import { useState } from 'react'
import { FormMessage } from '@/components/form-message'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { useSave } from '@/hooks/use-save'
import { changePassword, changeUsername } from '@/server/account'

export function UsernameChoice({ current }: { current: string }) {
  const [username, setUsername] = useState(current)
  const [saved, setSaved] = useState(current)
  const [done, setDone] = useState(false)
  const { save, pending, message } = useSave()
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        setDone(false)
        save(
          () => changeUsername(username),
          () => {
            setSaved(username.trim())
            setDone(true)
          },
        )
      }}
    >
      <div className="flex flex-wrap items-end gap-3">
        <Field className="min-w-50 flex-1">
          <FieldLabel htmlFor="username">Username</FieldLabel>
          <Input
            id="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            pattern="[a-z0-9_]{3,20}"
            maxLength={20}
            aria-describedby="username-about"
            required
          />
        </Field>
        <Button type="submit" variant="outline" disabled={pending || username.trim() === saved}>
          {pending ? 'Saving…' : 'Save'}
        </Button>
      </div>
      <FieldDescription id="username-about">
        3 to 20 small letters, digits or _. Others share series with you by it.
      </FieldDescription>
      <FormMessage>{message}</FormMessage>
      <p role="status" className="text-muted-foreground empty:hidden">
        {done ? 'Your username is saved.' : ''}
      </p>
    </form>
  )
}

export function PasswordChange() {
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [done, setDone] = useState(false)
  const { save, pending, message } = useSave()
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        setDone(false)
        save(
          () => changePassword({ current, password }),
          () => {
            setCurrent('')
            setPassword('')
            setDone(true)
          },
        )
      }}
    >
      <Field>
        <FieldLabel htmlFor="current-password">Current password</FieldLabel>
        <Input
          id="current-password"
          type="password"
          value={current}
          onChange={(event) => setCurrent(event.target.value)}
          autoComplete="current-password"
          required
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="new-password">New password</FieldLabel>
        <Input
          id="new-password"
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="new-password"
          minLength={10}
          aria-describedby="new-password-about"
          required
        />
        <FieldDescription id="new-password-about">
          At least 10 characters. Your other devices are signed out.
        </FieldDescription>
      </Field>
      <div>
        <Button type="submit" variant="outline" disabled={pending}>
          {pending ? 'Changing it…' : 'Change password'}
        </Button>
      </div>
      <FormMessage>{message}</FormMessage>
      <p role="status" className="text-muted-foreground empty:hidden">
        {done ? 'Your password is changed.' : ''}
      </p>
    </form>
  )
}
