import React, { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  PackageSearch,
  Loader2,
  MessageSquare,
  HandHeart,
  CheckCircle2,
  ChevronRight,
  Camera,
} from 'lucide-react'
import { useToast } from '../components/Toast'
import EmptyState from '../components/EmptyState'
import { api } from '../api'
import {
  getMyItemIds,
  getFinderToken,
  getThreadToken,
  getClaimThreads,
  saveThreadToken,
} from '../utils/storage'
import { timeAgo } from '../utils/format'

export default function MyItems({ meta }) {
  const navigate = useNavigate()
  const toast = useToast()

  const [items, setItems] = useState([])
  const [threads, setThreads] = useState([])
  const [claimThreads, setClaimThreads] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    let cancelled = false

    async function load() {
      setLoading(true)
      setError(null)
      const ids = getMyItemIds()
      try {
        // My found items (by saved ids, with finder token — hidden details visible)
        const itemResults = await Promise.allSettled(
          ids.map((id) => api.getItem(id, getFinderToken(id))),
        )
        const loadedItems = itemResults
          .filter((r) => r.status === 'fulfilled')
          .map((r) => r.value)

        // Chats from owners: all finder tokens of this browser, not just the first
        let loadedThreads = []
        const finderTokens = ids.map(getFinderToken).filter(Boolean)
        if (finderTokens.length) {
          const t = await api.myThreads(finderTokens)
          loadedThreads = t.threads || []
        }

        // My chats as a claimant (the one who lost): tokens from localStorage.
        // Without this the chat was lost when the site was closed — there was
        // no way back to it.
        let loadedClaim = []
        const claimList = getClaimThreads()
        if (claimList.length) {
          const ct = await api.myClaimThreads(claimList.map((x) => x.token))
          loadedClaim = ct.threads || []
        }

        if (!cancelled) {
          setItems(loadedItems)
          setThreads(loadedThreads)
          setClaimThreads(loadedClaim)
        }
      } catch (e) {
        if (!cancelled) setError(e.message)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [])

  const openThread = (t) => {
    // The finder opens the chat with their own finder token for the item
    const ft = getFinderToken(t.item_id)
    if (ft) saveThreadToken(t.thread_id, ft)
    navigate(`/chat/${t.thread_id}`)
  }

  const openClaimThread = (t) => {
    // The claimant opens the chat with the saved thread token
    const entry = getClaimThreads().find(
      (x) => x && String(x.thread_id) === String(t.thread_id),
    )
    const token = (entry && entry.token) || getThreadToken(t.thread_id)
    if (token) saveThreadToken(t.thread_id, token)
    navigate(`/chat/${t.thread_id}`)
  }

  if (loading) {
    return (
      <div className="flex flex-col items-center gap-3 py-20 text-slate-400">
        <Loader2 size={32} className="animate-spin" />
        <p className="text-sm">Loading your items…</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="px-4 py-12 text-center">
        <p className="mb-4 text-sm text-rose-600">{error}</p>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="rounded-full bg-slate-100 px-5 py-2.5 text-sm font-medium text-slate-600"
        >
          ← Back to feed
        </button>
      </div>
    )
  }

  if (items.length === 0 && threads.length === 0 && claimThreads.length === 0) {
    return (
      <EmptyState
        icon="box"
        title="You have not published anything yet"
        subtitle="Find an item and publish it — that way you help the owner get it back. Or publish your own lost item."
        action={{ to: '/find', label: 'Publish' }}
      />
    )
  }

  return (
    <div className="px-4 py-4">
      <h2 className="mb-1 text-lg font-bold text-slate-900">My finds and losses</h2>
      <p className="mb-4 text-xs text-slate-500">
        Published from this device
      </p>

      {/* My chats as a claimant (the one who lost the item) */}
      {claimThreads.length > 0 && (
        <div className="mb-6">
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
            <HandHeart size={16} className="text-rose-500" />
            My chats (I lost it)
          </h3>
          <div className="space-y-2">
            {claimThreads.map((t) => {
              const closed = t.status === 'returned' || t.item_status === 'returned'
              return (
                <button
                  key={t.thread_id}
                  type="button"
                  onClick={() => openClaimThread(t)}
                  className="flex w-full items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 text-left shadow-sm transition hover:border-rose-200"
                >
                  <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-slate-100">
                    {t.photo_url ? (
                      <img src={t.photo_url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-slate-300">
                        <Camera size={18} />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-800">
                      {t.name || t.category || 'Item'}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {t.type === 'lost' ? 'Lost' : 'Found'} · {timeAgo(t.created_at)}
                    </p>
                  </div>
                  {closed ? (
                    <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                      Returned
                    </span>
                  ) : (
                    <span className="shrink-0 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-600">
                      Chat open
                    </span>
                  )}
                  <ChevronRight size={18} className="shrink-0 text-slate-300" />
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Responses to posts */}
      {threads.length > 0 && (
        <div className="mb-6">
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
            <MessageSquare size={16} className="text-indigo-500" />
            Responses and claims
          </h3>
          <div className="space-y-2">
            {threads.map((t) => (
              <button
                key={t.thread_id}
                type="button"
                onClick={() => openThread(t)}
                className="flex w-full items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 text-left shadow-sm transition hover:border-indigo-200"
              >
                <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-slate-100">
                  {t.photo_url ? (
                    <img src={t.photo_url} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-slate-300">
                      <Camera size={18} />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-800">
                    {t.claimant_nick || 'Anonymous'}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {t.type === 'lost' ? 'Lost · ' : ''}
                    {t.name || t.category} · {timeAgo(t.created_at)}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                    t.type === 'lost'
                      ? 'bg-rose-50 text-rose-600'
                      : 'bg-emerald-50 text-emerald-700'
                  }`}
                >
                  {t.type === 'lost' ? 'Lost' : 'Found'}
                </span>
                <ChevronRight size={18} className="shrink-0 text-slate-300" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* My found items */}
      <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
        <PackageSearch size={16} className="text-emerald-500" />
        Published items
      </h3>
      <div className="grid gap-3 sm:grid-cols-2">
        {items.map((item) => {
          const returned = item.status === 'returned'
          return (
            <Link
              key={item.id}
              to={`/item/${item.id}`}
              className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm transition hover:border-emerald-200"
            >
              <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-slate-100">
                {item.photo_url ? (
                  <img src={item.photo_url} alt="" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-slate-300">
                    <PackageSearch size={18} />
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-800">
                  {item.name || item.category}
                </p>
                <p className="truncate text-xs text-slate-500">
                  {item.type === 'lost' ? 'Lost · ' : ''}
                  {item.location || 'location not specified'} · {timeAgo(item.created_at)}
                </p>
              </div>
              {returned ? (
                <CheckCircle2 size={18} className="shrink-0 text-emerald-500" />
              ) : (
                <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                  Active
                </span>
              )}
            </Link>
          )
        })}
      </div>
    </div>
  )
}