/**
 * Tells the page how much of it the phone's keyboard covers, as `--keyboard`, and how far the browser has pushed the
 * page up behind the top of the screen, as `--pushed`. Only for Safari: other browsers make the page shorter, and then
 * both are nothing. globals.css and the watch page use them to keep the video and the box in sight.
 */
export function followKeyboard(): () => void {
  const view = window.visualViewport
  if (!view) return () => {}
  const { style } = document.documentElement
  const clear = () => {
    style.removeProperty('--keyboard')
    style.removeProperty('--pushed')
  }
  const measure = () => {
    // Zoomed in with two fingers looks the same, and isn't a keyboard.
    if (view.scale > 1.01) return clear()
    const pushed = Math.max(0, view.offsetTop)
    style.setProperty('--pushed', `${pushed}px`)
    style.setProperty('--keyboard', `${Math.max(0, window.innerHeight - view.height - pushed)}px`)
  }
  view.addEventListener('resize', measure)
  view.addEventListener('scroll', measure)
  return () => {
    view.removeEventListener('resize', measure)
    view.removeEventListener('scroll', measure)
    clear()
  }
}
