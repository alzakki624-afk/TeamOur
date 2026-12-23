// Displace the backdrop towards the centre of the lens. The text stays sharp.
function lensMap() {
  const canvas = document.createElement('canvas')
  const width = (canvas.width = 240)
  const height = (canvas.height = 64)
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const pixels = ctx.createImageData(width, height)
  const r = height / 2
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x - Math.max(r, Math.min(width - r, x))
      const dy = y - r
      const d = Math.hypot(dx, dy)
      const edge = Math.min(1, Math.max(0, (r - d) / 13))
      const bend = (Math.pow(1 - edge, 2) * 120) / Math.max(1, d)
      pixels.data.set([128 - dx * bend, 128 - dy * bend, 128, 255], (y * width + x) * 4)
    }
  }
  ctx.putImageData(pixels, 0, 0)
  return canvas.toDataURL()
}

const map = typeof document === 'undefined' ? undefined : lensMap()

export function GlassLens() {
  if (!map) return null
  return (
    <svg width="0" height="0" aria-hidden="true" focusable="false" style={{ position: 'absolute' }}>
      <defs>
        <filter
          id="teamour-lens"
          x="0"
          y="0"
          width="100%"
          height="100%"
          colorInterpolationFilters="sRGB"
        >
          <feImage
            href={map}
            x="0"
            y="0"
            width="100%"
            height="100%"
            preserveAspectRatio="none"
            result="map"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="map"
            xChannelSelector="R"
            yChannelSelector="G"
            scale="22"
          />
        </filter>
      </defs>
    </svg>
  )
}
