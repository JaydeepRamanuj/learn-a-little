'use client'

import { useRef, useState, type RefObject } from 'react'
import { Problem, Viewer, ZoomArea, ZoomButtons } from './viewer'

interface Props {
  title: string
  url: string
  open: boolean
  onOpenChange: (open: boolean) => void
  returnFocusTo?: RefObject<HTMLElement | null>
}

/** A picture, whole at first. */
export function ImageViewer(props: Props) {
  const [zoom, setZoom] = useState(1)
  const [broken, setBroken] = useState(false)
  const area = useRef<HTMLDivElement>(null)
  return (
    <Viewer
      {...props}
      onOpenChange={(open) => {
        setZoom(1)
        setBroken(false)
        props.onOpenChange(open)
      }}
      tools={!broken && <ZoomButtons zoom={zoom} onZoom={setZoom} />}
    >
      {broken ? (
        <Problem>This picture didn&apos;t load. Check your connection, then open it again.</Problem>
      ) : (
        <ZoomArea zoom={zoom} label="Picture" area={area} className="h-full">
          {/* eslint-disable-next-line @next/next/no-img-element -- straight from storage, not through our own server */}
          <img
            src={props.url}
            alt={props.title}
            className="w-full object-contain"
            style={{ height: `${zoom * 100}%` }}
            onError={() => setBroken(true)}
          />
        </ZoomArea>
      )}
    </Viewer>
  )
}
