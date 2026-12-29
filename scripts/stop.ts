/** Something that ends the whole run, in words for the person at the laptop. */
export class Stop extends Error {
  override name = 'Stop'
}
