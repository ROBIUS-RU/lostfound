// Photo compression before upload.
// Solves the iPhone HEIC problem: converts to JPEG via canvas.

const MAX_SIDE = 1600
const QUALITY = 0.85

/**
 * Loads a File/Blob into an Image, downscales to MAX_SIDE and renders to JPEG.
 * Returns { blob, type } — an object ready to send.
 */
export async function compressImage(file) {
  // Try createImageBitmap (faster, but not available everywhere)
  let img
  let fallbackUrl = null
  try {
    try {
      img = await createImageBitmap(file)
    } catch {
      // Fallback via <img>
      fallbackUrl = URL.createObjectURL(file)
      img = await new Promise((resolve, reject) => {
        const el = document.createElement('img')
        el.onload = () => resolve(el)
        el.onerror = () => reject(new Error('Failed to open image'))
        el.src = fallbackUrl
      })
    }

    const w = img.width || img.naturalWidth
    const h = img.height || img.naturalHeight
    if (!w || !h) throw new Error('Image is corrupted')

    const scale = Math.min(1, MAX_SIDE / Math.max(w, h))
    const tw = Math.round(w * scale)
    const th = Math.round(h * scale)

    const canvas = document.createElement('canvas')
    canvas.width = tw
    canvas.height = th
    const ctx = canvas.getContext('2d')
    // White background for transparency (PNG -> JPEG)
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, tw, th)
    ctx.drawImage(img, 0, 0, tw, th)

    // Try JPEG, then WebP, then PNG
    let blob = await canvasToBlob(canvas, 'image/jpeg', QUALITY)
    let type = 'image/jpeg'
    if (!blob) {
      blob = await canvasToBlob(canvas, 'image/webp', 0.85)
      type = 'image/webp'
    }
    if (!blob) {
      blob = await canvasToBlob(canvas, 'image/png')
      type = 'image/png'
    }
    if (!blob) throw new Error('Failed to process image')

    return { blob, type }
  } finally {
    // Release the object URL even if an exception occurred along the way
    if (fallbackUrl) URL.revokeObjectURL(fallbackUrl)
  }
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => {
    canvas.toBlob((b) => resolve(b), type, quality)
  })
}
