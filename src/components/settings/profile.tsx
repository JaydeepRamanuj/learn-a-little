'use client'

import { useT } from '@/components/shell/words'
import { Camera } from 'lucide-react'
import { useRef, useState } from 'react'
import { FormMessage } from '@/components/form-message'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { useSave } from '@/hooks/use-save'
import { initials } from '@/lib/prefs'
import { NotAPicture, shrinkPhoto } from '@/lib/shrink-photo'
import { no } from '@/server/result'
import { saveProfile } from '@/server/settings'

export function Profile({ name, email, avatar }: { name: string; email: string; avatar: string | null }) {
  const t = useT()
  const [typed, setTyped] = useState(name)
  const saved = useRef(name)
  const file = useRef<HTMLInputElement>(null)
  const { save, pending, message } = useSave()

  const keepName = () => {
    const wanted = typed.trim()
    if (wanted === saved.current) return
    save(async () => {
      const result = await saveProfile({ displayName: wanted })
      if (result.ok) saved.current = wanted
      return result
    })
  }

  const keepPhoto = (chosen: File) =>
    save(async () => {
      try {
        return await saveProfile({ avatar: await shrinkPhoto(chosen) })
      } catch (error) {
        if (error instanceof NotAPicture) return no(t('This picture can’t be used. Choose a JPEG or PNG photo.'))
        throw error
      }
    })

  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted-foreground">{t('Your name and photo, shown at the top')}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Avatar className="size-18">
          {avatar && <AvatarImage src={avatar} alt={t('Your photo')} />}
          <AvatarFallback className="bg-brand-soft text-2xl font-semibold text-brand-text">
            {initials(name, email)}
          </AvatarFallback>
        </Avatar>
        <input
          ref={file}
          type="file"
          accept="image/*"
          hidden
          aria-label={t('Photo file')}
          onChange={(event) => {
            const chosen = event.target.files?.[0]
            if (chosen) keepPhoto(chosen)
            // The same file can be chosen again.
            event.target.value = ''
          }}
        />
        <Button variant="outline" disabled={pending} onClick={() => file.current?.click()}>
          <Camera data-icon="inline-start" />
          {avatar ? t('Change photo') : t('Add photo')}
        </Button>
        {avatar && (
          <Button variant="ghost" disabled={pending} onClick={() => save(() => saveProfile({ avatar: null }))}>
            {t('Remove photo')}
          </Button>
        )}
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          keepName()
        }}
      >
        <Field>
          <FieldLabel htmlFor="display-name">{t('Name')}</FieldLabel>
          <Input
            id="display-name"
            value={typed}
            maxLength={80}
            autoComplete="name"
            onChange={(event) => setTyped(event.target.value)}
            onBlur={keepName}
          />
        </Field>
      </form>
      <FormMessage>{message}</FormMessage>
    </div>
  )
}
