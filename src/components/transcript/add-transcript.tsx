'use client'

import { AudioLines, FileText } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore, useTransition } from 'react'
import { toast } from 'sonner'
import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { LONGEST_SUBTITLE_FILE } from '@/lib/transcript/fit'
import { forget, listenToEpisode, ListenProblem, piecesDone, type Progress as Done } from '@/lib/transcript/listen'
import { planPieces } from '@/lib/transcript/pieces'
import { addSubtitles, saveTranscribed, type Saved } from '@/server/transcribing'
import { NO_CONNECTION } from '@/hooks/use-save'
import { no, type Result } from '@/server/result'

/** What the owner of an episode may do to give it a transcript. */
export interface Adding {
  episodeId: string
  /** The parts' files, for listening. */
  parts: { url: string; startSeconds: number; durationSeconds: number }[]
  /** Listening uses the admin's Gemini key, so only with Ask. */
  canListen: boolean
  /** The laptop command, for the admin only. */
  command?: string
}

const said = ({ lines, ready }: Saved) =>
  `Transcript added: ${lines} ${lines === 1 ? 'line' : 'lines'}${ready ? ', ready for questions' : ''}`

const nothingToWatch = () => () => {}

/** The empty Transcript tab of someone's own episode. */
export function AddTranscript({ adding }: { adding: Adding }) {
  const { episodeId, parts, canListen, command } = adding
  const router = useRouter()
  const picker = useRef<HTMLInputElement>(null)
  const [problem, setProblem] = useState('')
  const [reading, startReading] = useTransition()
  const [progress, setProgress] = useState<Done | null>(null)
  const [saving, startSaving] = useTransition()
  const running = useRef<AbortController | null>(null)
  const pieces = useMemo(() => planPieces(parts), [parts])
  // What is kept on the device is only there in the browser. Read again after each render that changed it.
  const [, changed] = useReducer((count: number) => count + 1, 0)
  const before = useSyncExternalStore(
    nothingToWatch,
    () => (canListen ? piecesDone(episodeId, pieces) : 0),
    () => 0,
  )
  useEffect(() => () => running.current?.abort(), [])
  useEffect(() => {
    if (!progress) return
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [progress])

  const done = (result: Result<Saved>) => {
    if (!result.ok) return setProblem(result.message)
    toast(said(result.data))
    router.refresh()
  }

  const addFile = (file: File) => {
    setProblem('')
    if (!/\.(srt|vtt)$/i.test(file.name))
      return setProblem('Choose an SRT or VTT file. Those are the usual kinds of subtitles.')
    if (file.size > LONGEST_SUBTITLE_FILE)
      return setProblem('This file is too large for subtitles. Is it the right one?')
    startReading(async () =>
      done(await addSubtitles({ episodeId, file: await file.text() }).catch(() => no(NO_CONNECTION))),
    )
  }

  const listen = async () => {
    setProblem('')
    const controller = new AbortController()
    running.current = controller
    setProgress({ piece: before + 1, pieces: pieces.length, share: before / pieces.length })
    try {
      const lines = await listenToEpisode(episodeId, pieces, { signal: controller.signal, onProgress: setProgress })
      if (!lines.length) {
        forget(episodeId)
        changed()
        return setProblem('No words were heard in it.')
      }
      startSaving(async () => {
        // What was heard stays on the device until it is saved, so saving can be tried again.
        const result = await saveTranscribed({ episodeId, lines }).catch(() => no(NO_CONNECTION))
        if (result.ok) forget(episodeId)
        done(result)
      })
    } catch (error) {
      if (controller.signal.aborted) return
      setProblem(error instanceof ListenProblem ? error.message : 'This didn’t work. Try again; what is done is kept.')
    } finally {
      running.current = null
      setProgress(null)
      changed()
    }
  }

  const busy = reading || saving || !!progress
  return (
    <div className="space-y-4 py-4">
      <p className="text-muted-foreground">
        No transcript yet. Add the subtitles you have{canListen ? ', or let Gemini listen to it' : ''}.
      </p>
      {progress ? (
        <div className="space-y-2">
          <Progress value={Math.round(progress.share * 100)} aria-label="Transcribed" />
          <p role="status" className="text-sm text-muted-foreground">
            Listening{progress.pieces > 1 ? `, piece ${progress.piece} of ${progress.pieces}` : ''}. Keep this tab open.
          </p>
          <Button variant="outline" onClick={() => running.current?.abort()}>
            Stop
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={busy} onClick={() => picker.current?.click()}>
            <FileText data-icon="inline-start" />
            {reading ? 'Adding…' : 'Add a subtitle file'}
          </Button>
          {canListen && (
            <Button variant="outline" disabled={busy} onClick={() => void listen()}>
              <AudioLines data-icon="inline-start" />
              {saving ? 'Saving…' : before ? `Go on transcribing (${before} of ${pieces.length} done)` : 'Transcribe'}
            </Button>
          )}
          {canListen && before > 0 && !saving && (
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => {
                forget(episodeId)
                changed()
              }}
            >
              Start again
            </Button>
          )}
        </div>
      )}
      <input
        ref={picker}
        type="file"
        accept=".srt,.vtt"
        className="sr-only"
        tabIndex={-1}
        aria-label="Subtitle file"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) addFile(file)
        }}
      />
      {problem && (
        <p role="alert" className="text-destructive">
          {problem}
        </p>
      )}
      {command && (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">Or on your laptop:</p>
          <code className="block rounded-lg bg-muted p-3 text-sm wrap-anywhere">{command}</code>
          <CopyButton text={command} label="Copy command" />
        </div>
      )}
    </div>
  )
}
