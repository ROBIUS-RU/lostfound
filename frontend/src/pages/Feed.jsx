import React, { useState, useEffect, useCallback, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { SlidersHorizontal, Loader2 } from 'lucide-react'
import ItemCard from '../components/ItemCard'
import EmptyState from '../components/EmptyState'
import Modal from '../components/Modal'
import { api } from '../api'

const PERIODS = [
  { value: '', label: 'Всё время' },
  { value: 'today', label: 'Сегодня' },
  { value: '3d', label: '3 дня' },
  { value: 'week', label: 'Неделя' },
  { value: 'month', label: 'Месяц' },
]

const TYPE_TABS = [
  { value: 'all', label: 'Все' },
  { value: 'found', label: 'Находки' },
  { value: 'lost', label: 'Потери' },
]

export default function Feed({ meta }) {
  const navigate = useNavigate()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [showFilters, setShowFilters] = useState(false)
  // Вкладки типа поста: all | found | lost
  const [typeTab, setTypeTab] = useState('all')

  // Активные фильтры. color — массив (мультивыбор)
  const [filters, setFilters] = useState({
    category: '',
    color: [],
    building: '',
    period: '',
  })
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)

  // Защита от гонок: при быстрой смене фильтров ответ старого запроса
  // не должен перезаписывать/дописывать список от нового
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

  // Загружаем при изменении фильтров или вкладки
  useEffect(() => {
    fetchItems(1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters, typeTab])

  const resetFilters = () => {
    setFilters({ category: '', color: [], building: '', period: '' })
    setShowFilters(false)
  }

  // Считаем активные фильтры; пустой массив = не активен
  const activeFilterCount = Object.values(filters).filter((v) =>
    Array.isArray(v) ? v.length > 0 : Boolean(v),
  ).length

  const hasMore = items.length < total

  const titleByTab = { all: 'Лента', found: 'Находки', lost: 'Потери' }

  return (
    <div className="px-4 py-4">
      {/* Заголовок + кнопка фильтров */}
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{titleByTab[typeTab]}</h2>
          <p className="text-xs text-slate-500">
            {total > 0 ? `Всего ${total}` : 'Загружаем…'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowFilters(true)}
          className="relative flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:border-indigo-200 active:scale-95"
        >
          <SlidersHorizontal size={16} />
          Фильтры
          {activeFilterCount > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-bold text-white">
              {activeFilterCount}
            </span>
          )}
        </button>
      </div>

      {/* Вкладки типа поста */}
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

      {/* Список находок */}
      {error && (
        <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
          <button
            type="button"
            onClick={() => fetchItems(1)}
            className="ml-2 font-medium underline"
          >
            Повторить
          </button>
        </div>
      )}

      {loading && items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-16 text-slate-400">
          <Loader2 size={32} className="animate-spin" />
          <p className="text-sm">Загружаем находки…</p>
        </div>
      ) : items.length === 0 && !error ? (
        typeTab === 'lost' ? (
          <EmptyState
            icon="box"
            title="Пока никто ничего не потерял"
            subtitle="Хорошая новость. А если что-то потеряете — публикуйте, и нашедшие откликнутся."
            action={{ to: '/lost', label: 'Я потерял вещь' }}
          />
        ) : (
          <EmptyState
            icon="box"
            title="Пока ничего не найдено"
            subtitle="Будьте первым: найдите вещь и помогите её владельцу вернуться к ней."
            action={{ to: '/find', label: 'Найти вещь' }}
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
              Показать ещё
            </button>
          )}

          {loading && items.length > 0 && (
            <div className="flex justify-center py-4 text-slate-400">
              <Loader2 size={24} className="animate-spin" />
            </div>
          )}
        </>
      )}

      {/* Модалка фильтров */}
      <Modal
        open={showFilters}
        onClose={() => setShowFilters(false)}
        title="Фильтры"
        footer={
          <div className="flex gap-3">
            <button
              type="button"
              onClick={resetFilters}
              className="flex-1 rounded-full border border-slate-200 bg-white py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
            >
              Сбросить
            </button>
            <button
              type="button"
              onClick={() => setShowFilters(false)}
              className="flex-1 rounded-full bg-indigo-600 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-700"
            >
              Готово
            </button>
          </div>
        }
      >
        <FilterGroup
          label="Период"
          options={PERIODS}
          value={filters.period}
          onChange={(v) => setFilters((f) => ({ ...f, period: v }))}
        />
        {meta && (
          <>
            <FilterGroup
              label="Категория"
              options={meta.categories.map((c) => ({ value: c, label: c }))}
              value={filters.category}
              onChange={(v) => setFilters((f) => ({ ...f, category: v }))}
            />
            <FilterGroup
              label="Цвет"
              options={meta.colors.map((c) => ({ value: c, label: c }))}
              value={filters.color}
              onChange={(v) => setFilters((f) => ({ ...f, color: v }))}
              multi
            />
            <FilterGroup
              label="Корпус / место"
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
  // В мультивыборе value — массив; в одиночном — строка
  const selected = multi ? (Array.isArray(value) ? value : []) : value
  return (
    <div className="mb-5">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
        {label}
        {multi && <span className="ml-1 normal-case text-slate-300">· можно несколько</span>}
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