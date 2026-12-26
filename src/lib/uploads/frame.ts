/**
 * What a video shows right now, as a picture at most `widest` pixels wide, in the first of these types that the browser
 * can write. The picture is taken at once; only packing it takes a moment. Rejects when the video may not be read.
 */
export async function drawFrame(video: HTMLVideoElement, widest: number, types: string[]): Promise<Blob> {
  if (!video.videoWidth) throw new Error('It has no picture')
  const scale = Math.min(1, widest / video.videoWidth)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(video.videoWidth * scale)
  canvas.height = Math.round(video.videoHeight * scale)
  canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height)
  for (const type of types) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.8))
    // A browser that can't write a type gives a PNG instead, which is far larger.
    if (blob?.type === type) return blob
  }
  throw new Error('No picture came out')
}
