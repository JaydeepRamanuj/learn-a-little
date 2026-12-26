import { devStorage } from '@/lib/storage'

/** Takes uploads in development and tests. With the real driver this address doesn't exist. */
export async function POST(request: Request) {
  return (await devStorage()?.receive(request)) ?? new Response(null, { status: 404 })
}
