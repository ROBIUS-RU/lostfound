import React, { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Camera,
  Sparkles,
  MapPin,
  ChevronLeft,
  ChevronRight,
  Loader2,
  CheckCircle2,
  ImagePlus,
  X,
  HandHeart,
} from 'lucide-react'
import { useToast } from '../components/Toast'
import { api } from '../api'
import { compressImage } from '../utils/image'
import {
  saveFinderToken,
  saveMyItemId,
  setFinderNick,
  getFinderNick,
  getFinderToken,
} from '../utils/storage'

const STEPS = [
  { id: 1, title: 'Photo', icon: Camera },
  { id: 2, title: 'Description', icon: Sparkles },
  { id: 3, title: 'Location', icon: MapPin },
]

export default function FindItem({ meta, initialType = 'found', editId = null }) {
  const navigate = useNavigate()
  const toast = useToast()
  const fileRef = useRef(null)
  // Protect against parallel upload races: only the latest request is applied
  const uploadSeq = useRef(0)
  // Preview was created via createObjectURL (blob:) — only it can be revoked;
  // the photo_url from the card cannot be revoked when editing
  const previewIsBlob = useRef(false)

  // Post type: "found" or "lost" ("I lost X")
  const [type, setType] = useState(initialType)
  const isLost = type === 'lost'

  // Edit mode: editId is the id of the card being edited by its author
  // (authorized by the saved finder token).
  const isEdit = Boolean(editId)
  const [editLoaded, setEditLoaded] = useState(!isEdit)
  const [editError, setEditError] = useState(null)

  const [step, setStep] = useState(1)
  const [photoFile, setPhotoFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)
  const [photoName, setPhotoName] = useState(null)
  // In edit mode: the photo filename loaded from the server.
  // Needed so the photo can be deleted (otherwise the backend keeps the previous one).
  const [editPhoto, setEditPhoto] = useState(null)

  // Found item data. color is an array (multi-select of item colors)
  const [form, setForm] = useState({
    category: '',
    color: [],
    brand: '',
    name: '',
    notes_public: '',
    notes_hidden: '',
    location: '',
    room: '',
    storage_type: 'holder',
    storage_place: '',
    finder_nick: getFinderNick(),
  })
  const [aiSuggestion, setAiSuggestion] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [created, setCreated] = useState(null)

  const update = (key, value) => setForm((f) => ({ ...f, [key]: value }))

  // In edit mode, load the card and prefill the form
  useEffect(() => {
    if (!editId) return
    const token = getFinderToken(editId)
    if (!token) {
      setEditError('Cannot edit: author token not found on this device.')
      setEditLoaded(true)
      return
    }
    let cancelled = false
    api
      .getItem(editId, token)
      .then((item) => {
        if (cancelled) return
        setType(item.type || initialType)
        setForm((f) => ({
          ...f,
          category: item.category || '',
          color: item.color ? item.color.split(',').filter(Boolean) : [],
          brand: item.brand || '',
          name: item.name || '',
          notes_public: item.notes_public || '',
          notes_hidden: item.notes_hidden || '',
          location: item.location || '',
          room: item.room || '',
          storage_type: item.storage_type || 'holder',
          storage_place: item.storage_place || '',
          finder_nick: item.finder_nick || getFinderNick(),
        }))
        if (item.photo) {
          setPhotoName(item.photo)
          setPreview(item.photo_url)
          setEditPhoto(item.photo)
        }
        setEditLoaded(true)
      })
      .catch((e) => {
        if (cancelled) return
        setEditError(e.message || 'Failed to load the card.')
        setEditLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [editId, initialType])

  // ---- Step 1: choose and compress photo ----
  const handleFile = async (file) => {
    if (!file) return
    // Reset value, otherwise selecting the same file again will not work
    // (onChange is not called if the value did not change)
    if (fileRef.current) fileRef.current.value = ''
    // Revoke the old preview blob URL, if any
    if (previewIsBlob.current && preview) URL.revokeObjectURL(preview)
    previewIsBlob.current = true
    setPhotoFile(file)
    setPreview(URL.createObjectURL(file))
    setPhotoName(null)
    setAiSuggestion(null)
    // upload and analyze immediately
    await uploadAndAnalyze(file)
  }

  const uploadAndAnalyze = async (file) => {
    const seq = ++uploadSeq.current
    setUploading(true)
    setAnalyzing(true)
    try {
      const { blob, type } = await compressImage(file)
      if (seq !== uploadSeq.current) return // a newer file arrived — discard this one
      const up = await api.uploadPhoto(blob)
      if (seq !== uploadSeq.current) return
      setPhotoName(up.file)
      // mock AI
      const ai = await api.aiAnalyze(up.file)
      if (seq !== uploadSeq.current) return
      setAiSuggestion(ai)
      // autofill empty fields (color is an array; insert one AI color)
      setForm((f) => ({
        ...f,
        category: f.category || ai.category || '',
        color: f.color && f.color.length ? f.color : (ai.color ? [ai.color] : []),
        brand: f.brand || ai.brand || '',
        notes_public: f.notes_public || ai.notes_suggestion || '',
      }))
      toast('Photo uploaded, suggestions ready', 'success')
    } catch (e) {
      if (seq === uploadSeq.current) {
        toast(e.message, 'error')
        setPhotoName(null)
      }
    } finally {
      if (seq === uploadSeq.current) {
        setUploading(false)
        setAnalyzing(false)
      }
    }
  }

  const removePhoto = () => {
    if (previewIsBlob.current && preview) URL.revokeObjectURL(preview)
    previewIsBlob.current = false
    setPhotoFile(null)
    setPreview(null)
    setPhotoName(null)
    setAiSuggestion(null)
  }

  // ---- Step navigation ----
  const canNext = () => {
    // For "lost", a photo is optional — the item may have no photo
    if (step === 1) return isLost ? true : Boolean(photoName)
    if (step === 2) return Boolean(form.category)
    return true
  }

  const next = () => {
    if (!canNext()) {
      toast('Fill in the required fields', 'error')
      return
    }
    setStep((s) => Math.min(3, s + 1))
  }

  const back = () => setStep((s) => Math.max(1, s - 1))

  // ---- Submit ----
  const submit = async () => {
    setSubmitting(true)
    const payload = {
      category: form.category,
      color: form.color,
      brand: form.brand,
      name: form.name,
      notes_public: form.notes_public,
      notes_hidden: form.notes_hidden,
      location: form.location,
      room: form.room,
      // for "lost", storage location makes no sense
      storage_type: isLost ? '' : form.storage_type,
      storage_place: isLost ? '' : form.storage_place,
      photo: photoName,
      // In edit mode: the photo was on the server, the user deleted it
      // and added no new one — explicitly ask to delete it too
      ...(isEdit && editPhoto && !photoName ? { remove_photo: true } : {}),
      finder_nick: form.finder_nick,
    }
    try {
      if (isEdit) {
        const token = getFinderToken(editId)
        await api.updateItem(editId, token, payload)
        setFinderNick(form.finder_nick)
        toast('Changes saved', 'success')
        navigate(`/item/${editId}`)
        return
      }
      const res = await api.createItem({ type, ...payload })
      saveFinderToken(res.id, res.finder_token)
      saveMyItemId(res.id)
      setFinderNick(form.finder_nick)
      setCreated(res)
      toast(isLost ? 'Lost item published!' : 'Found item published!', 'success')
    } catch (e) {
      toast(e.message, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  // ---- Success screen ----
  if (created) {
    return (
      <div className="flex flex-col items-center px-6 py-12 text-center">
        <div className="mb-5 flex h-24 w-24 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
          <CheckCircle2 size={48} />
        </div>
        <h2 className="text-xl font-bold text-slate-900">
          {isLost ? 'Lost item published!' : 'Found item published!'}
        </h2>
        <p className="mt-2 max-w-xs text-sm text-slate-500">
          {isLost
            ? 'The lost item now appears in the "Lost" feed. Keep the token — use it to reply to finders in chat and mark the item as found.'
            : 'The item now appears in the feed. Keep the token — use it to reply to owners in chat and mark the return.'}
        </p>
        <div className="mt-6 flex w-full max-w-xs flex-col gap-3">
          <button
            type="button"
            onClick={() => navigate(`/item/${created.id}`)}
            className="rounded-full bg-emerald-600 py-3 text-sm font-medium text-white transition hover:bg-emerald-700"
          >
            {isLost ? 'View lost item' : 'View found item'}
          </button>
          <button
            type="button"
            onClick={() => navigate('/me')}
            className="rounded-full border border-slate-200 bg-white py-3 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
          >
            My items
          </button>
        </div>
      </div>
    )
  }

  if (isEdit && !editLoaded) {
    return (
      <div className="flex flex-col items-center gap-3 py-20 text-slate-400">
        <Loader2 size={32} className="animate-spin" />
        <p className="text-sm">Loading card…</p>
      </div>
    )
  }

  if (isEdit && editError) {
    return (
      <div className="px-4 py-12 text-center">
        <p className="mb-4 text-sm text-rose-600">{editError}</p>
        <button
          type="button"
          onClick={() => navigate('/me')}
          className="rounded-full bg-slate-100 px-5 py-2.5 text-sm font-medium text-slate-600"
        >
          ← Back to my items
        </button>
      </div>
    )
  }

  return (
    <div className="px-4 py-4">
      {/* Post type switcher (hidden when editing — type cannot be changed) */}
      {!isEdit && (
        <div className="mb-4 flex rounded-2xl border border-slate-200 bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setType('found')}
            className={`flex-1 rounded-xl py-2.5 text-sm font-semibold transition ${
              !isLost
                ? 'bg-white text-emerald-700 shadow-sm'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            I found an item
          </button>
          <button
            type="button"
            onClick={() => setType('lost')}
            className={`flex-1 rounded-xl py-2.5 text-sm font-semibold transition ${
              isLost
                ? 'bg-white text-rose-600 shadow-sm'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            I lost an item
          </button>
        </div>
      )}

      {/* Step indicator */}
      <Stepper step={step} />

      {/* Back button */}
      {step > 1 && (
        <button
          type="button"
          onClick={back}
          className="mb-3 flex items-center gap-1 text-sm font-medium text-slate-500 transition hover:text-slate-700"
        >
          <ChevronLeft size={16} />
          Back
        </button>
      )}

      {/* --- Step 1: Photo --- */}
      {step === 1 && (
        <div>
          {isLost ? (
            <>
              <h2 className="mb-1 text-lg font-bold text-slate-900">
                Add a photo of the lost item
              </h2>
              <p className="mb-4 text-sm text-slate-500">
                A photo is optional but very helpful: finders recognize the item from the picture.
                You can upload a photo from the gallery or skip this step.
              </p>
            </>
          ) : (
            <>
              <h2 className="mb-1 text-lg font-bold text-slate-900">Photograph the found item</h2>
              <p className="mb-4 text-sm text-slate-500">
                A photo helps the owner recognize their item. We will automatically suggest the category,
                color, and brand.
              </p>
            </>
          )}

          {!preview ? (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className={`flex w-full flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-slate-300 bg-white py-12 text-slate-400 transition ${
                uploading
                  ? 'cursor-wait opacity-60'
                  : 'hover:border-emerald-300 hover:text-emerald-500'
              }`}
            >
              <ImagePlus size={40} strokeWidth={1.5} />
              <span className="text-sm font-medium">Add photo</span>
              <span className="text-xs">You can take one right now</span>
            </button>
          ) : (
            <div className="relative">
              <img
                src={preview}
                alt="Preview"
                className="h-64 w-full rounded-3xl object-cover shadow-sm"
              />
              <button
                type="button"
                onClick={removePhoto}
                className="absolute right-3 top-3 rounded-full bg-black/50 p-2 text-white transition hover:bg-black/70"
                aria-label="Remove photo"
              >
                <X size={16} />
              </button>
              {(uploading || analyzing) && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-3xl bg-black/40 text-white">
                  <Loader2 size={28} className="animate-spin" />
                  <span className="text-sm font-medium">
                    {uploading ? 'Uploading photo…' : 'Analyzing…'}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* No capture: the user chooses camera or gallery.
              capture="environment" forced the camera open and blocked
              selecting a file from the gallery. */}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => handleFile(e.target.files?.[0])}
          />

          {photoName && !analyzing && !uploading && (
            <div className="mt-4 flex items-center gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
              <CheckCircle2 size={16} />
              Photo ready to submit
            </div>
          )}
        </div>
      )}

      {/* --- Step 2: Description --- */}
      {step === 2 && (
        <div>
          <h2 className="mb-1 text-lg font-bold text-slate-900">
            {isLost ? 'Tell us about the lost item' : 'Tell us about the item'}
          </h2>
          <p className="mb-4 text-sm text-slate-500">
            {isLost
              ? 'Describe the item as precisely as possible — finders will be able to recognize it. Put special identifying marks below: only the person who lost it will see them.'
              : 'Fill in what you know. Fields marked with ✨ were filled automatically — correct them if they are wrong.'}
          </p>

          {aiSuggestion && (
            <div className="mb-4 flex items-start gap-2 rounded-2xl border border-indigo-100 bg-indigo-50 px-4 py-3 text-sm text-indigo-700">
              <Sparkles size={16} className="mt-0.5 shrink-0" />
              <span>
                Hint: this may be <b>{aiSuggestion.category}</b>
                {aiSuggestion.color ? `, ${aiSuggestion.color}` : ''}
                {aiSuggestion.brand ? `, brand ${aiSuggestion.brand}` : ''}.
              </span>
            </div>
          )}

          <Field label="Category *" required>
            <select
              value={form.category}
              onChange={(e) => update('category', e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm outline-none transition focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
            >
              <option value="">Select a category</option>
              {(meta?.categories || []).map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </Field>

          <Field label="Color (multiple allowed)">
            <div className="flex flex-wrap gap-2">
              {(meta?.colors || []).map((c) => {
                const active = form.color.includes(c)
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() =>
                      update(
                        'color',
                        active
                          ? form.color.filter((x) => x !== c)
                          : [...form.color, c],
                      )
                    }
                    className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
                      active
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'border border-slate-200 bg-white text-slate-600 hover:border-emerald-200'
                    }`}
                  >
                    {c}
                  </button>
                )
              })}
            </div>
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Brand">
              <input
                type="text"
                value={form.brand}
                onChange={(e) => update('brand', e.target.value)}
                placeholder="e.g. Apple"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
              />
            </Field>
          </div>

          <Field label="Item name">
            <input
              type="text"
              value={form.name}
              onChange={(e) => update('name', e.target.value)}
              placeholder="e.g. AirPods Pro"
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
            />
          </Field>

          <Field label={isLost ? 'Description (visible to everyone)' : 'Public notes (what is visible in the photo)'}>
            <textarea
              value={form.notes_public}
              onChange={(e) => update('notes_public', e.target.value)}
              rows={3}
              placeholder="e.g. heavy scuffs, there is a scratch"
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
            />
          </Field>

          <Field
            label={isLost ? 'Special identifying mark (only you know)' : 'Hidden identifying mark (visible only to you)'}
            hint={
              isLost
                ? 'Contents, inscriptions, scratches, what was inside. The finder will describe the item in chat — you can check against this mark.'
                : 'What cannot be seen in the photo: an inscription inside, pocket contents, a number, etc. The owner will ask about it in chat.'
            }
          >
            <textarea
              value={form.notes_hidden}
              onChange={(e) => update('notes_hidden', e.target.value)}
              rows={2}
              placeholder="e.g. my phone number 123 is written inside"
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
            />
          </Field>
        </div>
      )}

      {/* --- Step 3: Location --- */}
      {step === 3 && (
        <div>
          {isLost ? (
            <>
              <h2 className="mb-1 text-lg font-bold text-slate-900">Where you lost the item</h2>
              <p className="mb-4 text-sm text-slate-500">
                Specify the location as precisely as possible — finders will realize faster that this is their item,
                and you can respond if it is found.
              </p>
            </>
          ) : (
            <>
              <h2 className="mb-1 text-lg font-bold text-slate-900">Where the item was found and where it was handed in</h2>
              <p className="mb-4 text-sm text-slate-500">
                Specify where the item was found and its current location — the owner
                can pick it up faster.
              </p>
            </>
          )}

          <Field label="Building / location *" required>
            <input
              type="text"
              value={form.location}
              onChange={(e) => update('location', e.target.value)}
              list="locations-datalist"
              placeholder="Choose from the list or type freely"
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
            />
            <datalist id="locations-datalist">
              {(meta?.buildings || []).map((b) => (
                <option key={b} value={b} />
              ))}
            </datalist>
          </Field>

          <Field label="Room / number">
            <input
              type="text"
              value={form.room}
              onChange={(e) => update('room', e.target.value)}
              placeholder="e.g. Classroom 305"
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
            />
          </Field>

          {/* Storage block is only needed for found items */}
          {!isLost && (
            <>
              <Field label="Where the item is now *">
                <div className="grid gap-2">
                  {Object.entries(meta?.storage_types || {}).map(([key, label]) => (
                    <label
                      key={key}
                      className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 transition ${
                        form.storage_type === key
                          ? 'border-emerald-400 bg-emerald-50'
                          : 'border-slate-200 bg-white hover:border-emerald-200'
                      }`}
                    >
                      <input
                        type="radio"
                        name="storage_type"
                        value={key}
                        checked={form.storage_type === key}
                        onChange={() => update('storage_type', key)}
                        className="accent-emerald-600"
                      />
                      <span className="text-sm font-medium text-slate-700">{label}</span>
                    </label>
                  ))}
                </div>
              </Field>

              {form.storage_type !== 'holder' && (
                <Field label="Exactly where it was handed in">
                  <input
                    type="text"
                    value={form.storage_place}
                    onChange={(e) => update('storage_place', e.target.value)}
                    placeholder="e.g. Building A front desk"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
                  />
                </Field>
              )}
            </>
          )}

          <Field label="Your nickname (optional)">
            <input
              type="text"
              value={form.finder_nick}
              onChange={(e) => update('finder_nick', e.target.value)}
              placeholder="e.g. Anton"
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
            />
          </Field>
        </div>
      )}

      {/* Navigation buttons */}
      <div className="mt-6 flex gap-3">
        {step < 3 ? (
          <button
            type="button"
            onClick={next}
            disabled={!canNext()}
            className="flex flex-1 items-center justify-center gap-2 rounded-full bg-emerald-600 py-3.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-40"
          >
            Next
            <ChevronRight size={18} />
          </button>
        ) : (
          <button
            type="button"
            onClick={submit}
            disabled={submitting}
            className="flex flex-1 items-center justify-center gap-2 rounded-full bg-emerald-600 py-3.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 size={18} className="animate-spin" />
                {isEdit ? 'Saving…' : 'Publishing…'}
              </>
            ) : (
              <>
                <HandHeart size={18} />
                {isEdit ? 'Save changes' : isLost ? 'Publish lost item' : 'Publish found item'}
              </>
            )}
          </button>
        )}
      </div>
    </div>
  )
}

function Stepper({ step }) {
  return (
    <div className="mb-5 flex items-center justify-between">
      {STEPS.map((s, i) => {
        const Icon = s.icon
        const active = step === s.id
        const done = step > s.id
        return (
          <React.Fragment key={s.id}>
            <div className="flex flex-col items-center">
              <div
                className={`flex h-9 w-9 items-center justify-center rounded-full transition ${
                  active
                    ? 'bg-emerald-600 text-white'
                    : done
                    ? 'bg-emerald-100 text-emerald-600'
                    : 'bg-slate-100 text-slate-400'
                }`}
              >
                <Icon size={17} />
              </div>
              <span
                className={`mt-1 text-[11px] font-medium ${
                  active ? 'text-emerald-700' : 'text-slate-400'
                }`}
              >
                {s.title}
              </span>
            </div>
            {i < STEPS.length - 1 && (
              <div
                className={`mx-2 h-0.5 flex-1 rounded-full ${
                  done ? 'bg-emerald-300' : 'bg-slate-200'
                }`}
              />
            )}
          </React.Fragment>
        )
      })}
    </div>
  )
}

function Field({ label, required, hint, children }) {
  return (
    <div className="mb-4">
      <label className="mb-1.5 block text-sm font-medium text-slate-700">
        {label}
        {required && <span className="text-rose-500"> *</span>}
      </label>
      {children}
      {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
    </div>
  )
}
