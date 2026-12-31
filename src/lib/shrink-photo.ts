// Runs in the browser. A profile photo is kept in the database, so it is made small before it leaves the device.

export const PHOTO = { side: 256, longest: 60_000 } as const

export class NotAPicture extends Error {
  override name = 'NotAPicture'
}

/**
 * The middle of the picture as a square of at most 256 px, as a data URL short enough to keep. WebP where the browser can
 * write it, JPEG where it can't (Safari). Throws NotAPicture for a file the browser can't read.
 */
export async function shrinkPhoto(file: Blob): Promise<string> {
  // `from-image` turns a picture the way the phone held it.
  const picture = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => {
    throw new NotAPicture()
  })
  const from = Math.min(picture.width, picture.height)
  const canvas = document.createElement('canvas')
  const paint = canvas.getContext('2d')!
  // Smaller each time round, should the lowest quality still be too long.
  for (let side = Math.min(PHOTO.side, from); side >= 32; side = Math.round(side / 2)) {
    canvas.width = canvas.height = side
    // JPEG has no holes: what is clear in the picture would turn black.
    paint.fillStyle = '#fff'
    paint.fillRect(0, 0, side, side)
    paint.drawImage(picture, (picture.width - from) / 2, (picture.height - from) / 2, from, from, 0, 0, side, side)
    for (const quality of [0.85, 0.7, 0.55, 0.4]) {
      let url = canvas.toDataURL('image/webp', quality)
      if (!url.startsWith('data:image/webp')) url = canvas.toDataURL('image/jpeg', quality)
      if (url.length <= PHOTO.longest) return url
    }
  }
  throw new NotAPicture()
}
