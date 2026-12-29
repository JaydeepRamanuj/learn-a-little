// Read on 27 December 2026: https://ai.google.dev/gemini-api/docs/embeddings, and for the names of the fields Google's
// own list: https://generativelanguage.googleapis.com/$discovery/rest?version=v1beta
import { z } from 'zod'
import { GOOGLE, post, read, type Ask } from './request'

const MODEL = 'gemini-embedding-2'
/** The size of the column in the database. */
export const DIMENSIONS = 768

const vector = z.object({ values: z.array(z.number()).length(DIMENSIONS) })

/** This model takes the task inside the text. Without a title: that is nobody's business. */
export const asQuestion = (text: string) => `task: question answering | query: ${text}`
export const asMaterial = (text: string) => `title: none | text: ${text}`

/** What texts are about, one vector for each, in the same order. */
export async function embed(ask: Ask, texts: string[]): Promise<number[][]> {
  const response = await ask(
    `${GOOGLE}/v1beta/models/${MODEL}:batchEmbedContents`,
    post({
      // A request for each. Several texts in one would give a single vector for all of them.
      requests: texts.map((text) => ({
        model: `models/${MODEL}`,
        content: { parts: [{ text }] },
        embedContentConfig: { outputDimensionality: DIMENSIONS },
      })),
    }),
  )
  const answer = z.object({ embeddings: z.array(vector).length(texts.length) })
  return read(answer, await response.json()).embeddings.map(({ values }) => values)
}
