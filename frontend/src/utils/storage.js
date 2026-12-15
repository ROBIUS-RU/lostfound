// Локальное хранение токенов в localStorage.
// Анонимная модель: нашедший хранит finder_token своей находки,
// потерявший — thread_token чата. Всё живёт только в браузере пользователя.

const PREFIX = 'lf_'

function get(key) {
  try {
    return localStorage.getItem(PREFIX + key)
  } catch {
    return null
  }
}

function set(key, value) {
  try {
    localStorage.setItem(PREFIX + key, value)
  } catch {
    // localStorage может быть заблокирован — не роняем приложение
  }
}

function remove(key) {
  try {
    localStorage.removeItem(PREFIX + key)
  } catch {
    // игнорируем
  }
}

// --- Токены нашедшего: item_id -> finder_token ---
export function saveFinderToken(itemId, token) {
  set(`finder_${itemId}`, token)
}

export function getFinderToken(itemId) {
  return get(`finder_${itemId}`)
}

export function removeFinderToken(itemId) {
  remove(`finder_${itemId}`)
}

// --- Токены чатов: thread_id -> thread_token ---
export function saveThreadToken(threadId, token) {
  set(`thread_${threadId}`, token)
}

export function getThreadToken(threadId) {
  return get(`thread_${threadId}`)
}

// --- Список своих чатов как заявителя (потерявшего): [{thread_id, token}] ---
// Нужен, чтобы после перезагрузки/перезакрытия сайта пользователь снова
// видел свои чаты: токен одного чата по thread_id найти нельзя, поэтому
// храним пару (thread_id, token) отдельным списком.
export function getClaimThreads() {
  try {
    const raw = get('claim_threads')
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

export function saveClaimThread(threadId, token) {
  const list = getClaimThreads()
  const i = list.findIndex((t) => t && String(t.thread_id) === String(threadId))
  if (i >= 0) list[i] = { thread_id: threadId, token }
  else list.push({ thread_id: threadId, token })
  set('claim_threads', JSON.stringify(list))
}

// --- Токен подписки на уведомления ---
export function saveSubToken(token) {
  set('sub_token', token)
}

export function getSubToken() {
  return get('sub_token')
}

export function removeSubToken() {
  remove('sub_token')
}

// --- Список своих находок (id находок, созданных с этого браузера) ---
export function getMyItemIds() {
  try {
    const raw = get('my_items')
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

export function saveMyItemId(itemId) {
  const ids = getMyItemIds()
  if (!ids.includes(itemId)) {
    set('my_items', JSON.stringify([...ids, itemId]))
  }
}

export function removeMyItemId(itemId) {
  set('my_items', JSON.stringify(getMyItemIds().filter((id) => id !== itemId)))
}

// --- Ник нашедшего (для чата и подписи) ---
export function getFinderNick() {
  return get('finder_nick') || ''
}

export function setFinderNick(nick) {
  set('finder_nick', nick)
}

// --- Ник потерявшего ---
export function getClaimantNick() {
  return get('claimant_nick') || ''
}

export function setClaimantNick(nick) {
  set('claimant_nick', nick)
}