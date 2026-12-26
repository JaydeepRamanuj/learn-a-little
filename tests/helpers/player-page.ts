import type { Page } from '@playwright/test'
import { build } from 'vite'
import type { PlayablePart, PlayerController, PlayerState } from '@/components/player/controller'
import { secondsShown } from './media'

declare global {
  interface Window {
    PlayerController: typeof PlayerController
    player: PlayerController
    states: PlayerState[]
  }
}

let script: Promise<string> | undefined
/** The controller as one script, because no page of the app uses it by itself. */
const bundle = () =>
  (script ??= build({
    configFile: false,
    logLevel: 'error',
    publicDir: false,
    resolve: { alias: { '@': `${process.cwd()}/src` } },
    build: {
      write: false,
      lib: { entry: 'src/components/player/controller.ts', formats: ['iife'], name: 'bundled' },
    },
  }).then((result) => {
    const [first] = Array.isArray(result) ? result : [result]
    if (!first || !('output' in first)) throw new Error('Vite built nothing')
    return `${first.output[0].code}\nwindow.PlayerController = bundled.PlayerController`
  }))

/**
 * Opens an empty page with a player for these parts, and notes every state it reports. `onOpen` runs in the page before
 * anything counts as a tap; everything Playwright evaluates afterwards does.
 */
export async function openPlayer(
  page: Page,
  parts: PlayablePart[],
  { address = 'http://127.0.0.1:3100/player-test', onOpen = '' } = {},
) {
  const code = await bundle()
  await page.route(address, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><button>Tap</button>
        <video id="a" crossorigin="anonymous" playsinline></video><video id="b" crossorigin="anonymous" playsinline></video>
        <script>${code.replaceAll('</script', '<\\/script')}</script>
        <script>
          window.player = new PlayerController(a, b, ${JSON.stringify(parts)})
          window.states = []
          window.player.subscribe((state) => window.states.push(state))
          ${onOpen}
        </script>`,
    }),
  )
  await page.goto(address)
}

export const stateOf = (page: Page) => page.evaluate(() => window.player.state)

/** What can be seen: which file is in front, its speed, and the time its picture shows. */
export async function inFront(page: Page) {
  const { grey, ...rest } = await page.evaluate(() => {
    const visible = [...document.querySelectorAll('video')].filter((video) => !video.hidden)
    if (visible.length !== 1) throw new Error(`${visible.length} videos are visible`)
    const video = visible[0]!
    const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 })
    const context = canvas.getContext('2d')!
    context.drawImage(video, video.videoWidth / 2, video.videoHeight / 2, 1, 1, 0, 0, 1, 1)
    return {
      grey: context.getImageData(0, 0, 1, 1).data[0]!,
      src: video.getAttribute('src'),
      rate: video.playbackRate,
      paused: video.paused,
    }
  })
  return { ...rest, picture: secondsShown(grey) }
}
