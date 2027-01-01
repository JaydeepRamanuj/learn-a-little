'use client'

import { useT } from '@/components/shell/words'
import { useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { FormMessage } from '@/components/form-message'
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@/components/ui/combobox'
import { useSave } from '@/hooks/use-save'
import { zoneLabel, zoneMatches, zoneName, zonesWith } from '@/lib/progress/zones'
import { saveTimeZone } from '@/server/settings'

export function TimeZoneChoice({ current }: { current: string | null }) {
  const t = useT()
  // A ref too: the list closes in the same moment as something is chosen, and then needs to know what.
  const start = current && zoneName(current)
  const chosen = useRef(start)
  const [value, setValue] = useState(start)
  const [typed, setTyped] = useState(value ? zoneLabel(value) : '')
  const zones = useMemo(() => zonesWith(current), [current])
  const { save, pending, message } = useSave()

  const show = (zone: string | null) => {
    chosen.current = zone
    setValue(zone)
    setTyped(zone ? zoneLabel(zone) : '')
  }
  // What was typed and not chosen would look as if it counted.
  const tidy = () => setTyped(chosen.current ? zoneLabel(chosen.current) : '')

  const choose = (zone: string) => {
    const before = chosen.current
    show(zone)
    save(
      async () => {
        let saved = false
        try {
          const result = await saveTimeZone(zone)
          saved = result.ok
          return result
        } finally {
          if (!saved) show(before)
        }
      },
      () => void toast.success(t('Your days now follow {zone}', { zone: zoneLabel(zone) })),
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <Combobox
        items={zones}
        value={value}
        inputValue={typed}
        itemToStringLabel={zoneLabel}
        filter={zoneMatches}
        onInputValueChange={setTyped}
        onOpenChange={(open) => {
          if (!open) tidy()
        }}
        onValueChange={(zone) => {
          // Emptying the box is how someone starts to type another one.
          if (zone && zone !== chosen.current) choose(zone)
        }}
      >
        <ComboboxInput
          aria-labelledby="time-zone"
          aria-describedby="time-zone-about"
          placeholder={t('Type a city or country')}
          disabled={pending}
          onBlur={tidy}
          className="max-w-90"
        />
        <ComboboxContent>
          <ComboboxEmpty className="px-3 py-4 text-base">
            {t('No time zone found. Try the largest city near you.')}
          </ComboboxEmpty>
          <ComboboxList>
            {(zone: string) => (
              <ComboboxItem key={zone} value={zone}>
                {zoneLabel(zone)}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      <FormMessage>{message}</FormMessage>
    </div>
  )
}
