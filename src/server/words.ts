import 'server-only'
import { cookies } from 'next/headers'
import { translate, type T } from '@/lib/i18n'
import { decodePrefs, PREFS_COOKIE } from '@/lib/prefs'
import { currentPerson, currentSettings } from './person'

/** The app's words for this request: the person's language, or what this browser used last before anyone signs in. */
export async function getT(): Promise<T> {
  const language = (await currentPerson())
    ? (await currentSettings()).prefs.language
    : decodePrefs((await cookies()).get(PREFS_COOKIE)?.value).language
  return (phrase, values) => translate(language, phrase, values)
}
