'use client'

import { useT } from '@/components/shell/words'
import { Upload } from 'lucide-react'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { FormMessage } from '@/components/form-message'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useSave } from '@/hooks/use-save'
import { LONGEST_MATERIAL, type Material } from '@/lib/materials'
import { limitFor } from '@/lib/storage/types'
import { ACCEPT_MATERIAL, fullLink, materialFileOf, titleFrom } from '@/lib/uploads/files'
import { sendFile, UploadRefused } from '@/lib/uploads/send'
import { formatMegabytes } from '@/lib/uploads/size'
import { cn } from '@/lib/utils'
import { addMaterial, changeMaterial } from '@/server/materials'
import type { Result } from '@/server/result'

/** Where a new material goes. On the watch page both are there, and the person chooses. */
export interface Beside {
  seriesId: string
  episodeId?: string
}
type Source = 'file' | 'link' | 'markdown'

interface FormProps {
  beside: Beside
  /** The one to change. Without it a new one is added. */
  material?: Material
  /** Whether closing by accident would lose something. */
  onUnsaved: (unsaved: boolean) => void
  onDone: () => void
}

const LABEL = 'text-base font-semibold'

export function MaterialDialog({
  open,
  onOpenChange,
  returnFocusTo,
  ...rest
}: Pick<FormProps, 'beside' | 'material'> & {
  open: boolean
  onOpenChange: (open: boolean) => void
  returnFocusTo?: RefObject<HTMLElement | null>
}) {
  const t = useT()
  const unsaved = useRef(false)
  const { material } = rest
  return (
    <Dialog
      open={open}
      onOpenChange={(next, { reason }) => {
        // Pressing Escape or beside the dialog happens by accident. Cancel and the cross don't.
        if (!next && unsaved.current && (reason === 'escape-key' || reason === 'outside-press')) return
        unsaved.current = false
        onOpenChange(next)
      }}
    >
      <DialogContent finalFocus={returnFocusTo}>
        <DialogTitle>
          {!material
            ? 'Add material'
            : material.kind === 'link'
              ? 'Edit link'
              : material.kind === 'markdown'
                ? 'Edit text'
                : t('Rename')}
        </DialogTitle>
        <MaterialForm
          {...rest}
          onUnsaved={(next) => (unsaved.current = next)}
          onDone={() => {
            unsaved.current = false
            onOpenChange(false)
          }}
        />
      </DialogContent>
    </Dialog>
  )
}

function MaterialForm({ beside, material, onUnsaved, onDone }: FormProps) {
  const t = useT()
  const [source, setSource] = useState<Source>(
    material?.kind === 'link' || material?.kind === 'markdown' ? material.kind : 'file',
  )
  const [whole, setWhole] = useState(!beside.episodeId)
  const [title, setTitle] = useState(material?.title ?? '')
  const [link, setLink] = useState(material?.url ?? '')
  const [text, setText] = useState(material?.body ?? '')
  const [file, setFile] = useState<{ content: File; kind: 'pdf' | 'image'; contentType: string }>()
  /** Why the chosen file can't be added. */
  const [wrong, setWrong] = useState<string>()
  const [sent, setSent] = useState(0)
  const [id] = useState(() => material?.id ?? crypto.randomUUID())
  /** Kept when only saving failed, so that trying again doesn't send the file again. */
  const stored = useRef<string>(undefined)
  /** A title someone wrote is theirs; one made from a file name goes with the file. */
  const ownTitle = useRef(!!material)
  const stop = useRef<AbortController>(undefined)
  const { save, pending, message, clear } = useSave()

  useEffect(() => {
    const controller = (stop.current = new AbortController())
    return () => controller.abort()
  }, [])

  const choose = (content: File | undefined) => {
    if (!content || pending) return
    clear()
    stored.current = undefined
    const as = materialFileOf(content.name, content.type)
    const most = as && limitFor(as.kind)
    if (!as || content.size > most!) {
      setFile(undefined)
      setWrong(
        as
          ? `“${content.name}” is ${formatMegabytes(content.size)}. The most that can be stored is ${formatMegabytes(most!)}.`
          : `“${content.name}” can't be added. Choose a PDF, or a JPEG, PNG or WebP picture.`,
      )
      return
    }
    setWrong(undefined)
    setFile({ content, ...as })
    if (!ownTitle.current) setTitle(titleFrom(content.name))
  }

  async function add(): Promise<Result> {
    const common = { id, title, ...(whole ? { seriesId: beside.seriesId } : { episodeId: beside.episodeId }) }
    if (source === 'link') return addMaterial({ ...common, kind: 'link', url: fullLink(link) })
    if (source === 'markdown') return addMaterial({ ...common, kind: 'markdown', body: text })
    if (!file) return { ok: false, message: 'Choose a file first.' }
    if (!stored.current) {
      setSent(0)
      try {
        stored.current = await sendFile(file.content, file, { signal: stop.current!.signal, onProgress: setSent })
      } catch (error) {
        return {
          ok: false,
          message:
            error instanceof UploadRefused
              ? error.message
              : 'The upload stopped. Check your connection, then try again.',
        }
      }
    }
    const result = await addMaterial({ ...common, kind: file.kind, storageId: stored.current })
    // The stored file may be the reason. What nobody saves is deleted after a day.
    if (!result.ok) stored.current = undefined
    return result
  }

  async function change({ kind }: Material): Promise<Result> {
    if (kind === 'link') return changeMaterial({ id, title, kind, url: fullLink(link) })
    if (kind === 'markdown') return changeMaterial({ id, title, kind, body: text })
    return changeMaterial({ id, title, kind })
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        if (!pending) save(() => (material ? change(material) : add()), onDone)
      }}
      onDragOver={(event) => !material && event.preventDefault()}
      onDrop={(event) => {
        if (material || !event.dataTransfer.files.length) return
        event.preventDefault()
        setSource('file')
        choose(event.dataTransfer.files[0])
      }}
    >
      <FieldGroup>
        <FormMessage>{message}</FormMessage>
        {!material && (
          <Choice
            label="What to add"
            value={source}
            onChange={(next) => {
              clear()
              setSource(next)
            }}
            choices={{ file: 'PDF or image', link: 'Link', markdown: 'Text' }}
          />
        )}
        {source === 'file' && !material && (
          <div>
            <FilePicker file={file?.content} onChoose={choose} disabled={pending} />
            {wrong && (
              <p role="alert" className="mt-2 text-sm wrap-anywhere text-destructive">
                {wrong}
              </p>
            )}
          </div>
        )}
        {source === 'link' && (
          <Field>
            <FieldLabel htmlFor="material-link" className={LABEL}>
              Link
            </FieldLabel>
            <Input
              id="material-link"
              inputMode="url"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="https://"
              value={link}
              onChange={(event) => setLink(event.target.value)}
            />
          </Field>
        )}
        <Field>
          <FieldLabel htmlFor="material-title" className={LABEL}>
            {t('Title')}
          </FieldLabel>
          <Input
            id="material-title"
            autoComplete="off"
            maxLength={300}
            value={title}
            onChange={(event) => {
              ownTitle.current = !!event.target.value
              setTitle(event.target.value)
            }}
          />
        </Field>
        {source === 'markdown' && (
          <Field>
            <FieldLabel htmlFor="material-text" className={LABEL}>
              Text
            </FieldLabel>
            <Textarea
              id="material-text"
              rows={9}
              maxLength={LONGEST_MATERIAL}
              value={text}
              className="max-h-[45dvh]"
              onChange={(event) => {
                setText(event.target.value)
                onUnsaved(event.target.value !== (material?.body ?? ''))
              }}
            />
            <p className="text-sm text-muted-foreground">Markdown works: **bold**, lists and links.</p>
          </Field>
        )}
        {!material && beside.episodeId && (
          <Choice
            label="Where it belongs"
            value={whole ? 'series' : 'episode'}
            onChange={(next) => setWhole(next === 'series')}
            choices={{ episode: 'This episode', series: 'The whole series' }}
          />
        )}
        {pending && source === 'file' && !material && (
          <Progress value={sent * 100} aria-label={`${file?.content.name}, sent`} />
        )}
        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" />}>{t('Cancel')}</DialogClose>
          <Button type="submit" disabled={pending}>
            {material ? (pending ? t('Saving…') : t('Save')) : pending ? 'Adding…' : t('Add')}
          </Button>
        </DialogFooter>
      </FieldGroup>
    </form>
  )
}

function Choice<T extends string>({
  label,
  value,
  onChange,
  choices,
}: {
  label: string
  value: T
  onChange: (value: T) => void
  choices: Record<T, string>
}) {
  return (
    <div>
      <p className={cn(LABEL, 'mb-2 leading-snug')}>{label}</p>
      <ToggleGroup
        aria-label={label}
        variant="outline"
        className="flex-wrap"
        value={[value]}
        // Pressing the chosen one again keeps it.
        onValueChange={([next]) => next && onChange(next as T)}
      >
        {(Object.entries(choices) as [T, string][]).map(([one, name]) => (
          <ToggleGroupItem key={one} value={one}>
            {name}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  )
}

function FilePicker({
  file,
  onChoose,
  disabled,
}: {
  file: File | undefined
  onChoose: (file: File | undefined) => void
  disabled: boolean
}) {
  const picker = useRef<HTMLInputElement>(null)
  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={disabled}
        onClick={() => picker.current?.click()}
        className="h-auto w-full flex-col gap-0 rounded-xl border-2 border-dashed bg-transparent p-5 whitespace-normal hover:border-primary hover:bg-transparent"
      >
        <Upload className="mb-2 size-6.5 text-brand-text" />
        <span className="wrap-anywhere">{file ? file.name : 'Choose a PDF or an image'}</span>
        <span className="text-sm font-normal text-muted-foreground">
          {file ? `${formatMegabytes(file.size)}. Press to choose another` : 'Or drop it here. Up to 10 MB'}
        </span>
      </Button>
      <Input
        ref={picker}
        type="file"
        accept={ACCEPT_MATERIAL}
        aria-label="PDF or image"
        className="hidden"
        onChange={(event) => {
          onChoose(event.target.files?.[0])
          // So that the same file can be chosen again.
          event.target.value = ''
        }}
      />
    </>
  )
}
