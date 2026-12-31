'use client'

import { useOptimistic } from 'react'
import { FormMessage } from '@/components/form-message'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { usePrefs } from '@/components/shell/prefs'
import { useSave } from '@/hooks/use-save'
import { isEasy, SIZES, withEasy, type Prefs, type Size } from '@/lib/prefs'
import { savePrefs, saveSpeed } from '@/server/settings'

const SIZE_NAMES: Record<Size, string> = { m: 'Standard', l: 'Large', xl: 'Largest' }
const SPEEDS = ['0.75', '1', '1.25', '1.5']

type Flag = 'iconLabels' | 'highContrast' | 'simpleView' | 'captions' | 'readAloud' | 'keepScreenOn' | 'lessMotion'
const FLAGS: { key: Flag; name: string; about: string }[] = [
  { key: 'iconLabels', name: 'Words on buttons', about: 'Show a name beside every icon' },
  { key: 'highContrast', name: 'Stronger contrast', about: 'Darker lines and grey text' },
  { key: 'simpleView', name: 'Simple view', about: 'Only what you need to watch, take notes and review' },
  { key: 'captions', name: 'Captions', about: 'What is said, shown on the video' },
  { key: 'readAloud', name: 'Read aloud', about: 'A Listen button on notes and questions' },
  { key: 'keepScreenOn', name: 'Keep screen on', about: 'While a video is playing' },
  { key: 'lessMotion', name: 'Less movement', about: 'Turns off animations' },
]

/** How the app looks and behaves for this person, on every device. Each choice applies at once. */
export function DisplayChoice({ speed }: { speed: number }) {
  // The settings as the server has them, and what was just chosen while it is being saved. A failed save goes back.
  const [prefs, choose] = useOptimistic(usePrefs(), (now: Prefs, change: Partial<Prefs>) => ({ ...now, ...change }))
  const [rate, chooseRate] = useOptimistic(speed)
  const { save, message } = useSave()
  const keep = (change: Partial<Prefs>) =>
    save(async () => {
      choose(change)
      return savePrefs(change)
    })
  const easy = isEasy(prefs)

  return (
    <div className="flex flex-col">
      <p className="mb-3 text-muted-foreground">Kept for you, on every device you sign in on</p>
      <div className="mb-1 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-brand-soft p-3">
        <p className="min-w-52 flex-1">
          <span className="block font-semibold">Easy mode</span>
          <span className="text-sm">Large text and buttons, words on icons, captions, read aloud, simple view</span>
        </p>
        <Button onClick={() => keep(withEasy(prefs, !easy))} aria-label={`Turn ${easy ? 'off' : 'on'} easy mode`}>
          {easy ? 'Turn off' : 'Turn on'}
        </Button>
      </div>
      <Row name="Text size" about="All words in the app">
        <Choice
          label="Text size"
          value={prefs.textSize}
          options={SIZES.map((size) => [size, SIZE_NAMES[size]])}
          onChoose={(textSize) => keep({ textSize: textSize as Size })}
        />
      </Row>
      <Row name="Button size" about="Buttons, switches and the video timeline">
        <Choice
          label="Button size"
          value={prefs.controlSize}
          options={SIZES.map((size) => [size, SIZE_NAMES[size]])}
          onChoose={(controlSize) => keep({ controlSize: controlSize as Size })}
        />
      </Row>
      {FLAGS.map(({ key, name, about }) => (
        <Row key={key} name={name} about={about}>
          <Switch aria-label={name} checked={prefs[key]} onCheckedChange={(on) => keep({ [key]: on })} />
        </Row>
      ))}
      <Row name="Video speed" about="How fast every episode starts">
        <Choice
          label="Video speed"
          value={String(rate)}
          options={SPEEDS.map((one) => [one, `${one}×`])}
          onChoose={(wanted) =>
            save(async () => {
              chooseRate(Number(wanted))
              return saveSpeed(Number(wanted))
            })
          }
        />
      </Row>
      <FormMessage>{message}</FormMessage>
    </div>
  )
}

function Row({ name, about, children }: { name: string; about: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b py-3 last-of-type:border-b-0">
      <p className="min-w-44 flex-1">
        <span className="block font-semibold">{name}</span>
        <span className="text-sm text-muted-foreground">{about}</span>
      </p>
      {children}
    </div>
  )
}

function Choice({
  label,
  value,
  options,
  onChoose,
}: {
  label: string
  value: string
  options: string[][]
  onChoose: (value: string) => void
}) {
  return (
    <ToggleGroup
      aria-label={label}
      variant="outline"
      className="flex-wrap"
      value={[value]}
      onValueChange={([chosen]) => {
        // Pressing the chosen one again keeps it.
        if (chosen) onChoose(chosen)
      }}
    >
      {options.map(([key, name]) => (
        <ToggleGroupItem key={key} value={key!}>
          {name}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
