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
        // Мои находки (по сохранённым id, с finder-токеном — видно скрытые приметы)
        const itemResults = await Promise.allSettled(
          ids.map((id) => api.getItem(id, getFinderToken(id))),
        )
        const loadedItems = itemResults
          .filter((r) => r.status === 'fulfilled')
          .map((r) => r.value)

        // Чаты от владельцев: все finder-токены этого браузера, а не только первый
        let loadedThreads = []
        const finderTokens = ids.map(getFinderToken).filter(Boolean)
        if (finderTokens.length) {
          const t = await api.myThreads(finderTokens)
          loadedThreads = t.threads || []
        }

        // Мои чаты как заявителя (потерявшего): токены из localStorage.
        // Без этого чат терялся при закрытии сайта — возвращаться было некуда.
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
    // Нашедший открывает чат своим finder-токеном находки
    const ft = getFinderToken(t.item_id)
    if (ft) saveThreadToken(t.thread_id, ft)
    navigate(`/chat/${t.thread_id}`)
  }

  const openClaimThread = (t) => {
    // Заявитель открывает чат сохранённым thread-токеном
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
        <p className="text-sm">Загружаем ваши находки…</p>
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
          ← К ленте
        </button>
      </div>
    )
  }

  if (items.length === 0 && threads.length === 0 && claimThreads.length === 0) {
    return (
      <EmptyState
        icon="box"
        title="Вы ещё ничего не публиковали"
        subtitle="Найдите вещь и опубликуйте её — так вы поможете владельцу её вернуть. Или публикуйте свою потерю."
        action={{ to: '/find', label: 'Опубликовать' }}
      />
    )
  }

  return (
    <div className="px-4 py-4">
      <h2 className="mb-1 text-lg font-bold text-slate-900">Мои находки и потери</h2>
      <p className="mb-4 text-xs text-slate-500">
        Что опубликовано с этого устройства
      </p>

      {/* Мои чаты как заявителя (потерявшего вещь) */}
      {claimThreads.length > 0 && (
        <div className="mb-6">
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
            <HandHeart size={16} className="text-rose-500" />
            Мои чаты (я потерял)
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
                      {t.name || t.category || 'Вещь'}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {t.type === 'lost' ? 'Потеря' : 'Находка'} · {timeAgo(t.created_at)}
                    </p>
                  </div>
                  {closed ? (
                    <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                      Возвращено
                    </span>
                  ) : (
                    <span className="shrink-0 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-600">
                      Чат открыт
                    </span>
                  )}
                  <ChevronRight size={18} className="shrink-0 text-slate-300" />
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Отклики на посты */}
      {threads.length > 0 && (
        <div className="mb-6">
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
            <MessageSquare size={16} className="text-indigo-500" />
            Отклики и заявки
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
                    {t.claimant_nick || 'Аноним'}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {t.type === 'lost' ? 'Потеря · ' : ''}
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
                  {t.type === 'lost' ? 'Потеря' : 'Находка'}
                </span>
                <ChevronRight size={18} className="shrink-0 text-slate-300" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Мои находки */}
      <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
        <PackageSearch size={16} className="text-emerald-500" />
        Опубликованные вещи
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
                  {item.type === 'lost' ? 'Потеря · ' : ''}
                  {item.location || 'место не указано'} · {timeAgo(item.created_at)}
                </p>
              </div>
              {returned ? (
                <CheckCircle2 size={18} className="shrink-0 text-emerald-500" />
              ) : (
                <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                  Активна
                </span>
              )}
            </Link>
          )
        })}
      </div>
    </div>
  )
}