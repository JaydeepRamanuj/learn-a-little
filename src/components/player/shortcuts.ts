export const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2]
export const SKIP_SECONDS = 10

export type Shortcut = 'toggle' | 'back' | 'forward' | 'slower' | 'faster' | 'help' | 'note' | 'mark' | 'frame'

const KEYS: Record<string, Shortcut> = {
  ' ': 'toggle',
  ArrowLeft: 'back',
  ArrowRight: 'forward',
  '<': 'slower',
  '>': 'faster',
  '?': 'help',
  n: 'note',
  m: 'mark',
  f: 'frame',
}

type Press = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'repeat' | 'defaultPrevented'>

/** What a key means to the player, if anything. Where it was pressed is up to `isElsewhere`. */
export function shortcutFor(event: Press): Shortcut | undefined {
  if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return
  const shortcut = KEYS[event.key.length === 1 ? event.key.toLowerCase() : event.key]
  return event.repeat && shortcut !== 'back' && shortcut !== 'forward' ? undefined : shortcut
}

const ON_TOP = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]'
/** A list that was opened once stays in the page, hidden, and one that is closing is still seen for a moment. */
const isOpen = (element: Element) => element.checkVisibility() && !element.closest('[data-closed]')

/** Whether what has focus, or what is open on top, needs this key for itself. Without a shortcut: any key that types. */
export function isElsewhere(target: EventTarget | null, shortcut?: Shortcut): boolean {
  if ([...document.querySelectorAll(ON_TOP)].some(isOpen)) return true
  if (!(target instanceof HTMLElement)) return false
  // The timeline is an input too, but nobody types in it.
  if (target.isContentEditable || target.closest('textarea, select, input:not([type="range"])')) return true
  if (shortcut === 'toggle') return !!target.closest('button, summary, [role="button"], [role="combobox"]')
  if (shortcut === 'back' || shortcut === 'forward') return !!target.closest('[role="tab"], [role="radio"]')
  return false
}

export function nextSpeed(speed: number, direction: 1 | -1): number {
  const place = SPEEDS.indexOf(speed)
  return SPEEDS[Math.min(Math.max((place < 0 ? 1 : place) + direction, 0), SPEEDS.length - 1)]!
}
