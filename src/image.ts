// Image helpers: shrink and crop photos before saving.

const loadImg = (file: Blob) => new Promise<HTMLImageElement>((res, rej) => {
  const img = new Image()
  img.onload = () => res(img); img.onerror = rej
  img.src = URL.createObjectURL(file)
})

export async function shrink(file: Blob, max = 1000, q = 0.8): Promise<string> {
  const img = await loadImg(file)
  const k = Math.min(1, max / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', q)
}

/** Square crop of the photo (face-biased toward the top), no filters. */
export async function squareCrop(file: Blob, S = 600): Promise<string> {
  const img = await loadImg(file)
  const c = document.createElement('canvas'); c.width = c.height = S
  const side = Math.min(img.width, img.height)
  c.getContext('2d')!.drawImage(img, (img.width - side) / 2, (img.height - side) / 3, side, side, 0, 0, S, S)
  return c.toDataURL('image/jpeg', 0.88)
}
