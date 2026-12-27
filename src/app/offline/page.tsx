import type { Metadata } from 'next'
import { OfflineApp } from '@/components/offline/offline-app'

export const metadata: Metadata = { title: 'Downloads' }

/** The same for everyone, and kept by the service worker. Whatever is personal comes from the browser itself. */
export default function OfflinePage() {
  return <OfflineApp />
}
