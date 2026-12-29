import { locate, toEpisodeSeconds, totalDuration, type TimelinePart } from '@/lib/timeline'

export interface PlayerState {
  status: 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'error'
  seconds: number
  duration: number
  rate: number
}
export type PlayablePart = TimelinePart & { url: string }

/** How long before a join the next part starts loading. */
const LOAD_AHEAD_SECONDS = 20
/** Closer than this counts as already there. Seeking anyway would cause a gap at each join. */
const CLOSE_ENOUGH = 0.01
/** How far from the end of a file a seek stays. An element that is asked to play at its very end starts over. */
const BEFORE_END = 0.05

/** One of the two media elements, and the part it holds. */
interface Deck {
  element: HTMLMediaElement
  part: number | null
}

/**
 * Plays an episode made of several files as one. Two elements take turns: the one in front plays, the one behind
 * loads what comes next. Everything outside this class is in episode seconds.
 *
 * It loads nothing until the first `seek` or `play`, so that resuming halfway doesn't fetch the beginning. The element
 * that is behind has the `hidden` attribute.
 */
export class PlayerController {
  private front: Deck
  private back: Deck
  /** What the person asked for. The element itself pauses for its own reasons, such as loading. */
  private wantsToPlay = false
  private ended = false
  /** Where playback should be, until the element has got there. */
  private target: number | null = null
  private rate = 1
  private current: PlayerState
  private readonly duration: number
  private readonly listeners = new Set<(state: PlayerState) => void>()
  private readonly cleanup = new AbortController()

  constructor(
    a: HTMLMediaElement,
    b: HTMLMediaElement,
    private readonly parts: PlayablePart[],
  ) {
    this.duration = totalDuration(parts)
    this.current = { status: 'idle', seconds: 0, duration: this.duration, rate: 1 }
    this.front = { element: a, part: null }
    this.back = { element: b, part: null }
    for (const deck of [this.front, this.back]) this.listen(deck)
    this.showFront()
  }

  /** The same object until something changes. */
  /** The video that can be seen and the time its picture belongs to. Null while it is still on its way there. */
  get picture(): { video: HTMLVideoElement; seconds: number } | null {
    const { element } = this.front
    if (!(element instanceof HTMLVideoElement) || !element.videoWidth) return null
    if (this.target !== null || element.seeking || element.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return null
    return { video: element, seconds: this.position() }
  }

  get state(): PlayerState {
    return this.current
  }

  subscribe(listener: (state: PlayerState) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Never rejects. If the browser blocks it, the state goes back to paused. */
  async play(): Promise<void> {
    this.wantsToPlay = true
    // Safari lets an element play later only if it was loaded or played during a tap, and this may be the only one.
    // An element with a part keeps it: loading again would throw away what it has.
    if (this.back.part === null) this.back.element.load()
    if (this.ended) this.moveTo(0)
    else if (this.front.element.ended) this.finishPart()
    else if (this.front.part === null || this.front.element.error) this.moveTo(this.current.seconds)
    else this.update()
    await this.start()
  }

  pause(): void {
    this.wantsToPlay = false
    this.front.element.pause()
    this.update()
  }

  toggle(): void {
    if (this.wantsToPlay) this.pause()
    else void this.play()
  }

  seek(episodeSeconds: number): void {
    const seconds = Math.min(Math.max(episodeSeconds, 0), this.duration)
    this.moveTo(seconds)
    if (!this.wantsToPlay) return
    if (seconds < this.duration) void this.start()
    else {
      this.front.element.pause()
      this.finishEpisode()
    }
  }

  skip(delta: number): void {
    this.seek(this.current.seconds + delta)
  }

  setRate(rate: number): void {
    this.rate = rate
    this.applyRate(this.front)
    this.applyRate(this.back)
    this.update()
  }

  destroy(): void {
    this.cleanup.abort()
    this.listeners.clear()
    this.wantsToPlay = false
    for (const { element } of [this.front, this.back]) {
      element.pause()
      // Lets go of the file, which would otherwise go on downloading.
      element.removeAttribute('src')
      element.load()
    }
  }

  /** Puts the right part in front, at the right place. Playing is up to the caller. */
  private moveTo(seconds: number) {
    this.ended = false
    this.target = seconds
    const { partIndex } = locate(this.parts, seconds)
    if (this.front.part !== partIndex || this.front.element.error) {
      const leaving = this.front.element
      if (this.back.part !== partIndex || this.back.element.error) this.load(this.back, partIndex)
      ;[this.front, this.back] = [this.back, this.front]
      leaving.pause()
      this.showFront()
    }
    this.settle()
    this.update()
  }

  private load(deck: Deck, partIndex: number) {
    deck.part = partIndex
    deck.element.preload = 'auto'
    deck.element.src = this.parts[partIndex]!.url
    deck.element.load()
    this.applyRate(deck)
  }

  /** Moves the front element to the target, once it knows enough about its file to be moved. */
  private settle() {
    if (this.target === null) return
    const { element } = this.front
    if (element.readyState < HTMLMediaElement.HAVE_METADATA) return
    const { offsetSeconds } = locate(this.parts, this.target)
    const place = Math.min(offsetSeconds, Math.max(element.duration - BEFORE_END, 0))
    if (Math.abs(element.currentTime - place) > CLOSE_ENOUGH) element.currentTime = place
    else if (!element.seeking) this.target = null
  }

  private async start() {
    const { element } = this.front
    try {
      await element.play()
    } catch (problem) {
      // Pausing or moving on interrupts a start; that isn't a problem. A file that can't be played reports an error of
      // its own.
      if ((problem as DOMException).name !== 'NotAllowedError' || element !== this.front.element) return
      this.wantsToPlay = false
      this.update()
    }
  }

  private listen(deck: Deck) {
    const { element } = deck
    // The deck behind says nothing: what it does is nobody's business until it comes to the front.
    const on = (types: (keyof HTMLMediaElementEventMap)[], react: () => void) => {
      for (const type of types)
        element.addEventListener(type, () => deck === this.front && react(), { signal: this.cleanup.signal })
    }
    on(['loadedmetadata'], () => {
      this.settle()
      this.update()
    })
    on(['seeked'], () => {
      // Another seek may have been asked for in the meantime.
      this.settle()
      if (this.target !== null && !element.seeking) this.target = null
      this.update()
    })
    on(['timeupdate'], () => {
      this.loadAhead()
      this.update()
    })
    on(['playing', 'waiting', 'canplay', 'error'], () => this.update())
    on(['play'], () => {
      // Headphones and the lock screen talk to the element, not to this class.
      if (!element.paused) this.wantsToPlay = true
      this.update()
    })
    on(['pause'], () => {
      // Reaching the end of a part also pauses the element.
      if (element.paused && !element.ended) this.wantsToPlay = false
      this.update()
    })
    on(['ended'], () => this.finishPart())
  }

  private finishPart() {
    if (!this.wantsToPlay || this.front.part === null || !this.front.element.ended) return
    const next = this.parts[this.front.part + 1]
    if (next) {
      this.moveTo(next.startSeconds)
      void this.start()
    } else this.finishEpisode()
  }

  private finishEpisode() {
    this.wantsToPlay = false
    this.ended = true
    this.target = null
    this.update()
  }

  private loadAhead() {
    const { part, element } = this.front
    if (part === null || part + 1 >= this.parts.length) return
    const left = this.parts[part]!.durationSeconds - element.currentTime
    if (left / this.rate > LOAD_AHEAD_SECONDS) return
    if (this.back.part !== part + 1) this.load(this.back, part + 1)
    // It may have been watched before, and must be back at its beginning by the time it is needed.
    else if (this.back.element.currentTime > CLOSE_ENOUGH) this.back.element.currentTime = 0
  }

  private applyRate({ element }: Deck) {
    // Loading a file sets this back to 1, so it is set again after every load.
    element.playbackRate = this.rate
  }

  private showFront() {
    this.front.element.hidden = false
    this.back.element.hidden = true
  }

  private position() {
    if (this.ended) return this.duration
    if (this.target !== null) return this.target
    if (this.front.part === null) return 0
    // A file can be a little longer than the length that was written down. It must not run into the next part.
    const { durationSeconds } = this.parts[this.front.part]!
    return toEpisodeSeconds(this.parts, this.front.part, Math.min(this.front.element.currentTime, durationSeconds))
  }

  private status(): PlayerState['status'] {
    const { element, part } = this.front
    if (part === null) return this.wantsToPlay ? 'loading' : 'idle'
    if (element.error) return 'error'
    if (this.ended) return 'ended'
    if (this.wantsToPlay) return element.readyState < HTMLMediaElement.HAVE_FUTURE_DATA ? 'loading' : 'playing'
    return element.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ? 'loading' : 'paused'
  }

  private update() {
    const next: PlayerState = {
      status: this.status(),
      seconds: this.position(),
      duration: this.duration,
      rate: this.rate,
    }
    const { status, seconds, rate } = this.current
    if (next.status === status && next.seconds === seconds && next.rate === rate) return
    this.current = next
    for (const listener of this.listeners) listener(next)
  }
}
