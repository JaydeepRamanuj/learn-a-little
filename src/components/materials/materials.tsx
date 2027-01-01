'use client'

import { useT } from '@/components/shell/words'
import {
  Ellipsis,
  FileText,
  Image as ImageIcon,
  Link as LinkIcon,
  NotebookText,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import { useRef, useState } from 'react'
import { Markdown } from '@/components/capture/markdown'
import { DeleteDialog } from '@/components/library/delete-dialog'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { WHAT, type Material } from '@/lib/materials'
import { cn } from '@/lib/utils'
import { deleteMaterial } from '@/server/materials'
import { ImageViewer } from './image-viewer'
import { MaterialDialog, type Beside } from './material-dialog'
import { PdfViewer } from './pdf-viewer'
import { Viewer } from './viewer'

const ICONS = { pdf: FileText, image: ImageIcon, link: LinkIcon, markdown: NotebookText }
const CARD = 'min-h-19.5 flex-row items-start gap-0 rounded-2xl py-0 text-base'
const INSIDE =
  'h-auto min-w-0 flex-1 items-start justify-start gap-3 self-stretch rounded-2xl p-4 text-left font-normal whitespace-normal'

/** What lies beside a series or an episode, and a way to add more. */
export function Materials({
  materials,
  beside,
  belongsTo,
  className,
}: {
  materials: Material[]
  /** Where more can be added. Without it they can only be read. */
  beside?: Beside
  /** Said on the card of a material that isn't where one would think. */
  belongsTo: (material: Material) => string | undefined
  className?: string
}) {
  const [adding, setAdding] = useState(false)
  const add = useRef<HTMLButtonElement>(null)
  if (!beside && !materials.length) return <p className="py-4 text-muted-foreground">No materials yet.</p>
  return (
    <>
      <ul className={cn('grid gap-2.5 pt-3.5', className)}>
        {materials.map((material) => (
          <MaterialCard
            key={material.id}
            material={material}
            beside={beside}
            where={belongsTo(material)}
            onGone={() => add.current?.focus()}
          />
        ))}
        {beside && (
          <li>
            <Card className={cn(CARD, 'border border-dashed border-input bg-transparent ring-0')}>
              <Button ref={add} variant="ghost" className={INSIDE} onClick={() => setAdding(true)}>
                <Plus className="mt-px text-brand-text" />
                <span>
                  <span className="block leading-tight font-semibold">Add material</span>
                  <span className="text-sm text-muted-foreground">PDF, image, link or text</span>
                </span>
              </Button>
            </Card>
          </li>
        )}
      </ul>
      {beside && <MaterialDialog open={adding} onOpenChange={setAdding} beside={beside} returnFocusTo={add} />}
    </>
  )
}

function MaterialCard({
  material,
  beside,
  where,
  onGone,
}: {
  material: Material
  beside: Beside | undefined
  where: string | undefined
  onGone: () => void
}) {
  const t = useT()
  const [shown, setShown] = useState<'viewer' | 'edit' | 'delete'>()
  const menu = useRef<HTMLButtonElement>(null)
  const card = useRef<HTMLButtonElement>(null)
  const { kind, title, url, body } = material
  const Icon = ICONS[kind]
  const propsFor = (name: typeof shown) => ({
    open: shown === name,
    onOpenChange: (open: boolean) => setShown(open ? name : undefined),
  })
  const inside = (
    <>
      <Icon className="mt-px text-brand-text" />
      <span className="min-w-0">
        <span className="block leading-tight font-semibold wrap-anywhere">{title}</span>
        <span className="block text-sm wrap-anywhere text-muted-foreground">
          {WHAT[kind]}
          {where && `, ${where}`}
          {kind === 'link' && <span className="sr-only">, opens in a new tab</span>}
        </span>
      </span>
    </>
  )
  return (
    <li>
      <Card className={CARD}>
        {kind === 'link' ? (
          <a
            href={url!}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(buttonVariants({ variant: 'ghost' }), INSIDE)}
          >
            {inside}
          </a>
        ) : (
          <Button ref={card} variant="ghost" className={INSIDE} onClick={() => setShown('viewer')}>
            {inside}
          </Button>
        )}
        {beside && (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  ref={menu}
                  variant="ghost"
                  size="icon"
                  className="mt-1.5 mr-1.5 text-muted-foreground"
                  aria-label={`More for ${title}`}
                />
              }
            >
              <Ellipsis />
              <span aria-hidden="true" className="icon-label" data-label={t('More')} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => setShown('edit')}>
                <Pencil />
                {kind === 'pdf' || kind === 'image' ? t('Rename') : t('Edit')}
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onClick={() => setShown('delete')}>
                <Trash2 />
                {t('Delete')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </Card>
      {kind === 'pdf' && shown === 'viewer' && (
        <PdfViewer title={title} url={url!} onClose={() => setShown(undefined)} returnFocusTo={card} />
      )}
      {kind === 'image' && <ImageViewer title={title} url={url!} {...propsFor('viewer')} returnFocusTo={card} />}
      {kind === 'markdown' && (
        <Viewer
          title={title}
          {...propsFor('viewer')}
          returnFocusTo={card}
          tools={
            beside && (
              <Button variant="ghost" className="px-3" onClick={() => setShown('edit')}>
                <Pencil data-icon="inline-start" />
                {t('Edit')}
              </Button>
            )
          }
        >
          <div
            role="region"
            aria-label="Text"
            tabIndex={0}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset md:p-6"
          >
            <div className="mx-auto max-w-[70ch]">
              <Markdown>{body!}</Markdown>
            </div>
          </div>
        </Viewer>
      )}
      {beside && (
        <>
          <MaterialDialog {...propsFor('edit')} beside={beside} material={material} returnFocusTo={menu} />
          <DeleteDialog
            {...propsFor('delete')}
            returnFocusTo={menu}
            title={`Delete “${title}”?`}
            action={`Delete ${kind === 'pdf' ? 'PDF' : WHAT[kind].toLowerCase()}`}
            onDelete={() => deleteMaterial(material.id)}
            onDeleted={onGone}
          >
            {kind === 'pdf' || kind === 'image' ? 'Its file is deleted too. ' : ''}
            {t("This can't be undone.")}
          </DeleteDialog>
        </>
      )}
    </li>
  )
}
