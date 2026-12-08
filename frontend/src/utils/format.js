// Форматирование дат и времени на русском.

const MS_PER_MIN = 60 * 1000
const MS_PER_HOUR = 60 * 60 * 1000
const MS_PER_DAY = 24 * MS_PER_HOUR

/** «5 мин назад», «2 ч назад», «вчера», «3 дек» и т.п. */
export function timeAgo(ms) {
  if (!ms) return ''
  const now = Date.now()
  const diff = now - ms
  if (diff < MS_PER_MIN) return 'только что'
  if (diff < MS_PER_HOUR) {
    const m = Math.floor(diff / MS_PER_MIN)
    return `${m} мин назад`
  }
  if (diff < MS_PER_DAY) {
    const h = Math.floor(diff / MS_PER_HOUR)
    return `${h} ч назад`
  }
  if (diff < 2 * MS_PER_DAY) return 'вчера'
  if (diff < 7 * MS_PER_DAY) {
    const d = Math.floor(diff / MS_PER_DAY)
    return `${d} дн назад`
  }
  const date = new Date(ms)
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
}

/** Полная дата: «8 декабря 2026, 14:30» */
export function fullDate(ms) {
  if (!ms) return ''
  const date = new Date(ms)
  return date.toLocaleString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** Короткое время для чата: «14:30» */
export function chatTime(ms) {
  if (!ms) return ''
  const date = new Date(ms)
  return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
}