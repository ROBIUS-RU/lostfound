import React, { useState, useEffect } from 'react'
import { Routes, Route, Navigate, useParams } from 'react-router-dom'
import { ToastProvider } from './components/Toast'
import Layout from './components/Layout'
import Feed from './pages/Feed'
import Search from './pages/Search'
import FindItem from './pages/FindItem'
import ItemDetail from './pages/ItemDetail'
import Chat from './pages/Chat'
import MyItems from './pages/MyItems'
import { api } from './api'

// Edit page: reads the listing id and passes FindItem into edit mode
function EditItemPage({ meta }) {
  const { id } = useParams()
  return <FindItem meta={meta} editId={id} />
}

export default function App() {
  const [meta, setMeta] = useState(null)

  useEffect(() => {
    let cancelled = false
    api
      .meta()
      .then((m) => {
        if (!cancelled) setMeta(m)
      })
      .catch(() => {
        // reference data is not critical — fall back to defaults
      })
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <ToastProvider>
      <Layout>
        <Routes>
          <Route path="/" element={<Feed meta={meta} />} />
          <Route path="/search" element={<Search meta={meta} />} />
          {/* key distinguishes /find and /lost: without it, navigating between
               routes doesn't remount the component, and internal state
               (selected type, step) persists between visits */}
          <Route path="/find" element={<FindItem key="find" meta={meta} />} />
          <Route path="/lost" element={<FindItem key="lost" meta={meta} initialType="lost" />} />
          <Route path="/item/:id" element={<ItemDetail />} />
          <Route path="/edit/:id" element={<EditItemPage meta={meta} />} />
          <Route path="/chat/:id" element={<Chat meta={meta} />} />
          <Route path="/me" element={<MyItems meta={meta} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    </ToastProvider>
  )
}