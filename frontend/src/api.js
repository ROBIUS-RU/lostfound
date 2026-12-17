// Lost & Found API client.
// All requests use relative paths /api/* and /uploads/* —
// Caddy proxies them to the backend.

const JSON_HEADERS = { 'Content-Type': 'application/json' }

async function request(path, { method = 'GET', body, headers = {} } = {}) {
  const res = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  let data = null
  try {
    data = await res.json()
  } catch {
    // empty or non-JSON response
  }
  if (!res.ok) {
    const message = data?.error?.message || `Server error (${res.status})`
    throw Object.assign(new Error(message), { status: res.status })
  }
  return data
}

export const api = {
  // Reference data
  meta: () => request('/api/meta'),

  // Photos: raw body, the frontend compresses to JPEG beforehand
  uploadPhoto: async (blob) => {
    const res = await fetch('/api/upload', {
      method: 'POST',
      headers: { 'Content-Type': blob.type || 'image/jpeg' },
      body: blob,
    })
    const data = await res.json().catch(() => null)
    if (!res.ok) {
      throw Object.assign(new Error(data?.error?.message || 'Failed to upload photo'), {
        status: res.status,
      })
    }
    return data // { file, url, size }
  },

  // Mock AI photo analysis
  aiAnalyze: (photo) => request('/api/ai/analyze', { method: 'POST', body: { photo } }),

  // Found items
  createItem: (payload) => request('/api/items', { method: 'POST', body: payload }),
  listItems: (params = {}) => {
    const qs = new URLSearchParams()
    for (const [k, v] of Object.entries(params)) {
      if (v === '' || v === null || v === undefined) continue
      if (Array.isArray(v)) {
        if (v.length === 0) continue
        qs.set(k, v.join(','))
        continue
      }
      qs.set(k, String(v))
    }
    return request(`/api/items?${qs.toString()}`)
  },
  getItem: (id, finderToken) =>
    request(`/api/items/${id}`, {
      headers: finderToken ? { 'X-Finder-Token': finderToken } : {},
    }),
  returnItem: (id, finderToken) =>
    request(`/api/items/${id}/return`, {
      method: 'POST',
      headers: { ...JSON_HEADERS, 'X-Finder-Token': finderToken },
      body: {},
    }),
  // Edit a listing as the author (via finder token)
  updateItem: (id, finderToken, payload) =>
    request(`/api/items/${id}`, {
      method: 'PUT',
      headers: { ...JSON_HEADERS, 'X-Finder-Token': finderToken },
      body: payload,
    }),
  // Delete a listing as the author (via finder token)
  deleteItem: (id, finderToken) =>
    request(`/api/items/${id}`, {
      method: 'DELETE',
      headers: { 'X-Finder-Token': finderToken },
    }),

  // "This is mine!" chat
  claimItem: (id, nickname) =>
    request(`/api/items/${id}/claim`, { method: 'POST', body: { nickname } }),
  // finderTokens — an array of tokens (for all browser listings) or a single token
  myThreads: (finderTokens) =>
    request('/api/my-threads', {
      headers: { 'X-Finder-Token': (Array.isArray(finderTokens) ? finderTokens : [finderTokens]).join(',') },
    }),
  // Chats as a claimant: chat tokens from localStorage (claim_threads)
  myClaimThreads: (tokens) =>
    request(`/api/my-claim-threads?t=${encodeURIComponent((tokens || []).join(','))}`),
  threadMessages: (threadId, token) =>
    request(`/api/threads/${threadId}/messages?t=${encodeURIComponent(token)}`),
  threadSend: (threadId, token, body) =>
    request(`/api/threads/${threadId}/messages?t=${encodeURIComponent(token)}`, {
      method: 'POST',
      body: { body },
    }),
  threadReturn: (threadId, finderToken) =>
    request(`/api/threads/${threadId}/return?t=${encodeURIComponent(finderToken)}`, {
      method: 'POST',
      headers: { 'X-Finder-Token': finderToken },
      body: {},
    }),

  // Notification subscriptions
  createSub: (filters) => request('/api/subscriptions', { method: 'POST', body: filters }),
  subMatches: (token) => request(`/api/subscriptions/${token}/matches`),
  deleteSub: (token) => request(`/api/subscriptions/${token}`, { method: 'DELETE' }),
}
