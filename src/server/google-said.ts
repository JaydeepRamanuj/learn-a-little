import 'server-only'
import { GeminiProblem } from '@/lib/gemini/request'
import { no, TRY_AGAIN } from './result'

/** What to tell the person when Google, or the way there, failed. Only the kind is written down. */
export function googleSaid(error: unknown, what: string): { ok: false; message: string } {
  console.error(`${what}:`, error instanceof GeminiProblem ? error.reason : error)
  if (error instanceof GeminiProblem) {
    if (error.reason === 'limit')
      return no('Google’s free limit is reached for now. Wait a minute, then try again. If it stays, try tomorrow.')
    if (error.reason === 'key') return no('Google refused the Gemini key. The admin can set a new one for the app.')
  }
  if (error instanceof DOMException && error.name === 'TimeoutError')
    return no('Google took too long to answer. Try again in a moment.')
  return TRY_AGAIN
}
