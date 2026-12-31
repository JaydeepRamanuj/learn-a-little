'use client'

import { Camera, CircleHelp, ChevronDown, LogOut, Settings, SunMoon } from 'lucide-react'
import Link from 'next/link'
import { useTheme } from 'next-themes'
import { useRef } from 'react'
import { useSignOut } from '@/components/offline/sign-out'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { initials } from '@/lib/prefs'

/** Who is signed in, and what is theirs to do. */
export function UserMenu({ name, email, avatar }: { name: string; email: string; avatar: string | null }) {
  const { resolvedTheme, setTheme } = useTheme()
  const trigger = useRef<HTMLButtonElement>(null)
  const { press, busy, dialog } = useSignOut(trigger)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              ref={trigger}
              variant="ghost"
              className="max-md:w-(--control) max-md:px-0"
              aria-label="Your account"
            />
          }
        >
          <Avatar>
            {avatar && <AvatarImage src={avatar} alt="" />}
            <AvatarFallback className="bg-brand-soft font-semibold text-brand-text">
              {initials(name, email)}
            </AvatarFallback>
          </Avatar>
          {name && <span className="max-w-40 truncate max-md:hidden">{name}</span>}
          <ChevronDown className="size-4 max-md:hidden" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="wrap-anywhere">
              {name && <span className="block font-semibold text-foreground">{name}</span>}
              {email}
            </DropdownMenuLabel>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem render={<Link href="/settings#profile" />}>
            <Camera aria-hidden="true" />
            {avatar ? 'Change photo' : 'Add photo'}
          </DropdownMenuItem>
          <DropdownMenuItem render={<Link href="/settings" />}>
            <Settings aria-hidden="true" />
            Settings
          </DropdownMenuItem>
          <DropdownMenuItem render={<Link href="/how-to" />}>
            <CircleHelp aria-hidden="true" />
            How to use
          </DropdownMenuItem>
          {/* On a laptop the switch has a button of its own. */}
          <DropdownMenuItem className="md:hidden" onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}>
            <SunMoon aria-hidden="true" />
            Switch light or dark theme
          </DropdownMenuItem>
          <DropdownMenuItem disabled={busy} onClick={press}>
            <LogOut aria-hidden="true" />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {dialog}
    </>
  )
}
