import type { Metadata, Viewport } from 'next'
import { Anek_Latin, Noto_Sans_Devanagari, Noto_Sans_Gujarati } from 'next/font/google'
import Script from 'next/script'
import { CATCH_INSTALL_OFFER } from '@/components/shell/install-offer'
import { FollowKeyboard } from '@/components/shell/keyboard'
import { ThemeProvider } from '@/components/shell/theme-provider'
import { PREFS_SCRIPT } from '@/lib/prefs-page'
import './globals.css'

const anek = Anek_Latin({ subsets: ['latin'], axes: ['wdth'], variable: '--font-anek' })
// Plain letters for Hindi and Gujarati (D200), fetched only when a page has such letters.
const devanagari = Noto_Sans_Devanagari({ subsets: ['devanagari'], variable: '--font-devanagari', preload: false })
const gujarati = Noto_Sans_Gujarati({ subsets: ['gujarati'], variable: '--font-gujarati', preload: false })

export const metadata: Metadata = {
  title: { default: 'Learn-a-little', template: '%s · Learn-a-little' },
  description: 'Watch, take notes, and remember the main ideas.',
  robots: { index: false, follow: false },
}

// "cover" lets the dock reach the bottom edge of a phone and keep clear of its home bar.
export const viewport: Viewport = {
  viewportFit: 'cover',
  // The keyboard makes the page shorter instead of covering its end. Safari doesn't know this; see shell/keyboard.ts.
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
        <FollowKeyboard />
        <Script id="install-offer" strategy="beforeInteractive">
          {CATCH_INSTALL_OFFER}
        </Script>
      </body>
    </html>
  )
}
