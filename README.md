# Бюро находок вуза — Campus Lost & Found

Веб-приложение для публикации и возврата потерянных вещей в вузе.
Анонимная модель (без аккаунтов): нашедший хранит токен своей находки,
потерявший — токен чата; всё живёт только в браузере пользователя.

**Публичный адрес:** https://poterya.duckdns.org
**Репозиторий:** https://github.com/ROBIUS-RU/lostfound

---

## Архитектура развёртывания

Сайт развёрнут в домашней лаборатории (см. `vlan-migration-plan.md`, `LAB-PLAN.md`).
Ключевое ограничение сети: **ops-01 — единственная публичная точка входа**
(WAN-DNAT 80/443 → VIP `192.168.20.200`), и до `.164` (VLAN10) снаружи не достучаться.

```
Клиент (интернет)
   │  HTTPS 443 → WAN 62.217.190.215 (DNAT)
   ▼
ops-01 (.20.187 / VIP .20.200, VLAN20)  ← терминирует TLS, выпускает Let's Encrypt
   │  reverse_proxy https://192.168.1.164
   │  (SNI=poterya.duckdns.org, tls_insecure_skip_verify)
   ▼
.164 vainbladeserv (VLAN10)  ← Caddy MAIN, отдаёт poterya через tls internal
   ├── статика SPA  /srv/lostfound/site
   └── reverse_proxy /api/* и /uploads/* → 127.0.0.1:8100
        └── lostfound.service (Python stdlib backend)
```

**Почему так:**
- Сертификат для `poterya.duckdns.org` выпускает **только ops-01**: ACME-валидация
  до `.164` не доходит (VLAN10 закрыт снаружи) — прошлая попытка на `.164` провалилась.
- `.164` отдаёт poterya через `tls internal` (без ACME), а ops-01 проксирует к нему
  по HTTPS с `tls_insecure_skip_verify` (internal-CA не в доверенных у ops-01).
- Backend слушает **только `127.0.0.1:8100`** — наружу не торчит, доступ только
  через Caddy.

---

## Состав

| Компонент | Описание | Где живёт |
|-----------|----------|-----------|
| `backend/server.py` | REST API + SQLite + мок-AI, чистый stdlib (Python 3.8+) | `.164:/srv/lostfound/server.py` |
| `frontend/` | React 19 + Vite 6 + Tailwind 4 + Lucide, mobile-first | собирается в `dist` |
| `frontend/dist/` | статика SPA | `.164:/srv/lostfound/site/` |
| `deploy/lostfound.service` | systemd-юнит backend | `.164:/etc/systemd/system/` |
| `deploy/caddy-poterya-164.txt` | блок Caddy для `.164` | в `/etc/caddy/Caddyfile` |
| `deploy/caddy-poterya-ops01.txt` | блок Caddy для ops-01 | в `/etc/caddy/Caddyfile` |

### Backend (`server.py`)
- **Стек:** только стандартная библиотека Python (на `.164` PyPI недоступен).
- **БД:** SQLite в `/srv/lostfound/data/` (таблицы `items`, `threads`, `messages`, `subs`).
- **Фото:** фронт сжимает через canvas до JPEG перед загрузкой (решает HEIC на iPhone);
  backend принимает сырой body (без multipart), лимит 20 МБ.
- **Мок-AI:** реальные Vision API недоступны в сети, поэтому `/api/ai/analyze`
  детерминированно выводит теги (категория/цвет/бренд/примета) из хеша фото.
- **Переменные окружения:** `LF_DATA` (каталог данных), `LF_PORT` (порт, по умолчанию 8100).

### API-эндпоинты
```
GET  /api/meta                                   справочники (категории/цвета/корпуса/хранение)
POST /api/upload                                 загрузка фото (сырое тело, Content-Type: image/*)
POST /api/ai/analyze  {photo}                    мок-анализ фото
POST /api/items                                  создать пост (type: found|lost) → {id, finder_token, item}
GET  /api/items                                  лента (фильтры: type/category/color/building/period/q/page)
GET  /api/items/:id                              детали (X-Finder-Token → видно скрытые приметы)
POST /api/items/:id/return                       отметить возврат (X-Finder-Token)
POST /api/items/:id/claim  {nickname}           «Это моё!» → {thread_id, thread_token}
GET  /api/my-threads                             чаты нашедшего (X-Finder-Token)
GET  /api/threads/:id/messages?t=                сообщения чата (t= или X-Finder-Token/X-Thread-Token)
POST /api/threads/:id/messages {body}            отправить сообщение
POST /api/threads/:id/return?t=                  закрыть чат возвратом (нашедший)
POST /api/subscriptions  {filters}               подписка на уведомления → {token}
GET  /api/subscriptions/:token/matches           новые находки по подписке
DELETE /api/subscriptions/:token                 отменить подписку
GET  /uploads/:file                              отдача фото
```

### Frontend (страницы)
- **Лента (`/`)** — посты с вкладками «Все / Находки / Потери» и фильтрами (категория/цвет/корпус/период).
- **Поиск (`/search`)** — умный поиск «Потерявший» + подписка на уведомления.
- **Мастер (`/find`)** — 3 шага: фото → автозаполнение (мок-AI) → место и куда сдана. Переключатель «Я нашёл / Я потерял».
- **Потеря (`/lost`)** — тот же мастер, но сразу в режиме «потерял»: фото необязательно, поля хранения скрыты.
- **Детали (`/item/:id`)** — кнопка «Это моё!» (находка) или «Я это нашёл!» (потеря) → анонимный чат.
- **Чат (`/chat/:id`)** — анонимный диалог; ролевая подсказка о проверке.
- **Мои (`/me`)** — мои находки/потери и отклики на них.

Дизайн: светлая тема, mobile-first, индиго для поиска, изумрудный для находок, розовый для потерь.

### «Я потерял X» — полные посты
Потерявший публикует полноценный пост о своей вещи (зеркально «находке»):
- в БД у `items` есть колонка `type` (`'found'` | `'lost'`, по умолчанию `'found'`;
  миграция — `ALTER TABLE` в `init_db`);
- автор поста хранит токен в `finder_hash` (для «потери» это токен **потерявшего** —
  колонка переиспользована, чтобы не усложнять схему);
- нашедший видит вкладку «Потери» в ленте и откликается кнопкой «Я это нашёл!»;
- дальше тот же анонимный чат, но подсказки меняются: потерявший просит нашедшего
  описать вещь (содержимое, приметы), нашедший описывает её владельцу;
- автор помечает пост как «вернулся»: у находки — «возвращена владельцу»,
  у потери — «вещь вернулась ко мне»;
- подписки уведомляют только о новых **находках** (`type='found'` в `h_sub_matches`).

### Мультивыбор цветов
Цвет вещи может быть **несколькими** (например «чёрный,белый» для полосатого шарфа):
- хранится в БД строкой через запятую в поле `color`;
- при публикации и в фильтрах (лента/поиск) цвет выбирается чипами (можно несколько);
- фильтр «несколько цветов» = логика ИЛИ: находка подходит, если её цвета пересекаются
  с выбранными (точное совпадение целого цвета, без ложных подстрок — см. `_color_filter_sql`).

### Ролевая подсказка в чате
Каждый участник чата видит **разный** текст подсказки (отдаётся полем `hint`
в ответе `/api/threads/:id/messages`). Подсказки зависят от типа поста и роли
(`THREAD_HINT_FINDER` / `THREAD_HINT_CLAIMANT` / `THREAD_HINT_LOST_POSTER` /
`THREAD_HINT_LOST_CLAIMANT` в `server.py`):
- находка: нашедший проверяет заявителя по скрытой примете; заявитель — что его проверят;
- потеря: потерявший просит нашедшего описать вещь; нашедший — что владелец его проверит.

### Загрузка фото
В `<input type="file">` **нет** атрибута `capture` — пользователь сам выбирает камеру
или галерею. `capture="environment"` принудительно открывал камеру и блокировал выбор
файла из галереи (баг на мобильных).

---

## Деплой / пересборка

### Backend на `.164`
```bash
# доступ: ssh -i ~/.ssh/gpu01_laptop2 root@192.168.1.164
scp backend/server.py root@192.168.1.164:/srv/lostfound/server.py
ssh -i ~/.ssh/gpu01_laptop2 root@192.168.1.164 '
  python3 -m py_compile /srv/lostfound/server.py &&
  systemctl restart lostfound'
```

### Frontend (сборка на gpu-01, где есть node:24 + npm-registry)
```bash
# 1. упаковать исходники и занести на gpu-01
tar czf /tmp/lf-src.tar.gz frontend --exclude=node_modules --exclude=dist
scp -i ~/.ssh/gpu01_laptop2 /tmp/lf-src.tar.gz root@192.168.11.192:/tmp/

# 2. собрать в контейнере node:24
ssh -i ~/.ssh/gpu01_laptop2 root@192.168.11.192 '
  rm -rf /root/lostfound-frontend && mkdir -p /root/lostfound-frontend &&
  cd /root/lostfound-frontend && tar xzf /tmp/lf-src.tar.gz --strip-components=1 &&
  docker run --rm -v /root/lostfound-frontend:/app -w /app node:24 npm install --no-audit --no-fund &&
  docker run --rm -v /root/lostfound-frontend:/app -w /app node:24 npm run build'

# 3. забрать dist и доставить на .164 (relay через локальную машину,
#    т.к. gpu-01 и .164 не видят друг друга по SSH)
ssh -i ~/.ssh/gpu01_laptop2 root@192.168.11.192 'cd /root/lostfound-frontend && tar czf /tmp/lf-dist.tar.gz -C dist .'
scp -i ~/.ssh/gpu01_laptop2 root@192.168.11.192:/tmp/lf-dist.tar.gz /tmp/lf-dist.tar.gz
scp -i ~/.ssh/gpu01_laptop2 /tmp/lf-dist.tar.gz root@192.168.1.164:/tmp/lf-dist.tar.gz
ssh -i ~/.ssh/gpu01_laptop2 root@192.168.1.164 'cd /srv/lostfound/site && tar xzf /tmp/lf-dist.tar.gz && rm /tmp/lf-dist.tar.gz'
```

### Caddy
На `.164` и ops-01 `systemctl reload` не работает (admin off) — только **restart**.
Перед правкой делать бэкап `Caddyfile`, затем `caddy validate` и `systemctl restart caddy`.

Кэш-заголовки в блоке poterya на `.164`:
- `/assets/*` (JS/CSS с хешем контента в имени) → `Cache-Control: public, max-age=31536000, immutable`.
- всё остальное (в т.ч. `index.html`) → `Cache-Control: no-cache` — SPA-оболочка
  всегда ревалидируется, чтобы клиент не сидел на старом бандле после деплоя.

```bash
# .164: блок poterya.duckdns.org (tls internal + reverse_proxy на 8100)
# ops-01: ssh -i ~/.ssh/gpu01_laptop2 root@192.168.20.200
#         блок poterya.duckdns.org (reverse_proxy https://192.168.1.164 + skip_verify)
```

---

## Проверка после деплоя
```bash
B=https://poterya.duckdns.org
curl -s -o /dev/null -w "%{http_code} verify=%{ssl_verify_result}\n" $B/   # 200 verify=0
curl -s $B/api/meta | head -c 80                                            # JSON справочников
curl -s -o /dev/null -w "%{http_code}\n" $B/item/1                           # SPA-fallback 200
```
Полный E2E (upload → create → claim → чат → return) проверен через публичный домен.

---

## Заметки
- Токены (`finder_token`, `thread_token`, токен подписки) — секреты, отдаются один раз
  и хранятся в `localStorage` клиента; на сервере хранится только их SHA-256.
- Тестовые данные в проде очищены (БД и uploads пусты на момент деплоя 08.12.2026).
- Реальный AI по фото не подключён (Vision API недоступны в сети) — используется
  мок-логика; при появлении доступа можно заменить `analyze_photo()` в `server.py`.
