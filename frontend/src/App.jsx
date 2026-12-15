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

// Страница правки: читает id карточки и передаёт FindItem в режим редактирования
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
        // справочники не критичны — работаем с дефолтами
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
          {/* key различает /find и /lost: без него при переходе между
               маршрутами компонент не пересоздаётся и внутреннее состояние
               (выбранный тип, шаг) сохраняется между визитами */}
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