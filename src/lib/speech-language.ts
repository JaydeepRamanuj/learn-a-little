/** Which voice reads a text, by the script it is written in. */
export const speechLanguage = (text: string): 'en-IN' | 'hi-IN' | 'gu-IN' =>
  /\p{Script=Gujarati}/u.test(text) ? 'gu-IN' : /\p{Script=Devanagari}/u.test(text) ? 'hi-IN' : 'en-IN'
