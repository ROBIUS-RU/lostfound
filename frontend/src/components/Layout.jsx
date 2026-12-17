import React from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { LayoutGrid, Search, PackageSearch, Plus } from 'lucide-react'

const NAV = [
  { to: '/', icon: LayoutGrid, label: 'Feed' },
  { to: '/search', icon: Search, label: 'Search' },
  { to: '/me', icon: PackageSearch, label: 'My items' },
]

export default function Layout({ children }) {
  const location = useLocation()
  const isFinderFlow = location.pathname === '/find'

  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="flex items-center gap-3 px-4 py-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <PackageSearch size={20} />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold leading-tight">
              Lost & Found
            </h1>
            <p className="truncate text-xs text-slate-500">return items to their owners</p>
          </div>
        </div>
      </header>

      {/* Content */}
      <main className="flex-1 pb-24">{children}</main>

      {/* Bottom navigation + "Report item" FAB */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        aria-label="Main navigation"
      >
        <div className="relative mx-auto flex max-w-lg items-center justify-between px-6 py-1.5">
          {NAV.slice(0, 2).map((item) => (
            <NavItem key={item.to} item={item} />
          ))}

          {/* Center FAB */}
          <NavLink
            to="/find"
            className="flex flex-col items-center"
            aria-label="Report item"
          >
            <div
              className={`-mt-5 flex h-14 w-14 items-center justify-center rounded-full text-white shadow-lg transition active:scale-95 ${
                isFinderFlow ? 'bg-emerald-500' : 'bg-emerald-600'
              }`}
            >
              <Plus size={26} strokeWidth={2.5} />
            </div>
            <span className="mt-0.5 text-[11px] font-medium text-emerald-700">
              Report item
            </span>
          </NavLink>

          {NAV.slice(2).map((item) => (
            <NavItem key={item.to} item={item} />
          ))}
        </div>
      </nav>
    </div>
  )
}

function NavItem({ item }) {
  const { icon: Icon, label, to } = item
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        `flex flex-col items-center gap-0.5 px-3 py-1 transition ${
          isActive ? 'text-indigo-600' : 'text-slate-400 hover:text-slate-600'
        }`
      }
    >
      {({ isActive }) => (
        <>
          <Icon size={22} strokeWidth={isActive ? 2.2 : 1.8} />
          <span className="text-[11px] font-medium">{label}</span>
        </>
      )}
    </NavLink>
  )
}
