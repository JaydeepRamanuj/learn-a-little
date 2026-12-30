import { differenceInCalendarDays } from 'date-fns'
import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { Codes } from '@/components/people/codes'
import { PeopleList } from '@/components/people/people-list'
import { Card, CardContent } from '@/components/ui/card'
import { dayIn } from '@/lib/progress/day'
import { codeList, peopleList } from '@/server/people-rows'
import { currentSettings, isAppOwner, requirePerson } from '@/server/person'

export const metadata: Metadata = { title: 'People' }

export default async function PeoplePage() {
  await requirePerson()
  if (!(await isAppOwner())) notFound()
  const now = new Date()
  const [codes, people, { timeZone }, asked] = await Promise.all([
    codeList(now),
    peopleList(),
    currentSettings(),
    headers(),
  ])
  const origin = `${asked.get('x-forwarded-proto') ?? 'http'}://${asked.get('x-forwarded-host') ?? asked.get('host')}`
  const today = dayIn(timeZone, now)
  const daysFrom = (at: string) => differenceInCalendarDays(dayIn(timeZone, new Date(at)), today)
  const ends = (at: string) => {
    const days = daysFrom(at)
    if (Date.parse(at) <= now.getTime()) return 'ended'
    return days < 1 ? 'ends today' : days === 1 ? 'ends tomorrow' : `ends in ${days} days`
  }
  const joined = (at: string) => {
    const days = -daysFrom(at)
    return days < 1 ? 'joined today' : days === 1 ? 'joined yesterday' : `joined ${days} days ago`
  }
  return (
    <div className="max-w-190">
      <h1 className="mb-2">People</h1>
      <p className="mb-6 text-muted-foreground">
        Everyone has a library of their own. You run the app, but you don&rsquo;t see what they keep.
      </p>
      <div className="flex flex-col gap-4">
        <Section id="codes" title="Invite codes">
          <p className="mb-3.5 text-muted-foreground">A code lets someone make an account.</p>
          <Codes
            origin={origin}
            codes={codes.map(({ id, note, uses, maxUses, state, expiresAt }) => ({
              id,
              note,
              uses,
              maxUses,
              state,
              ends: ends(expiresAt),
            }))}
          />
        </Section>
        <Section id="people" title="People">
          <PeopleList
            origin={origin}
            people={people.map(({ joinedAt, ...person }) => ({ ...person, joined: joined(joinedAt) }))}
          />
        </Section>
      </div>
    </div>
  )
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <Card className="overflow-visible text-base [--card-spacing:--spacing(5.5)]">
        <CardContent>
          <h2 id={id} className="mb-1">
            {title}
          </h2>
          {children}
        </CardContent>
      </Card>
    </section>
  )
}
