'use client'

import { useT } from '@/components/shell/words'
import { useRouter } from 'next/navigation'
import { useState, type ReactElement, type ComponentProps } from 'react'
import { FormMessage } from '@/components/form-message'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useSave } from '@/hooks/use-save'
import { createSeries, updateSeries } from '@/server/series'

/** Makes a series, or changes the one given. `trigger` is the button that opens it. */
export function SeriesDialog({
  series,
  trigger,
  open: openFromOutside,
  onOpenChange,
  returnFocusTo,
}: {
  series?: { id: string; title: string; description: string }
  trigger: ReactElement
  /** For a dialog opened from a menu as well as by its button. */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** Where the focus goes when it closes, when that isn't its button. */
  returnFocusTo?: ComponentProps<typeof DialogContent>['finalFocus']
}) {
  const t = useT()
  const [ownOpen, setOwnOpen] = useState(false)
  const open = openFromOutside ?? ownOpen
  const setOpen = onOpenChange ?? setOwnOpen
  const { save, pending, message, clear } = useSave()
  const router = useRouter()

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const values = { title: String(form.get('title')), description: String(form.get('description')) }
    if (series)
      save(
        () => updateSeries({ id: series.id, ...values }),
        () => setOpen(false),
      )
    else
      save(
        () => createSeries(values),
        ({ slug }) => {
          setOpen(false)
          router.push(`/series/${slug}`)
        },
      )
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        clear()
        setOpen(next)
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent finalFocus={returnFocusTo}>
        <DialogTitle>{series ? t('Edit series') : t('New series')}</DialogTitle>
        <form onSubmit={submit}>
          <FieldGroup>
            <FormMessage>{message}</FormMessage>
            <Field>
              <FieldLabel htmlFor="series-title" className="text-base font-semibold">
                {t('Title')}
              </FieldLabel>
              <Input id="series-title" name="title" defaultValue={series?.title} maxLength={300} required />
            </Field>
            <Field>
              <FieldLabel htmlFor="series-description" className="text-base font-semibold">
                What it is about <span className="font-normal text-muted-foreground">(optional)</span>
              </FieldLabel>
              <Textarea
                id="series-description"
                name="description"
                defaultValue={series?.description}
                maxLength={5000}
                rows={3}
              />
            </Field>
            <DialogFooter>
              <DialogClose render={<Button type="button" variant="outline" />}>{t('Cancel')}</DialogClose>
              <Button type="submit" pending={pending}>
                {series ? t('Save') : t('Create series')}
              </Button>
            </DialogFooter>
          </FieldGroup>
        </form>
      </DialogContent>
    </Dialog>
  )
}
