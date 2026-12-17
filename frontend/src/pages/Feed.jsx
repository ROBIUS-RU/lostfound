import React, { useState, useEffect, useCallback, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { SlidersHorizontal, Loader2 } from 'lucide-react'
import ItemCard from '../components/ItemCard'
import EmptyState from '../components/EmptyState'
import Modal from '../components/Modal'
import { api } from '../api'

const PERIODS = [
  { value: '', label: 'All time' },
  { value: 'today', label: 'Today' },
  { value: '3d', label: '3 days' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
]

const TYPE_TABS = [
  { value: 'all', label: 'All' },
  { value: 'found', label: 'Found' },
  { value: 'lost', label: 'Lost' },
]

export default function Feed({ meta }) {
  const navigate = useNavigate()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [showFilters, setShowFilters] = useState(false)
  // Post type tabs: all | found | lost
  const [typeTab, setTypeTab] = useState('all')

  // Active filters. color is an array (multi-select)
  const [filters, setFilters] = useState({
    category: '',
    color: [],
    building: '',
    period: '',
  })
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)

  // Race protection: when filters change quickly, the old request response
  // must not overwrite/append to the list from the new one
  const reqSeq = useRef(0)

  const fetchItems = useCallback(
    async (pageNum = 1) => {
      const seq = ++reqSeq.current
      setLoading(true)
      setError(null)
      try {
        const data = await api.listItems({
          type: typeTab === 'all' ? '' : typeTab,
          category: filters.category,
          color: filters.color,
          building: filters.building,
          period: filters.period,
          page: pageNum,
          page_size: 20,
        })
        if (seq !== reqSeq.current) return
        setItems((prev) => (pageNum === 1 ? data.items : [...prev, ...data.items]))
        setTotal(data.total)
        setPage(pageNum)
      } catch (e) {
        if (seq === reqSeq.current) setError(e.message)
      } finally {
        if (seq === reqSeq.current) setLoading(false)
      }
    },
    [filters, typeTab],
  )

  // Load when filters or tab change
  useEffect(() => {
    fetchItems(1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters, typeTab])

  const resetFilters = () => {
    setFilters({ category: '', color: [], building: '', period: '' })
    setShowFilters(false)
  }

  // Count active filters; an empty array = inactive
  const activeFilterCount = Object.values(filters).filter((v) =>
    Array.isArray(v) ? v.length > 0 : Boolean(v),
  ).length

  const hasMore = items.length < total

  const titleByTab = { all: 'Feed', found: 'Found', lost: 'Lost' }

  return (
    <div className="px-4 py-4">
      {/* Header + filter button */}
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{titleByTab[typeTab]}</h2>
          <p className="text-xs text-slate-500">
            {total > 0 ? `Total ${total}` : 'Loading…'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowFilters(true)}
          className="relative flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:border-indigo-200 active:scale-95"
        >
          <SlidersHorizontal size={16} />
          Filters
          {activeFilterCount > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-bold text-white">
              {activeFilterCount}
            </span>
          )}
        </button>
      </div>

      {/* Post type tabs */}
      <div className="mb-4 flex gap-2 overflow-x-auto scroll-thin">
        {TYPE_TABS.map((t) => (
          <button
            key={t.value}
            type="button"
            onClick={() => setTypeTab(t.value)}
            className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-medium transition ${
              typeTab === t.value
                ? t.value === 'lost'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'bg-indigo-600 text-white shadow-sm'
                : 'border border-slate-200 bg-white text-slate-600 hover:border-indigo-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Items list */}
      {error && (
        <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
          <button
            type="button"
            onClick={() => fetchItems(1)}
            className="ml-2 font-medium underline"
          >
            Retry
          </button>
        </div>
      )}

      {loading && items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-16 text-slate-400">
          <Loader2 size={32} className="animate-spin" />
          <p className="text-sm">Loading items…</p>
        </div>
      ) : items.length === 0 && !error ? (
        typeTab === 'lost' ? (
          <EmptyState
            icon="box"
            title="No one has lost anything yet"
            subtitle="Good news. And if you lose something — post it and finders will respond."
            action={{ to: '/lost', label: 'I lost an item' }}
          />
        ) : (
          <EmptyState
            icon="box"
            title="Nothing found yet"
            subtitle="Be the first: find an item and help its owner get it back."
            action={{ to: '/find', label: 'Report item' }}
          />
        )
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            {items.map((item) => (
              <ItemCard key={item.id} item={item} />
            ))}
          </div>

          {hasMore && !loading && (
            <button
              type="button"
              onClick={() => fetchItems(page + 1)}
              className="mt-4 w-full rounded-full border border-slate-200 bg-white py-3 text-sm font-medium text-slate-600 transition hover:border-indigo-200 active:scale-95"
            >
              Show more
            </button>
          )}

          {loading && items.length > 0 && (
            <div className="flex justify-center py-4 text-slate-400">
              <Loader2 size={24} className="animate-spin" />
            </div>
          )}
        </>
      )}

      {/* Filters modal */}
      <Modal
        open={showFilters}
        onClose={() => setShowFilters(false)}
        title="Filters"
        footer={
          <div className="flex gap-3">
            <button
              type="button"
              onClick={resetFilters}
              className="flex-1 rounded-full border border-slate-200 bg-white py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => setShowFilters(false)}
              className="flex-1 rounded-full bg-indigo-600 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-700"
            >
              Done
            </button>
          </div>
        }
      >
        <FilterGroup
          label="Period"
          options={PERIODS}
          value={filters.period}
          onChange={(v) => setFilters((f) => ({ ...f, period: v }))}
        />
        {meta && (
          <>
            <FilterGroup
              label="Category"
              options={meta.categories.map((c) => ({ value: c, label: c }))}
              value={filters.category}
              onChange={(v) => setFilters((f) => ({ ...f, category: v }))}
            />
            <FilterGroup
              label="Color"
              options={meta.colors.map((c) => ({ value: c, label: c }))}
              value={filters.color}
              onChange={(v) => setFilters((f) => ({ ...f, color: v }))}
              multi
            />
            <FilterGroup
              label="Building / location"
              options={meta.buildings.map((b) => ({ value: b, label: b }))}
              value={filters.building}
              onChange={(v) => setFilters((f) => ({ ...f, building: v }))}
            />
          </>
        )}
      </Modal>
    </div>
  )
}

function FilterGroup({ label, options, value, onChange, multi = false }) {
  // For multi-select, value is an array; for single-select, a string
  const selected = multi ? (Array.isArray(value) ? value : []) : value
  return (
    <div className="mb-5">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
        {label}
        {multi && <span className="ml-1 normal-case text-slate-300">· multiple allowed</span>}
      </p>
      <div className="flex flex-wrap gap-2">
        {options.map((opt) => {
          const active = multi ? selected.includes(opt.value) : selected === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => {
                if (multi) {
                  onChange(
                    active
                      ? selected.filter((x) => x !== opt.value)
                      : [...selected, opt.value],
                  )
                } else {
                  onChange(active ? '' : opt.value)
                }
              }}
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
                active
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-slate-600 hover:border-indigo-200'
              }`}
            >
              {opt.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
