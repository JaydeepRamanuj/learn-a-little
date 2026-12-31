'use client'

import { useT } from '@/components/shell/words'
import { UserPlus } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { CopyButton } from '@/components/copy-button'
import { FormMessage } from '@/components/form-message'
import { DeleteDialog } from '@/components/library/delete-dialog'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { useSave } from '@/hooks/use-save'
import type { Member } from '@/server/member-rows'
import { invite, removeMember, renewInvitation, showMyNotes } from '@/server/share'

/** Who can watch a series, and a way to invite more people. */
export function ShareDialog({ series, members }: { series: { id: string; title: string }; members: Member[] }) {
  const t = useT()
  return (
    <Dialog>
      <DialogTrigger
        render={
          <Button variant="outline">
            <UserPlus data-icon="inline-start" />
            {t('Share')}
          </Button>
        }
      />
      <DialogContent>
        <DialogTitle>Share this series</DialogTitle>
        <DialogDescription>
          People you invite can watch and keep their own notes. They can&apos;t edit or delete anything.
        </DialogDescription>
        <People seriesId={series.id} members={members} />
      </DialogContent>
    </Dialog>
  )
}

function People({ seriesId, members }: { seriesId: string; members: Member[] }) {
  const [email, setEmail] = useState('')
  /** Links made since this was opened. Only then are they known: nothing but their hash is stored. */
  const [links, setLinks] = useState<Record<string, string>>({})
  const box = useRef<HTMLInputElement>(null)
  const { save, pending, message } = useSave()
  const keep = ({ id, token }: { id: string; token: string }) =>
    setLinks((before) => ({ ...before, [id]: `${window.location.origin}/join/${token}` }))
  return (
    <>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          save(
            () => invite({ seriesId, email }),
            (invited) => {
              keep(invited)
              setEmail('')
            },
          )
        }}
      >
        <Field>
          <FieldLabel htmlFor="invite-email" className="text-base font-semibold">
            Invite by email
          </FieldLabel>
          <div className="flex gap-2">
            <Input
              ref={box}
              id="invite-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="name@example.com"
              autoComplete="off"
              maxLength={320}
              required
            />
            <Button type="submit" disabled={pending}>
              {pending ? 'Inviting…' : 'Invite'}
            </Button>
          </div>
        </Field>
        <FormMessage>{message}</FormMessage>
        <p className="text-sm text-muted-foreground">
          No email is sent. You get a link to send them yourself. It works once, for 7 days.
        </p>
      </form>
      <ul aria-label="People" className="divide-y border-y">
        <li className="flex min-h-12 items-center justify-between gap-4 py-2">
          <span className="font-medium">You</span>
          <span className="text-muted-foreground">Owner</span>
        </li>
        {members.map((member) => (
          <Person
            key={member.id}
            member={member}
            link={member.state === 'watching' ? undefined : links[member.id]}
            onLink={keep}
            onGone={() => box.current?.focus()}
          />
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">
        Your unclear moments always stay private. What people watch uses your streaming allowance.
      </p>
    </>
  )
}

const STATE: Record<Member['state'], string> = {
  invited: 'Invited',
  expired: 'Link ran out',
  watching: 'Can watch',
}

function Person({
  member,
  link,
  onLink,
  onGone,
}: {
  member: Member
  link: string | undefined
  onLink: (invited: { id: string; token: string }) => void
  /** The button that had the focus is gone with its row. */
  onGone: () => void
}) {
  const t = useT()
  const { id, email, state } = member
  const watching = state === 'watching'
  const label = useId()
  const [shows, setShows] = useState(member.showsNotes)
  const { save, pending, message } = useSave()
  return (
    <li className="py-3">
      <div className="flex items-baseline justify-between gap-4">
        <span className="min-w-0 font-medium wrap-anywhere">{email}</span>
        <span className="shrink-0 text-muted-foreground">{STATE[state]}</span>
      </div>
      {link && (
        <div role="status" className="mt-2">
          <p className="mb-2 text-sm text-muted-foreground">
            Copy this link now and send it to them. It won&apos;t be shown again.
          </p>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 rounded-lg bg-muted p-3 text-sm wrap-anywhere">{link}</code>
            <CopyButton text={link} label={`Copy the link for ${email}`} iconOnly />
          </div>
        </div>
      )}
      <div className="mt-1 flex min-h-(--control) items-center justify-between gap-4">
        <span id={label}>Show them my notes</span>
        <Switch
          aria-labelledby={label}
          aria-description={email}
          checked={shows}
          onCheckedChange={(wanted) => {
            setShows(wanted)
            save(async () => {
              // Shown at once, and taken back when it didn't work.
              let worked = false
              try {
                const result = await showMyNotes({ id, show: wanted })
                worked = result.ok
                return result
              } finally {
                if (!worked) setShows(!wanted)
              }
            })
          }}
        />
      </div>
      <div className="mt-1 flex flex-wrap gap-2">
        {!watching && (
          <Button
            variant="outline"
            disabled={pending}
            aria-label={`Make a new link for ${email}`}
            onClick={() => save(() => renewInvitation(id), onLink)}
          >
            New link
          </Button>
        )}
        <DeleteDialog
          trigger={
            <Button variant="outline" aria-label={`Remove ${email}`}>
              {t('Remove')}
            </Button>
          }
          title={watching ? `Remove ${email}?` : `Take back the invitation for ${email}?`}
          action={watching ? t('Remove') : 'Take it back'}
          busy="Removing…"
          onDelete={() => removeMember(id)}
          onDeleted={onGone}
        >
          {watching
            ? 'They can’t open the series any more, and their downloads are deleted when they are next online. Their notes are kept in case you invite them again. A video address they saved before keeps working until you delete the file.'
            : 'The link stops working.'}
        </DeleteDialog>
      </div>
      <FormMessage>{message}</FormMessage>
    </li>
  )
}
