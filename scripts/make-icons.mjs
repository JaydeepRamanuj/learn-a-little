// node scripts/make-icons.mjs
// Draws the app's icons from src/app/icon.svg. Only needed again when the logo changes.
import { mkdirSync, readFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

const GROUND = '#f1f6f6'
// `mark` is how much of the width the logo takes. A phone may cut away all but the middle 80% of a maskable icon.
const ICONS = [
  { path: 'public/icons/192.png', size: 192, mark: 0.72, radius: 0.2 },
  { path: 'public/icons/512.png', size: 512, mark: 0.72, radius: 0.2 },
  { path: 'public/icons/maskable-512.png', size: 512, mark: 0.56, radius: 0 },
  // iPhones round the corners themselves and turn anything see-through black.
  { path: 'src/app/apple-icon.png', size: 180, mark: 0.7, radius: 0 },
]

const logo = `data:image/svg+xml;base64,${readFileSync('src/app/icon.svg').toString('base64')}`
mkdirSync('public/icons', { recursive: true })
const browser = await chromium.launch()
const page = await browser.newPage({ colorScheme: 'light' })
for (const { path, size, mark, radius } of ICONS) {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<style>
    body { margin: 0; background: none }
    div { display: grid; place-items: center; width: ${size}px; height: ${size}px;
      background: ${GROUND}; border-radius: ${size * radius}px }
    /* The drawing sits high in its square, which suits a tab but not a tile. */
    img { width: ${size * mark}px; transform: translateY(7.7%) }
  </style><div><img src="${logo}"></div>`)
  await page.locator('img').evaluate((image) => image.decode())
  await page.screenshot({ path, omitBackground: true })
}
await browser.close()
