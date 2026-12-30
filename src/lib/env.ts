import 'server-only'
import { z } from 'zod'

const optional = z.string().optional()
const schema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string(),
  SUPABASE_SECRET_KEY: z.string(),
  STORAGE_DRIVER: z.enum(['local', 'cloudinary']),
  CLOUDINARY_CLOUD_NAME: optional,
  CLOUDINARY_API_KEY: optional,
  CLOUDINARY_API_SECRET: optional,
  CLOUDINARY_FOLDER: z.string().default('learn-a-little'),
  CRON_SECRET: optional,
  INGEST_OWNER_EMAIL: optional,
  GEMINI_API_KEY: optional,
  /** Only for the local driver: takes smaller videos than the real limit, so browser tests can make large ones quickly. */
  LOCAL_MEDIA_BYTES: z.coerce.number().int().positive().max(100_000_000).optional(),
})
export type Env = z.infer<typeof schema>

/** Throws with the names of what is wrong. Values are never in the message. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  // A name left empty, as in .env.example, counts as missing.
  const filled = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ''))
  const result = schema.safeParse(filled)
  if (result.success) return result.data
  const names = [...new Set(result.error.issues.map((issue) => String(issue.path[0])))]
  throw new Error(`These environment values are missing or wrong: ${names.join(', ')}. See .env.example.`)
}

let parsed: Env | undefined
/** Read on first use, not on import, so that building the app needs no secrets. */
export const env = (): Env => (parsed ??= parseEnv(process.env))
