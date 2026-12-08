import React, { useState, useEffect, useCallback } from 'react'
import {
  Search as SearchIcon,
  Loader2,
  Bell,
  BellOff,
  X,
  Check,
} from 'lucide-react'
import ItemCard from '../components/ItemCard'
import EmptyState from '../components/EmptyState'
import { useToast } from '../components/Toast'
import { api } from '../api'
import {
  saveSubToken,
  getSubToken,
  removeSubToken,
} from '../utils/storage'

export default function Search({ meta }) {
  const toast = useToast()
  const [query, setQuery] = useState('')
  // color — массив (мультивыбор)
  const [filters, setFilters] = useState({
    category: '',
    color: [],
    building: '',
  })
  const [results, setResults] = useState([])
  const [searched, setSearched] = useState(false)
  const [loading, setLoading] = useState(false)
  const [showFilters, setShowFilters] = useState(false)

  // Подписка
  const [subToken, setSubToken] = useState(getSubToken())
  const [subMatches, setSubMatches] = useState([])
  const [checkingSub, setCheckingSub] = useState(false)

  const doSearch = useCallback(async () => {
    setLoading(true)
    try {
      const data = await api.listItems({
        q: query,
        category: filters.category,
        color: filters.color,
        building: filters.building,
        page_size: 50,
      })
      setResults(data.items)
      setSearched(true)
    } catch (e) {
      toast(e.message, 'error')
    } finally {
      setLoading(false)
    }
  }, [query, filters, toast])

  // Автопоиск при вводе (с debounce). color — массив, проверяем длину
  useEffect(() => {
    const hasFilters =
      Boolean(query) ||
      Boolean(filters.category) ||
      filters.color.length > 0 ||
      Boolean(filters.building)
    if (!hasFilters) {
      setResults([])
      setSearched(false)
      return
    }
    const timer = setTimeout(doSearch, 350)
    return () => clearTimeout(timer)
  }, [query, filters, doSearch])

  // Проверяем новые находки по подписке
  const checkSubscription = useCallback(async () => {
    if (!subToken) return
    setCheckingSub(true)
    try {
      const data = await api.subMatches(subToken)
      setSubMatches(data.items || [])
    } catch {
      // токен мог протухнуть — чистим
      removeSubToken()
      setSubToken(null)
    } finally {
      setCheckingSub(false)
    }
  }, [subToken])

  useEffect(() => {
    checkSubscription()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const subscribe = async () => {
    try {
      const data = await api.createSub({
        category: filters.category,
        color: filters.color,
        building: filters.building,
        text: query,
      })
      saveSubToken(data.token)
      setSubToken(data.token)
      toast('Подписка оформлена. Мы сообщим о новых находках по вашим критериям.', 'success')
      checkSubscription()
    } catch (e) {
      toast(e.message, 'error')
    }
  }

  const unsubscribe = () => {
    if (subToken) {
      api.deleteSub(subToken).catch(() => {})
    }
    removeSubToken()
    setSubToken(null)
    setSubMatches([])
    toast('Подписка отменена', 'info')
  }

  const activeFilterCount = Object.values(filters).filter((v) =>
    Array.isArray(v) ? v.length > 0 : Boolean(v),
  ).length

  return (
    <div className="px-4 py-4">
      {/* Поисковая строка (индиго) */}
      <div className="mb-4">
        <div className="relative">
          <SearchIcon
            size={20}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-indigo-400"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Что вы потеряли? Например: AirPods, ключи…"
            className="w-full rounded-2xl border border-slate-200 bg-white py-3.5 pl-11 pr-10 text-sm shadow-sm outline-none transition placeholder:text-slate-400 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
            aria-label="Поиск находок"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
              aria-label="Очистить поиск"
            >
              <X size={16} />
            </button>
          )}
        </div>

        {/* Быстрые фильтры */}
        <div className="mt-3 flex items-center gap-2 overflow-x-auto pb-1 scroll-thin">
          <button
            type="button"
            onClick={() => setShowFilters(true)}
            className="flex shrink-0 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-600 transition hover:border-indigo-200"
          >
            Фильтры
            {activeFilterCount > 0 && (
              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-bold text-white">
                {activeFilterCount}
              </span>
            )}
          </button>
          {filters.category && (
            <Chip label={filters.category} onRemove={() => setFilters((f) => ({ ...f, category: '' }))} />
          )}
          {filters.color.map((c) => (
            <Chip
              key={c}
              label={c}
              onRemove={() =>
                setFilters((f) => ({ ...f, color: f.color.filter((x) => x !== c) }))
              }
            />
          ))}
          {filters.building && (
            <Chip label={filters.building} onRemove={() => setFilters((f) => ({ ...f, building: '' }))} />
          )}
        </div>
      </div>

      {/* Подписка на уведомления */}
      {subToken ? (
        <div className="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-emerald-800">
              <Bell size={16} />
              <span className="text-sm font-medium">Подписка активна</span>
            </div>
            <button
              type="button"
              onClick={unsubscribe}
              className="flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-emerald-700 transition hover:bg-emerald-100"
            >
              <BellOff size={14} />
              Отменить
            </button>
          </div>
          {checkingSub ? (
            <p className="mt-2 flex items-center gap-2 text-xs text-emerald-600">
              <Loader2 size={12} className="animate-spin" />
              Проверяем новые находки…
            </p>
          ) : subMatches.length > 0 ? (
            <div className="mt-2 space-y-2">
              <p className="text-xs font-medium text-emerald-700">
                Новые находки по вашим критериям:
              </p>
              {subMatches.map((item) => (
                <ItemCard key={item.id} item={item} />
              ))}
            </div>
          ) : (
            <p className="mt-2 text-xs text-emerald-600">
              Пока нет новых находок. Мы сообщим, когда появятся подходящие.
            </p>
          )}
        </div>
      ) : (
        (query || activeFilterCount > 0) && (
          <button
            type="button"
            onClick={subscribe}
            className="mb-4 flex w-full items-center justify-center gap-2 rounded-2xl border border-indigo-200 bg-indigo-50 py-3 text-sm font-medium text-indigo-700 transition hover:bg-indigo-100 active:scale-95"
          >
            <Bell size={16} />
            Подписаться на уведомления
          </button>
        )
      )}

      {/* Результаты */}
      {loading ? (
        <div className="flex flex-col items-center gap-3 py-16 text-slate-400">
          <Loader2 size={32} className="animate-spin" />
          <p className="text-sm">Ищем…</p>
        </div>
      ) : !searched ? (
        <EmptyState
          icon="search"
          title="Начните поиск"
          subtitle="Введите название вещи или выберите фильтры — покажем подходящие находки."
        />
      ) : results.length === 0 ? (
        <EmptyState
          icon="search"
          title="Ничего не найдено"
          subtitle="Попробуйте изменить запрос или сбросить фильтры. Может, вашу вещь ещё не нашли?"
          action={{ to: '/find', label: 'Я нашёл её сам' }}
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {results.map((item) => (
            <ItemCard key={item.id} item={item} />
          ))}
        </div>
      )}

      {/* Модалка фильтров */}
      {meta && (
        <FilterModal
          open={showFilters}
          onClose={() => setShowFilters(false)}
          meta={meta}
          filters={filters}
          setFilters={setFilters}
        />
      )}
    </div>
  )
}

function Chip({ label, onRemove }) {
  return (
    <span className="flex shrink-0 items-center gap-1 rounded-full bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white">
      {label}
      <button
        type="button"
        onClick={onRemove}
        className="rounded-full p-0.5 transition hover:bg-indigo-500"
        aria-label={`Убрать ${label}`}
      >
        <X size={13} />
      </button>
    </span>
  )
}

function FilterModal({ open, onClose, meta, filters, setFilters }) {
  // Цвет — мультивыбор (массив); остальные — одиночные (строка)
  const groups = [
    { label: 'Категория', key: 'category', options: meta.categories, multi: false },
    { label: 'Цвет', key: 'color', options: meta.colors, multi: true },
    { label: 'Корпус / место', key: 'building', options: meta.buildings, multi: false },
  ]

  return (
    <div
      className={`fixed inset-0 z-50 flex items-end justify-center bg-black/40 transition-opacity sm:items-center sm:p-4 ${
        open ? 'opacity-100' : 'pointer-events-none opacity-0'
      }`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Фильтры поиска"
    >
      <div
        className="w-full max-w-lg rounded-t-3xl bg-white p-5 shadow-2xl transition-transform sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">Фильтры</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 transition hover:bg-slate-100"
            aria-label="Закрыть"
          >
            <X size={18} />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto scroll-thin">
          {groups.map((g) => (
            <div key={g.label} className="mb-5">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                {g.label}
                {g.multi && <span className="ml-1 normal-case text-slate-300">· можно несколько</span>}
              </p>
              <div className="flex flex-wrap gap-2">
                {g.options.map((opt) => {
                  const active = g.multi
                    ? filters[g.key].includes(opt)
                    : filters[g.key] === opt
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() =>
                        setFilters((f) => ({
                          ...f,
                          [g.key]: g.multi
                            ? active
                              ? f[g.key].filter((x) => x !== opt)
                              : [...f[g.key], opt]
                            : active
                              ? ''
                              : opt,
                        }))
                      }
                      className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
                        active
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'border border-slate-200 bg-white text-slate-600 hover:border-indigo-200'
                      }`}
                    >
                      {opt}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-full bg-indigo-600 py-3 text-sm font-medium text-white transition hover:bg-indigo-700"
        >
          <Check size={16} />
          Показать результаты
        </button>
      </div>
    </div>
  )
}