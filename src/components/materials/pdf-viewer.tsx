'use client'

import { LoaderCircle } from 'lucide-react'
import type { PDFDocumentLoadingTask, PDFPageProxy } from 'pdfjs-dist'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { PDF_REFUSED } from '@/lib/storage/types'
import { Problem, Viewer, ZoomArea, ZoomButtons } from './viewer'
import './pdf-text.css'

/** The build for older browsers: the other one needs an iPhone from this year. Fetched when the first PDF is opened. */
async function loadPdfjs() {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/legacy/build/pdf.worker.min.mjs',
    import.meta.url,
  ).toString()
  return pdfjs
}

type State = { pages: PDFPageProxy[] } | { problem: string } | null

/** All pages below each other. Only a dialog that is open may hold one: the PDF is fetched as soon as it is there. */
export function PdfViewer({
  title,
  url,
  onClose,
  returnFocusTo,
}: {
  title: string
  url: string
  onClose: () => void
  returnFocusTo?: RefObject<HTMLElement | null>
}) {
  const [state, setState] = useState<State>(null)
  const [zoom, setZoom] = useState(1)
  const area = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const gone = new AbortController()
    let task: PDFDocumentLoadingTask | undefined
    async function read(): Promise<State> {
      let data: ArrayBuffer
      let pdfjs: Awaited<ReturnType<typeof loadPdfjs>>
      try {
        // Not by pdf.js, which would ask for it in pieces, and wouldn't tell a refusal from a lost connection.
        const [answer, library] = await Promise.all([fetch(url, { signal: gone.signal }), loadPdfjs()])
        if (answer.status === 401) return { problem: PDF_REFUSED }
        if (!answer.ok) throw new Error(`Storage answered ${answer.status}`)
        data = await answer.arrayBuffer()
        pdfjs = library
      } catch {
        return { problem: "This PDF didn't load. Check your connection, then open it again." }
      }
      if (gone.signal.aborted) return null
      try {
        task = pdfjs.getDocument({
          data,
          cMapUrl: '/pdfjs/cmaps/',
          cMapPacked: true,
          standardFontDataUrl: '/pdfjs/standard_fonts/',
          wasmUrl: '/pdfjs/wasm/',
          iccUrl: '/pdfjs/iccs/',
        })
        const document = await task.promise
        // Every page's size is needed at once, so that nothing jumps while scrolling.
        const numbers = Array.from({ length: document.numPages }, (_, index) => index + 1)
        return { pages: await Promise.all(numbers.map((number) => document.getPage(number))) }
      } catch (error) {
        return {
          problem:
            (error as Error).name === 'PasswordException'
              ? 'This PDF needs a password, so it can’t be opened here.'
              : 'This PDF can’t be read. It may be damaged.',
        }
      }
    }
    void read().then((next) => !gone.signal.aborted && setState(next))
    return () => {
      gone.abort()
      void task?.destroy()
    }
  }, [url])

  const pages = state && 'pages' in state ? state.pages : undefined
  return (
    <Viewer
      open
      onOpenChange={(open) => !open && onClose()}
      title={title}
      returnFocusTo={returnFocusTo}
      tools={pages && <ZoomButtons zoom={zoom} onZoom={setZoom} />}
    >
      {state && 'problem' in state ? (
        <Problem>{state.problem}</Problem>
      ) : pages ? (
        <ZoomArea zoom={zoom} label="Pages" area={area} className="space-y-3 p-2 md:p-4">
          {pages.map((page) => (
            <Page key={page.pageNumber} page={page} count={pages.length} area={area} />
          ))}
        </ZoomArea>
      ) : (
        <div role="status" aria-label="Loading the PDF" className="grid flex-1 place-items-center">
          <LoaderCircle className="size-9 animate-spin text-muted-foreground motion-reduce:animate-none" />
        </div>
      )}
    </Viewer>
  )
}

/** Phones give up on pictures with more pixels than this. pdf.js's own viewer has the same limit. */
const MOST_PIXELS = 5_242_880

/** Drawn when it comes near what can be seen, and given up when it is far away: a phone has little memory. */
function Page({ page, count, area }: { page: PDFPageProxy; count: number; area: RefObject<HTMLDivElement | null> }) {
  const [near, setNear] = useState(false)
  /** As wide as it is on the screen. */
  const [width, setWidth] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const picture = useRef<HTMLDivElement>(null)
  const text = useRef<HTMLDivElement>(null)
  const { width: ownWidth, height: ownHeight } = page.getViewport({ scale: 1 })

  useEffect(() => {
    const { current } = box
    if (!current) return
    const seen = new IntersectionObserver(([entry]) => setNear(entry!.isIntersecting), {
      root: area.current,
      rootMargin: '100% 0px',
    })
    const sized = new ResizeObserver(([entry]) => setWidth(Math.round(entry!.contentRect.width)))
    seen.observe(current)
    sized.observe(current)
    return () => {
      seen.disconnect()
      sized.disconnect()
    }
  }, [area])

  useEffect(() => {
    if (!near) picture.current?.replaceChildren()
  }, [near])

  useEffect(() => {
    if (!near || !width) return
    const scale = width / ownWidth
    const sharp = Math.min(window.devicePixelRatio || 1, Math.sqrt(MOST_PIXELS / (width * scale * ownHeight)))
    const viewport = page.getViewport({ scale: scale * sharp })
    const canvas = document.createElement('canvas')
    canvas.width = Math.floor(viewport.width)
    canvas.height = Math.floor(viewport.height)
    canvas.className = 'size-full'
    canvas.setAttribute('aria-hidden', 'true')
    const drawing = page.render({ canvas, viewport })
    // Cancelling arrives as an error, and a page that can't be drawn stays white.
    drawing.promise.then(
      // The old one stays until then, a little blurred, so that zooming doesn't flicker.
      () => picture.current?.replaceChildren(canvas),
      () => {},
    )

    const words = text.current!
    let cancelled = false
    let layer: { cancel: () => void } | undefined
    void loadPdfjs().then(async ({ TextLayer }) => {
      if (cancelled) return
      words.replaceChildren()
      words.style.setProperty('--total-scale-factor', String(scale))
      const made = new TextLayer({
        textContentSource: page.streamTextContent(),
        container: words,
        viewport: page.getViewport({ scale }),
      })
      layer = made
      await made.render().catch(() => {})
    })
    return () => {
      cancelled = true
      drawing.cancel()
      layer?.cancel()
    }
  }, [page, near, width, ownWidth, ownHeight])

  return (
    <div role="group" aria-label={`Page ${page.pageNumber} of ${count}`}>
      <div
        ref={box}
        // Paper is white in the dark too.
        className="relative w-full overflow-hidden bg-white shadow-sm"
        style={{ aspectRatio: `${ownWidth} / ${ownHeight}` }}
      >
        <div ref={picture} className="absolute inset-0" />
        <div ref={text} className="pdf-text" />
      </div>
      <p aria-hidden="true" className="pt-1.5 text-center text-sm text-muted-foreground tabular-nums">
        {page.pageNumber} of {count}
      </p>
    </div>
  )
}
