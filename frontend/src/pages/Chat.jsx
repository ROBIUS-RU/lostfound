import React, { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Send,
  Loader2,
  ArrowLeft,
  Lock,
  CheckCircle2,
  Info,
} from 'lucide-react'
import { useToast } from '../components/Toast'
import { api } from '../api'
import { getThreadToken } from '../utils/storage'
import { chatTime } from '../utils/format'

const POLL_INTERVAL = 10000

export default function Chat({ meta }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const scrollRef = useRef(null)

  const [thread, setThread] = useState(null)
  const [messages, setMessages] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [returning, setReturning] = useState(false)

  const token = getThreadToken(id)

  const loadMessages = useCallback(
    async (silent = false) => {
      if (!token) {
        setError('Нет доступа к чату')
        setLoading(false)
        return
      }
      try {
        const data = await api.threadMessages(id, token)
        setThread(data)
        setMessages(data.messages || [])
        if (!silent) setError(null)
      } catch (e) {
        if (!silent) setError(e.message)
      } finally {
        setLoading(false)
      }
    },
    [id, token],
  )

  useEffect(() => {
    loadMessages()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Поллинг новых сообщений
  useEffect(() => {
    if (!thread) return
    const timer = setInterval(() => loadMessages(true), POLL_INTERVAL)
    return () => clearInterval(timer)
  }, [thread, loadMessages])

  // Автоскролл вниз
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [messages])

  const send = async () => {
    const text = input.trim()
    if (!text || sending) return
    setSending(true)
    try {
      await api.threadSend(id, token, text)
      setInput('')
      loadMessages(true)
    } catch (e) {
      toast(e.message, 'error')
    } finally {
      setSending(false)
    }
  }

  const confirmReturn = async () => {
    setReturning(true)
    try {
      await api.threadReturn(id, token)
      toast('Вещь отмечена как возвращённая', 'success')
      navigate(`/item/${thread.item.id}`)
    } catch (e) {
      toast(e.message, 'error')
    } finally {
      setReturning(false)
    }
  }

  if (loading) {
    return (
      <div className="flex flex-col items-center gap-3 py-20 text-slate-400">
        <Loader2 size={32} className="animate-spin" />
        <p className="text-sm">Открываем чат…</p>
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

  if (!thread) return null

  const isFinder = thread.you_are === 'finder'
  const closed = thread.status === 'returned'
  const isLost = thread.item?.type === 'lost'

  return (
    <div className="flex h-[calc(100vh-4rem)] flex-col">
      {/* Контекст вещи */}
      <div className="border-b border-slate-200 bg-white px-4 py-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="rounded-full p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
            aria-label="Назад"
          >
            <ArrowLeft size={18} />
          </button>
          {thread.item?.photo_url && (
            <img
              src={thread.item.photo_url}
              alt=""
              className="h-11 w-11 rounded-xl object-cover"
            />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-900">
              {thread.item?.name || thread.item?.category || 'Находка'}
            </p>
            <p className="truncate text-xs text-slate-500">
              {isLost
                ? isFinder
                  ? `Нашедший: ${thread.claimant_nick || 'Аноним'}`
                  : 'Чат с потерявшим'
                : isFinder
                ? `Заявитель: ${thread.claimant_nick || 'Аноним'}`
                : 'Чат с нашедшим'}
              {closed && ' · закрыт'}
            </p>
          </div>
        </div>
      </div>

      {/* Сообщения */}
      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4 scroll-thin">
        {/* Ролевая подсказка: нашедший и потерявший видят разный текст */}
        {thread.hint && (
          <div className="mx-auto max-w-sm rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-800">
            <Info size={13} className="mr-1 inline align-text-bottom" />
            {thread.hint}
          </div>
        )}
        {messages.map((m) => {
          if (m.sender === 'system') {
            return (
              <div
                key={m.id}
                className="mx-auto max-w-sm rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-800"
              >
                <Info size={13} className="mr-1 inline align-text-bottom" />
                {m.body}
              </div>
            )
          }
          const mine = m.sender === thread.you_are
          return (
            <div
              key={m.id}
              className={`flex ${mine ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed shadow-sm ${
                  mine
                    ? 'rounded-br-md bg-indigo-600 text-white'
                    : 'rounded-bl-md bg-white text-slate-700'
                }`}
              >
                {m.body}
                <span
                  className={`mt-1 block text-[10px] ${
                    mine ? 'text-indigo-200' : 'text-slate-400'
                  }`}
                >
                  {chatTime(m.created_at)}
                </span>
              </div>
            </div>
          )
        })}

        {closed && (
          <div className="mx-auto flex max-w-sm items-center justify-center gap-2 rounded-full bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-700">
            <CheckCircle2 size={14} />
            Вещь возвращена владельцу
          </div>
        )}
      </div>

      {/* Ввод */}
      {!closed && (
        <div className="border-t border-slate-200 bg-white px-4 py-3">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  send()
                }
              }}
              placeholder="Написать сообщение…"
              className="flex-1 rounded-full border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm outline-none transition placeholder:text-slate-400 focus:border-indigo-300 focus:bg-white focus:ring-2 focus:ring-indigo-100"
              aria-label="Сообщение"
            />
            <button
              type="button"
              onClick={send}
              disabled={!input.trim() || sending}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-white transition hover:bg-indigo-700 disabled:opacity-40"
              aria-label="Отправить"
            >
              {sending ? (
                <Loader2 size={18} className="animate-spin" />
              ) : (
                <Send size={18} />
              )}
            </button>
          </div>

          {isFinder && (
            <button
              type="button"
              onClick={confirmReturn}
              disabled={returning}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-full bg-emerald-600 py-2.5 text-sm font-medium text-white transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {returning ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <CheckCircle2 size={16} />
              )}
              Вещь передана владельцу
            </button>
          )}
        </div>
      )}
    </div>
  )
}