'use client'

import { useRef, useState } from 'react'
import { CopyButton } from '@/components/copy-button'
import { FormMessage } from '@/components/form-message'
import { DeleteDialog } from '@/components/library/delete-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useSave } from '@/hooks/use-save'
import { CODE_DAYS, CODE_USES } from '@/lib/people/code'
import { makeCode, revokeCode } from '@/server/people'
import type { CodeState } from '@/server/people-rows'

export interface Code {
  id: string
  note: string
  uses: number
  maxUses: number
  state: CodeState
  /** In words. */
  ends: string
}

const STATE: Record<CodeState, string> = {
  working: 'Works',
  'used up': 'Used up',
  expired: 'Expired',
  revoked: 'Revoked',
}

/** Making codes, and the list of them. A new code is only ever here, until the page is left. */
export function Codes({ codes, origin }: { codes: Code[]; origin: string }) {
  const [note, setNote] = useState('')
  const [uses, setUses] = useState<number>(1)
  const [days, setDays] = useState<number>(7)
  const [fresh, setFresh] = useState<string>()
  const noteBox = useRef<HTMLInputElement>(null)
  const returnTo = useRef<HTMLElement>(null)
  const { save, pending, message } = useSave()
  const link = fresh && `${origin}/register?code=${fresh}`
  return (
    <div className="flex flex-col gap-5">
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          save(
            () => makeCode({ note, uses: uses as 1, days: days as 7 }),
            ({ code }) => {
              setFresh(code)
              setNote('')
            },
          )
        }}
      >
        <Field>
          <FieldLabel htmlFor="code-note">Who it is for</FieldLabel>
          <Input
            id="code-note"
            ref={noteBox}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="A friend from the course"
            maxLength={100}
            autoComplete="off"
          />
        </Field>
        <Choice label="Accounts it can make" id="code-uses" options={CODE_USES} value={uses} onChange={setUses} />
        <Choice
          label="Works for"
          id="code-days"
          options={CODE_DAYS}
          value={days}
          onChange={setDays}
          say={(value) => (value === 1 ? '1 day' : `${value} days`)}
        />
        <div>
          <Button type="submit" disabled={pending}>
            {pending ? 'Making it…' : 'Make a code'}
          </Button>
        </div>
        <FormMessage>{message}</FormMessage>
      </form>

      <div role="status" className="empty:hidden">
        {fresh && link && (
          <div className="flex flex-col gap-2 rounded-lg border p-4">
            <h3>Your new code</h3>
            <p className="text-muted-foreground">Copy it now. It won&rsquo;t be shown again.</p>
            <p className="font-mono text-2xl font-semibold tracking-wider">{fresh}</p>
            <div className="flex flex-wrap gap-2">
              <CopyButton text={fresh} label="Copy code" />
              <CopyButton text={link} label="Copy link" />
            </div>
          </div>
        )}
      </div>

      {codes.length === 0 ? (
        <p className="text-muted-foreground">No codes yet. Make one, then send it to someone you want to let in.</p>
      ) : (
        <ul aria-label="Codes" className="divide-y">
          {codes.map((code) => (
            <li key={code.id} className="flex items-center justify-between gap-4 py-2.5">
              <div className="min-w-0">
                <p className="font-medium wrap-anywhere">{code.note || 'No note'}</p>
                <p className="text-sm text-muted-foreground">
                  {code.uses} of {code.maxUses} used · {code.ends}
                </p>
              </div>
              {code.state === 'working' ? (
                <DeleteDialog
                  trigger={
                    <Button
                      variant="outline"
                      aria-label={`Revoke ${code.note || 'code'}`}
                      onClick={() => (returnTo.current = null)}
                    >
                      Revoke
                    </Button>
                  }
                  title="Revoke this code?"
                  action="Revoke"
                  busy="Revoking…"
                  returnFocusTo={returnTo}
                  onDelete={() => revokeCode(code.id)}
                  onDeleted={() => (returnTo.current = noteBox.current)}
                >
                  Nobody can make an account with it any more. Accounts made with it stay.
                </DeleteDialog>
              ) : (
                <Badge variant="secondary">{STATE[code.state]}</Badge>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Choice({
  label,
  id,
  options,
  value,
  onChange,
  say = String,
}: {
  label: string
  id: string
  options: readonly number[]
  value: number
  onChange: (value: number) => void
  say?: (value: number) => string
}) {
  return (
    <div className="flex flex-col gap-2">
      <span id={id} className="font-medium">
        {label}
      </span>
      <ToggleGroup
        aria-labelledby={id}
        variant="outline"
        className="flex-wrap"
        value={[String(value)]}
        onValueChange={([chosen]) => {
          // Pressing the chosen one again keeps it.
          if (chosen) onChange(Number(chosen))
        }}
      >
        {options.map((option) => (
          <ToggleGroupItem key={option} value={String(option)}>
            {say(option)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  )
}
