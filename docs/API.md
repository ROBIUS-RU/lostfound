# API

Backend — один файл `backend/server.py` на стандартной библиотеке Python. Все ответы API — JSON в UTF-8; успешный ответ всегда `200`, ошибки — `4xx/5xx` с телом `{"error": {"code": ..., "message": "..."}}`. Исключение — `/uploads/*`: там отдаётся изображение.

- Базовый URL: `https://<host>` (в dev — `http://localhost:5173`, Vite проксирует на `127.0.0.1:8100`).
- CORS: `Access-Control-Allow-Origin: *`, разрешённые заголовки — `Content-Type`, `X-Finder-Token`, `X-Thread-Token`.
- Токены — случайные строки; сервер хранит только их SHA-256. Токен показывается один раз, в ответе на создание.

## Заголовки авторизации

| Заголовок | Кто | Для чего |
| :--- | :--- | :--- |
| `X-Finder-Token` | автор карточки | редактирование, удаление, возврат, скрытая примета, свои чаты |
| `X-Thread-Token` | заявитель «Это моё!» | чтение и отправка сообщений в чате |
| `?t=<thread_token>` | любой участник чата | альтернатива заголовку для `GET/POST /api/threads/:id/messages` |

> У чата со стороны автора карточки вместо `X-Thread-Token` работает его `X-Finder-Token`.

## Справочники

### `GET /api/meta`

Возвращает категории, цвета, корпуса и типы хранения.

```json
{
  "categories": ["Электроника", "Одежда", "Обувь", "Документы / пропуска", "Ключи", "Аксессуары", "Учебные принадлежности", "Другое"],
  "colors": ["чёрный", "белый", "серый"],
  "buildings": ["Главный корпус", "Библиотека", "Столовая"],
  "storage_types": {
    "holder": "У меня на руках",
    "reception": "Сдал(а) на вахту / охрану",
    "department": "Оставил(а) на кафедре / в деканате"
  }
}
```

## Фото

### `POST /api/upload`

Тело — **сырые байты изображения**, без `multipart/form-data`. Фронтенд заранее сжимает фото в JPEG через `canvas`.

| Требование | Значение |
| :--- | :--- |
| `Content-Type` | `image/jpeg`, `image/png` или `image/webp` |
| Размер | до 20 МБ (`Content-Length`) |
| Имя файла | генерируется сервером: `secrets.token_hex(16)` + расширение по MIME |

```bash
curl -X POST "https://<host>/api/upload" \
  -H "Content-Type: image/jpeg" \
  --data-binary @photo.jpg
```

```json
{"file": "c0d470878ad5fb9a53e572493bf2b45e.jpg", "url": "/uploads/c0d470878ad5fb9a53e572493bf2b45e.jpg", "size": 184320}
```

Ошибки: `400` пустое тело, `413` больше 20 МБ, `415` неподдерживаемый MIME.

### `GET /uploads/:file`

Отдаёт загруженное фото с `Cache-Control: public, max-age=604800`. Имя проверяется регуляркой `[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)` — path traversal невозможен.

### `POST /api/ai/analyze`

Локальный мок-анализ уже загруженного фото. Реальные Vision API не вызываются.

```json
{"photo": "c0d470878ad5fb9a53e572493bf2b45e.jpg"}
```

```json
{
  "category": "Аксессуары",
  "color": "зелёный",
  "brand": "HP",
  "notes_suggestion": "Возможная примета: вставка",
  "confidence": 0.73
}
```

Результат детерминирован: одно и то же имя файла всегда даёт одинаковые подсказки. Ошибки: `400` плохое имя, `404` файл не найден.

## Карточки

### `GET /api/items`

Лента активных карточек. Возвращённые вещи скрыты, если не передан `include_returned=1`.

| Параметр | Значения | По умолчанию |
| :--- | :--- | :--- |
| `type` | `found` — находки, `lost` — потери; пусто — все | все |
| `category` | точное совпадение с категорией | — |
| `color` | один или несколько цветов через запятую; логика **ИЛИ** | — |
| `building` | точное совпадение с корпусом (`location`) | — |
| `period` | `today`, `3d`, `week`, `month` | — |
| `q` | поиск по названию, бренду, цвету, месту, публичным приметам и категории | — |
| `page` | с 1 | `1` |
| `page_size` | 1–50 | `20` |
| `include_returned` | `1` — показать возвращённые | `0` |

```bash
curl "https://<host>/api/items?type=found&category=Аксессуары&color=зелёный&page=1&page_size=20"
```

```json
{
  "items": [
    {
      "id": 5,
      "type": "found",
      "category": "Аксессуары",
      "color": "зелёный",
      "brand": "HP",
      "name": "",
      "notes_public": "Возможная примета: вставка",
      "location": "",
      "room": "",
      "storage_type": "holder",
      "storage_type_label": "У меня на руках",
      "storage_place": "",
      "photo": "c0d470878ad5fb9a53e572493bf2b45e.jpg",
      "photo_url": "/uploads/c0d470878ad5fb9a53e572493bf2b45e.jpg",
      "status": "active",
      "created_at": 1797227175493
    }
  ],
  "total": 1,
  "page": 1,
  "page_size": 20,
  "pages": 1
}
```

### `POST /api/items`

Создаёт находку (`type=found`) или потеряшку (`type=lost`). Фото необязательно, но если передано — оно должно быть предварительно загружено через `/api/upload`.

| Поле | Тип | Обязательно | Ограничение |
| :--- | :--- | :--- | :--- |
| `type` | string | нет | `found` (по умолчанию) или `lost` |
| `category` | string | да | до 100 символов |
| `color` | string или string[] | нет | массив склеивается через запятую, до 60 символов |
| `brand` | string | нет | до 100 |
| `name` | string | нет | до 200 |
| `notes_public` | string | нет | до 2000 |
| `notes_hidden` | string | нет | до 2000, видит только автор |
| `location` | string | нет | до 120 |
| `room` | string | нет | до 60 |
| `storage_type` | string | для `found` | `holder`, `reception`, `department`; по умолчанию `holder` |
| `storage_place` | string | нет | до 120 |
| `photo` | string | нет | имя файла из `/api/upload` |
| `finder_nick` | string | нет | до 80 |

```bash
curl -X POST "https://<host>/api/items" \
  -H "Content-Type: application/json" \
  -d '{"type":"found","category":"Аксессуары","color":["зелёный"],"brand":"HP","notes_public":"Возможная примета: вставка","storage_type":"holder","photo":"c0d470878ad5fb9a53e572493bf2b45e.jpg"}'
```

```json
{
  "id": 5,
  "finder_token": "K3f..._token_...",
  "item": {"id": 5, "type": "found", "category": "Аксессуары", "...": "..."}
}
```

`finder_token` — единственный раз, когда сервер отдаёт токен в открытом виде. Сохраните его в `localStorage`; восстановления нет.

### `GET /api/items/:id`

Публичная карточка. Если передан `X-Finder-Token` автора, в ответ добавляются `notes_hidden` и `finder_nick`.

```bash
curl "https://<host>/api/items/5" -H "X-Finder-Token: <finder_token>"
```

Ошибки: `404` карточка не найдена.

### `PUT /api/items/:id`

Редактирование автором. Тип поста и токен не меняются. Если `photo` не передан или пуст — прежнее фото сохраняется; новое имя должно существовать в `uploads/`.

```bash
curl -X PUT "https://<host>/api/items/5" \
  -H "Content-Type: application/json" \
  -H "X-Finder-Token: <finder_token>" \
  -d '{"category":"Аксессуары","color":"зелёный","notes_public":"Вставка, зелёный корпус"}'
```

```json
{"ok": true, "item": {"id": 5, "category": "Аксессуары", "...": "..."}}
```

Ошибки: `401` нет токена, `403` чужой токен, `404` карточка не найдена, `400` фото не загружено.

### `DELETE /api/items/:id`

Удаляет карточку вместе с её чатами и сообщениями. Только автор.

```bash
curl -X DELETE "https://<host>/api/items/5" -H "X-Finder-Token: <finder_token>"
```

```json
{"ok": true}
```

### `POST /api/items/:id/return`

Автор отмечает вещь возвращённой. Карточка и связанные чаты получают `status=returned` и исчезают из активной ленты.

```bash
curl -X POST "https://<host>/api/items/5/return" -H "X-Finder-Token: <finder_token>"
```

```json
{"ok": true, "status": "returned"}
```

Ошибки: `401`, `403`, `404`, `409` уже возвращена.

### `POST /api/items/:id/claim`

«Это моё!» — создаёт анонимный чат с автором карточки.

```json
{"nickname": "Аноним"}
```

```json
{"thread_id": 12, "thread_token": "9xQ..._token_...", "item_id": 5}
```

`nickname` необязателен (по умолчанию «Аноним», до 80 символов). `thread_token` отдаётся один раз.

Ошибки: `404` карточка не найдена, `409` вещь уже возвращена или по ней уже есть открытая заявка.

## Чаты

### `GET /api/my-threads`

Все чаты по карточкам автора. Требуется `X-Finder-Token`.

```json
{
  "threads": [
    {
      "thread_id": 12,
      "item_id": 5,
      "category": "Аксессуары",
      "name": "",
      "type": "found",
      "photo": "c0d470878ad5fb9a53e572493bf2b45e.jpg",
      "photo_url": "/uploads/c0d470878ad5fb9a53e572493bf2b45e.jpg",
      "status": "open",
      "item_status": "active",
      "claimant_nick": "Аноним",
      "created_at": 1797227175493
    }
  ]
}
```

### `GET /api/threads/:id/messages`

Сообщения чата плюс роль звонящего и ролевая подсказка.

```bash
curl "https://<host>/api/threads/12/messages?t=<thread_token>"
```

```json
{
  "thread_id": 12,
  "you_are": "claimant",
  "status": "open",
  "claimant_nick": "Аноним",
  "hint": "Нашедший проверит, что вы настоящий владелец...",
  "item": {"id": 5, "category": "Аксессуары", "...": "..."},
  "messages": [
    {"id": 1, "sender": "claimant", "body": "Здравствуйте! Это моя вещь.", "created_at": 1797227175493}
  ]
}
```

`you_are`: `finder` или `claimant`. `hint` зависит от типа поста и роли. Ошибки: `401` нет токена, `403` чужой токен, `404` чат не найден.

### `POST /api/threads/:id/messages`

```json
{"body": "Опишите, пожалуйста, примету."}
```

```json
{"ok": true, "sender": "finder", "created_at": 1797227175493}
```

Тело — до 4000 символов. Токен передаётся тем же способом, что и при чтении.

### `POST /api/threads/:id/return`

Автор карточки закрывает чат и помечает вещь возвращённой. Токен — `?t=` или `X-Finder-Token` (именно токен автора, не заявителя).

```json
{"ok": true, "status": "returned"}
```

Ошибки: `403` токен не автора, `404` чат не найден.

## Подписки

Подписка — pull-модель: клиент сам запрашивает новые совпадения. Уведомлений о потерях нет — только о находках.

### `POST /api/subscriptions`

```json
{"category": "Электроника", "color": ["чёрный"], "location": "Библиотека", "text": "наушники"}
```

```json
{
  "token": "sub_..._token_...",
  "filters": {"category": "Электроника", "color": "чёрный", "building": "Библиотека", "text": "наушники"}
}
```

### `GET /api/subscriptions/:token/matches`

Возвращает новые находки после `last_seen` и сдвигает `last_seen`, поэтому каждая находка выдаётся один раз. До 50 записей.

```json
{"items": [{"id": 6, "category": "Электроника", "...": "..."}], "count": 1}
```

Ошибки: `404` подписка не найдена.

### `DELETE /api/subscriptions/:token`

```json
{"ok": true}
```

## Ошибки

```json
{"error": {"code": 409, "message": "По этой находке уже оформлена заявка"}}
```

| Код | Когда |
| :--- | :--- |
| `400` | некорректное тело, фото, MIME или обязательное поле |
| `401` | нет токена |
| `403` | токен не подходит к карточке или чату |
| `404` | объект, файл или маршрут не найден |
| `409` | конфликт состояния: вещь уже возвращена, заявка уже есть |
| `413` | фото больше 20 МБ |
| `415` | неподдерживаемый тип изображения |
| `500` | внутренняя ошибка; подробности — только в журнале сервера |
