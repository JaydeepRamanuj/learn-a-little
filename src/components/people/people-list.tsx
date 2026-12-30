'use client'

import { useState } from 'react'
import { CopyButton } from '@/components/copy-button'
import { FormMessage } from '@/components/form-message'
import { DeleteDialog } from '@/components/library/delete-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { useSave } from '@/hooks/use-save'
import { allowAsk, makeResetLink, setDisabled } from '@/server/people'

export interface Someone {
  id: string
  username: string
  email: string
  /** In words. */
  joined: string
  canAsk: boolean
  disabled: boolean
  isAdmin: boolean
}

export function PeopleList({ people, origin }: { people: Someone[]; origin: string }) {
  return (
    <ul aria-label="People" className="divide-y">
      {people.map((person) => (
        <Row key={person.id} person={person} origin={origin} />
      ))}
    </ul>
  )
}

function Row({ person, origin }: { person: Someone; origin: string }) {
  const [canAsk, setCanAsk] = useState(person.canAsk)
  const [link, setLink] = useState<string>()
  const { save, pending, message } = useSave()
  const askLabel = `ask-${person.id}`
  return (
    <li className="flex flex-col gap-2 py-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="font-semibold wrap-anywhere">
          {person.username}
          {person.isAdmin && <span className="font-normal text-muted-foreground"> · you, the admin</span>}
        </p>
        {person.disabled && <Badge variant="destructive">Disabled</Badge>}
      </div>
      <p className="text-sm wrap-anywhere text-muted-foreground">
        {person.email} · {person.joined}
      </p>
      {!person.isAdmin && (
        <>
          <div className="flex min-h-11 items-center justify-between gap-4">
            <span id={askLabel}>Can use Ask, on your Gemini key</span>
            <Switch
              aria-labelledby={askLabel}
              aria-description={person.username}
              checked={canAsk}
              onCheckedChange={(wanted) => {
                setCanAsk(wanted)
                save(async () => {
                  // Shown at once, and taken back when it didn't work.
                  let worked = false
                  try {
                    const result = await allowAsk({ personId: person.id, on: wanted })
                    worked = result.ok
                    return result
                  } finally {
                    if (!worked) setCanAsk(!wanted)
                  }
                })
              }}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={pending}
              aria-label={`Reset password of ${person.username}`}
              onClick={() =>
                save(
                  () => makeResetLink(person.id),
                  ({ token }) => setLink(`${origin}/reset/${token}`),
                )
              }
            >
              Reset password
            </Button>
            {person.disabled ? (
              <Button
                variant="outline"
                disabled={pending}
                aria-label={`Enable ${person.username}`}
                onClick={() => save(() => setDisabled({ personId: person.id, disabled: false }))}
              >
                Enable
              </Button>
            ) : (
              <DeleteDialog
                trigger={
                  <Button variant="outline" aria-label={`Disable ${person.username}`}>
                    Disable
                  </Button>
                }
                title={`Disable ${person.username}?`}
                action="Disable"
                busy="Disabling…"
                onDelete={() => setDisabled({ personId: person.id, disabled: true })}
              >
                They can&rsquo;t sign in or use anything from now on, also where they are signed in already. Nothing of
                theirs is deleted, and you can enable the account again. A video address they saved earlier keeps
                working until the file is deleted.
              </DeleteDialog>
            )}
          </div>
          <FormMessage>{message}</FormMessage>
          <div role="status" className="empty:hidden">
            {link && (
              <div className="flex flex-col gap-2">
                <p className="text-sm text-muted-foreground">
                  Send this link to {person.username}. It works once, for 24 hours, and won&rsquo;t be shown again. A
                  new one stops it.
                </p>
                <div className="flex items-center gap-2">
                  <code className="min-w-0 flex-1 rounded-lg bg-muted p-3 text-sm wrap-anywhere">{link}</code>
                  <CopyButton text={link} label={`Copy the reset link for ${person.username}`} iconOnly />
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </li>
  )
}
