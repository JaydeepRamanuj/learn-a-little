'use client'

import { useT } from '@/components/shell/words'
import { Volume2 } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { usePrefs } from '@/components/shell/prefs'
import { Button } from '@/components/ui/button'
import { speechLanguage } from '@/lib/speech-language'

const never = () => () => {}
const canSpeak = () => 'speechSynthesis' in window

/** Reads a text out in the browser's own voice. Only for those who asked for it, and only where the browser can. */
export function ListenButton({ text, what, className }: { text: string; what: string; className?: string }) {
  const t = useT()
  const { readAloud } = usePrefs()
  const able = useSyncExternalStore(never, canSpeak, () => false)
  if (!readAloud || !able || !text.trim()) return null
  return (
    <Button
      variant="outline"
      className={className}
      aria-label={t('Listen to {what}', { what })}
      onClick={() => {
        // Not over the video.
        document.querySelectorAll<HTMLMediaElement>('video, audio').forEach((playing) => playing.pause())
        window.speechSynthesis.cancel()
        const said = new SpeechSynthesisUtterance(text)
        said.lang = speechLanguage(text)
        window.speechSynthesis.speak(said)
      }}
    >
      <Volume2 />
      {t('Listen')}
    </Button>
  )
}
