import type { Metadata, Viewport } from 'next'
import { Anek_Devanagari, Anek_Gujarati, Anek_Latin } from 'next/font/google'
import { ThemeProvider } from '@/components/shell/theme-provider'
import { PREFS_SCRIPT } from '@/lib/prefs-page'
import './globals.css'

const anek = Anek_Latin({ subsets: ['latin'], axes: ['wdth'], variable: '--font-anek' })
// The same family for Hindi and Gujarati, fetched only when a page has such letters.
const devanagari = Anek_Devanagari({ subsets: ['devanagari'], variable: '--font-devanagari', preload: false })
const gujarati = Anek_Gujarati({ subsets: ['gujarati'], variable: '--font-gujarati', preload: false })

export const metadata: Metadata = {
  title: { default: 'Learn-a-little', template: '%s · Learn-a-little' },
  description: 'Watch, take notes, and remember the main ideas.',
  robots: { index: false, follow: false },
}

// "cover" lets the dock reach the bottom edge of a phone and keep clear of its home bar.
export const viewport: Viewport = {
  viewportFit: 'cover',
  // The keyboard makes the page shorter instead of covering its end. Safari doesn't know this; see capture/keyboard.ts.
  interactiveWidget: 'resizes-content',
  // The bar above the installed app, in the colour of --background.
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f1f6f6' },
    { media: '(prefers-color-scheme: dark)', color: '#0a1315' },
  ],
}

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    // The theme's class and the display settings are added before React starts, so the server's version never matches it.
    <html lang="en" className={`${anek.variable} ${devanagari.variable} ${gujarati.variable}`} suppressHydrationWarning>
      <head>
        {/* Before anything is painted. The layout doesn't read the cookie itself: that would make /offline dynamic. */}
        <script dangerouslySetInnerHTML={{ __html: PREFS_SCRIPT }} />
      </head>
      <body>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  )
}
