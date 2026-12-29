const pairs: { video?: HTMLMediaElement[]; audio?: HTMLMediaElement[] } = {}

/**
 * The two elements an episode plays in. They are kept from one episode to the next, outside React: Safari only lets an
 * element start by itself if someone tapped while it was there, and the next episode starts by itself.
 */
export function mediaPair(kind: 'video' | 'audio'): [HTMLMediaElement, HTMLMediaElement] {
  const pair = (pairs[kind] ??= [0, 1].map(() => {
    // An audio element, and not a video without a picture, because phones stop videos when the screen is locked.
    const element = document.createElement(kind)
    // Needed to save a frame later, and it must be there before the first file is loaded.
    element.crossOrigin = 'anonymous'
    if (element instanceof HTMLVideoElement) element.playsInline = true
    element.className = 'absolute inset-0 size-full object-contain'
    return element
  }))
  return [pair[0]!, pair[1]!]
}
