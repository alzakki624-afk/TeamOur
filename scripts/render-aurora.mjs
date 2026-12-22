import { chromium } from 'playwright'
import fs from 'node:fs'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage()
const webp = await page.evaluate(() => {
  const canvas = document.createElement('canvas')
  const w = (canvas.width = 1600),
    h = (canvas.height = 1800),
    c = canvas.getContext('2d')
  let seed = 324658
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const lerp = (a, b, f) => a + (b - a) * f
  const smooth = (t) => t * t * (3 - 2 * t)
  const mix = (a, b, f) => a.map((v, i) => lerp(v, b[i], f))
  const clamp = (v) => Math.max(0, Math.min(1, v))
  const table = Float32Array.from({ length: 1048576 }, rand)
  function n(x, y) {
    const i = Math.floor(x),
      j = Math.floor(y)
    const a = smooth(x - i),
      b = smooth(y - j)
    const p = (i & 1023) + (j & 1023) * 1024
    return lerp(
      lerp(table[p], table[(p + 1) & 1048575], a),
      lerp(table[(p + 1024) & 1048575], table[(p + 1025) & 1048575], a),
      b,
    )
  }
  function noise(x, y, oct = 7, ridge = false) {
    let k = 0,
      t = 0.53
    for (let i = 0; i < oct; i++) {
      let l = n(x, y) - 0.5
      k += t * (ridge ? Math.abs(l) * 2 - 0.5 : l)
      const a = 1.75 * x - 1.13 * y
      y = 1.13 * x + 1.75 * y
      x = a
      t *= 0.52
    }
    return k
  }
  function radial(x, y, r, col) {
    const a = c.createRadialGradient(x, y, 0, x, y, r)
    col.forEach(([p, l]) => a.addColorStop(p, l))
    c.fillStyle = a
    c.fillRect(x - r, y - r, r * 2, r * 2)
  }
  const sky = c.createLinearGradient(0, 0, 0, 1300)
  ;['#020b24', '#062666', '#0b479e', '#238bde', '#93dffd', '#ffe6c5'].forEach((col, i) =>
    sky.addColorStop(i / 5, col),
  )
  c.fillStyle = sky
  c.fillRect(0, 0, w, h)
  radial(930, 1020, 900, [
    [0, '#dffaffbb'],
    [0.6, '#2cb7ff55'],
    [1, '#0860f200'],
  ])
  const bg = c.getImageData(0, 0, w, h)
  const pix = bg.data
  const add = (i, intensity, red = 1, green = 1, blue = 1) => {
    pix[i] += intensity * red
    pix[i + 1] += intensity * green
    pix[i + 2] += intensity * blue
  }
  for (let y = 0; y < 1300; y++)
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4
      const s = (y + x * 0.55 - 920) / 500
      const f = noise(x * 0.002, s * 4.5)
      const d = s + f * 0.34
      const ribbon = Math.pow(Math.abs(noise(0.002 * x + 20, d * 3)), 1.3)
      const dust = (rand() - 0.51) * 10
      const amount = 120 * Math.exp(-5 * d * d)
      add(p, amount * ribbon, 0.65, 1.25, 1.18)
      const stream = 0.3 + noise(x * 0.015, y * 0.0003)
      const curtain =
        y - (220 + 580 * (x / w - 0.65) ** 2 + 90 * Math.sin(x / 227) + 65 * noise(x * 0.006, 4))
      add(p, Math.exp(-Math.abs(curtain) / 155) * stream * (curtain < 0 ? 100 : 65), 0.03, 1, 0.85)
      add(p, dust + f * 15)
    }
  c.putImageData(bg, 0, 0)
  for (let i = 0; i < 4000; i++) {
    const x = rand() * w,
      y = rand() * 1010,
      t = rand() ** 9 * (1 - y / 1320)
    if (t > 0.51)
      radial(x, y, 14 * t, [
        [0, '#efffffbb'],
        [0.34, '#74bfff45'],
        [1, '#509eff00'],
      ])
    c.fillStyle = 'rgba(242,252,255,' + (0.18 + rand() * 0.7) + ')'
    c.beginPath()
    c.arc(x, y, 0.45 + t * 2, 0, Math.PI * 2)
    c.fill()
  }
  function planet(cx, cy, r, angle) {
    radial(cx, cy, r * 1.7, [
      [0, '#d5f7ff'],
      [0.59, '#9decff77'],
      [0.64, '#76d8ff33'],
      [1, '#1588ff00'],
    ])
    const b = c.getImageData(cx - r, cy - r, 2 * r, 2 * r)
    for (let y = -r; y < r; y++)
      for (let x = -r; x < r; x++) {
        const u = x / r,
          v = y / r
        const dist = Math.hypot(u, v)
        if (dist > 1) continue
        const z = Math.sqrt(1 - dist * dist)
        const side = Math.cos(angle) * u + Math.sin(angle) * v
        const shine = clamp(side * 0.73 - z * 0.58 + 0.16)
        const stone = noise(u * 3 + 8, v * 3 + z * 1.5, 8, true) + noise(v * 7 + 158, z * 7, 6) * 0.4
        const edge = (1 - z) ** 3.7
        const a = clamp(shine + stone * 0.32)
        const fill = mix(
          [3, 23, 79],
          [39, 127, 211],
          clamp(0.15 + side * 0.47 + v * 0.38 + stone * 0.09),
        )
        const color = mix(fill, [215, 250, 255], a ** 1.8)
        const q = ((y + r) * 2 * r + x + r) * 4
        for (let k = 0; k < 3; k++)
          b.data[q + k] = color[k] + edge * [221, 255, 255][k] * clamp(0.84 + side * 0.46) + rand() * 7
      }
    c.putImageData(b, cx - r, cy - r)
  }
  function orbit(front = false) {
    for (const [r, a, t] of [
      [655, -0.49, 175],
      [663, -0.49, 179],
      [480, -0.49, 143],
      [459, 0.63, 187],
    ]) {
      c.beginPath()
      c.ellipse(765, 660, r, t, a, front ? 0 : Math.PI, front ? Math.PI : 2 * Math.PI)
      c.strokeStyle = 'rgba(231,249,255,' + (front ? 0.68 : 0.42) + ')'
      c.lineWidth = 1.3
      c.stroke()
    }
  }
  orbit()
  planet(765, 660, 224, 0.49)
  orbit(true)
  planet(1140, 340, 47, 0.8)
  planet(410, 870, 61, -0.29)
  planet(1100, 970, 29, -0.4)
  for (const [x, y] of [
    [1343, 351],
    [160, 893],
    [1110, 428],
    [1015, 556],
    [524, 332],
    [837, 765],
    [611, 923],
  ]) {
    radial(x, y, 25, [
      [0, 'white'],
      [0.2, '#b0ecff99'],
      [1, '#75baff00'],
    ])
    c.fillStyle = 'white'
    c.beginPath()
    c.arc(x, y, 4, 0, Math.PI * 2)
    c.fill()
  }
  const water = 1400
  const land = c.getImageData(0, 0, w, h)
  function paint(x, y, col) {
    const idx = (x + y * w) * 4
    const gr = (rand() - 0.5) * 7
    for (let i = 0; i < 3; i++) land.data[idx + i] = col[i] + gr
  }
  // Front-to-back ridgelines with light from the right
  const heights = new Int32Array(w).fill(water)
  for (let layer = 0; layer < 6; layer++) {
    const depth = layer / 5
    const base = water - layer * 33
    const color = mix([3, 16, 41], [135, 197, 245], depth ** 1.8)
    for (let z = 850; z >= 0; z -= 1.3) {
      let last = 0
      for (let x = 0; x < w; x++) {
        const dx = (x - 950) / 800
        const dist = Math.min(1.25, Math.abs(dx))
        const r1 = noise(x * 0.0032 + layer * 13 + 8, layer * 4 + 0.002 * z + 12, 9, true)
        const r2 = noise(x * 0.0066 + layer * 19, z * 0.0042 + 51, 7)
        const ridges = 0.44 + r1 * 1.05 + r2 * 0.39
        const steep = Math.pow(dist, 1.45)
        const profile =
          layer === 0
            ? steep * 765 - 195
            : layer === 1
              ? steep * 595 + 20
              : layer === 2
                ? steep * 515 + 65
                : layer === 3
                  ? steep * 375 + 64
                  : 90 + steep * 92
        const height = profile + Math.min(370, 80 + dist * 430) * (ridges - 0.5) - z * 0.9
        const y = Math.max(0, Math.round(base - height))
        const slope = last - height
        const snow = clamp((height - 265 + depth * 110 + r2 * 170) / 90)
        const shade = (x < 950 ? slope : -slope) * 0.24
        const norm = clamp(shade - 0.1 + r1 * 0.39 + z / 1200)
        if (y < heights[x]) {
          const light = (norm * 0.25 + snow * norm * 0.65) * (layer === 0 ? 0.45 : 1)
          const col = mix(color, [211, 242, 255], light)
          for (let j = y; j < heights[x]; j++) paint(x, j, col)
          heights[x] = y
        }
        last = height
      }
    }
  }
  for (let y = water; y < h; y++)
    for (let x = 0; x < w; x++) {
      const t = (y - water) / 400
      const dx = noise(x * 0.021, y * 0.32, 4)
      const offset = Math.floor(dx * (155 * t + 24))
      const k =
        ((clamp((x + offset) / w) * (w - 1)) | 0) +
        w * Math.min(water - 1, Math.floor(water - (y - water) * 1.75 + dx * 120 * t))
      const src = land.data.slice(k * 4, k * 4 + 3)
      const glow = clamp(1 - Math.abs(x - 971 + offset) / (32 + 309 * t))
      paint(
        x,
        y,
        mix(mix([1, 19, 47], src, 0.69 - 0.44 * t), [145, 218, 255], clamp((0.16 + dx * 2.2) * glow)),
      )
    }
  c.putImageData(land, 0, 0)
  const url = canvas.toDataURL('image/webp', 0.91)
  return url
})
fs.writeFileSync('public/aurora.webp', Buffer.from(webp.split(',')[1], 'base64'))
await browser.close()
