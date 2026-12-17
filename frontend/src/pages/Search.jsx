import React, { useState, useEffect, useCallback, useRef } from 'react'
import {
  Search as SearchIcon,
  Loader2,
  Bell,
  BellOff,
  X,
  Check,
  SlidersHorizontal,
} from 'lucide-react'
import ItemCard from '../components/ItemCard'
import EmptyState from '../components/EmptyState'
import Modal from '../components/Modal'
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
  // color is an array (multi-select)
  const [filters, setFilters] = useState({
    category: '',
    color: [],
    building: '',
  })
  const [results, setResults] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [searched, setSearched] = useState(false)
  const [loading, setLoading] = useState(false)
  const [showFilters, setShowFilters] = useState(false)
  // Race protection: with a fast query change, ignore the stale response
  const reqSeq = useRef(0)

  // Subscription
  const [subToken, setSubToken] = useState(getSubToken())
  const [subMatches, setSubMatches] = useState([])
  const [checkingSub, setCheckingSub] = useState(false)

  const doSearch = useCallback(async (pageNum = 1, append = false) => {
    const seq = ++reqSeq.current
    setLoading(true)
    try {
      const data = await api.listItems({
        q: query,
        category: filters.category,
        color: filters.color,
        building: filters.building,
        page: pageNum,
        page_size: 50,
      })
      if (seq !== reqSeq.current) return // stale response — ignore
      setResults((prev) => (append ? [...prev, ...data.items] : data.items))
      setTotal(data.total)
      setPage(pageNum)
      setSearched(true)
    } catch (e) {
      if (seq === reqSeq.current) toast(e.message, 'error')
    } finally {
      if (seq === reqSeq.current) setLoading(false)
    }
  }, [query, filters, toast])

  // Debounced autosuggest on input. color is an array, check its length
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

  // Check new found items via subscription
  const checkSubscription = useCallback(async () => {
    if (!subToken) return
    setCheckingSub(true)
    try {
      const data = await api.subMatches(subToken)
      setSubMatches(data.items || [])
    } catch {
      // token may have expired — clear it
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
      toast('Subscription set. We will notify you about new items matching your criteria.', 'success')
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
    toast('Subscription cancelled', 'info')
  }

  const activeFilterCount = Object.values(filters).filter((v) =>
    Array.isArray(v) ? v.length > 0 : Boolean(v),
  ).length

  return (
    <div className="px-4 py-4">
      {/* Search bar (indigo) */}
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
            placeholder="What did you lose? For example: AirPods, keys…"
            className="w-full rounded-2xl border border-slate-200 bg-white py-3.5 pl-11 pr-10 text-sm shadow-sm outline-none transition placeholder:text-slate-400 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
            aria-label="Search found items"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
              aria-label="Clear search"
            >
              <X size={16} />
            </button>
          )}
        </div>

        {/* Quick filters */}
        <div className="mt-3 flex items-center gap-2 overflow-x-auto pb-1 scroll-thin">
          <button
            type="button"
            onClick={() => setShowFilters(true)}
            className="flex shrink-0 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-600 transition hover:border-indigo-200"
          >
            Filters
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

      {/* Notification subscription */}
      {subToken ? (
        <div className="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-emerald-800">
              <Bell size={16} />
              <span className="text-sm font-medium">Subscription active</span>
            </div>
            <button
              type="button"
              onClick={unsubscribe}
              className="flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-emerald-700 transition hover:bg-emerald-100"
            >
              <BellOff size={14} />
              Cancel
            </button>
          </div>
          {checkingSub ? (
            <p className="mt-2 flex items-center gap-2 text-xs text-emerald-600">
              <Loader2 size={12} className="animate-spin" />
              Checking new items…
            </p>
          ) : subMatches.length > 0 ? (
            <div className="mt-2 space-y-2">
              <p className="text-xs font-medium text-emerald-700">
                New items matching your criteria:
              </p>
              {subMatches.map((item) => (
                <ItemCard key={item.id} item={item} />
              ))}
            </div>
          ) : (
            <p className="mt-2 text-xs text-emerald-600">
              No new items yet. We will let you know when suitable ones appear.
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
            Subscribe to notifications
          </button>
        )
      )}

      {/* Results */}
      {loading ? (
        <div className="flex flex-col items-center gap-3 py-16 text-slate-400">
          <Loader2 size={32} className="animate-spin" />
          <p className="text-sm">Searching…</p>
        </div>
      ) : !searched ? (
        <EmptyState
          icon="search"
          title="Start a search"
          subtitle="Enter an item name or pick filters — we will show matching found items."
        />
      ) : results.length === 0 ? (
        <EmptyState
          icon="search"
          title="Nothing found"
          subtitle="Try changing the query or resetting the filters. Maybe your item has not been found yet?"
          action={{ to: '/find', label: 'I found it myself' }}
        />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            {results.map((item) => (
              <ItemCard key={item.id} item={item} />
            ))}
          </div>

          {results.length < total && !loading && (
            <button
              type="button"
              onClick={() => doSearch(page + 1, true)}
              className="mt-4 w-full rounded-full border border-slate-200 bg-white py-3 text-sm font-medium text-slate-600 transition hover:border-indigo-200 active:scale-95"
            >
              Show more
            </button>
          )}
        </>
      )}

      {/* Filters modal (shared Modal — focus trap and Escape) */}
      {meta && (
        <Modal
          open={showFilters}
          onClose={() => setShowFilters(false)}
          title="Filters"
          footer={
            <button
              type="button"
              onClick={() => setShowFilters(false)}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-indigo-600 py-3 text-sm font-medium text-white transition hover:bg-indigo-700"
            >
              <Check size={16} />
              Show results
            </button>
          }
        >
          {[
            { label: 'Category', key: 'category', options: meta.categories || [], multi: false },
            { label: 'Color', key: 'color', options: meta.colors || [], multi: true },
            { label: 'Building / place', key: 'building', options: meta.buildings || [], multi: false },
          ].map((g) => (
            <div key={g.label} className="mb-5">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                {g.label}
                {g.multi && <span className="ml-1 normal-case text-slate-300">· multiple allowed</span>}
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
                          ? 'bg-indigo-600 text-white'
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
        </Modal>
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
        aria-label={`Remove ${label}`}
      >
        <X size={13} />
      </button>
    </span>
  )
}