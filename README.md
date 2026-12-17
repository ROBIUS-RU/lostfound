<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/banner-dark-v2.svg">
    <img src="assets/banner-light-v2.svg" alt="Бюро находок — сервис потерянных вещей вуза" width="100%">
  </picture>
</div>

<div align="center">

[![Демо](https://img.shields.io/badge/demo-live-059669?style=flat-square&logo=googlechrome&logoColor=white)](https://poterya.robius.ru)
[![React 19](https://img.shields.io/badge/React-19-0f172a?style=flat-square&logo=react&logoColor=white)](https://react.dev)
[![Vite 6](https://img.shields.io/badge/Vite-6-0f172a?style=flat-square&logo=vite&logoColor=white)](https://vite.dev)
[![Tailwind 4](https://img.shields.io/badge/Tailwind-4-0f172a?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Python 3.8+](https://img.shields.io/badge/Python-3.8%2B-0f172a?style=flat-square&logo=python&logoColor=white)](https://www.python.org)
[![SQLite](https://img.shields.io/badge/SQLite-0f172a?style=flat-square&logo=sqlite&logoColor=white)](https://sqlite.org)

</div>

**Бюро находок** — сервис потерянных вещей вуза без аккаунтов, паролей и регистрации.
Нашёл вещь → сфотографировал → владелец увидел её в ленте и написал в анонимный чат.

> **Живой сервис:** [poterya.robius.ru](https://poterya.robius.ru)

## Подтверждение капитана команды

Я, Мифтахов Максим Ренатович, капитан команды stpdpnks, подтверждаю, что прототип проекта «Бюро находок (LostFound)», доступный по адресу https://poterya.robius.ru, соответствует исходному коду, зафиксированному коммитом 9d0e0b0838e032051f3cec9e33c2012eef8037d5, и переданным материалам проекта.

## Скриншоты

| Лента | Карточка находки | Публикация |
| :---: | :---: | :---: |
| <img src="docs/screenshots/feed.webp" width="240" alt="Лента находок"> | <img src="docs/screenshots/item.webp" width="240" alt="Карточка находки"> | <img src="docs/screenshots/find.webp" width="240" alt="Мастер публикации"> |
| Находки и потери в одной ленте | Приметы, место и кнопка «Это моё!» | Фото → описание → место |

## Почему без аккаунтов

| Принцип | Что это даёт |
| :--- | :--- |
| **🔒 Анонимно** | Никаких профилей, телефонов и email. Нашедший получает токен карточки, потерявший — токен чата; оба живут только в браузере. |
| **⚡ Быстро** | Фото сжимается на клиенте, автозаполнение подсказывает категорию и цвет, публикация занимает три шага. |
| **🎯 Точно** | Фильтры по корпусу, категории, цвету и дате. Скрытые приметы видит только автор карточки. |
| **📱 С телефона** | Mobile-first: камера и галерея, нижняя навигация, безопасные отступы, крупные кнопки. |

## Как это работает

1. **Нашёл вещь.** Сфотографировал, добавил категорию, цвет и место — опубликовал карточку за пару минут.
2. **Потерял вещь.** Открыл ленту или поиск, выбрал фильтры и нажал «Это моё!» — открылся анонимный чат с нашедшим.
3. **Вернули.** Связались в чате, проверили вещь по примете и отметили возврат. Карточка уходит из активной ленты.

> **Проверка по примете.** В карточке есть публичное описание и скрытая примета. Скрытую часть видит только автор — по ней он убеждается, что вещь забирает настоящий владелец.

## Возможности

| Раздел | Что умеет |
| :--- | :--- |
| **Лента** | Вкладки «Все / Находки / Потери», фильтры по категории, цвету, корпусу и периоду, подгрузка страниц. |
| **Поиск** | Текстовый поиск по названию и описанию + те же фильтры, что в ленте. |
| **Мастер** | «Я нашёл / Я потерял»: фото, автозаполнение, место, тип хранения. Для потерь — без лишних полей. |
| **Карточка** | Фото, публичные приметы, скрытая примета для автора, место и способ хранения, кнопка «Это моё!». |
| **Чат** | Анонимный диалог без регистрации; ролевые подсказки для нашедшего и потерявшего. |
| **Подписки** | Новые находки по выбранным фильтрам; токен подписки хранится в браузере. |
| **Мои** | Свои находки и потери, отклики и управление карточками. |

## Архитектура

```mermaid
flowchart LR
    U["Браузер<br/>React SPA"] -->|HTTPS| E["Edge<br/>TLS · reverse proxy"]
    E --> A["App-хост<br/>Caddy"]
    A -->|"/api, /uploads"| P["Python backend<br/>stdlib · SQLite"]
    A -->|"статика"| S["frontend/dist"]
    P --> D[("SQLite<br/>+ uploads")]
```

- **Frontend** — SPA на React 19, собирается Vite 6 в статику.
- **Backend** — Python 3.8+ на стандартной библиотеке, без внешних зависимостей.
- **Хранение** — SQLite и файлы фото; никаких внешних БД и очередей.
- **Деплой** — systemd + Caddy: edge терминирует TLS, app отдаёт статику и проксирует API.

Подробнее: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · API: [docs/API.md](docs/API.md) · деплой: [docs/DEPLOY.md](docs/DEPLOY.md).

## Стек

| Слой | Технологии |
| :--- | :--- |
| Frontend | React 19, Vite 6, Tailwind CSS 4, React Router 7, Lucide |
| Backend | Python 3.8+, `http.server`, SQLite, стандартная библиотека |
| Инфраструктура | Caddy, systemd, Let's Encrypt, Linux |
| Хранение | SQLite + файлы в `uploads/` |

## Структура

```text
backend/server.py     REST API, SQLite, загрузка фото, мок-AI
frontend/src/         SPA: страницы, компоненты, API-клиент
frontend/dist/        собранная статика (в git не коммитится)
deploy/               systemd-юнит, блоки Caddy, скрипт и таймер бэкапа
docs/                 архитектура, API, деплой
tests/e2e.py          e2e-тест API (проверяет ключевые сценарии на живом бэкенде)
assets/               баннеры для README
```

## Проверка

```bash
# e2e-тест против запущенного бэкенда (создаёт и удаляет свои записи)
LF_BASE=http://127.0.0.1:8100 python3 tests/e2e.py
# с проверкой сирот в uploads:
LF_BASE=... LF_UPLOADS=/srv/lostfound/uploads python3 tests/e2e.py
```

Бэкапы: `lostfound-backup.timer` (ежедневно 04:15) — копия БД и фото в
`/srv/backup/lostfound/` (14 копий) и на Google Drive (gcrypt, 30 дней).

## Подготовка тестовых данных

Отдельная наливка данных не требуется: пустая БД и каталог `uploads/` создаются автоматически при первом запуске backend. `tests/e2e.py` создаёт и удаляет собственные записи, поэтому на проде тестовые данные не остаются. Для ручной проверки опубликуйте карточку через мастер «Я нашёл / Я потерял» или запросами из [docs/API.md](docs/API.md).

## Быстрый старт

Нужны Python 3.8+ и Node.js 20+.

```bash
# 1. backend: слушает 127.0.0.1:8100, данные — в ./data
LF_DATA=./data LF_PORT=8100 python3 backend/server.py

# 2. frontend: dev-сервер на http://localhost:5173
cd frontend
npm install
npm run dev
```

Vite проксирует `/api` и `/uploads` на `127.0.0.1:8100` — backend и фронт можно запускать отдельно.

Сборка для продакшена:

```bash
cd frontend
npm run build   # результат в frontend/dist
```

## Настройки

Переменные окружения без паролей, ключей и токенов:

| Переменная | По умолчанию | Назначение |
| :--- | :--- | :--- |
| `LF_DATA` | `/srv/lostfound` | каталог данных: БД `lostfound.db` и фото в `uploads/` |
| `LF_PORT` | `8100` | порт backend (слушает `127.0.0.1`) |
| `LF_BASE` | `http://127.0.0.1:8100` | адрес backend для `tests/e2e.py` |
| `LF_UPLOADS` | — | путь к `uploads/` для проверки сирот в `tests/e2e.py` |

Секреты в репозитории не хранятся; доступ к внешним сервисам настраивается только на хосте деплоя.

## Внешние сервисы и условия доступа

| Сервис | Назначение | Условия доступа |
| :--- | :--- | :--- |
| Let's Encrypt | TLS-сертификаты для `poterya.robius.ru` | публичный DNS домена и открытые порты 80/443 на edge-хосте |
| Google Drive (rclone + gcrypt) | offsite-бэкапы БД и фото, хранение 30 дней | настроенный `gcrypt`-remote в rclone на хосте деплоя (`/etc/rclone/rclone.conf`); без него остаются только локальные копии в `/srv/backup/lostfound/` |
| GitHub | исходный код и Issues | публичный репозиторий, доступ по HTTPS |

Внешние БД, очереди и Vision API не используются: backend работает на стандартной библиотеке Python и SQLite, AI-анализ — локальный мок.

## API

| Метод | Путь | Назначение |
| :--- | :--- | :--- |
| `GET` | `/api/meta` | Справочники: категории, цвета, корпуса, типы хранения |
| `POST` | `/api/upload` | Загрузка фото (сырое тело, `image/jpeg`, `image/png`, `image/webp`, до 20 МБ) |
| `POST` | `/api/ai/analyze` | Локальный мок-анализ фото |
| `GET` | `/api/items` | Лента с фильтрами и пагинацией |
| `POST` | `/api/items` | Создать находку или потерю |
| `GET` | `/api/items/:id` | Карточка; со скрытой приметой — по токену автора |
| `POST` | `/api/items/:id/claim` | «Это моё!» → анонимный чат |
| `GET/POST` | `/api/threads/:id/messages` | Сообщения чата |
| `POST` | `/api/subscriptions` | Подписка на новые находки |

Полный справочник с заголовками и примерами — [docs/API.md](docs/API.md).

## Безопасность и приватность

- **Нет аккаунтов.** Пользователь не сдаёт телефон, email или соцсети.
- **Токены вместо паролей.** Сервер хранит только SHA-256 от токенов; сами токены остаются в `localStorage` браузера.
- **Фото не уходят в облака.** Мок-AI работает локально; реальные Vision API не подключены.
- **Ограничения загрузки.** Только JPEG/PNG/WebP, до 20 МБ; файлы отдаются с безопасным именем.
- **Backend не смотрит в интернет.** Слушает loopback, наружу выставлен только reverse proxy с TLS.

## Деплой

Коротко: systemd-юнит для backend, Caddy — статика SPA и reverse proxy на `/api` и `/uploads`, TLS на edge.

Полная инструкция с командами и плейсхолдерами — [docs/DEPLOY.md](docs/DEPLOY.md). Внутренние адреса в документации заменены на `<domain>`, `<edge-host>`, `<app-host>` и `<build-host>`.

## Статус

- ✅ Живой сервис: [poterya.robius.ru](https://poterya.robius.ru)
- ✅ Публикация, поиск, чат, возврат и подписки
- 🧪 AI-анализ фото — детерминированный мок (Vision API недоступны в сети)
- 🗄️ Хранение — SQLite + файлы; горизонтального масштабирования пока нет

## Контакты

- 🌐 Демо: [poterya.robius.ru](https://poterya.robius.ru)
- 🐙 Issues: [github.com/ROBIUS-RU/lostfound/issues](https://github.com/ROBIUS-RU/lostfound/issues)

<div align="center"><sub>Команда stpdpnks · 2026</sub></div>
