'use client'

import { useT } from '@/components/shell/words'
import { useRef, useState, type ReactNode } from 'react'
import { CopyButton } from '@/components/copy-button'
import { FormMessage } from '@/components/form-message'
import { DeleteDialog } from '@/components/library/delete-dialog'
import { Button } from '@/components/ui/button'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { useSave } from '@/hooks/use-save'
import { makeToken, revokeToken } from '@/server/tokens'

interface Token {
  id: string
  name: string
  lastFour: string
  /** In words. */
  lastUse: string
}

/** Tokens for Claude, and how to use one. A new token is only ever here, until the page is left. */
export function ClaudeAccess({ tokens, address, prompt }: { tokens: Token[]; address: string; prompt: string }) {
  const t = useT()
  const [name, setName] = useState('')
  const [fresh, setFresh] = useState<string>()
  const nameBox = useRef<HTMLInputElement>(null)
  // Empty means: back to the button that was pressed. After revoking, that button is gone.
  const returnTo = useRef<HTMLElement>(null)
  const { save, pending, message } = useSave()
  return (
    <div className="flex flex-col gap-5">
      {tokens.length > 0 && (
        <ul aria-label="Tokens" className="divide-y">
          {tokens.map((token) => (
            <li key={token.id} className="flex items-center justify-between gap-4 py-2.5">
              <div className="min-w-0">
                <p className="font-medium wrap-anywhere">{token.name}</p>
                <p className="text-sm text-muted-foreground">
                  Ends in <span className="font-mono">{token.lastFour}</span> · {token.lastUse}
                </p>
              </div>
              <DeleteDialog
                trigger={
                  <Button
                    variant="outline"
                    aria-label={`Revoke ${token.name}`}
                    onClick={() => (returnTo.current = null)}
                  >
                    Revoke
                  </Button>
                }
                title={`Revoke “${token.name}”?`}
                action="Revoke"
                busy="Revoking…"
                returnFocusTo={returnTo}
                onDelete={() => revokeToken(token.id)}
                onDeleted={() => {
                  returnTo.current = nameBox.current
                  if (fresh?.endsWith(token.lastFour)) setFresh(undefined)
                }}
              >
                Claude can&rsquo;t get in with it any more. This can&rsquo;t be undone, but you can make a new one.
              </DeleteDialog>
            </li>
          ))}
        </ul>
      )}

      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          save(
            () => makeToken(name),
            (token) => {
              setFresh(token)
              setName('')
            },
          )
        }}
      >
        <div className="flex flex-wrap items-end gap-3">
          <Field className="min-w-50 flex-1">
            <FieldLabel htmlFor="token-name">Name of the token</FieldLabel>
            <Input
              id="token-name"
              ref={nameBox}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Claude on my laptop"
              maxLength={100}
              autoComplete="off"
              required
            />
          </Field>
          <Button type="submit" variant={tokens.length > 0 ? 'outline' : 'default'} disabled={pending}>
            {pending ? 'Making it…' : 'Make a token'}
          </Button>
        </div>
        <FormMessage>{message}</FormMessage>
      </form>

      <div role="status" className="empty:hidden">
        {fresh && (
          <Step title="Your new token">
            <p className="text-muted-foreground">
              Copy it now. It won&rsquo;t be shown again. Whoever has it can read your notes.
            </p>
            <Copyable text={fresh} label="Copy token" />
          </Step>
        )}
      </div>

      {tokens.length > 0 && (
        <>
          <Step title="Claude on the web, desktop and phone">
            <p className="text-muted-foreground">
              In Claude, open Connectors, choose Add custom connector, and give it this address. As the sign-in method
              choose API key, paste the token, and send it as Authorization: Bearer.
            </p>
            <Copyable text={address} label="Copy address" />
          </Step>
          <Step title="Claude Code">
            <p className="text-muted-foreground">
              Run this once{fresh ? '' : ', with your token in place of YOUR_TOKEN'}:
            </p>
            <Copyable
              text={`claude mcp add --transport http learn-a-little ${address} --header "Authorization: Bearer ${fresh ?? 'YOUR_TOKEN'}"`}
              label={t('Copy command')}
            />
          </Step>
          <Step title="Then ask">
            <Copyable text={prompt} label="Copy question" />
          </Step>
        </>
      )}
    </div>
  )
}

const Step = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="flex flex-col gap-2">
    <h3>{title}</h3>
    {children}
  </div>
)

const Copyable = ({ text, label }: { text: string; label: string }) => (
  <div className="flex items-center gap-2">
    <code className="min-w-0 flex-1 rounded-lg bg-muted p-3 text-sm wrap-anywhere">{text}</code>
    <CopyButton text={text} label={label} iconOnly />
  </div>
)
