import { beforeEach, describe, expect, test, vi } from 'vitest'

beforeEach(() => {
  vi.resetModules()
  vi.unstubAllEnvs()
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321')
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'x')
  vi.stubEnv('SUPABASE_SECRET_KEY', 'x')
  vi.stubEnv('VERCEL', undefined)
  vi.stubEnv('CLOUDINARY_CLOUD_NAME', 'cloud')
  vi.stubEnv('CLOUDINARY_API_KEY', 'key')
  vi.stubEnv('CLOUDINARY_API_SECRET', 'secret')
})

describe('choosing where files are kept', () => {
  test('a deployment refuses to keep files on its own disk', async () => {
    vi.stubEnv('STORAGE_DRIVER', 'local')
    vi.stubEnv('VERCEL', '1')
    await expect(import('@/lib/storage')).rejects.toThrow('STORAGE_DRIVER=cloudinary')
  })

  test('missing Cloudinary keys are named', async () => {
    vi.stubEnv('STORAGE_DRIVER', 'cloudinary')
    vi.stubEnv('CLOUDINARY_API_SECRET', '')
    const { storage } = await import('@/lib/storage')
    await expect(storage.usage()).rejects.toThrow('CLOUDINARY_API_SECRET')
  })

  test('the development addresses don’t exist with the real driver', async () => {
    vi.stubEnv('STORAGE_DRIVER', 'cloudinary')
    const { POST } = await import('@/app/api/dev-storage/route')
    const { GET } = await import('@/app/api/dev-storage/[name]/route')
    const request = new Request('http://app.test/api/dev-storage', { method: 'POST', body: new FormData() })
    expect((await POST(request)).status).toBe(404)
    const params = Promise.resolve({ name: '00000000-0000-4000-8000-000000000001.mp4' })
    expect((await GET(new Request('http://app.test/'), { params })).status).toBe(404)
  })

  test('they answer with the local driver', async () => {
    vi.stubEnv('STORAGE_DRIVER', 'local')
    const { POST } = await import('@/app/api/dev-storage/route')
    const request = new Request('http://app.test/api/dev-storage', { method: 'POST', body: new FormData() })
    expect((await POST(request)).status).toBe(400)
  })
})
