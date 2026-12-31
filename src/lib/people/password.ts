export const SHORTEST_PASSWORD = 10
/** What the sign-in service can take, in bytes. */
const LONGEST = 72

/** What is wrong with a new password, for the person choosing it, or null. */
export function passwordProblem(password: string) {
  if (password.length < SHORTEST_PASSWORD) return `Use at least ${SHORTEST_PASSWORD} characters for the password.`
  if (Buffer.byteLength(password) > LONGEST) return 'This password is too long. Use a shorter one.'
  return null
}
