import { ProgressSaver, type Outcome, type Save } from '@/lib/progress/saver'
import type { Result } from '@/server/result'
import { PlayerController, type PlayablePart, type PlayerState } from './controller'
import { mediaPair } from './media'
import { SKIP_SECONDS } from './shortcuts'

export interface SessionState extends PlayerState {
  finished: boolean
  /** The episode is over, by itself or with "Finish episode". */
  over: boolean
  /** Whether a picture has been shown yet. */
  shown: boolean
  /** Whether the last save failed. */
  failing: boolean
  /** Why trying again didn't help, if the server said so. */
  message?: string
}

interface Options {
  episode: { id: string; kind: 'video' | 'audio'; duration: number; finished: boolean; parts: PlayablePart[] }
  start: number
  speed: number
  freshParts: () => Promise<Result<PlayablePart[]>>
  saveSpeed: (speed: number) => Promise<unknown>
}

const ADDRESS = '/api/progress'

async function send(save: Save): Promise<Outcome> {
  const { ok, status } = await fetch(ADDRESS, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(save),
    // Goes on when the page is closed meanwhile.
    keepalive: true,
  })
  if (ok) return 'saved'
  // Someone who is signed out may sign in again in another tab.
  return status === 401 || status >= 500 ? 'failed' : 'refused'
}

const beacon = (save: Save) =>
  navigator.sendBeacon(ADDRESS, new Blob([JSON.stringify(save)], { type: 'application/json' }))

/**
 * One visit to an episode: plays it, saves the place, and tells the screen about both. Making one does nothing yet;
 * `open` and `close` do.
 */
export class WatchSession {
  private current: SessionState
  private player: PlayerController | null = null
  private saver: ProgressSaver | null = null
  private readonly listeners = new Set<() => void>()
  private speedTimer: ReturnType<typeof setTimeout> | undefined
  private rate: number
  /** Changes with every visit, so that an answer that comes too late can be told apart. */
  private visit = 0

  constructor(private readonly options: Options) {
    this.rate = options.speed
    this.current = {
      status: 'loading',
      seconds: options.start,
      duration: options.episode.duration,
      rate: options.speed,
      finished: options.episode.finished,
      over: false,
      shown: false,
      failing: false,
    }
  }

  readonly getState = () => this.current
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  /** Puts the media into `stage` and starts. If the browser wants a tap first, the state goes to paused. */
  open(stage: HTMLElement): void {
    stage.append(...mediaPair(this.options.episode.kind))
    this.visit++
    const player = this.load(this.options.episode.parts, this.current.seconds)
    this.saver = new ProgressSaver({
      episodeId: this.options.episode.id,
      finished: this.current.finished,
      state: player.state,
      send,
      beacon,
      onFinished: (finished) => this.change({ finished }),
      onFailing: (failing) => this.change({ failing }),
    })
    document.addEventListener('visibilitychange', this.hide)
    window.addEventListener('pagehide', this.hide)
    void player.play()
  }

  /** True if anything was saved during the visit. */
  async close(): Promise<boolean> {
    this.visit++
    document.removeEventListener('visibilitychange', this.hide)
    window.removeEventListener('pagehide', this.hide)
    const { saver, player } = this
    this.saver = this.player = null
    player?.destroy()
    if (this.speedTimer) this.sendSpeed()
    for (const element of mediaPair(this.options.episode.kind)) element.remove()
    return (await saver?.leave()) ?? false
  }

  readonly toggle = () => {
    if (this.current.status === 'error') void this.retry()
    else this.player?.toggle()
  }
  readonly play = () => void this.player?.play()
  readonly pause = () => this.player?.pause()
  readonly seek = (seconds: number) => {
    this.change({ over: false })
    this.player?.seek(seconds)
  }
  readonly skip = (direction: 1 | -1) => this.seek(this.current.seconds + direction * SKIP_SECONDS)

  readonly setSpeed = (speed: number) => {
    if (speed === this.rate) return
    this.rate = speed
    this.player?.setRate(speed)
    // Going through several speeds is one choice.
    clearTimeout(this.speedTimer)
    this.speedTimer = setTimeout(() => this.sendSpeed(), 600)
  }

  readonly finish = () => {
    this.player?.pause()
    this.saver?.finish(true)
    this.change({ over: true })
  }
  readonly unfinish = () => {
    this.saver?.finish(false)
    this.change({ over: false })
  }

  /** Asks for new addresses, and goes on from the same place. */
  readonly retry = async () => {
    const { visit } = this
    const { seconds } = this.current
    this.change({ status: 'loading', message: undefined })
    const result = await this.options.freshParts().catch(() => null)
    if (visit !== this.visit) return
    if (!result?.ok) return this.change({ status: 'error', message: result?.message })
    this.player?.destroy()
    void this.load(result.data, seconds).play()
  }

  private load(parts: PlayablePart[], seconds: number) {
    const [a, b] = mediaPair(this.options.episode.kind)
    const player = new PlayerController(a, b, parts)
    player.setRate(this.rate)
    player.seek(seconds)
    this.player = player
    this.follow(player.state)
    player.subscribe((state) => {
      this.follow(state)
      this.saver?.follow(state)
    })
    return player
  }

  private follow(state: PlayerState) {
    const { status } = state
    this.change({
      ...state,
      over: status === 'ended' || (this.current.over && status === 'paused'),
      shown: this.current.shown || status === 'playing' || status === 'paused',
    })
  }

  private change(values: Partial<SessionState>) {
    const next = { ...this.current, ...values }
    if ((Object.keys(next) as (keyof SessionState)[]).every((key) => next[key] === this.current[key])) return
    this.current = next
    for (const listener of this.listeners) listener()
  }

  private readonly hide = (event: Event) => {
    if (event.type === 'pagehide' || document.visibilityState === 'hidden') this.saver?.hide()
  }

  private sendSpeed() {
    clearTimeout(this.speedTimer)
    this.speedTimer = undefined
    // Not worth a message: it plays at this speed now, and the next choice is saved again.
    void this.options.saveSpeed(this.rate).catch(() => {})
  }
}
