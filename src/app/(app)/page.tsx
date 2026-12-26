import { LogoMark } from '@/components/shell/logo'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { requirePerson } from '@/server/person'

export default async function LibraryPage() {
  await requirePerson()
  return (
    <>
      <h1>Library</h1>
      <Empty className="mt-6 rounded-xl border border-dashed bg-card py-16">
        <EmptyHeader>
          <EmptyMedia>
            <LogoMark className="h-12 w-16" />
          </EmptyMedia>
          <EmptyTitle className="text-xl font-semibold">Your library is empty</EmptyTitle>
          <EmptyDescription className="text-base">
            Series you add will be here, ready to continue where you stopped.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    </>
  )
}
