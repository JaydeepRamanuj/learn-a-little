import { devStorage } from '@/lib/storage'

/** Plays files back in development and tests. With the real driver this address doesn't exist. */
export async function GET(request: Request, { params }: RouteContext<'/api/dev-storage/[name]'>) {
  return (await devStorage()?.serve((await params).name, request)) ?? new Response(null, { status: 404 })
}
