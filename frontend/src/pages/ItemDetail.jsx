import React, { useState, useEffect } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  MapPin,
  Clock,
  Camera,
  Loader2,
  HandHeart,
  CheckCircle2,
  Lock,
  MessageSquare,
  ArrowLeft,
  Pencil,
  Trash2,
} from 'lucide-react'
import { useToast } from '../components/Toast'
import Modal from '../components/Modal'
import { api } from '../api'
import {
  getFinderToken,
  saveThreadToken,
  saveClaimThread,
  getClaimantNick,
  setClaimantNick,
} from '../utils/storage'
import { fullDate, timeAgo } from '../utils/format'

export default function ItemDetail({ meta }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const toast = useToast()

  const [item, setItem] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [showClaimModal, setShowClaimModal] = useState(false)
  const [nickname, setNickname] = useState(getClaimantNick())
  const [claiming, setClaiming] = useState(false)
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const isFinder = Boolean(getFinderToken(id))
  const finderToken = getFinderToken(id)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    api
      .getItem(id, getFinderToken(id))
      .then((data) => {
        if (!cancelled) setItem(data)
      })
      .catch((e) => {
        if (!cancelled) setError(e.message)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [id])

  const openClaim = () => {
    setNickname(getClaimantNick())
    setShowClaimModal(true)
  }

  const doClaim = async () => {
    setClaiming(true)
    try {
      const res = await api.claimItem(id, nickname.trim() || 'Anonymous')
      setClaimantNick(nickname.trim())
      saveThreadToken(res.thread_id, res.thread_token)
      // Save the (thread_id, token) pair so the chat stays visible in "My items"
      // even after the site is closed.
      saveClaimThread(res.thread_id, res.thread_token)
      toast('Claim submitted! Opening the chat.', 'success')
      navigate(`/chat/${res.thread_id}`)
    } catch (e) {
      toast(e.message, 'error')
    } finally {
      setClaiming(false)
    }
  }

  const markReturned = async () => {
    try {
      await api.returnItem(id, getFinderToken(id))
      toast('Item marked as returned', 'success')
      setItem((it) => ({ ...it, status: 'returned' }))
    } catch (e) {
      toast(e.message, 'error')
    }
  }

  const doDelete = async () => {
    setDeleting(true)
    try {
      await api.deleteItem(id, finderToken)
      toast('Card deleted', 'success')
      navigate('/me')
    } catch (e) {
      toast(e.message, 'error')
    } finally {
      setDeleting(false)
    }
  }

  if (loading) {
    return (
      <div className="flex flex-col items-center gap-3 py-20 text-slate-400">
        <Loader2 size={32} className="animate-spin" />
        <p className="text-sm">Loading…</p>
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
          ← Back to feed
        </button>
      </div>
    )
  }

  if (!item) return null

  const returned = item.status === 'returned'
  const isLost = item.type === 'lost'

  return (
    <div className="px-4 py-4">
      {/* Back */}
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="mb-3 flex items-center gap-1 text-sm font-medium text-slate-500 transition hover:text-slate-700"
      >
        <ArrowLeft size={16} />
        Back
      </button>

      {/* Photo */}
      <div className="relative mb-4 overflow-hidden rounded-3xl bg-slate-100">
        {item.photo ? (
          <img
            src={item.photo_url}
            alt={item.name || item.category}
            className="h-72 w-full object-cover"
          />
        ) : (
          <div className="flex h-72 w-full items-center justify-center text-slate-300">
            <Camera size={48} />
          </div>
        )}
        {/* Post type badge */}
        <div className="absolute right-4 top-4">
          <span
            className={`rounded-full px-3 py-1.5 text-xs font-semibold text-white shadow-lg ${
              isLost ? 'bg-rose-600' : 'bg-emerald-600'
            }`}
          >
            {isLost ? 'Lost' : 'Found'}
          </span>
        </div>
        {returned && (
          <div className="absolute left-4 top-4 flex items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-lg">
            <CheckCircle2 size={14} />
            {isLost ? 'Item found' : 'Returned to owner'}
          </div>
        )}
      </div>

      {/* Info */}
      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-1 flex items-start justify-between gap-3">
          <h2 className="text-xl font-bold text-slate-900">
            {item.name || item.category}
          </h2>
          <span className="shrink-0 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700">
            {item.category}
          </span>
        </div>
        {(item.brand || item.color) && (
          <p className="mb-3 text-sm text-slate-500">
            {item.brand && <span className="font-medium">{item.brand}</span>}
            {item.brand && item.color && ' · '}
            {item.color}
          </p>
        )}

        <dl className="space-y-2.5 text-sm">
          <div className="flex items-center gap-2 text-slate-600">
            <MapPin size={15} className="shrink-0 text-slate-400" />
            <span>
              {item.location || 'Location not specified'}
              {item.room && `, ${item.room}`}
            </span>
          </div>
          <div className="flex items-center gap-2 text-slate-600">
            <Clock size={15} className="shrink-0 text-slate-400" />
            <span>
              {fullDate(item.created_at)} · {timeAgo(item.created_at)}
            </span>
          </div>
          {!isLost && item.storage_type_label && (
            <div className="flex items-center gap-2 text-slate-600">
              <HandHeart size={15} className="shrink-0 text-slate-400" />
              <span>
                {item.storage_type_label}
                {item.storage_place && ` — ${item.storage_place}`}
              </span>
            </div>
          )}
        </dl>

        {item.notes_public && (
          <div className="mt-4 rounded-2xl bg-slate-50 p-4">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">
              Details
            </p>
            <p className="text-sm leading-relaxed text-slate-600">{item.notes_public}</p>
          </div>
        )}

        {/* Hidden detail — only for the finder */}
        {isFinder && item.notes_hidden && (
          <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
            <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-amber-600">
              <Lock size={12} />
              Hidden detail (visible only to you)
            </p>
            <p className="text-sm leading-relaxed text-amber-800">{item.notes_hidden}</p>
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="mt-5 space-y-3">
        {!returned && !isFinder && (
          <button
            type="button"
            onClick={openClaim}
            className={`flex w-full items-center justify-center gap-2 rounded-full py-4 text-base font-semibold text-white shadow-sm transition active:scale-95 ${
              isLost ? 'bg-rose-600 hover:bg-rose-700' : 'bg-indigo-600 hover:bg-indigo-700'
            }`}
          >
            <HandHeart size={20} />
            {isLost ? 'I found this!' : 'This is mine!'}
          </button>
        )}

        {isFinder && !returned && (
          <>
            <button
              type="button"
              onClick={() => navigate('/me')}
              className="flex w-full items-center justify-center gap-2 rounded-full border border-slate-200 bg-white py-3.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <MessageSquare size={18} />
              {isLost ? 'Finder responses' : 'Owner replies'}
            </button>
            <button
              type="button"
              onClick={markReturned}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-emerald-600 py-3.5 text-sm font-semibold text-white transition hover:bg-emerald-700"
            >
              <CheckCircle2 size={18} />
              {isLost ? 'Item came back to me' : 'Item returned to owner'}
            </button>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => navigate(`/edit/${id}`)}
                className="flex flex-1 items-center justify-center gap-2 rounded-full border border-slate-200 bg-white py-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                <Pencil size={16} />
                Edit
              </button>
              <button
                type="button"
                onClick={() => setShowDeleteModal(true)}
                className="flex flex-1 items-center justify-center gap-2 rounded-full border border-rose-200 bg-white py-3 text-sm font-medium text-rose-600 transition hover:bg-rose-50"
              >
                <Trash2 size={16} />
                Delete
              </button>
            </div>
          </>
        )}

        {returned && isFinder && (
          <div className="rounded-2xl bg-emerald-50 px-4 py-3 text-center text-sm text-emerald-700">
            <CheckCircle2 size={16} className="mr-1 inline" />
            {isLost ? 'Item found and returned. Thank you!' : 'Item returned. Thank you!'}
          </div>
        )}
      </div>

      {/* Claim modal */}
      <Modal
        open={showClaimModal}
        onClose={() => setShowClaimModal(false)}
        title={isLost ? 'Did you find this item?' : 'Is this your item?'}
        footer={
          <button
            type="button"
            onClick={doClaim}
            disabled={claiming}
            className={`flex w-full items-center justify-center gap-2 rounded-full py-3 text-sm font-semibold text-white transition disabled:opacity-60 ${
              isLost ? 'bg-rose-600 hover:bg-rose-700' : 'bg-indigo-600 hover:bg-indigo-700'
            }`}
          >
            {claiming ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                Sending…
              </>
            ) : (
              <>
                <HandHeart size={16} />
                {isLost ? 'Respond' : 'Send claim'}
              </>
            )}
          </button>
        }
      >
        <p className="mb-4 text-sm text-slate-500">
          {isLost
            ? 'Describe the item in an anonymous chat — contents, details, specifics. The owner will verify and confirm. No data is collected — only a nickname.'
            : 'The finder will verify you by the hidden detail in an anonymous chat. No data is collected — only a nickname.'}
        </p>
        <label className="mb-1.5 block text-sm font-medium text-slate-700">
          What should we call you?
        </label>
        <input
          type="text"
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
          placeholder="For example, Mary or just “Anonymous”"
          className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
        />
      </Modal>

      {/* Card deletion confirmation */}
      <Modal
        open={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        title="Delete this card?"
        footer={
          <div className="flex w-full gap-3">
            <button
              type="button"
              onClick={() => setShowDeleteModal(false)}
              disabled={deleting}
              className="flex-1 rounded-full border border-slate-200 bg-white py-3 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={doDelete}
              disabled={deleting}
              className="flex flex-1 items-center justify-center gap-2 rounded-full bg-rose-600 py-3 text-sm font-semibold text-white transition hover:bg-rose-700 disabled:opacity-60"
            >
              {deleting ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Deleting…
                </>
              ) : (
                <>
                  <Trash2 size={16} />
                  Delete
                </>
              )}
            </button>
          </div>
        }
      >
        <p className="mb-4 text-sm text-slate-500">
          The card will be permanently deleted together with its chat and messages.
          This action cannot be undone.
        </p>
      </Modal>
    </div>
  )
}