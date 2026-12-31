'use client'

import { useT } from '@/components/shell/words'
import { CircleAlert } from 'lucide-react'
import { useActionState } from 'react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { signIn } from '@/server/auth'

interface State {
  message?: string
  email?: string
}

async function submit(_: State, form: FormData): Promise<State> {
  const email = String(form.get('email') ?? '')
  try {
    const result = await signIn(form)
    if (!result.ok) return { message: result.message, email }
    // A full load, so that nothing kept in memory for the last person is shown to this one.
    window.location.replace(result.data.next)
    // Keeps the button busy until the next page takes over.
    return await new Promise<State>(() => {})
  } catch {
    return { message: "Couldn't reach Learn-a-little. Check your connection, then try again.", email }
  }
}

const TURNED_OFF = 'This account is turned off. Ask the admin if you think it shouldn’t be.'

/** `disabled`: sent here because the account was turned off. Said once, until a try says something of its own. */
export function LoginForm({ next, disabled = false }: { next: string; disabled?: boolean }) {
  const t = useT()
  const [state, action, pending] = useActionState(submit, disabled ? { message: TURNED_OFF } : {})
  return (
    <form action={action}>
      <input type="hidden" name="next" value={next} />
      <FieldGroup>
        {state.message && !pending && (
          <Alert variant="destructive" className="border-destructive/30 bg-destructive-soft">
            <CircleAlert />
            <AlertDescription className="text-destructive">{state.message}</AlertDescription>
          </Alert>
        )}
        <Field>
          <FieldLabel htmlFor="email" className="text-base font-semibold">
            {t('Email')}
          </FieldLabel>
          <Input
            // React empties a form after its action. The key puts the address back.
            key={state.email}
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            defaultValue={state.email}
            required
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="password" className="text-base font-semibold">
            {t('Password')}
          </FieldLabel>
          <Input id="password" name="password" type="password" autoComplete="current-password" required />
        </Field>
        <Button type="submit" pending={pending}>
          {t('Sign in')}
        </Button>
      </FieldGroup>
    </form>
  )
}
