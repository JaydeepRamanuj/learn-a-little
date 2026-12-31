/** The same rule as in the database. */
export const USERNAME = /^[a-z0-9_]{3,20}$/
export const BAD_USERNAME = 'Use 3 to 20 small letters, digits or _ for the username.'
export const USERNAME_TAKEN = 'This username is taken. Choose another one.'

export const readUsername = (typed: string) => {
  const name = typed.trim()
  return USERNAME.test(name) ? name : null
}
