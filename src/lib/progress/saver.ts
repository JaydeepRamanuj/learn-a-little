import type { PlayerState } from '@/components/player/controller'

export interface Save {
  episodeId: string
  /** Episode seconds. */
  position: number
  /** Milliseconds since this was true. An age, not a time, because the clock of a device can be wrong. */
  age: number
  /** Real seconds spent watching since the last save. */
  watched: number
  /** Left out when nothing changes about it. */
  complete?: boolean
  /** The browser tab this comes from. Without it only the time decides which place is newer. */
  tab?: string
  /** `recordedAt` of the newest place this tab has heard of. Lets the server see that it has fallen behind. */
  known: string | null
}
/** Where someone got to in another tab or on another device. */
export interface Place {
  /** Episode seconds. */
  position: number
  finished: boolean
  /** As the database writes it. */
  recordedAt: string
}
/** `refused` is for good: sending the same again would not help. A place means that this one is out of date. */
export type Outcome = 'saved' | 'failed' | 'refused' | Place

const EVERY = 10_000
/** How long the place must stay the same after a seek, so that holding an arrow key is one save. */
const AFTER_SEEK = 500
/** Moving further than playing explains, plus this much, is a jump. */
const SLACK = 1
/** Files start a hair away from the place that was asked for. That isn't moving. */
const SETTLING = 0.1
export const FINISHED_AT = 0.9

interface Options {
  episodeId: string
  tab: string
  known: string | null
  finished: boolean
  /** Where the player is now. Being there is not news, so it isn't saved. */
  state: PlayerState
  send: (save: Save) => Promise<Outcome>
  /** For a page that is going away. False when the browser won't take it. */
  beacon: (save: Save) => boolean
  onFinished: (finished: boolean) => void
  /** Whether the last save failed. */
  onFailing: (failing: boolean) => void
  /** Goes to a newer place, and gives the player's state there. Null when it stays where it is. */
  onElsewhere: (place: Place) => PlayerState | null
}

/**
 * Decides when to save someone's place, from what the player does and not from which button was pressed: headphones and
 * the lock screen have buttons too.
 */
export class ProgressSaver {
  private last: { state: PlayerState; at: number }
  /** When the place was last true, or null when it has been saved. */
  private changedAt: number | null = null
  private watched = 0
  private complete: boolean | undefined
  private finished: boolean
  private known: string | null
  /** While the player goes to a newer place. That is not the person moving. */
  private following = false
  /** Whether anything was played since the last jump. */
  private playedOn = false
  private triedAt = Date.now()
  private sending: Promise<void> | null = null
  private timer: ReturnType<typeof setTimeout> | undefined
  private left = false
  private savedAny = false

  constructor(private readonly options: Options) {
    this.last = { state: options.state, at: Date.now() }
    this.finished = options.finished
    this.known = options.known
  }

  follow(state: PlayerState): void {
    if (this.following) return
    const now = Date.now()
    const { state: before, at } = this.last
    this.last = { state, at: now }
    const elapsed = Math.max(0, now - at) / 1000
    const moved = state.seconds - before.seconds
    const played = before.status === 'playing'
    const jumped = Math.abs(moved) > SLACK && (moved < 0 || moved > (played ? elapsed * before.rate : 0) + SLACK)
    if (played ? moved !== 0 : Math.abs(moved) > SETTLING) this.changedAt = now

    if (jumped) {
      this.playedOn = false
      this.saveIn(AFTER_SEEK)
    } else if (played && moved > 0) {
      // Both limits matter: a sleeping laptop has time but no movement, and at double speed it is the other way round.
      this.watched += Math.min(elapsed, moved / before.rate)
      this.playedOn = true
      const mark = state.duration * FINISHED_AT
      if (before.seconds < mark && state.seconds >= mark) this.setFinished(true)
    }
    if (state.status === 'ended' && this.playedOn) this.setFinished(true)

    const stopped = (status: PlayerState['status']) => status === 'paused' || status === 'ended'
    if (this.complete !== undefined) void this.save()
    else if (stopped(state.status) && !stopped(before.status) && !jumped) void this.save()
    else if (state.status === 'playing' && now - this.triedAt >= EVERY) void this.save()
  }

  finish(finished: boolean): void {
    this.finished = !finished
    this.setFinished(finished)
    this.changedAt = Date.now()
    void this.save()
  }

  /** The page is being hidden, perhaps for ever. */
  hide(): void {
    const save = this.take()
    if (!save) return
    if (this.options.beacon(save)) this.savedAny = true
    else this.giveBack(save)
  }

  /** Saves what is left. True if anything was saved since the page was opened. */
  async leave(): Promise<boolean> {
    this.left = true
    clearTimeout(this.timer)
    await this.sending
    await this.save()
    return this.savedAny
  }

  private setFinished(finished: boolean) {
    if (this.finished === finished) return
    this.finished = finished
    this.complete = finished
    this.options.onFinished(finished)
  }

  private saveIn(time: number) {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.save(), time)
  }

  private take(): Save | null {
    if (this.changedAt === null) return null
    clearTimeout(this.timer)
    const save: Save = {
      episodeId: this.options.episodeId,
      position: this.last.state.seconds,
      age: Math.max(0, Date.now() - this.changedAt),
      watched: this.watched,
      tab: this.options.tab,
      known: this.known,
    }
    if (this.complete !== undefined) save.complete = this.complete
    this.triedAt = Date.now()
    this.changedAt = null
    this.watched = 0
    this.complete = undefined
    return save
  }

  private giveBack(save: Save) {
    this.changedAt ??= this.triedAt - save.age
    this.watched += save.watched
    this.complete ??= save.complete
  }

  private async save(): Promise<void> {
    // One at a time. What happens meanwhile goes in the next one.
    if (this.sending) return
    const save = this.take()
    if (!save) return
    this.sending = this.sendOne(save)
    await this.sending
  }

  private async sendOne(save: Save) {
    const outcome = await this.options.send(save).catch((): Outcome => 'failed')
    this.sending = null
    if (outcome === 'saved') this.savedAny = true
    if (outcome === 'failed') {
      this.giveBack(save)
      if (!this.left) this.saveIn(EVERY)
    }
    if (this.left) return
    this.options.onFailing(outcome === 'failed')
    if (typeof outcome === 'object') return this.goTo(outcome)
    if (outcome !== 'failed' && this.changedAt !== null && this.last.state.status !== 'playing') void this.save()
  }

  /** This tab was left behind. A sleeping laptop finds out with its first save, which it makes as soon as it plays. */
  private goTo(place: Place) {
    clearTimeout(this.timer)
    this.changedAt = null
    this.complete = undefined
    this.following = true
    const state = this.options.onElsewhere(place)
    this.following = false
    if (!state) return
    this.last = { state, at: Date.now() }
    this.known = place.recordedAt
    this.playedOn = false
    if (this.finished === place.finished) return
    this.finished = place.finished
    this.options.onFinished(place.finished)
  }
}
