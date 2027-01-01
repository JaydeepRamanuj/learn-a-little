'use client'

import { useT } from '@/components/shell/words'
import { UserPlus } from 'lucide-react'
import { useId, useRef, useState, useTransition, type ComponentProps } from 'react'
import { CopyButton } from '@/components/copy-button'
import { FormMessage } from '@/components/form-message'
import { DeleteDialog } from '@/components/library/delete-dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@/components/ui/combobox'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { useSave } from '@/hooks/use-save'
import type { Member } from '@/server/member-rows'
import {
  findPeople,
  invite,
  removeMember,
  renewInvitation,
  shareWith,
  shareWithEveryone,
  showMyNotes,
} from '@/server/share'

interface Props {
  series: { id: string; title: string; isPublic: boolean }
  /** Without a button of its own, it is opened by whoever holds `open`. */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** Hides its own button, where a menu has it. */
  triggerClassName?: string
  /** Where the focus goes when it closes, when that isn't its own button. */
  returnFocusTo?: ComponentProps<typeof DialogContent>['finalFocus']
  members: Member[]
  /** The admin may also invite by email, with a link that makes an account. */
  byEmail: boolean
}

/** Who can watch a series, and ways to let more people in: by username, everyone, and for the admin by email. */
export function ShareDialog({ series, members, byEmail, open, onOpenChange, triggerClassName, returnFocusTo }: Props) {
  const t = useT()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger
        render={
          <Button variant="outline" className={triggerClassName}>
            <UserPlus data-icon="inline-start" />
            {t('Share')}
          </Button>
        }
      />
      <DialogContent finalFocus={returnFocusTo}>
        <DialogTitle>Share this series</DialogTitle>
        <DialogDescription>
          People you share with can watch and keep their own notes. They can&apos;t edit or delete anything.
        </DialogDescription>
        <People seriesId={series.id} members={members} byEmail={byEmail} />
        <Everyone seriesId={series.id} isPublic={series.isPublic} />
      </DialogContent>
    </Dialog>
  )
}

function People({ seriesId, members, byEmail }: { seriesId: string; members: Member[]; byEmail: boolean }) {
  const [email, setEmail] = useState('')
  /** Links made since this was opened. Only then are they known: nothing but their hash is stored. */
  const [links, setLinks] = useState<Record<string, string>>({})
  const box = useRef<HTMLInputElement>(null)
  const emailBox = useRef<HTMLInputElement>(null)
  const { save, pending, message } = useSave()
  const keep = ({ id, token }: { id: string; token: string }) =>
    setLinks((before) => ({ ...before, [id]: `${window.location.origin}/join/${token}` }))
  return (
    <>
      <ByName seriesId={seriesId} onShared={() => box.current?.focus()} ref={box} />
      {byEmail && (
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
                ref={emailBox}
                id="invite-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="name@example.com"
                autoComplete="off"
                maxLength={320}
                required
              />
              <Button type="submit" pending={pending}>
                Invite
              </Button>
            </div>
          </Field>
          <FormMessage>{message}</FormMessage>
          <p className="text-sm text-muted-foreground">
            No email is sent. You get a link to send them yourself. It works once, for 7 days. It can make an account,
            so only you, the admin, have this.
          </p>
        </form>
      )}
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
            onGone={() => (emailBox.current ?? box.current)?.focus()}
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
  const { id, state } = member
  // Whoever was invited by email is known by it to the admin, who typed it.
  const name = member.email ?? member.username ?? ''
  const watching = state === 'watching'
  const label = useId()
  const [shows, setShows] = useState(member.showsNotes)
  const { save, pending, message } = useSave()
  return (
    <li className="py-3">
      <div className="flex items-baseline justify-between gap-4">
        <span className="min-w-0 wrap-anywhere">
          <span className="block font-medium">{name}</span>
          {member.email && member.username && (
            <span className="block text-sm text-muted-foreground">{member.username}</span>
          )}
        </span>
        <span className="shrink-0 text-muted-foreground">{STATE[state]}</span>
      </div>
      {link && (
        <div role="status" className="mt-2">
          <p className="mb-2 text-sm text-muted-foreground">
            Copy this link now and send it to them. It won&apos;t be shown again.
          </p>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 rounded-lg bg-muted p-3 text-sm wrap-anywhere">{link}</code>
            <CopyButton text={link} label={`Copy the link for ${name}`} iconOnly />
          </div>
        </div>
      )}
      <div className="mt-1 flex min-h-(--control) items-center justify-between gap-4">
        <span id={label}>Show them my notes</span>
        <Switch
          aria-labelledby={label}
          aria-description={name}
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
            pending={pending}
            aria-label={`Make a new link for ${name}`}
            onClick={() => save(() => renewInvitation(id), onLink)}
          >
            New link
          </Button>
        )}
        <DeleteDialog
          trigger={
            <Button variant="outline" aria-label={`Remove ${name}`}>
              {t('Remove')}
            </Button>
          }
          title={watching ? `Remove ${name}?` : `Take back the invitation for ${name}?`}
          action={watching ? t('Remove') : 'Take it back'}
          onDelete={() => removeMember(id)}
          onDeleted={onGone}
        >
          {watching
            ? 'They can’t open the series any more, and their downloads are deleted when they are next online. Their notes are kept in case you share it with them again. A video address they saved before keeps working until you delete the file.'
            : 'The link stops working.'}
        </DeleteDialog>
      </div>
      <FormMessage>{message}</FormMessage>
    </li>
  )
}

/** A list of usernames to choose from. Choosing one shares the series at once. */
function ByName({
  seriesId,
  onShared,
  ref,
}: {
  seriesId: string
  onShared: () => void
  ref: React.Ref<HTMLInputElement>
}) {
  const [typed, setTyped] = useState('')
  const [found, setFound] = useState<string[]>([])
  const [, startSearch] = useTransition()
  const asked = useRef(0)
  const { save, pending, message } = useSave()
  const search = (text: string) => {
    const mine = ++asked.current
    if (!text.trim()) return setFound([])
    startSearch(async () => {
      const result = await findPeople(text).catch(() => null)
      // An answer to an older question comes too late.
      if (mine === asked.current && result?.ok) startSearch(() => setFound(result.data))
    })
  }
  return (
    <div className="flex flex-col gap-3">
      <Combobox
        items={found}
        value={null}
        inputValue={typed}
        filter={null}
        onInputValueChange={(text, { reason }) => {
          if (reason === 'item-press') return
          setTyped(text)
          search(text)
        }}
        onValueChange={(username: string | null) => {
          if (!username || pending) return
          setTyped('')
          setFound([])
          save(() => shareWith({ seriesId, username }), onShared)
        }}
      >
        <FieldLabel htmlFor="share-username" className="text-base font-semibold">
          Share with someone
        </FieldLabel>
        <ComboboxInput
          ref={ref}
          id="share-username"
          placeholder="Type a username"
          autoComplete="off"
          maxLength={20}
          // Not disabled while it saves: that would take the focus away.
          aria-busy={pending || undefined}
        />
        <ComboboxContent>
          <ComboboxEmpty className="px-3 py-4 text-base">
            {typed.trim() ? 'Nobody has a username like this.' : 'Type the first letters of their username.'}
          </ComboboxEmpty>
          <ComboboxList>
            {(username: string) => (
              <ComboboxItem key={username} value={username}>
                {username}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      <FormMessage>{message}</FormMessage>
      <p className="text-sm text-muted-foreground">
        {pending ? 'Sharing…' : 'They can watch at once, and find it in their library under “Shared with you”.'}
      </p>
    </div>
  )
}

/** Everyone with an account may watch it, and find it in Discover. Asks first. */
function Everyone({ seriesId, isPublic }: { seriesId: string; isPublic: boolean }) {
  const label = useId()
  const [on, setOn] = useState(isPublic)
  const [asking, setAsking] = useState(false)
  const { save, pending, message, clear } = useSave()
  const change = (everyone: boolean) => {
    setOn(everyone)
    save(
      async () => {
        let worked = false
        try {
          const result = await shareWithEveryone({ seriesId, everyone })
          worked = result.ok
          return result
        } finally {
          if (!worked) setOn(!everyone)
        }
      },
      () => setAsking(false),
    )
  }
  return (
    <div className="flex flex-col gap-1 border-t pt-4">
      <div className="flex min-h-11 items-center justify-between gap-4">
        <span id={label} className="font-semibold">
          Everyone with an account
        </span>
        <Switch
          aria-labelledby={label}
          checked={on}
          disabled={pending}
          onCheckedChange={(wanted) => {
            clear()
            if (wanted) setAsking(true)
            else change(false)
          }}
        />
      </div>
      <p className="text-sm text-muted-foreground">
        {on
          ? 'Anyone with an account can find it in Discover and watch it. They never see your notes.'
          : 'Off: only the people above can watch it.'}
      </p>
      {!asking && <FormMessage>{message}</FormMessage>}
      <AlertDialog open={asking} onOpenChange={(open) => !pending && setAsking(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Share with everyone?</AlertDialogTitle>
            <AlertDialogDescription>
              Everyone with an account can then find it in Discover, watch it, and see its materials and links. They
              never see your notes, unclear moments, tags or quizzes. A video address someone saved keeps working until
              you delete the file, even after you make it private again.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <FormMessage>{message}</FormMessage>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it private</AlertDialogCancel>
            <AlertDialogAction pending={pending} onClick={() => change(true)}>
              Share with everyone
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
