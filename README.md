<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/banner-dark-v2.svg">
    <img src="assets/banner-light-v2.svg" alt="Campus Lost &amp; Found — campus lost property service" width="100%">
  </picture>
</div>

<div align="center">

[![Demo](https://img.shields.io/badge/demo-live-059669?style=flat-square&logo=googlechrome&logoColor=white)](https://poterya.robius.ru)
[![React 19](https://img.shields.io/badge/React-19-0f172a?style=flat-square&logo=react&logoColor=white)](https://react.dev)
[![Vite 6](https://img.shields.io/badge/Vite-6-0f172a?style=flat-square&logo=vite&logoColor=white)](https://vite.dev)
[![Tailwind 4](https://img.shields.io/badge/Tailwind-4-0f172a?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Python 3.8+](https://img.shields.io/badge/Python-3.8%2B-0f172a?style=flat-square&logo=python&logoColor=white)](https://www.python.org)
[![SQLite](https://img.shields.io/badge/SQLite-0f172a?style=flat-square&logo=sqlite&logoColor=white)](https://sqlite.org)

</div>

**Campus Lost & Found** — a campus lost property service with no accounts, passwords, or sign-ups.
Found an item → took a photo → the owner saw it in the feed and started an anonymous chat.

> **Live service:** [poterya.robius.ru](https://poterya.robius.ru)

## Team Captain's Confirmation

I, Miftakhov Maxim Renatovich, captain of team stpdpnks, confirm that the project prototype "Campus Lost & Found (LostFound)", available at https://poterya.robius.ru, matches the source code recorded in commit 5929ff8d6f8c63981c71fb5ba7100ac8dfbe1249 and the submitted project materials.

## Why no accounts

| Principle | What it gives |
| :--- | :--- |
| **🔒 Anonymous** | No profiles, phone numbers, or emails. The finder gets an item token, the loser gets a chat token; both live only in the browser. |
| **⚡ Fast** | The photo is compressed on the client, autofill suggests the category and color, and publishing takes three steps. |
| **🎯 Precise** | Filters by building, category, color, and date. Hidden identifying marks are visible only to the item's author. |
| **📱 Mobile-first** | Camera and gallery, bottom navigation, safe-area insets, large buttons. |

## How it works

1. **Found an item.** Took a photo, added category, color, and location — published the card in a couple of minutes.
2. **Lost an item.** Opened the feed or search, picked filters, and tapped "This is mine!" — an anonymous chat with the finder opened.
3. **Returned.** Got in touch in the chat, verified the item by its identifying mark, and marked the return. The card leaves the active feed.

> **Verification by identifying mark.** Each card has a public description and a hidden identifying mark. Only the author sees the hidden part — they use it to make sure the item goes to the real owner.

## Features

| Section | What it does |
| :--- | :--- |
| **Feed** | "All / Found / Lost" tabs, filters by category, color, building, and period, page loading. |
| **Search** | Text search over name and description plus the same filters as the feed. |
| **Wizard** | "I found / I lost": photo, autofill, location, storage type. For lost items — no extra fields. |
| **Card** | Photo, public identifying marks, hidden mark for the author, location and storage method, "This is mine!" button. |
| **Chat** | Anonymous dialogue without registration; role-based hints for the finder and the loser. |
| **Subscriptions** | New found items by selected filters; the subscription token is stored in the browser. |
| **Mine** | Your found and lost items, claims, and card management. |

## Architecture

```mermaid
flowchart LR
    U["Browser<br/>React SPA"] -->|HTTPS| E["Edge<br/>TLS · reverse proxy"]
    E --> A["App host<br/>Caddy"]
    A -->|"/api, /uploads"| P["Python backend<br/>stdlib · SQLite"]
    A -->|"static"| S["frontend/dist"]
    P --> D[("SQLite<br/>+ uploads")]
```

- **Frontend** — a React 19 SPA, built by Vite 6 into static files.
- **Backend** — Python 3.8+ on the standard library, no external dependencies.
- **Storage** — SQLite and photo files; no external DBs or queues.
- **Deployment** — systemd + Caddy: the edge terminates TLS, the app serves static files and proxies the API.

More: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · API: [docs/API.md](docs/API.md) · deployment: [docs/DEPLOY.md](docs/DEPLOY.md).

## Stack

| Layer | Technologies |
| :--- | :--- |
| Frontend | React 19, Vite 6, Tailwind CSS 4, React Router 7, Lucide |
| Backend | Python 3.8+, `http.server`, SQLite, standard library |
| Infrastructure | Caddy, systemd, Let's Encrypt, Linux |
| Storage | SQLite + files in `uploads/` |

## Structure

```text
backend/server.py     REST API, SQLite, photo uploads, mock AI
frontend/src/         SPA: pages, components, API client
frontend/dist/        built static files (not committed to git)
deploy/               systemd unit, Caddy blocks, backup script and timer
docs/                 architecture, API, deployment
tests/e2e.py          API e2e test (checks key scenarios against a live backend)
assets/               README banners
```

## Verification

```bash
# e2e test against a running backend (creates and deletes its own records)
LF_BASE=http://127.0.0.1:8100 python3 tests/e2e.py
# with orphan checks in uploads:
LF_BASE=... LF_UPLOADS=/srv/lostfound/uploads python3 tests/e2e.py
```

Backups: `lostfound-backup.timer` (daily at 04:15) — a copy of the DB and photos to
`/srv/backup/lostfound/` (14 copies) and to Google Drive (gcrypt, 30 days).

## Preparing test data

No separate data seeding is needed: an empty DB and the `uploads/` directory are created automatically on the first backend start. `tests/e2e.py` creates and deletes its own records, so no test data is left in production. For manual checks, publish a card through the "I found / I lost" wizard or with requests from [docs/API.md](docs/API.md).

## Quick start

You need Python 3.8+ and Node.js 20+.

```bash
# 1. backend: listens on 127.0.0.1:8100, data in ./data
LF_DATA=./data LF_PORT=8100 python3 backend/server.py

# 2. frontend: dev server at http://localhost:5173
cd frontend
npm install
npm run dev
```

Vite proxies `/api` and `/uploads` to `127.0.0.1:8100`, so the backend and frontend can be run separately.

Production build:

```bash
cd frontend
npm run build   # output in frontend/dist
```

## Settings

Environment variables without passwords, keys, or tokens:

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `LF_DATA` | `/srv/lostfound` | data directory: `lostfound.db` DB and photos in `uploads/` |
| `LF_PORT` | `8100` | backend port (listens on `127.0.0.1`) |
| `LF_BASE` | `http://127.0.0.1:8100` | backend address for `tests/e2e.py` |
| `LF_UPLOADS` | — | path to `uploads/` for orphan checks in `tests/e2e.py` |

Secrets are not stored in the repository; access to external services is configured only on the deployment host.

## External services and access requirements

| Service | Purpose | Access requirements |
| :--- | :--- | :--- |
| Let's Encrypt | TLS certificates for `poterya.robius.ru` | public DNS for the domain and ports 80/443 open on the edge host |
| Google Drive (rclone + gcrypt) | offsite backups of the DB and photos, 30-day retention | a configured `gcrypt` remote in rclone on the deployment host (`/etc/rclone/rclone.conf`); without it only local copies in `/srv/backup/lostfound/` remain |
| GitHub | source code and Issues | public repository, HTTPS access |

No external DBs, queues, or Vision APIs are used: the backend runs on the Python standard library and SQLite, and AI analysis is a local mock.

## API

| Method | Path | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/meta` | Reference data: categories, colors, buildings, storage types |
| `POST` | `/api/upload` | Photo upload (raw body, `image/jpeg`, `image/png`, `image/webp`, up to 20 MB) |
| `POST` | `/api/ai/analyze` | Local mock photo analysis |
| `GET` | `/api/items` | Feed with filters and pagination |
| `POST` | `/api/items` | Create a found or lost item |
| `GET` | `/api/items/:id` | Card; with the hidden identifying mark when the author's token is supplied |
| `POST` | `/api/items/:id/claim` | "This is mine!" → anonymous chat |
| `GET/POST` | `/api/threads/:id/messages` | Chat messages |
| `POST` | `/api/subscriptions` | Subscribe to new found items |

Full reference with headers and examples — [docs/API.md](docs/API.md).

## Security and privacy

- **No accounts.** Users don't hand over a phone number, email, or social media.
- **Tokens instead of passwords.** The server stores only SHA-256 hashes of tokens; the tokens themselves stay in the browser's `localStorage`.
- **Photos don't go to the cloud.** The mock AI runs locally; no real Vision APIs are connected.
- **Upload limits.** JPEG/PNG/WebP only, up to 20 MB; files are served under a safe name.
- **The backend doesn't face the internet.** It listens on loopback; only the reverse proxy with TLS is exposed.

## Deployment

In short: a systemd unit for the backend, Caddy for SPA static files and reverse proxy to `/api` and `/uploads`, TLS on the edge.

Full instructions with commands and placeholders — [docs/DEPLOY.md](docs/DEPLOY.md). Internal addresses in the documentation are replaced with `<domain>`, `<edge-host>`, `<app-host>`, and `<build-host>`.

## Status

- ✅ Live service: [poterya.robius.ru](https://poterya.robius.ru)
- ✅ Publishing, search, chat, returns, and subscriptions
- 🧪 AI photo analysis — a deterministic mock (Vision APIs are unavailable on the network)
- 🗄️ Storage — SQLite + files; no horizontal scaling yet

## Contacts

- 🌐 Demo: [poterya.robius.ru](https://poterya.robius.ru)
- 🐙 Issues: [github.com/ROBIUS-RU/lostfound/issues](https://github.com/ROBIUS-RU/lostfound/issues)

<div align="center"><sub>Team stpdpnks · 2026</sub></div>
