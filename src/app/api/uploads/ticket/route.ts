import { z } from 'zod'
import { currentPerson, isAppOwner } from '@/server/person'
import { createUpload } from '@/server/uploads'

const input = z.object({
  kind: z.enum(['video', 'audio', 'image', 'pdf']),
  contentType: z.string().max(200),
  bytes: z.int().positive(),
})

/** Permission to send one file straight to storage. */
export async function POST(request: Request) {
  const person = await currentPerson()
  if (!person) return Response.json({ message: 'Sign in to add files.' }, { status: 401 })
  // A file belongs to whoever sends it, but the storage is the owner's.
  if (!(await isAppOwner())) return Response.json({ message: 'Only the owner can add files.' }, { status: 403 })
  const wanted = input.safeParse(await request.json().catch(() => null))
  if (!wanted.success) return Response.json({ message: "This file can't be added." }, { status: 400 })
  const result = await createUpload(person.id, wanted.data)
  if (!result.ok) return Response.json({ message: result.message }, { status: 400 })
  return Response.json(result.data, { status: 201 })
}
