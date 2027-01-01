import { expect, type Page } from '@playwright/test'
import { takenOver } from './library-person'

/** The people in supabase/seed.sql. */
export const OWNER = { email: 'owner@example.com', password: 'local-password' }
export const SECOND = { email: 'second@example.com', password: 'local-password' }

export async function fillIn(page: Page, person: { email: string; password: string }) {
  await page.getByLabel('Email').fill(person.email)
  await page.getByLabel('Password').fill(person.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

export async function signIn(page: Page, person = OWNER) {
  await page.goto('/login')
  await fillIn(page, person)
  await expect(page.getByRole('heading', { level: 1, name: 'Library' })).toBeVisible()
  await takenOver(page)
}
