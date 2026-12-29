import { cn } from '@/lib/utils'

/** A progress rail with a note above it and an unclear moment: the app's learning strip, made small. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 34 26" aria-hidden="true" className={cn('overflow-visible', className)}>
      <rect x="1" y="14" width="32" height="5" rx="2.5" className="fill-border" />
      <rect x="1" y="14" width="20" height="5" rx="2.5" className="fill-primary" />
      <rect x="8" y="3" width="4" height="8" rx="2" className="fill-primary" />
      <rect x="17.6" y="-0.4" width="7" height="7" rx="1.6" transform="rotate(45 21 3)" className="fill-mark" />
    </svg>
  )
}

export function Logo() {
  return (
    <span className="flex items-center gap-2 text-[25px] leading-none font-bold tracking-[-0.025em]">
      <LogoMark className="h-6.5 w-8.5" />
      Learn-a-little
    </span>
  )
}
