import Link from 'next/link'
import { buttonVariants } from '@/components/ui/button'

export default function NotFound() {
  return (
    <main className="mx-auto flex max-w-310 flex-col items-start gap-4 px-4 py-16 md:px-6">
      <h1>This page doesn&apos;t exist</h1>
      <p className="text-muted-foreground">It may have been deleted, or the address may be mistyped.</p>
      <Link href="/" className={buttonVariants()}>
        Go to the library
      </Link>
    </main>
  )
}
