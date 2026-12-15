// Сжатие фото перед загрузкой.
// Решает проблему HEIC с iPhone: превращаем в JPEG через canvas.

const MAX_SIDE = 1600
const QUALITY = 0.85

/**
 * Загружает File/Blob в Image, уменьшает до MAX_SIDE и рендерит в JPEG.
 * Возвращает { blob, type } — готовый к отправке объект.
 */
export async function compressImage(file) {
  // Пытаемся использовать createImageBitmap (быстрее, но не везде)
  let img
  let fallbackUrl = null
  try {
    try {
      img = await createImageBitmap(file)
    } catch {
      // Фоллбэк через <img>
      fallbackUrl = URL.createObjectURL(file)
      img = await new Promise((resolve, reject) => {
        const el = document.createElement('img')
        el.onload = () => resolve(el)
        el.onerror = () => reject(new Error('Не удалось открыть изображение'))
        el.src = fallbackUrl
      })
    }

    const w = img.width || img.naturalWidth
    const h = img.height || img.naturalHeight
    if (!w || !h) throw new Error('Изображение повреждено')

    const scale = Math.min(1, MAX_SIDE / Math.max(w, h))
    const tw = Math.round(w * scale)
    const th = Math.round(h * scale)

    const canvas = document.createElement('canvas')
    canvas.width = tw
    canvas.height = th
    const ctx = canvas.getContext('2d')
    // Белая подложка для прозрачности (PNG -> JPEG)
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, tw, th)
    ctx.drawImage(img, 0, 0, tw, th)

    // Пробуем JPEG, потом WebP, потом PNG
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
    if (!blob) throw new Error('Не удалось обработать изображение')

    return { blob, type }
  } finally {
    // Освобождаем object URL, даже если на пути было исключение
    if (fallbackUrl) URL.revokeObjectURL(fallbackUrl)
  }
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => {
    canvas.toBlob((b) => resolve(b), type, quality)
  })
}