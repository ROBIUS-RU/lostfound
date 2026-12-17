# Architecture

"Campus Lost & Found" is a small self-hosted application: a React SPA and a backend on the Python standard library. No external DBs, queues, or cloud services.

## Components

| Component | Role | Location |
| :--- | :--- | :--- |
| `frontend/` | SPA: feed, search, publishing wizard, card, chat, "Mine" | built into `frontend/dist` |
| `backend/server.py` | REST API, SQLite, photo uploads, mock AI | `/srv/lostfound/server.py` |
| `lostfound.db` | tables `items`, `threads`, `messages`, `subs` | `/srv/lostfound/data/` |
| `uploads/` | photos, served via `/uploads/:file` | `/srv/lostfound/uploads/` |
| `deploy/lostfound.service` | backend systemd unit | `/etc/systemd/system/` |
| `deploy/caddy-*.txt` | Caddy blocks for the edge and app host | `/etc/caddy/Caddyfile` |

## Request flow

```mermaid
sequenceDiagram
    participant B as Browser
    participant C as Caddy
    participant A as Backend
    participant DB as SQLite

    B->>C: GET /
    C-->>B: index.html + assets
    B->>C: GET /api/items?type=found
    C->>A: reverse_proxy 127.0.0.1:8100
    A->>DB: SELECT ... WHERE status='active'
    DB-->>A: rows
    A-->>C: JSON
    C-->>B: JSON
```

The edge node terminates TLS and proxies the request to the app host. The app host serves the SPA static files and proxies `/api/*` and `/uploads/*` to the backend, which listens only on loopback.

## Anonymous model

There are no accounts. Instead there are three kinds of tokens:

| Token | Issued to | When | Where stored |
| :--- | :--- | :--- | :--- |
| `finder_token` | card author | `POST /api/items` | browser `localStorage` |
| `thread_token` | "This is mine!" claimant | `POST /api/items/:id/claim` | browser `localStorage` |
| `sub_token` | subscriber | `POST /api/subscriptions` | browser `localStorage` |

The server stores only the `SHA-256` of the token. The token itself is returned once — in the creation response. Losing the token means losing access to the card or chat; there is no recovery.

Headers:

- `X-Finder-Token` — card author: editing, deletion, return, viewing the hidden identifying mark.
- `X-Thread-Token` or `?t=` — chat participant.
- `X-Finder-Token` also works for the chat on the author's side.

## Data model

### `items`

| Field | What it stores |
| :--- | :--- |
| `id` | autoincrement |
| `type` | `found` (found item) or `lost` (lost item) |
| `category`, `color`, `brand`, `name` | category, color (comma-separated), brand, name |
| `notes_public`, `notes_hidden` | public description and hidden identifying mark |
| `location`, `room` | building and room |
| `storage_type`, `storage_place` | where the item physically is |
| `photo` | file name in `uploads/` |
| `status` | `active` or `returned` |
| `finder_hash`, `finder_nick` | author's token hash and their nickname |
| `created_at` | creation time, ms |

### `threads`

| Field | What it stores |
| :--- | :--- |
| `item_id` | card the chat is opened for (unique) |
| `claimant_nick`, `claimant_hash` | claimant's nickname and token hash |
| `status` | `open` or `returned` |
| `created_at` | opening time, ms |

### `messages`

| Field | What it stores |
| :--- | :--- |
| `thread_id` | chat |
| `sender` | `finder` or `claimant` |
| `body` | message text |
| `created_at` | time, ms |

### `subs`

| Field | What it stores |
| :--- | :--- |
| `token_hash` | subscription token hash |
| `filters` | JSON: category, color, building, text |
| `last_seen` | time of the last match delivery |

## Scenarios

### Found item

1. The finder uploads a photo (`POST /api/upload`) and gets the file name.
2. Publishes the card (`POST /api/items`, `type=found`) and gets a `finder_token`.
3. The loser sees the card in the feed and taps "This is mine!" (`POST /api/items/:id/claim`).
4. A `thread` is created, and the claimant gets a `thread_token`.
5. The parties exchange messages. The finder verifies the owner by the hidden identifying mark.
6. The finder marks the return (`POST /api/items/:id/return` or `POST /api/threads/:id/return`).

### Lost item

1. The loser publishes the card (`POST /api/items`, `type=lost`) — the photo is optional.
2. The finder sees it in the "Lost" tab and taps "I found this!".
3. Then it is the same chat, but the roles and hints change: the loser asks for a description of the item, the finder confirms the details.
4. The card author marks the return.

### Return

A return is a status, not a deletion. The card stays in the DB with `status=returned` and disappears from the active feed. The chat is closed.

## Photos

- The frontend compresses the image via `canvas` into JPEG before uploading — this handles HEIC from iPhone and reduces traffic.
- The backend accepts the **raw request body**, without `multipart/form-data`.
- The limit is 20 MB; `image/jpeg`, `image/png`, `image/webp` are allowed.
- The file name is generated randomly (`secrets.token_hex(16)`), the extension follows the MIME.
- Serving — `/uploads/:file` with `Cache-Control: public, max-age=604800`; the name is validated with a regex to prevent path traversal.
- Photos are not sent to external Vision APIs.

## Mock AI

Real Vision APIs are unavailable on the network, so `analyze_photo()` deterministically derives suggestions from the SHA-256 of the file name:

- the same photo always yields the same category, color, brand, and identifying mark;
- different photos yield different suggestions;
- `confidence` is a pseudo-random number 0.55–0.95.

To connect real AI, replace `analyze_photo()` in `backend/server.py`; the response contract stays the same.

## Filters

- Color is stored as a comma-separated string: `black,white`.
- The filter accepts several colors and uses **OR** logic: a card matches if its colors intersect with the selected ones.
- Comparison is by whole tokens, without false substrings.
- Pagination: `page` from 1, `page_size` from 1 to 50 (default 20).
- `period`: `today`, `3d`, `week`, `month`.
- `include_returned=1` also shows returned items.

## Role hints

`GET /api/threads/:id/messages` returns a `hint` field that differs for the two parties:

- for a found item, the finder verifies the claimant by the hidden identifying mark;
- for a lost item, the loser asks the finder to describe the item;
- the claimant sees a hint that they will be verified.

The texts live in `THREAD_HINT_*` in `backend/server.py`.

## Limitations

- SQLite and local files — one app host; no horizontal scaling.
- Subscriptions are a pull model: the client requests matches, there are no push notifications.
- The mock AI does not recognize real objects.
- Losing a token = losing access; there is no account recovery by design.
- CORS is open (`*`) because the API is public; restrict it by domain if needed.
