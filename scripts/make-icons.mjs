// Draws the app icon (black square, glowing blue frame and diamond) as PNGs, no dependencies.
import { writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td))
  return Buffer.concat([len, td, c])
}
function png(size) {
  const raw = Buffer.alloc((size * 3 + 1) * size)
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0
    for (let x = 0; x < size; x++) {
      const u = x / size - 0.5, v = y / size - 0.5
      const frame = Math.max(Math.abs(u), Math.abs(v))
      const dFrame = Math.abs(frame - 0.36)
      const dDiamond = Math.abs(Math.abs(u) + Math.abs(v) - 0.2)
      const glow = Math.max(Math.exp(-(((dFrame * size) / (size * 0.012)) ** 2)), Math.exp(-(((dDiamond * size) / (size * 0.018)) ** 2)))
      const halo = Math.max(Math.exp(-dFrame * 18), Math.exp(-dDiamond * 14)) * 0.35
      const t = Math.min(1, glow + halo)
      const i = y * (size * 3 + 1) + 1 + x * 3
      raw[i] = Math.round(5 + t * (80 - 5) + glow * 120)
      raw[i + 1] = Math.round(7 + t * (180 - 7) + glow * 60)
      raw[i + 2] = Math.round(13 + t * (255 - 13))
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
writeFileSync('public/icon-192.png', png(192))
writeFileSync('public/icon-512.png', png(512))
writeFileSync('public/apple-touch-icon.png', png(180))
console.log('icons written')
