// Local token storage in localStorage.
// Anonymous model: the finder keeps the finder_token of their found item,
// the loser keeps the chat thread_token. Everything lives only in the user's browser.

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
    // localStorage may be blocked — don't crash the app
  }
}

function remove(key) {
  try {
    localStorage.removeItem(PREFIX + key)
  } catch {
    // ignore
  }
}

// --- Finder tokens: item_id -> finder_token ---
export function saveFinderToken(itemId, token) {
  set(`finder_${itemId}`, token)
}

export function getFinderToken(itemId) {
  return get(`finder_${itemId}`)
}

export function removeFinderToken(itemId) {
  remove(`finder_${itemId}`)
}

// --- Chat tokens: thread_id -> thread_token ---
export function saveThreadToken(threadId, token) {
  set(`thread_${threadId}`, token)
}

export function getThreadToken(threadId) {
  return get(`thread_${threadId}`)
}

// --- List of own chats as a claimant (loser): [{thread_id, token}] ---
// Needed so that after a reload or site close the user sees their chats again:
// a single chat token cannot be found by thread_id, so we keep the
// (thread_id, token) pair in a separate list.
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

// --- Notification subscription token ---
export function saveSubToken(token) {
  set('sub_token', token)
}

export function getSubToken() {
  return get('sub_token')
}

export function removeSubToken() {
  remove('sub_token')
}

// --- List of own found items (ids of items created from this browser) ---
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

// --- Finder nickname (for chat and signature) ---
export function getFinderNick() {
  return get('finder_nick') || ''
}

export function setFinderNick(nick) {
  set('finder_nick', nick)
}

// --- Loser nickname ---
export function getClaimantNick() {
  return get('claimant_nick') || ''
}

export function setClaimantNick(nick) {
  set('claimant_nick', nick)
}
