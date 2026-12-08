import React from 'react'
import { Link } from 'react-router-dom'
import { PackageSearch, SearchX, BellOff, MessageSquareOff } from 'lucide-react'

const ICONS = {
  search: SearchX,
  bell: BellOff,
  chat: MessageSquareOff,
  box: PackageSearch,
}

export default function EmptyState({ icon = 'box', title, subtitle, action }) {
  const Icon = ICONS[icon] || PackageSearch
  return (
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
      <div className="mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-slate-100 text-slate-400">
        <Icon size={40} strokeWidth={1.5} />
      </div>
      <h3 className="text-base font-semibold text-slate-700">{title}</h3>
      {subtitle && <p className="mt-1 max-w-xs text-sm text-slate-500">{subtitle}</p>}
      {action && (
        <Link
          to={action.to}
          className="mt-5 inline-flex items-center gap-2 rounded-full bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-indigo-700 active:scale-95"
        >
          {action.label}
        </Link>
      )}
    </div>
  )
}