import type { Metadata } from 'next'
import { Suspense } from 'react'
import { StorageMeter, StorageMeterWaiting } from '@/components/settings/storage-meter'
import { ThemeChoice } from '@/components/settings/theme-choice'
import { TimeZoneChoice } from '@/components/settings/time-zone-choice'
import { TypingChoice } from '@/components/settings/typing-choice'
import { Card, CardContent } from '@/components/ui/card'
import { currentSettings, requirePerson } from '@/server/person'
import { storageReport } from '@/server/storage-usage'

export const metadata: Metadata = { title: 'Settings' }

export default async function SettingsPage() {
  await requirePerson()
  const { timeZone, pauseWhileTyping } = await currentSettings()
  return (
    <div className="max-w-190">
      <h1 className="mb-6">Settings</h1>
      <div className="flex flex-col gap-4">
        <Section id="storage" title="Storage">
          {/* The storage provider may take a while to answer. The rest doesn't wait for it. */}
          <Suspense fallback={<StorageMeterWaiting />}>
            <Storage />
          </Suspense>
        </Section>
        <Section id="theme" title="Theme">
          <p className="mb-3.5 text-muted-foreground">Dark is easier on the eyes at night</p>
          <ThemeChoice />
        </Section>
        <Section id="typing" title="Pause while typing">
          <TypingChoice current={pauseWhileTyping} />
        </Section>
        <Section id="time-zone" title="Time zone">
          <p id="time-zone-about" className="mb-3.5 text-muted-foreground">
            Decides which day your watching counts for
          </p>
          <TimeZoneChoice current={timeZone} />
        </Section>
      </div>
    </div>
  )
}

async function Storage() {
  const now = new Date()
  return <StorageMeter report={await storageReport(now)} now={now} />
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
