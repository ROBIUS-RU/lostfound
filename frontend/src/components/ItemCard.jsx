import React from 'react'
import { Link } from 'react-router-dom'
import { MapPin, Camera, Clock, Package } from 'lucide-react'
import { timeAgo } from '../utils/format'

export default function ItemCard({ item }) {
  const hasPhoto = Boolean(item.photo)

  return (
    <Link
      to={`/item/${item.id}`}
      className="group flex gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm transition hover:border-indigo-200 hover:shadow-md active:scale-[0.99]"
    >
      {/* Фото или плейсхолдер */}
      <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-slate-100">
        {hasPhoto ? (
          <img
            src={item.photo_url}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-slate-300">
            <Package size={32} />
          </div>
        )}
        {/* Бейдж типа поста */}
        {item.type === 'lost' ? (
          <span className="absolute left-1.5 top-1.5 rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-semibold text-white shadow">
            Потеря
          </span>
        ) : (
          <span className="absolute left-1.5 top-1.5 rounded-full bg-emerald-600 px-1.5 py-0.5 text-[10px] font-semibold text-white shadow">
            Находка
          </span>
        )}
        {item.status === 'returned' && (
          <div className="absolute inset-0 flex items-center justify-center bg-emerald-600/80">
            <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
              Возвращено
            </span>
          </div>
        )}
      </div>

      {/* Информация */}
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900">
              {item.name || item.category}
            </p>
            <p className="mt-0.5 truncate text-xs text-slate-500">
              {item.brand ? `${item.brand} · ` : ''}
              {item.category}
              {item.color ? ` · ${item.color}` : ''}
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700">
            {item.category}
          </span>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
          {item.location && (
            <span className="flex items-center gap-1">
              <MapPin size={12} className="text-slate-400" />
              <span className="truncate max-w-[140px]">{item.location}</span>
            </span>
          )}
          <span className="flex items-center gap-1">
            <Clock size={12} className="text-slate-400" />
            {timeAgo(item.created_at)}
          </span>
          {!hasPhoto && (
            <span className="flex items-center gap-1 text-slate-300">
              <Camera size={12} />
              без фото
            </span>
          )}
        </div>
      </div>
    </Link>
  )
}