import { photoSize, validPhoto } from './profileFields'

export async function thumbnail(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
    throw Error('Gunakan foto JPG, PNG, atau WebP.')
  if (!file.size || file.size > 5 * 1024 * 1024) throw Error('Pilih foto berukuran maksimal 5 MB.')
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode().catch(() => {
      throw Error('Foto tidak bisa dibuka. Pilih gambar lain.')
    })
    const { naturalWidth: w, naturalHeight: h } = image
    if (w * h > 40_000_000) throw Error('Gunakan foto dengan resolusi hingga 40 megapiksel.')
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = photoSize
    const ctx = canvas.getContext('2d')
    if (!ctx) throw Error('Perangkat ini tidak dapat memproses foto.')
    const side = Math.min(w, h)
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, photoSize, photoSize)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, (w - side) / 2, (h - side) / 2, side, side, 0, 0, photoSize, photoSize)
    for (const quality of [0.85, 0.7, 0.5]) {
      const value = canvas.toDataURL('image/jpeg', quality)
      if (validPhoto(value)) return value
    }
    throw Error('Foto tidak dapat diperkecil. Coba foto lain.')
  } finally {
    URL.revokeObjectURL(url)
  }
}
