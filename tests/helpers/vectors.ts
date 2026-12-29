import { DIMENSIONS } from '@/lib/gemini/embed'

/** A vector of the size the app uses, turned by so many degrees. The distance of two is 1 - cos(the angle between). */
export const direction = (degrees: number): number[] => {
  const turn = (degrees * Math.PI) / 180
  return [Math.cos(turn), Math.sin(turn), ...Array<number>(DIMENSIONS - 2).fill(0)]
}
