import { getT } from '@/server/words'
import { differenceInCalendarDays } from 'date-fns'
import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { Suspense } from 'react'
import Link from 'next/link'
import { PasswordChange, UsernameChoice } from '@/components/settings/account'
import { ClaudeAccess } from '@/components/settings/claude-access'
import { DisplayChoice } from '@/components/settings/display-choice'
import { InstallChoice } from '@/components/shell/install'
import { GoalChoice } from '@/components/settings/goal-choice'
import { NotSaved, OfflineEpisodes } from '@/components/settings/offline-episodes'
import { Profile } from '@/components/settings/profile'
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
  const t = await getT()
  const person = await requirePerson()
  const [{ timeZone, pauseWhileTyping, weeklyGoalMinutes, speed, displayName, avatar }, isOwner, username] =
    await Promise.all([currentSettings(), isAppOwner(), currentUsername()])
  return (
    <div className="max-w-190 xl:max-w-240">
      <h1 className="mb-6">{t('Settings')}</h1>
      <div className="xl:grid xl:grid-cols-[12rem_minmax(0,1fr)] xl:items-start xl:gap-8">
        <nav aria-label={t('Parts of Settings')} className="sticky top-21 max-xl:hidden">
          <ul className="flex flex-col gap-1">
            {[
              ['profile', t('Your profile')],
              ['account', t('Account')],
              ['display', t('Display and ease')],
              ...(isOwner ? [['people', t('People')]] : []),
              ...(isOwner ? [['storage', t('Storage')]] : []),
              ['offline', t('Offline episodes')],
              ['install', t('Install app')],
              ['theme', t('Theme')],
              ['typing', t('Pause while typing')],
              ['goal', t('Weekly goal')],
              ['time-zone', t('Time zone')],
              ['claude', t('Claude')],
            ].map(([id, title]) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  className="flex min-h-(--control) items-center rounded-lg px-3 font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  {title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex flex-col gap-4">
          <NotSaved />
          <Section id="profile" title={t('Your profile')}>
            <Profile name={displayName} email={person.email} avatar={avatar} />
          </Section>
          <Section id="account" title={t('Account')}>
            <div className="flex flex-col gap-6">
              <UsernameChoice current={username} />
              <PasswordChange />
            </div>
          </Section>
          <Section id="display" title={t('Display and ease of use')}>
            <DisplayChoice speed={speed} />
          </Section>
          {isOwner && (
            <Section id="people" title={t('People')}>
              <p className="mb-3.5 text-muted-foreground">{t('Invite codes, and the accounts made with them.')}</p>
              <Link href="/people" className={cn(buttonVariants({ variant: 'outline' }))}>
                {t('Manage people')}
              </Link>
            </Section>
          )}
          {isOwner && (
            <Section id="storage" title={t('Storage')}>
              {/* The storage provider may take a while to answer. The rest doesn't wait for it. */}
              <Suspense fallback={<StorageMeterWaiting />}>
                <Storage />
              </Suspense>
            </Section>
          )}
          <Section id="offline" title={t('Offline episodes')}>
            <OfflineEpisodes />
          </Section>
          <Section id="install" title={t('Install app')}>
            <InstallChoice />
          </Section>
          <Section id="theme" title={t('Theme')}>
            <p className="mb-3.5 text-muted-foreground">{t('Dark is easier on the eyes at night')}</p>
            <ThemeChoice />
          </Section>
          <Section id="typing" title={t('Pause while typing')}>
            <TypingChoice current={pauseWhileTyping} />
          </Section>
          <Section id="goal" title={t('Weekly goal')}>
            <GoalChoice current={weeklyGoalMinutes} />
          </Section>
          <Section id="time-zone" title={t('Time zone')}>
            <p id="time-zone-about" className="mb-3.5 text-muted-foreground">
              {t('Decides which day your watching counts for')}
            </p>
            <TimeZoneChoice current={timeZone} />
          </Section>
          <Section id="claude" title={t('Claude')}>
            <p className="mb-3.5 text-muted-foreground">
              {t(
                'Claude can read your notes and transcripts, and write quizzes. It can’t change your videos or notes. A token lets it in.',
              )}
            </p>
            <Claude timeZone={timeZone} />
          </Section>
        </div>
      </div>
    </div>
  )
}

async function Storage() {
  const now = new Date()
  return <StorageMeter report={await storageReport(now)} now={now} />
}

async function Claude({ timeZone }: { timeZone: string | null }) {
  const t = await getT()
  const [tokens, prompt, asked] = await Promise.all([workingTokens(), quizPrompt(), headers()])
  const today = dayIn(timeZone, new Date())
  const lastUse = (at: string | null) => {
    if (!at) return t('Never used')
    const days = differenceInCalendarDays(today, dayIn(timeZone, new Date(at)))
    if (days < 1) return t('Last used today')
    return days === 1 ? t('Last used yesterday') : t('Last used {days} days ago', { days })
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
          <h2 id={id} className="mb-1 scroll-mt-24">
            {title}
          </h2>
          {children}
        </CardContent>
      </Card>
    </section>
  )
}
