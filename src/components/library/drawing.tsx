import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

const MAIN = 'var(--art-main)'
const ACCENT = 'var(--art-accent)'

/** Rounded, so that the server and the browser write the same number. */
const r = (value: number) => Math.round(value * 100) / 100

/** Numbers between 0 and 1 that look random but are the same each time. */
function sequence(seed: number) {
  let last = seed
  return () => (last = (last * 16807) % 2147483647) / 2147483647
}

const DRAWINGS: Record<string, () => ReactNode> = {
  arcs() {
    const x = [34, 82, 128, 172, 220, 268]
    const links = [
      [1, 5],
      [0, 1.5],
      [2, 2.5],
      [3, 1.2],
      [5, 1.8],
    ] as const
    return (
      <>
        {x.map((at, i) => (
          <rect key={at} x={at - 15} y="118" width="30" height="13" rx="6.5" fill={i === 4 ? ACCENT : MAIN} />
        ))}
        {links.map(([to, width]) => {
          const middle = (220 + x[to]!) / 2
          const height = r(Math.abs(220 - x[to]!) * 0.62)
          return (
            <path
              key={to}
              d={`M220 111Q${middle} ${r(111 - height)} ${x[to]} 111`}
              fill="none"
              stroke={ACCENT}
              strokeWidth={width}
              strokeLinecap="round"
            />
          )
        })}
      </>
    )
  },
  net() {
    const layers: Array<[number, number[]]> = [
      [70, [50, 90, 130]],
      [130, [35, 72, 108, 145]],
      [190, [35, 72, 108, 145]],
      [250, [70, 110]],
    ]
    return (
      <>
        {layers.slice(0, -1).flatMap(([x, from], i) =>
          from.flatMap((y, a) =>
            layers[i + 1]![1].map((to, b) => {
              const strong = (a + b + i) % 5 === 0
              return (
                <path
                  key={`${x}-${y}-${to}`}
                  d={`M${x} ${y}L${layers[i + 1]![0]} ${to}`}
                  stroke={strong ? ACCENT : MAIN}
                  strokeWidth={strong ? 2.5 : 1}
                  opacity={strong ? 1 : 0.35}
                />
              )
            }),
          ),
        )}
        {layers.flatMap(([x, all]) => all.map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="9" fill={MAIN} />))}
      </>
    )
  },
  tokens: () =>
    [
      [30, 58, 54],
      [90, 58, 86],
      [182, 58, 40],
      [228, 58, 62],
      [30, 98, 92],
      [128, 98, 34],
      [168, 98, 72],
      [246, 98, 44],
    ].map(([x, y, width], i) => (
      <rect key={i} x={x} y={y} width={width} height="28" rx="7" fill={i % 3 === 1 ? ACCENT : MAIN} />
    )),
  scatter() {
    const next = sequence(7816)
    return [
      [80, 60],
      [215, 70],
      [150, 125],
    ].flatMap(([x, y], i) =>
      Array.from({ length: 11 }, (_, j) => (
        <circle
          key={`${i}-${j}`}
          cx={r(x! + (next() - 0.5) * 66)}
          cy={r(y! + (next() - 0.5) * 46)}
          r={r(3.5 + next() * 3)}
          fill={i === 1 ? ACCENT : MAIN}
          opacity={r(0.6 + next() * 0.4)}
        />
      )),
    )
  },
  stack: () =>
    [0, 1, 2, 3, 4].map((i) => (
      <path
        key={i}
        d={`M160 ${32 + i * 20}l84 24-84 24-84-24z`}
        fill={i === 2 ? ACCENT : MAIN}
        opacity={i === 2 ? 1 : r(0.35 + i * 0.13)}
        stroke="var(--art-ground)"
        strokeWidth="3"
      />
    )),
  curve: () => (
    <g fill="none" strokeLinecap="round">
      <path d="M40 40C80 128 120 118 150 126S230 140 286 141" stroke={MAIN} strokeWidth="6" />
      <path d="M40 62C90 140 130 112 180 120S250 96 286 78" stroke={ACCENT} strokeWidth="4" strokeDasharray="1 11" />
    </g>
  ),
  fork: () => (
    <>
      <path
        d="M40 90H130C160 90 165 48 200 48H280M130 90C160 90 165 132 200 132H280"
        fill="none"
        stroke={MAIN}
        strokeWidth="6"
        strokeLinecap="round"
      />
      <circle cx="130" cy="90" r="13" fill={MAIN} />
      <circle cx="280" cy="48" r="12" fill={ACCENT} />
      <circle cx="280" cy="132" r="12" fill={MAIN} opacity="0.45" />
    </>
  ),
  loop: () => (
    <>
      <g fill="none" stroke={MAIN} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M160 36a54 54 0 1 1-50 34" />
        <path d="M95 78l13-14 14 13" />
      </g>
      <circle cx="160" cy="90" r="19" fill={ACCENT} />
    </>
  ),
  wave: () =>
    Array.from({ length: 29 }, (_, i) => {
      const height = r(14 + Math.abs(Math.sin(i * 0.55) * Math.cos(i * 0.21)) * 92)
      return (
        <rect
          key={i}
          x={r(20 + i * 9.8)}
          y={r(90 - height / 2)}
          width="5"
          height={height}
          rx="2.5"
          fill={i < 11 ? ACCENT : MAIN}
        />
      )
    }),
}
const NAMES = Object.keys(DRAWINGS)

/** Stands in for a cover or a picture. The same id always gets the same drawing. */
export function Drawing({ id, className }: { id: string; className?: string }) {
  let sum = 0
  for (const letter of id) sum = (sum * 31 + letter.codePointAt(0)!) >>> 0
  const name = NAMES[sum % NAMES.length]!
  return (
    <svg
      viewBox="0 0 320 180"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      data-art={name}
      className={cn('size-full', className)}
    >
      <rect width="320" height="180" fill="var(--art-ground)" />
      {DRAWINGS[name]!()}
    </svg>
  )
}

/** The picture chosen for a series or an episode, or its drawing when there is none. */
export function PictureOr({ url, id, lazy = false }: { url: string | null; id: string; lazy?: boolean }) {
  return url ? (
    // Straight from storage: next/image would send it through our own server.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" loading={lazy ? 'lazy' : undefined} className="size-full object-cover" />
  ) : (
    <Drawing id={id} />
  )
}
