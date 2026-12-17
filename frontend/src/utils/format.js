// Date and time formatting.

const MS_PER_MIN = 60 * 1000
const MS_PER_HOUR = 60 * 60 * 1000
const MS_PER_DAY = 24 * MS_PER_HOUR

/** "5 min ago", "2 h ago", "yesterday", "Dec 3", etc. */
export function timeAgo(ms) {
  if (!ms) return ''
  const now = Date.now()
  const diff = now - ms
  if (diff < MS_PER_MIN) return 'just now'
  if (diff < MS_PER_HOUR) {
    const m = Math.floor(diff / MS_PER_MIN)
    return `${m} min ago`
  }
  if (diff < MS_PER_DAY) {
    const h = Math.floor(diff / MS_PER_HOUR)
    return `${h} h ago`
  }
  if (diff < 2 * MS_PER_DAY) return 'yesterday'
  if (diff < 7 * MS_PER_DAY) {
    const d = Math.floor(diff / MS_PER_DAY)
    return `${d} d ago`
  }
  const date = new Date(ms)
  return date.toLocaleDateString('en-US', { day: 'numeric', month: 'short' })
}

/** Full date: "December 8, 2026, 2:30 PM" */
export function fullDate(ms) {
  if (!ms) return ''
  const date = new Date(ms)
  return date.toLocaleString('en-US', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** Short time for chat: "2:30 PM" */
export function chatTime(ms) {
  if (!ms) return ''
  const date = new Date(ms)
  return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
}
