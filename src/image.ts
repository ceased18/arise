// Image helpers: shrink photos before saving, and the "Awaken" filter that turns a selfie
// into a cel-shaded, glowing System-style portrait.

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

/** Square crop, posterized tones, ink outlines, blue/violet duotone with a glow rim. */
export async function awaken(file: Blob, hue: [number, number, number] = [92, 200, 255]): Promise<string> {
  const img = await loadImg(file)
  const S = 512
  const c = document.createElement('canvas'); c.width = c.height = S
  const g = c.getContext('2d')!
  const side = Math.min(img.width, img.height)
  g.filter = 'contrast(1.25) saturate(1.2) blur(1.2px)' // smooth skin and noise before posterizing
  g.drawImage(img, (img.width - side) / 2, (img.height - side) / 2.6, side, side, 0, 0, S, S)
  g.filter = 'none'
  const src = g.getImageData(0, 0, S, S)
  const d = src.data
  const lum = new Float32Array(S * S)
  for (let i = 0; i < S * S; i++) lum[i] = (0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]) / 255

  const out = g.createImageData(S, S)
  const o = out.data
  const shadow = [10, 8, 40], mid = [60, 50, 150]
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x
    // Sobel edge strength -> ink lines
    const L = (xx: number, yy: number) => lum[Math.min(S - 1, Math.max(0, yy)) * S + Math.min(S - 1, Math.max(0, xx))]
    const gx = -L(x - 1, y - 1) - 2 * L(x - 1, y) - L(x - 1, y + 1) + L(x + 1, y - 1) + 2 * L(x + 1, y) + L(x + 1, y + 1)
    const gy = -L(x - 1, y - 1) - 2 * L(x, y - 1) - L(x + 1, y - 1) + L(x - 1, y + 1) + 2 * L(x, y + 1) + L(x + 1, y + 1)
    const edge = Math.min(1, Math.hypot(gx, gy) * 2.2)
    // 4-step cel shading
    const t = Math.min(3, Math.floor(lum[i] * 4.2)) / 3
    const col = t < 0.5
      ? shadow.map((v, k) => v + (mid[k] - v) * (t / 0.5))
      : mid.map((v, k) => v + (hue[k] - v) * ((t - 0.5) / 0.5))
    const ink = edge > 0.35 ? 1 - Math.min(1, (edge - 0.35) * 2.5) : 1
    o[i * 4] = col[0] * ink; o[i * 4 + 1] = col[1] * ink; o[i * 4 + 2] = col[2] * ink; o[i * 4 + 3] = 255
  }
  g.putImageData(out, 0, 0)
  // glow rim + vignette + scanlines
  const v = g.createRadialGradient(S / 2, S / 2, S * 0.25, S / 2, S / 2, S * 0.72)
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(2,4,20,0.85)')
  g.fillStyle = v; g.fillRect(0, 0, S, S)
  g.globalCompositeOperation = 'screen'
  const rim = g.createLinearGradient(0, S, 0, 0)
  rim.addColorStop(0, `rgba(${hue.join(',')},0.35)`); rim.addColorStop(0.5, 'rgba(0,0,0,0)')
  g.fillStyle = rim; g.fillRect(0, 0, S, S)
  g.globalCompositeOperation = 'source-over'
  g.fillStyle = 'rgba(0,0,0,0.12)'
  for (let y = 0; y < S; y += 3) g.fillRect(0, y, S, 1)
  return c.toDataURL('image/jpeg', 0.88)
}
