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
  { id: 1, title: 'Фото', icon: Camera },
  { id: 2, title: 'Описание', icon: Sparkles },
  { id: 3, title: 'Место', icon: MapPin },
]

export default function FindItem({ meta, initialType = 'found', editId = null }) {
  const navigate = useNavigate()
  const toast = useToast()
  const fileRef = useRef(null)
  // Защита от гонки параллельных загрузок: применяется только последний запрос
  const uploadSeq = useRef(0)
  // Превью создано через createObjectURL (blob:) — только его можно revoke;
  // photo_url из карточки при редактировании revoke нельзя
  const previewIsBlob = useRef(false)

  // Тип поста: «находка» или «потеря» («Я потерял X»)
  const [type, setType] = useState(initialType)
  const isLost = type === 'lost'

  // Режим редактирования: editId — id карточки, которую правит автор
  // (авторизация по сохранённому finder-токену).
  const isEdit = Boolean(editId)
  const [editLoaded, setEditLoaded] = useState(!isEdit)
  const [editError, setEditError] = useState(null)

  const [step, setStep] = useState(1)
  const [photoFile, setPhotoFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)
  const [photoName, setPhotoName] = useState(null)
  // В режиме редактирования: имя фото, загруженное с сервера.
  // Нужно, чтобы удалить фото можно было (иначе бэкенд сохранял прежнее).
  const [editPhoto, setEditPhoto] = useState(null)

  // Данные находки. color — массив (мультивыбор цветов вещи)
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

  // В режиме редактирования грузим карточку и предзаполняем форму
  useEffect(() => {
    if (!editId) return
    const token = getFinderToken(editId)
    if (!token) {
      setEditError('Нет доступа к редактированию: не найден токен автора на этом устройстве.')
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
        setEditError(e.message || 'Не удалось загрузить карточку.')
        setEditLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [editId, initialType])

  // ---- Шаг 1: выбор и сжатие фото ----
  const handleFile = async (file) => {
    if (!file) return
    // Сбрасываем value, иначе повторный выбор того же файла не сработает
    // (onChange не вызывается, если значение не менялось)
    if (fileRef.current) fileRef.current.value = ''
    // Освобождаем старое blob-URL превью, если оно было
    if (previewIsBlob.current && preview) URL.revokeObjectURL(preview)
    previewIsBlob.current = true
    setPhotoFile(file)
    setPreview(URL.createObjectURL(file))
    setPhotoName(null)
    setAiSuggestion(null)
    // сразу загружаем и анализируем
    await uploadAndAnalyze(file)
  }

  const uploadAndAnalyze = async (file) => {
    const seq = ++uploadSeq.current
    setUploading(true)
    setAnalyzing(true)
    try {
      const { blob, type } = await compressImage(file)
      if (seq !== uploadSeq.current) return // пришёл более новый файл — отбрасываем
      const up = await api.uploadPhoto(blob)
      if (seq !== uploadSeq.current) return
      setPhotoName(up.file)
      // мок-AI
      const ai = await api.aiAnalyze(up.file)
      if (seq !== uploadSeq.current) return
      setAiSuggestion(ai)
      // автозаполнение пустых полей (color — массив, подставляем один цвет от AI)
      setForm((f) => ({
        ...f,
        category: f.category || ai.category || '',
        color: f.color && f.color.length ? f.color : (ai.color ? [ai.color] : []),
        brand: f.brand || ai.brand || '',
        notes_public: f.notes_public || ai.notes_suggestion || '',
      }))
      toast('Фото загружено, подсказки готовы', 'success')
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

  // ---- Навигация по шагам ----
  const canNext = () => {
    // Для «потерял» фото необязательно — вещь может быть без фотографии
    if (step === 1) return isLost ? true : Boolean(photoName)
    if (step === 2) return Boolean(form.category)
    return true
  }

  const next = () => {
    if (!canNext()) {
      toast('Заполните обязательные поля', 'error')
      return
    }
    setStep((s) => Math.min(3, s + 1))
  }

  const back = () => setStep((s) => Math.max(1, s - 1))

  // ---- Отправка ----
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
      // для «потерял» место хранения не имеет смысла
      storage_type: isLost ? '' : form.storage_type,
      storage_place: isLost ? '' : form.storage_place,
      photo: photoName,
      // В режиме редактирования: фото было на сервере, пользователь его
      // удалил и нового не добавил — явно просим удалить и его
      ...(isEdit && editPhoto && !photoName ? { remove_photo: true } : {}),
      finder_nick: form.finder_nick,
    }
    try {
      if (isEdit) {
        const token = getFinderToken(editId)
        await api.updateItem(editId, token, payload)
        setFinderNick(form.finder_nick)
        toast('Изменения сохранены', 'success')
        navigate(`/item/${editId}`)
        return
      }
      const res = await api.createItem({ type, ...payload })
      saveFinderToken(res.id, res.finder_token)
      saveMyItemId(res.id)
      setFinderNick(form.finder_nick)
      setCreated(res)
      toast(isLost ? 'Потеря опубликована!' : 'Находка опубликована!', 'success')
    } catch (e) {
      toast(e.message, 'error')
    } finally {
      setSubmitting(false)
    }
  }

  // ---- Экран успеха ----
  if (created) {
    return (
      <div className="flex flex-col items-center px-6 py-12 text-center">
        <div className="mb-5 flex h-24 w-24 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
          <CheckCircle2 size={48} />
        </div>
        <h2 className="text-xl font-bold text-slate-900">
          {isLost ? 'Потеря опубликована!' : 'Находка опубликована!'}
        </h2>
        <p className="mt-2 max-w-xs text-sm text-slate-500">
          {isLost
            ? 'Потеря появилась в ленте «Потери». Сохраните токен — по нему вы сможете отвечать нашедшим в чате и отмечать, что вещь найдена.'
            : 'Вещь появилась в ленте. Сохраните токен — по нему вы сможете отвечать владельцам в чате и отмечать возврат.'}
        </p>
        <div className="mt-6 flex w-full max-w-xs flex-col gap-3">
          <button
            type="button"
            onClick={() => navigate(`/item/${created.id}`)}
            className="rounded-full bg-emerald-600 py-3 text-sm font-medium text-white transition hover:bg-emerald-700"
          >
            {isLost ? 'Посмотреть потерю' : 'Посмотреть находку'}
          </button>
          <button
            type="button"
            onClick={() => navigate('/me')}
            className="rounded-full border border-slate-200 bg-white py-3 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
          >
            Мои находки
          </button>
        </div>
      </div>
    )
  }

  if (isEdit && !editLoaded) {
    return (
      <div className="flex flex-col items-center gap-3 py-20 text-slate-400">
        <Loader2 size={32} className="animate-spin" />
        <p className="text-sm">Загружаем карточку…</p>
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
          ← К моим находкам
        </button>
      </div>
    )
  }

  return (
    <div className="px-4 py-4">
      {/* Переключатель типа поста (скрыт при редактировании — тип не меняется) */}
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
            Я нашёл вещь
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
            Я потерял вещь
          </button>
        </div>
      )}

      {/* Индикатор шагов */}
      <Stepper step={step} />

      {/* Кнопка назад */}
      {step > 1 && (
        <button
          type="button"
          onClick={back}
          className="mb-3 flex items-center gap-1 text-sm font-medium text-slate-500 transition hover:text-slate-700"
        >
          <ChevronLeft size={16} />
          Назад
        </button>
      )}

      {/* --- Шаг 1: Фото --- */}
      {step === 1 && (
        <div>
          {isLost ? (
            <>
              <h2 className="mb-1 text-lg font-bold text-slate-900">
                Добавьте фото потерянной вещи
              </h2>
              <p className="mb-4 text-sm text-slate-500">
                Фото необязательно, но очень помогает: нашедшие узнают вещь по снимку.
                Можно загрузить фото из галереи или пропустить этот шаг.
              </p>
            </>
          ) : (
            <>
              <h2 className="mb-1 text-lg font-bold text-slate-900">Сфотографируйте находку</h2>
              <p className="mb-4 text-sm text-slate-500">
                Фото поможет владельцу узнать свою вещь. Мы автоматически подскажем категорию,
                цвет и бренд.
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
              <span className="text-sm font-medium">Добавить фото</span>
              <span className="text-xs">Можно сделать прямо сейчас</span>
            </button>
          ) : (
            <div className="relative">
              <img
                src={preview}
                alt="Предпросмотр"
                className="h-64 w-full rounded-3xl object-cover shadow-sm"
              />
              <button
                type="button"
                onClick={removePhoto}
                className="absolute right-3 top-3 rounded-full bg-black/50 p-2 text-white transition hover:bg-black/70"
                aria-label="Удалить фото"
              >
                <X size={16} />
              </button>
              {(uploading || analyzing) && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-3xl bg-black/40 text-white">
                  <Loader2 size={28} className="animate-spin" />
                  <span className="text-sm font-medium">
                    {uploading ? 'Загружаем фото…' : 'Анализируем…'}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Без capture: пользователь сам выбирает — камеру или галерею.
              capture="environment" принудительно открывал камеру и блокировал
              выбор файла из галереи. */}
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
              Фото готово к отправке
            </div>
          )}
        </div>
      )}

      {/* --- Шаг 2: Описание --- */}
      {step === 2 && (
        <div>
          <h2 className="mb-1 text-lg font-bold text-slate-900">
            {isLost ? 'Расскажите о потерянной вещи' : 'Расскажите о вещи'}
          </h2>
          <p className="mb-4 text-sm text-slate-500">
            {isLost
              ? 'Опишите вещь как можно точнее — нашедшие смогут узнать её. Особую примету напишите ниже: её увидит только потерявший.'
              : 'Заполните, что знаете. Поля со ✨ заполнены автоматически — исправьте, если не совпало.'}
          </p>

          {aiSuggestion && (
            <div className="mb-4 flex items-start gap-2 rounded-2xl border border-indigo-100 bg-indigo-50 px-4 py-3 text-sm text-indigo-700">
              <Sparkles size={16} className="mt-0.5 shrink-0" />
              <span>
                Подсказка: возможно, это <b>{aiSuggestion.category}</b>
                {aiSuggestion.color ? `, ${aiSuggestion.color}` : ''}
                {aiSuggestion.brand ? `, бренд ${aiSuggestion.brand}` : ''}.
              </span>
            </div>
          )}

          <Field label="Категория *" required>
            <select
              value={form.category}
              onChange={(e) => update('category', e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm outline-none transition focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
            >
              <option value="">Выберите категорию</option>
              {(meta?.categories || []).map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </Field>

          <Field label="Цвет (можно выбрать несколько)">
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
            <Field label="Бренд">
              <input
                type="text"
                value={form.brand}
                onChange={(e) => update('brand', e.target.value)}
                placeholder="Например, Apple"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
              />
            </Field>
          </div>

          <Field label="Название вещи">
            <input
              type="text"
              value={form.name}
              onChange={(e) => update('name', e.target.value)}
              placeholder="Например, AirPods Pro"
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
            />
          </Field>

          <Field label={isLost ? 'Описание (видно всем)' : 'Заметки для всех (что видно на фото)'}>
            <textarea
              value={form.notes_public}
              onChange={(e) => update('notes_public', e.target.value)}
              rows={3}
              placeholder="Например: серьёзные потёртости, есть царапина"
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
            />
          </Field>

          <Field
            label={isLost ? 'Особая примета (знаете только вы)' : 'Скрытая примета (видна только вам)'}
            hint={
              isLost
                ? 'Содержимое, надписи, царапины, что лежало внутри. Нашедший опишет вещь в чате — вы сверитесь по этой примети.'
                : 'То, что нельзя узнать по фото: надпись внутри, содержимое кармана, номер и т.п. Попросит владелец в чате.'
            }
          >
            <textarea
              value={form.notes_hidden}
              onChange={(e) => update('notes_hidden', e.target.value)}
              rows={2}
              placeholder="Например: внутри написан мой номер 123"
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
            />
          </Field>
        </div>
      )}

      {/* --- Шаг 3: Место --- */}
      {step === 3 && (
        <div>
          {isLost ? (
            <>
              <h2 className="mb-1 text-lg font-bold text-slate-900">Где вы потеряли вещь</h2>
              <p className="mb-4 text-sm text-slate-500">
                Укажите место как можно точнее — так нашедшие быстрее поймут, что это их вещь,
                а вы сможете откликнуться, если её найдут.
              </p>
            </>
          ) : (
            <>
              <h2 className="mb-1 text-lg font-bold text-slate-900">Где и куда сдана вещь</h2>
              <p className="mb-4 text-sm text-slate-500">
                Укажите место, где была найдена вещь, и её текущее местоположение — так владелец
                сможет быстрее её забрать.
              </p>
            </>
          )}

          <Field label="Корпус / место *" required>
            <input
              type="text"
              value={form.location}
              onChange={(e) => update('location', e.target.value)}
              list="locations-datalist"
              placeholder="Выберите из списка или введите свободно"
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
            />
            <datalist id="locations-datalist">
              {(meta?.buildings || []).map((b) => (
                <option key={b} value={b} />
              ))}
            </datalist>
          </Field>

          <Field label="Комната / номер">
            <input
              type="text"
              value={form.room}
              onChange={(e) => update('room', e.target.value)}
              placeholder="Например, аудитория 305"
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
            />
          </Field>

          {/* Блок хранения нужен только для находок */}
          {!isLost && (
            <>
              <Field label="Где сейчас вещь *">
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
                <Field label="Куда именно сдана">
                  <input
                    type="text"
                    value={form.storage_place}
                    onChange={(e) => update('storage_place', e.target.value)}
                    placeholder="Например, вахта корпуса А"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
                  />
                </Field>
              )}
            </>
          )}

          <Field label="Ваш ник (необязательно)">
            <input
              type="text"
              value={form.finder_nick}
              onChange={(e) => update('finder_nick', e.target.value)}
              placeholder="Например, Антон"
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100"
            />
          </Field>
        </div>
      )}

      {/* Кнопки навигации */}
      <div className="mt-6 flex gap-3">
        {step < 3 ? (
          <button
            type="button"
            onClick={next}
            disabled={!canNext()}
            className="flex flex-1 items-center justify-center gap-2 rounded-full bg-emerald-600 py-3.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-40"
          >
            Далее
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
                {isEdit ? 'Сохраняем…' : 'Публикуем…'}
              </>
            ) : (
              <>
                <HandHeart size={18} />
                {isEdit ? 'Сохранить изменения' : isLost ? 'Опубликовать потерю' : 'Опубликовать находку'}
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