import { differenceInCalendarDays } from 'date-fns'
import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { Suspense } from 'react'
import Link from 'next/link'
import { PasswordChange, UsernameChoice } from '@/components/settings/account'
import { ClaudeAccess } from '@/components/settings/claude-access'
import { InstallChoice } from '@/components/shell/install'
import { GoalChoice } from '@/components/settings/goal-choice'
import { NotSaved, OfflineEpisodes } from '@/components/settings/offline-episodes'
import { StorageMeter, StorageMeterWaiting } from '@/components/settings/storage-meter'
import { ThemeChoice } from '@/components/settings/theme-choice'
import { TimeZoneChoice } from '@/components/settings/time-zone-choice'
import { TypingChoice } from '@/components/settings/typing-choice'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { dayIn } from '@/lib/progress/day'
import { listSeries } from '@/server/library'
import { currentSettings, currentUsername, isAppOwner, requirePerson } from '@/server/person'
import { storageReport } from '@/server/storage-usage'
import { workingTokens } from '@/server/token-rows'

export const metadata: Metadata = { title: 'Settings' }

export default async function SettingsPage() {
  await requirePerson()
  const [{ timeZone, pauseWhileTyping, weeklyGoalMinutes }, isOwner, username] = await Promise.all([
    currentSettings(),
    isAppOwner(),
    currentUsername(),
  ])
  return (
    <div className="max-w-190">
      <h1 className="mb-6">Settings</h1>
      <div className="flex flex-col gap-4">
        <NotSaved />
        <Section id="account" title="Account">
          <div className="flex flex-col gap-6">
            <UsernameChoice current={username} />
            <PasswordChange />
          </div>
        </Section>
        {isOwner && (
          <Section id="people" title="People">
            <p className="mb-3.5 text-muted-foreground">Invite codes, and the accounts made with them.</p>
            <Link href="/people" className={cn(buttonVariants({ variant: 'outline' }))}>
              Manage people
            </Link>
          </Section>
        )}
        {isOwner && (
          <Section id="storage" title="Storage">
            {/* The storage provider may take a while to answer. The rest doesn't wait for it. */}
            <Suspense fallback={<StorageMeterWaiting />}>
              <Storage />
            </Suspense>
          </Section>
        )}
        <Section id="offline" title="Offline episodes">
          <OfflineEpisodes />
        </Section>
        <Section id="install" title="Install app">
          <InstallChoice />
        </Section>
        <Section id="theme" title="Theme">
          <p className="mb-3.5 text-muted-foreground">Dark is easier on the eyes at night</p>
          <ThemeChoice />
        </Section>
        <Section id="typing" title="Pause while typing">
          <TypingChoice current={pauseWhileTyping} />
        </Section>
        <Section id="goal" title="Weekly goal">
          <GoalChoice current={weeklyGoalMinutes} />
        </Section>
        <Section id="time-zone" title="Time zone">
          <p id="time-zone-about" className="mb-3.5 text-muted-foreground">
            Decides which day your watching counts for
          </p>
          <TimeZoneChoice current={timeZone} />
        </Section>
        <Section id="claude" title="Claude">
          <p className="mb-3.5 text-muted-foreground">
            Claude can read your notes and transcripts, and write quizzes. It can&rsquo;t change your videos or notes. A
            token lets it in.
          </p>
          <Claude timeZone={timeZone} />
        </Section>
      </div>
    </div>
  )
}

async function Storage() {
  const now = new Date()
  return <StorageMeter report={await storageReport(now)} now={now} />
}

async function Claude({ timeZone }: { timeZone: string | null }) {
  const [tokens, prompt, asked] = await Promise.all([workingTokens(), quizPrompt(), headers()])
  const today = dayIn(timeZone, new Date())
  const lastUse = (at: string | null) => {
    if (!at) return 'Never used'
    const days = differenceInCalendarDays(today, dayIn(timeZone, new Date(at)))
    return `Last used ${days < 1 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`}`
  }
  const host = asked.get('x-forwarded-host') ?? asked.get('host')
  return (
    <ClaudeAccess
      tokens={tokens.map(({ lastUsedAt, ...token }) => ({ ...token, lastUse: lastUse(lastUsedAt) }))}
      address={`${asked.get('x-forwarded-proto') ?? 'http'}://${host}/api/mcp`}
      prompt={prompt}
    />
  )
}

/** About the episode someone watched last, because that is the one they will want to be asked about. */
async function quizPrompt() {
  const episodes = (await listSeries()).flatMap((series) =>
    series.episodes.map((episode) => ({ title: episode.title, series: series.title, at: episode.recordedAt })),
  )
  const last = episodes.toSorted((a, b) => Date.parse(b.at ?? '1970') - Date.parse(a.at ?? '1970'))[0]
  return last
    ? `Write a quiz for “${last.title}” from “${last.series}” in Learn-a-little.`
    : 'Which episodes are there in Learn-a-little?'
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id}>
      {/* A list or a focus ring may reach over the edge. */}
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
