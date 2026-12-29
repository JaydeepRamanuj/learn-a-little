'use client'

import { useEffect } from 'react'
import { noticeTimeZone } from '@/server/settings'

/** Tells the server which day it is for this person. Shown only while it doesn't know. */
export function NoticeTimeZone() {
  useEffect(() => {
    // Without an answer it is tried again on the next visit.
    noticeTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone).catch(() => {})
  }, [])
  return null
}
