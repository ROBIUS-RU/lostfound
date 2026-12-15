#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Бюро находок вуза — backend.

Чистый стандартный Python (без внешних зависимостей): работает на Python 3.8+.
SQLite-хранилище, REST API, загрузка фото, мок-AI автозаполнения.

Запуск:  python3 server.py
Переменные окружения:
  LF_DATA   — каталог данных (БД + загрузки), по умолчанию /srv/lostfound
  LF_PORT   — порт (по умолчанию 8100), слушает только 127.0.0.1
"""

import hashlib
import json
import os
import re
import secrets
import sqlite3
import threading
import time
import urllib.parse

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

# ---------------------------------------------------------------- конфигурация

DATA_DIR = os.environ.get("LF_DATA", "/srv/lostfound")
UPLOAD_DIR = os.path.join(DATA_DIR, "uploads")
DB_PATH = os.path.join(DATA_DIR, "lostfound.db")
PORT = int(os.environ.get("LF_PORT", "8100"))

MAX_UPLOAD_BYTES = 20 * 1024 * 1024          # 20 МБ на фото
ALLOWED_EXT = (".jpg", ".jpeg", ".png", ".webp")
ALLOWED_MIME = ("image/jpeg", "image/png", "image/webp")

# Rate limiting записывающих эндпоинтов: скользящее окно в час по IP.
# Лимиты щедрые — сайт используется всем вузом, включая общий NAT.
RATE_LIMITS = {
    "items_create": (60, 3600),
    "claim":        (60, 3600),
    "upload":       (120, 3600),
    "thread_send":  (300, 3600),
    "sub_create":   (30, 3600),
}
_rate_lock = threading.Lock()
_rate_hits = {}

# Справочники (фронт их получает через /api/meta и использует для подсказок)
CATEGORIES = [
    "Электроника",
    "Одежда",
    "Обувь",
    "Документы / пропуска",
    "Ключи",
    "Аксессуары",
    "Учебные принадлежности",
    "Другое",
]
COLORS = [
    "чёрный", "белый", "серый", "красный", "оранжевый", "жёлтый",
    "зелёный", "бирюзовый", "голубой", "синий", "фиолетовый", "розовый",
    "коричневый", "бежевый",
]
BUILDINGS = [
    "Главный корпус",
    "Корпус А",
    "Корпус Б",
    "Корпус В",
    "Корпус Г",
    "Корпус Д",
    "Библиотека",
    "Столовая",
    "Общежитие №1",
    "Общежитие №2",
    "Спортзал",
    "Аудитория",
    "Другое",
]
# Типы хранения: где физически находится вещь
STORAGE_TYPES = {
    "holder": "У меня на руках",
    "reception": "Сдал(а) на вахту / охрану",
    "department": "Оставил(а) на кафедре / в деканате",
}
# Бренды для автодополнения мок-AI (моки подменяют Vision API)
_BRANDS = [
    "Apple", "Samsung", "Xiaomi", "Honor", "Huawei", "Lenovo", "Asus",
    "Acer", "Dell", "HP", "Sony", "JBL", "Beats", "Logitech", "Razer",
    "Nike", "Adidas", "Puma", "New Balance", "Converse", "Vans",
    "Casio", "Timex", "Kiehl's", "Uniqlo", "Zara", "Levi's",
]
# Ключевые слова для мок-подсказок примет
_HINT_WORDS = {
    "Электроника": ["трещина на экране", "царапина на корпусе", "наклейка", "чехол", "потёртый логотип"],
    "Одежда": ["пятно", "дырка", "заплата", "вышитый логотип", "потёртая манжета"],
    "Обувь": ["стёртая подошва", "потёртый носок", "надпись на подошве", "заляпанная шнуровка"],
    "Документы / пропуска": ["фото на пропуске", "потёртая рамка", "скотч по углу", "имя на обороте"],
    "Ключи": ["брелок", "метка на кольце", "подойдёт к двери №", "загнутый зуб"],
    "Аксессуары": ["царапина на замке", "ремешок", "вставка", "потёртая фурнитура"],
    "Учебные принадлежности": ["имя внутри", "закладка", "надпись ручкой", "потёртая обложка"],
    "Другое": ["особая метка", "цветная лента", "записка внутри"],
}


# ---------------------------------------------------------------- утилиты

def now_ms():
    return int(time.time() * 1000)


def sha256_hex(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def new_token(nbytes=32):
    return secrets.token_urlsafe(nbytes)


class HttpError(Exception):
    def __init__(self, status, message, code=None):
        self.status = status
        self.message = message
        self.code = code


def parse_json(raw):
    if not raw:
        return {}
    try:
        data = json.loads(raw.decode("utf-8"))
    except Exception:
        raise HttpError(400, "Некорректный JSON")
    if not isinstance(data, dict):
        raise HttpError(400, "JSON должен быть объектом")
    return data


def s(value, maxlen=2000):
    """Нормализация строкового поля: trim + ограничение длины.
    Не-строки сериализуем детерминированно (list/dict -> JSON, а не
    Python-repr), чтобы в БД не попадало вида "{'a': 1}"."""
    if value is None:
        return ""
    if not isinstance(value, str):
        if isinstance(value, (list, dict)):
            value = json.dumps(value, ensure_ascii=False)
        else:
            value = str(value)
    value = value.strip()
    return value[:maxlen]


def _qint(query, key, default, lo=1, hi=10 ** 9):
    """Целый query-параметр с проверкой: не-число -> 400 (а не 500)."""
    try:
        v = int(_qstr(query, key) or default)
    except ValueError:
        raise HttpError(400, "Параметр '%s' должен быть числом" % key)
    return max(lo, min(hi, v))


def _qstr(query, key, default=""):
    """Достаёт строку из query: значения могут быть и строкой (regex-группы),
    и списком (parse_qsl)."""
    v = query.get(key, default)
    if isinstance(v, list):
        v = v[0] if v else default
    return v if v is not None else default


# ---------------------------------------------------------------- хранилище

_local = threading.local()


def db_conn():
    """На одно соединение на поток (безопасно для ThreadingHTTPServer)."""
    conn = getattr(_local, "conn", None)
    if conn is None:
        conn = sqlite3.connect(DB_PATH, timeout=10)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys=ON")
        conn.execute("PRAGMA busy_timeout=5000")
        _local.conn = conn
    return conn


def init_db():
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    os.makedirs(DATA_DIR, exist_ok=True)
    c = db_conn()
    c.executescript(
        """
        CREATE TABLE IF NOT EXISTS items (
            id            INTEGER PRIMARY KEY AUTOINCREMENT,
            type          TEXT NOT NULL DEFAULT 'found',
            category      TEXT NOT NULL,
            color         TEXT DEFAULT '',
            brand         TEXT DEFAULT '',
            name          TEXT DEFAULT '',
            notes_public  TEXT DEFAULT '',
            notes_hidden  TEXT DEFAULT '',
            location      TEXT DEFAULT '',
            room          TEXT DEFAULT '',
            storage_type  TEXT NOT NULL DEFAULT 'holder',
            storage_place TEXT DEFAULT '',
            photo         TEXT DEFAULT '',
            status        TEXT NOT NULL DEFAULT 'active',
            finder_hash   TEXT NOT NULL,
            finder_nick   TEXT DEFAULT '',
            created_at    INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS threads (
            id             INTEGER PRIMARY KEY AUTOINCREMENT,
            item_id        INTEGER NOT NULL UNIQUE
                           REFERENCES items(id) ON DELETE CASCADE,
            claimant_nick  TEXT NOT NULL DEFAULT '',
            claimant_hash  TEXT NOT NULL,
            status         TEXT NOT NULL DEFAULT 'open',
            created_at     INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS messages (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            thread_id  INTEGER NOT NULL
                       REFERENCES threads(id) ON DELETE CASCADE,
            sender     TEXT NOT NULL,
            body       TEXT NOT NULL,
            created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS subs (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            token_hash TEXT NOT NULL,
            filters    TEXT NOT NULL DEFAULT '{}',
            created_at INTEGER NOT NULL,
            last_seen  INTEGER NOT NULL DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS idx_items_status ON items(status);
        CREATE INDEX IF NOT EXISTS idx_items_cat ON items(category);
        CREATE INDEX IF NOT EXISTS idx_messages_thread ON messages(thread_id);
        """
    )
    # Миграция: колонка type («находка»/«потеря») для уже созданных БД
    cols = [r["name"] for r in c.execute("PRAGMA table_info(items)")]
    if "type" not in cols:
        c.execute("ALTER TABLE items ADD COLUMN type TEXT NOT NULL DEFAULT 'found'")
    c.execute("CREATE INDEX IF NOT EXISTS idx_items_type ON items(type)")
    c.commit()
    # БД содержит скрытые приметы и хэши токенов — не должна быть
    # читаемой остальными пользователями системы.
    try:
        os.chmod(DB_PATH, 0o600)
    except OSError:
        pass


def row_to_dict(row, hidden_keys=()):
    d = {k: row[k] for k in row.keys()}
    for k in hidden_keys:
        d.pop(k, None)
    return d


# ---------------------------------------------------------------- мок-AI

def analyze_photo(photo_relpath):
    """
    Мок Vision API. Реальные Vision-сервисы в сети недоступны, поэтому
    детерминированно выводим теги из хеша загруженного фото: одно и то же
    фото всегда даёт одинаковые подсказки, разным фото — разным.
    """
    path = os.path.join(UPLOAD_DIR, os.path.basename(photo_relpath))
    seed = b""
    try:
        with open(path, "rb") as f:
            seed = f.read(65536)
    except OSError:
        seed = os.urandom(64)
    h = int(hashlib.sha256(seed).hexdigest(), 16)

    category = CATEGORIES[h % len(CATEGORIES)]
    color = COLORS[(h >> 4) % len(COLORS)]
    # 30% фото — «без бренда»
    brand = "" if (h >> 8) % 10 < 3 else _BRANDS[(h >> 12) % len(_BRANDS)]

    hints = _HINT_WORDS.get(category, ["особая примета"])
    hint = hints[(h >> 16) % len(hints)]
    notes = "Возможная примета: %s" % hint

    return {
        "category": category,
        "color": color,
        "brand": brand,
        "notes_suggestion": notes,
        "confidence": 0.55 + ((h >> 20) % 40) / 100.0,
    }


# ---------------------------------------------------------------- обработчики API

def _magic_ok(data, content_type):
    """Проверка сигнатур: содержимое файла должно соответствовать MIME."""
    if content_type == "image/jpeg":
        return data[:3] == b"\xff\xd8\xff"
    if content_type == "image/png":
        return data[:8] == b"\x89PNG\r\n\x1a\n"
    if content_type == "image/webp":
        return len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    return False


def _rate_limit(headers, bucket):
    """Простой rate limit по IP (X-Forwarded-For от прокси, иначе peer).
    При превышении — 429."""
    limit, window = RATE_LIMITS[bucket]
    xff = headers.get("x-forwarded-for", "")
    ip = (xff.split(",")[-1].strip() if xff else "") or headers.get("client-ip", "?")
    now = time.time()
    with _rate_lock:
        hits = _rate_hits.setdefault((ip, bucket), [])
        while hits and now - hits[0] > window:
            hits.pop(0)
        if len(hits) >= limit:
            raise HttpError(429, "Слишком много запросов, попробуйте позже")
        hits.append(now)


def h_meta(query, body, headers):
    return {
        "categories": CATEGORIES,
        "colors": COLORS,
        "buildings": BUILDINGS,
        "storage_types": STORAGE_TYPES,
    }


def h_upload(query, body, headers):
    """Фото приходит «сырым» телом (фронт сжимает его через canvas до JPEG)."""
    content_type = headers.get("content-type", "").split(";")[0].strip()
    length = headers.get("content-length", "0")
    try:
        length = int(length)
    except ValueError:
        raise HttpError(400, "Некорректный Content-Length")
    if length <= 0:
        raise HttpError(400, "Пустое фото")
    if length > MAX_UPLOAD_BYTES:
        raise HttpError(413, "Файл слишком большой (максимум 20 МБ)")
    if content_type and content_type not in ALLOWED_MIME:
        raise HttpError(415, "Поддерживаются только JPEG/PNG/WebP")

    data = body
    if not _magic_ok(data, content_type):
        raise HttpError(415, "Содержимое файла не соответствует заявленному типу")

    _rate_limit(headers, "upload")
    ext = ".jpg" if content_type == "image/jpeg" else (
        ".png" if content_type == "image/png" else ".webp")
    name = secrets.token_hex(16) + ext
    path = os.path.join(UPLOAD_DIR, name)
    tmp = path + ".part"
    with open(tmp, "wb") as f:
        f.write(data)
    os.replace(tmp, path)
    return {"file": name, "url": "/uploads/" + name, "size": len(data)}


def h_ai_analyze(query, body, headers):
    data = parse_json(body)
    photo = s(data.get("photo"), 200)
    if not photo or not re.fullmatch(r"[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)", photo):
        raise HttpError(400, "Некорректное имя фото")
    full = os.path.join(UPLOAD_DIR, photo)
    if not os.path.exists(full):
        raise HttpError(404, "Фото не найдено")
    return analyze_photo(photo)


def _get_item(c, item_id):
    row = c.execute("SELECT * FROM items WHERE id=?", (item_id,)).fetchone()
    if row is None:
        raise HttpError(404, "Находка не найдена")
    return row


def h_items_create(query, body, headers):
    _rate_limit(headers, "items_create")
    data = parse_json(body)
    # Тип поста: «находка» (по умолчанию) или «потеря» («Я потерял X»).
    item_type = s(data.get("type"), 10) or "found"
    if item_type not in ("found", "lost"):
        raise HttpError(400, "Некорректный тип поста")
    category = s(data.get("category"), 100)
    if not category:
        raise HttpError(400, "Укажите категорию")
    # Произвольные категории допускаются (справочник подсказывает фронту)
    # Для «потерь» место хранения не имеет смысла — поля не обязательны
    storage_type = s(data.get("storage_type"), 30)
    if item_type == "lost":
        storage_type = ""
    else:
        storage_type = storage_type or "holder"
        if storage_type not in STORAGE_TYPES:
            raise HttpError(400, "Некорректный тип хранения")

    photo = s(data.get("photo"), 200)
    if photo and not re.fullmatch(r"[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)", photo):
        raise HttpError(400, "Некорректное имя фото")
    if photo and not os.path.exists(os.path.join(UPLOAD_DIR, photo)):
        raise HttpError(400, "Фото не загружено")

    # цвет может прийти массивом (фронт) или строкой — нормализуем в
    # строку через запятую, например "чёрный,белый"
    color_raw = data.get("color", "")
    if isinstance(color_raw, list):
        color = ",".join(s(c, 30) for c in color_raw if s(c, 30))[:60]
    else:
        color = s(color_raw, 60)

    finder_token = new_token(32)
    finder_hash = sha256_hex(finder_token)

    c = db_conn()
    cur = c.execute(
        """INSERT INTO items
           (type, category, color, brand, name, notes_public, notes_hidden,
            location, room, storage_type, storage_place, photo,
            status, finder_hash, finder_nick, created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?, 'active', ?, ?, ?)""",
        (
            item_type,
            category,
            color,
            s(data.get("brand"), 100),
            s(data.get("name"), 200),
            s(data.get("notes_public"), 2000),
            s(data.get("notes_hidden"), 2000),
            s(data.get("location"), 120),
            s(data.get("room"), 60),
            storage_type,
            s(data.get("storage_place"), 120),
            photo,
            finder_hash,
            s(data.get("finder_nick"), 80),
            now_ms(),
        ),
    )
    item_id = cur.lastrowid
    c.commit()
    return {
        "id": item_id,
        # Токен автора поста (для «находки» — нашедшего, для «потери» — потерявшего).
        # Отдаём один раз, клиент сохраняет.
        "finder_token": finder_token,
        "item": _public_item(_get_item(c, item_id)),
    }


def _public_item(row, with_hidden=False, finder=False):
    d = {
        "id": row["id"],
        "type": row["type"] if "type" in row.keys() else "found",
        "category": row["category"],
        "color": row["color"],
        "brand": row["brand"],
        "name": row["name"],
        "notes_public": row["notes_public"],
        "location": row["location"],
        "room": row["room"],
        "storage_type": row["storage_type"],
        "storage_type_label": STORAGE_TYPES.get(row["storage_type"], row["storage_type"]),
        "storage_place": row["storage_place"],
        "photo": row["photo"],
        "photo_url": ("/uploads/" + row["photo"]) if row["photo"] else "",
        "status": row["status"],
        "created_at": row["created_at"],
    }
    if with_hidden:
        d["notes_hidden"] = row["notes_hidden"]
        # ник автора виден только ему самому (для предзаполнения формы правки)
        d["finder_nick"] = row["finder_nick"]
    return d


_PERIOD_MS = {
    "today": 24 * 3600 * 1000,
    "3d": 3 * 24 * 3600 * 1000,
    "week": 7 * 24 * 3600 * 1000,
    "month": 30 * 24 * 3600 * 1000,
}


def _color_filter_sql(color_param, column="color"):
    """Фильтр по нескольким цветам.

    Цвета вещи хранятся через запятую (например "чёрный,белый"). Параметр
    фильтра тоже может быть списком цветов через запятую — находка подходит,
    если её цвета пересекаются с выбранными (логика ИЛИ).
    Возвращает (sql_fragment, params) либо (None, []), если цветов нет.
    """
    colors = [c.strip() for c in (color_param or "").split(",") if c.strip()]
    if not colors:
        return None, []
    clauses = []
    params = []
    for fc in colors:
        # оборачиваем столбец запятыми и ищем токен между запятыми —
        # точное совпадение целого цвета, без ложных подстрок
        clauses.append("((',' || " + column + " || ',') LIKE '%,' || ? || ',%')")
        params.append(fc)
    return "(" + " OR ".join(clauses) + ")", params


def h_items_list(query, body, headers):
    # query — словарь из _handle; значения могут быть и строкой, и списком
    # (parse_qsl даёт списки, regex-группы — строки). Достаем через _qstr.
    c = db_conn()

    where = ["status='active'"]
    params = []

    # Тип поста: found | lost | (пусто — все)
    item_type = _qstr(query, "type")
    if item_type in ("found", "lost"):
        where.append("type=?")
        params.append(item_type)

    category = _qstr(query, "category")
    if category:
        where.append("category=?")
        params.append(category)

    # цвет может быть одним или несколькими (через запятую) — матчим пересечение
    color_sql, color_params = _color_filter_sql(_qstr(query, "color"))
    if color_sql:
        where.append(color_sql)
        params.extend(color_params)

    building = _qstr(query, "building")
    if building:
        where.append("location=?")
        params.append(building)

    period = _qstr(query, "period")
    if period in _PERIOD_MS:
        cutoff = now_ms() - _PERIOD_MS[period]
        where.append("created_at>=?")
        params.append(cutoff)

    text = (_qstr(query, "q") or "").strip().lower()
    if text:
        # поиск по названию, бренду, цвету, месту и публичным приметам
        like = "%" + text + "%"
        where.append(
            "(lower(name) LIKE ? OR lower(brand) LIKE ? OR lower(color) LIKE ? "
            "OR lower(location) LIKE ? OR lower(notes_public) LIKE ? OR lower(category) LIKE ?)"
        )
        params += [like] * 6

    include_returned = _qstr(query, "include_returned", "0") == "1"
    if include_returned:
        where[0] = "1=1"

    page = _qint(query, "page", 1, 1, 10 ** 6)
    page_size = _qint(query, "page_size", 20, 1, 50)
    offset = (page - 1) * page_size

    where_sql = " AND ".join(where)
    total = c.execute(
        "SELECT COUNT(*) FROM items WHERE " + where_sql, params
    ).fetchone()[0]
    rows = c.execute(
        "SELECT * FROM items WHERE " + where_sql +
        " ORDER BY created_at DESC LIMIT ? OFFSET ?",
        params + [page_size, offset],
    ).fetchall()

    return {
        "items": [_public_item(r) for r in rows],
        "total": total,
        "page": page,
        "page_size": page_size,
        "pages": max(1, (total + page_size - 1) // page_size),
    }


def h_item_get(query, body, headers):
    item_id = int(_qstr(query, "id", "0"))
    c = db_conn()
    row = _get_item(c, item_id)

    # скрытые приметы видит только нашедший (по его токену)
    finder_tok = headers.get("x-finder-token", "")
    with_hidden = False
    if finder_tok:
        if sha256_hex(finder_tok) == row["finder_hash"]:
            with_hidden = True
    return _public_item(row, with_hidden=with_hidden)


def _finder_from_headers(c, headers):
    tok = headers.get("x-finder-token", "")
    if not tok:
        raise HttpError(401, "Требуется токен нашедшего")
    return sha256_hex(tok)


def h_item_return(query, body, headers):
    item_id = int(_qstr(query, "id", "0"))
    c = db_conn()
    row = _get_item(c, item_id)
    fh = _finder_from_headers(c, headers)
    if fh != row["finder_hash"]:
        raise HttpError(403, "Нет прав на эту находку")
    if row["status"] != "active":
        raise HttpError(409, "Находка уже возвращена")
    c.execute("UPDATE items SET status='returned' WHERE id=?", (item_id,))
    c.execute("UPDATE threads SET status='returned' WHERE item_id=?", (item_id,))
    c.commit()
    return {"ok": True, "status": "returned"}


def _delete_photo(name):
    """Best-effort удаление файла фото из uploads/ (безопасно к отсутствию)."""
    if not name or not re.fullmatch(r"[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)", name):
        return
    try:
        os.remove(os.path.join(UPLOAD_DIR, name))
    except OSError:
        pass


def h_item_update(query, body, headers):
    """Редактирование карточки автором (по finder-токену).

    Тип поста (found/lost) и токен автора не меняются — это ядро записи.
    Фото: новое валидное имя заменяет прежнее (старый файл удаляем, чтобы
    не плодить сироты в uploads/); {"remove_photo": true} удаляет фото;
    отсутствие поля оставляет прежнее.
    """
    item_id = int(_qstr(query, "id", "0"))
    data = parse_json(body)
    c = db_conn()
    row = _get_item(c, item_id)
    fh = _finder_from_headers(c, headers)
    if fh != row["finder_hash"]:
        raise HttpError(403, "Нет прав на эту находку")
    if row["status"] != "active":
        raise HttpError(409, "Редактирование недоступно: вещь уже возвращена")

    item_type = row["type"] if "type" in row.keys() else "found"

    category = s(data.get("category"), 100)
    if not category:
        raise HttpError(400, "Укажите категорию")

    # цвет может прийти массивом или строкой через запятую
    color_raw = data.get("color", "")
    if isinstance(color_raw, list):
        color = ",".join(s(c, 30) for c in color_raw if s(c, 30))[:60]
    else:
        color = s(color_raw, 60)

    # для «потерь» место хранения не имеет смысла
    if item_type == "lost":
        storage_type = ""
        storage_place = ""
    else:
        storage_type = s(data.get("storage_type"), 30) or row["storage_type"] or "holder"
        if storage_type not in STORAGE_TYPES:
            raise HttpError(400, "Некорректный тип хранения")
        storage_place = s(data.get("storage_place"), 120)

    # фото: remove_photo удаляет прежнее; валидное новое имя заменяет
    # (старый файл удаляем); absence оставляем прежнее
    photo = row["photo"]
    if data.get("remove_photo") is True and photo:
        _delete_photo(photo)
        photo = ""
    elif data.get("photo"):
        p = s(data.get("photo"), 200)
        if not re.fullmatch(r"[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)", p):
            raise HttpError(400, "Некорректное имя фото")
        if not os.path.exists(os.path.join(UPLOAD_DIR, p)):
            raise HttpError(400, "Фото не загружено")
        if p != photo:
            _delete_photo(photo)
        photo = p

    c.execute(
        """UPDATE items SET
             category=?, color=?, brand=?, name=?, notes_public=?, notes_hidden=?,
             location=?, room=?, storage_type=?, storage_place=?, photo=?, finder_nick=?
           WHERE id=?""",
        (
            category, color,
            s(data.get("brand"), 100),
            s(data.get("name"), 200),
            s(data.get("notes_public"), 2000),
            s(data.get("notes_hidden"), 2000),
            s(data.get("location"), 120),
            s(data.get("room"), 60),
            storage_type, storage_place,
            photo,
            s(data.get("finder_nick"), 80),
            item_id,
        ),
    )
    c.commit()
    return {"ok": True, "item": _public_item(_get_item(c, item_id))}


def h_item_delete(query, body, headers):
    """Удаление карточки автором (по finder-токену) вместе с чатами и сообщениями."""
    item_id = int(_qstr(query, "id", "0"))
    c = db_conn()
    row = _get_item(c, item_id)
    fh = _finder_from_headers(c, headers)
    if fh != row["finder_hash"]:
        raise HttpError(403, "Нет прав на эту находку")
    # сначала сообщения и чаты, затем сама вещь
    c.execute(
        "DELETE FROM messages WHERE thread_id IN (SELECT id FROM threads WHERE item_id=?)",
        (item_id,),
    )
    c.execute("DELETE FROM threads WHERE item_id=?", (item_id,))
    c.execute("DELETE FROM items WHERE id=?", (item_id,))
    c.commit()
    _delete_photo(row["photo"])
    return {"ok": True}


def h_item_claim(query, body, headers):
    _rate_limit(headers, "claim")
    item_id = int(_qstr(query, "id", "0"))
    data = parse_json(body)
    nickname = s(data.get("nickname"), 80) or "Аноним"
    c = db_conn()
    row = _get_item(c, item_id)
    item_type = row["type"] if "type" in row.keys() else "found"
    if row["status"] != "active":
        raise HttpError(
            409,
            "Находка уже возвращена владельцу" if item_type == "found"
            else "Вещь уже передана владельцу",
        )

    # Автор не может сам занять заявку на свою же карточку (иначе займёт
    # слот у настоящих владельцев). Если клиент передаёт свой finder-токен,
    # отбиваем его.
    finder_tok = headers.get("x-finder-token", "")
    if finder_tok and sha256_hex(finder_tok) == row["finder_hash"]:
        raise HttpError(403, "Вы автор этой находки — заявку не требуется")

    existing = c.execute(
        "SELECT id FROM threads WHERE item_id=? AND status='open'", (item_id,)
    ).fetchone()
    if existing:
        raise HttpError(409, "По этой находке уже оформлена заявка")

    thread_token = new_token(32)
    try:
        cur = c.execute(
            """INSERT INTO threads (item_id, claimant_nick, claimant_hash, status, created_at)
               VALUES (?,?,?, 'open', ?)""",
            (item_id, nickname, sha256_hex(thread_token), now_ms()),
        )
        thread_id = cur.lastrowid
        c.commit()
    except sqlite3.IntegrityError:
        # Гонка: пока мы читали, другой успел оформить заявку (UNIQUE item_id)
        raise HttpError(409, "По этой находке уже оформлена заявка")
    return {"thread_id": thread_id, "thread_token": thread_token, "item_id": item_id}


# Ролевые подсказки в чате. У «находки» вещь у нашедшего, у «потери» — у
# нашедшего тоже (он её нашёл), но заявитель — потерявший. Поэтому подсказки
# зависят и от роли собеседника, и от типа поста.
THREAD_HINT_FINDER = (
    "Проверка владельца: попросите заявителя назвать примету или содержимое, "
    "которые не видно на фото — царапину, наклейку, что лежит в кармане или "
    "сумке. Только так можно убедиться, что это настоящий владелец."
)
THREAD_HINT_CLAIMANT = (
    "Нашедший проверит, что вы настоящий владелец. Будьте готовы назвать особую "
    "примету или содержимое вещи, которые не видно на фото."
)
THREAD_HINT_LOST_POSTER = (
    "Проверка нашедшего: попросите его подробно описать вещь — содержимое, "
    "приметы, царапины, что лежало внутри. Только настоящий владелец знает "
    "эти детали. Подтверждайте вещь, лишь убедившись в совпадении."
)
THREAD_HINT_LOST_CLAIMANT = (
    "Владелец проверит, что вещь ваша: он попросит описать её — содержимое, "
    "приметы, состояние. Ответьте подробно, чтобы вещь быстрее вернулась "
    "хозяину."
)


def _resolve_thread_party(c, thread_id, token):
    """Определяет, кто звонит: нашедший или потерявший. Возвращает (sender, row)."""
    th = c.execute("SELECT * FROM threads WHERE id=?", (thread_id,)).fetchone()
    if th is None:
        raise HttpError(404, "Чат не найден")
    if not token:
        raise HttpError(401, "Требуется токен")
    h = sha256_hex(token)
    if h == th["claimant_hash"]:
        return "claimant", th
    it = c.execute("SELECT * FROM items WHERE id=?", (th["item_id"],)).fetchone()
    if it is not None and h == it["finder_hash"]:
        return "finder", th
    raise HttpError(403, "Нет доступа к чату")


def _thread_token(query, headers):
    """Токен собеседника: ?t=..., X-Thread-Token или X-Finder-Token
    (нашедший авторизуется своим токеном находки)."""
    return (_qstr(query, "t")
            or headers.get("x-thread-token", "")
            or headers.get("x-finder-token", ""))


def h_thread_messages(query, body, headers):
    thread_id = int(_qstr(query, "id", "0"))
    token = _thread_token(query, headers)
    c = db_conn()
    sender, th = _resolve_thread_party(c, thread_id, token)
    item = c.execute("SELECT * FROM items WHERE id=?", (th["item_id"],)).fetchone()
    msgs = c.execute(
        "SELECT id, sender, body, created_at FROM messages WHERE thread_id=? ORDER BY id",
        (thread_id,),
    ).fetchall()
    item_type = item["type"] if "type" in item.keys() else "found"
    if item_type == "lost":
        # у «потери» автор поста — потерявший, заявитель — нашедший вещи
        hint = THREAD_HINT_LOST_POSTER if sender == "finder" else THREAD_HINT_LOST_CLAIMANT
    else:
        hint = THREAD_HINT_FINDER if sender == "finder" else THREAD_HINT_CLAIMANT
    return {
        "thread_id": thread_id,
        "you_are": sender,
        "status": th["status"],
        "claimant_nick": th["claimant_nick"],
        "hint": hint,
        "item": _public_item(item),
        "messages": [
            {"id": m["id"], "sender": m["sender"], "body": m["body"], "created_at": m["created_at"]}
            for m in msgs
        ],
    }


def h_thread_send(query, body, headers):
    _rate_limit(headers, "thread_send")
    thread_id = int(_qstr(query, "id", "0"))
    token = _thread_token(query, headers)
    data = parse_json(body)
    text = s(data.get("body"), 4000)
    if not text:
        raise HttpError(400, "Пустое сообщение")
    c = db_conn()
    sender, th = _resolve_thread_party(c, thread_id, token)
    c.execute(
        "INSERT INTO messages (thread_id, sender, body, created_at) VALUES (?,?,?,?)",
        (thread_id, sender, text, now_ms()),
    )
    c.commit()
    return {"ok": True, "sender": sender, "created_at": now_ms()}


def h_thread_return(query, body, headers):
    """Нашедший подтверждает передачу: вещь возвращена, чат закрывается."""
    thread_id = int(_qstr(query, "id", "0"))
    token = _qstr(query, "t") or headers.get("x-finder-token", "")
    c = db_conn()
    th = c.execute("SELECT * FROM threads WHERE id=?", (thread_id,)).fetchone()
    if th is None:
        raise HttpError(404, "Чат не найден")
    it = c.execute("SELECT * FROM items WHERE id=?", (th["item_id"],)).fetchone()
    fh = sha256_hex(token)
    if fh != it["finder_hash"]:
        raise HttpError(
            403,
            "Только нашедший может отметить возврат" if it["type"] == "found"
            else "Только потерявший может отметить возврат",
        )
    c.execute("UPDATE items SET status='returned' WHERE id=?", (th["item_id"],))
    c.execute("UPDATE threads SET status='returned' WHERE id=?", (thread_id,))
    c.commit()
    return {"ok": True, "status": "returned"}


def _tokens_to_hashes(raw, limit=50):
    """Список токенов (через запятую) -> список sha256-хэшей."""
    return [sha256_hex(t.strip()) for t in raw.split(",") if t.strip()][:limit]


def _threads_rows(c, where_sql, params):
    """Общий SELECT для списков чатов (нашедшего и заявителя)."""
    rows = c.execute(
        """SELECT t.id AS thread_id, t.item_id, t.status, t.created_at, t.claimant_nick,
                  i.category, i.photo, i.status AS item_status, i.name, i.type
           FROM threads t JOIN items i ON i.id = t.item_id
           WHERE """ + where_sql + """
           ORDER BY t.created_at DESC""",
        params,
    ).fetchall()
    out = []
    for r in rows:
        out.append({
            "thread_id": r["thread_id"],
            "item_id": r["item_id"],
            "category": r["category"],
            "name": r["name"],
            "type": r["type"] if "type" in r.keys() else "found",
            "photo": r["photo"],
            "photo_url": ("/uploads/" + r["photo"]) if r["photo"] else "",
            "status": r["status"],
            "item_status": r["item_status"],
            "claimant_nick": r["claimant_nick"],
            "created_at": r["created_at"],
        })
    return out


def h_my_threads(query, body, headers):
    """Чаты нашедшего. X-Finder-Token — один токен или список через запятую
    (чтобы показывать отклики по всем карточкам браузера, а не только первой)."""
    fh_list = _tokens_to_hashes(headers.get("x-finder-token", ""))
    if not fh_list:
        raise HttpError(401, "Требуется токен нашедшего")
    c = db_conn()
    ph = ",".join("?" * len(fh_list))
    return {"threads": _threads_rows(c, f"i.finder_hash IN ({ph})", fh_list)}


def h_my_claim_threads(query, body, headers):
    """Мои чаты как заявителя (потерявшего вещь).
    ?t=t1,t2,... или X-Claim-Token — список токенов чатов через запятую.
    Токены хранятся в браузере (storage.js claim_threads), поэтому список
    передаёт клиент; на сервере чаты находятся по claimant_hash."""
    raw = _qstr(query, "t") or headers.get("x-claim-token", "")
    hashes = _tokens_to_hashes(raw)
    if not hashes:
        raise HttpError(401, "Требуется токен чата")
    c = db_conn()
    ph = ",".join("?" * len(hashes))
    return {"threads": _threads_rows(c, f"t.claimant_hash IN ({ph})", hashes)}


def h_sub_create(query, body, headers):
    _rate_limit(headers, "sub_create")
    data = parse_json(body)
    # цвет может прийти массивом или строкой через запятую
    color_raw = data.get("color", "")
    if isinstance(color_raw, list):
        color = ",".join(s(c, 30) for c in color_raw if s(c, 30))[:60]
    else:
        color = s(color_raw, 60)
    filters = {
        "category": s(data.get("category"), 100),
        "color": color,
        "building": s(data.get("location"), 120),
        "text": s(data.get("text"), 200),
    }
    token = new_token(24)
    c = db_conn()
    c.execute(
        "INSERT INTO subs (token_hash, filters, created_at, last_seen) VALUES (?,?,?,?)",
        (sha256_hex(token), json.dumps(filters, ensure_ascii=False), now_ms(), now_ms()),
    )
    c.commit()
    return {"token": token, "filters": filters}


def h_sub_matches(query, body, headers):
    token = _qstr(query, "token")
    c = db_conn()
    sub = c.execute("SELECT * FROM subs WHERE token_hash=?", (sha256_hex(token),)).fetchone()
    if sub is None:
        raise HttpError(404, "Подписка не найдена")
    filters = json.loads(sub["filters"])
    # Подписки уведомляют только о новых НАХОДКАХ (потери смотрят в ленте)
    where = ["status='active'", "created_at>?", "type='found'"]
    params = [sub["last_seen"]]
    if filters.get("category"):
        where.append("category=?")
        params.append(filters["category"])
    color_sql, color_params = _color_filter_sql(filters.get("color"))
    if color_sql:
        where.append(color_sql)
        params.extend(color_params)
    if filters.get("building"):
        where.append("location=?")
        params.append(filters["building"])
    if filters.get("text"):
        like = "%" + filters["text"].lower() + "%"
        where.append(
            "(lower(name) LIKE ? OR lower(brand) LIKE ? OR lower(color) LIKE ? "
            "OR lower(location) LIKE ? OR lower(notes_public) LIKE ? OR lower(category) LIKE ?)"
        )
        params += [like] * 6
    rows = c.execute(
        "SELECT * FROM items WHERE " + " AND ".join(where) + " ORDER BY created_at DESC LIMIT 50",
        params,
    ).fetchall()
    items = [_public_item(r) for r in rows]
    # продвигаем «увиденное» время, чтобы новые находки показывались один раз
    if items:
        newest = max(r["created_at"] for r in rows)
        c.execute("UPDATE subs SET last_seen=? WHERE id=?", (newest, sub["id"]))
        c.commit()
    return {"items": items, "count": len(items)}


def h_sub_delete(query, body, headers):
    token = _qstr(query, "token")
    c = db_conn()
    c.execute("DELETE FROM subs WHERE token_hash=?", (sha256_hex(token),))
    c.commit()
    return {"ok": True}


# ---------------------------------------------------------------- роутер

# (метод, regex, обработчик, ключевые пути в match)
ROUTES = [
    ("GET",    r"^/api/meta$",                          h_meta),
    ("POST",   r"^/api/upload$",                        h_upload),
    ("POST",   r"^/api/ai/analyze$",                    h_ai_analyze),
    ("POST",   r"^/api/items$",                         h_items_create),
    ("GET",    r"^/api/items$",                         h_items_list),
    ("GET",    r"^/api/items/(?P<id>\d+)$",             h_item_get),
    ("PUT",    r"^/api/items/(?P<id>\d+)$",             h_item_update),
    ("DELETE", r"^/api/items/(?P<id>\d+)$",             h_item_delete),
    ("POST",   r"^/api/items/(?P<id>\d+)/return$",      h_item_return),
    ("POST",   r"^/api/items/(?P<id>\d+)/claim$",       h_item_claim),
    ("GET",    r"^/api/my-threads$",                    h_my_threads),
    ("GET",    r"^/api/my-claim-threads$",              h_my_claim_threads),
    ("GET",    r"^/api/threads/(?P<id>\d+)/messages$",  h_thread_messages),
    ("POST",   r"^/api/threads/(?P<id>\d+)/messages$",  h_thread_send),
    ("POST",   r"^/api/threads/(?P<id>\d+)/return$",    h_thread_return),
    ("POST",   r"^/api/subscriptions$",                 h_sub_create),
    ("GET",    r"^/api/subscriptions/(?P<token>[A-Za-z0-9_-]+)/matches$", h_sub_matches),
    ("DELETE", r"^/api/subscriptions/(?P<token>[A-Za-z0-9_-]+)$",          h_sub_delete),
]


def dispatch(method, path, query, body, headers):
    for m, pattern, handler in ROUTES:
        if m != method:
            continue
        match = re.match(pattern, path)
        if match:
            groups = match.groupdict()
            for key, val in groups.items():
                query[key] = val
            return handler(query, body, headers)
    raise HttpError(404, "Метод не найден: %s %s" % (method, path))


# ---------------------------------------------------------------- HTTP-обработчик

class Handler(BaseHTTPRequestHandler):
    server_version = "LostFound/1.0"
    sys_version = ""

    def _read_body(self):
        length = self.headers.get("Content-Length")
        if length is None:
            return b""
        try:
            length = int(length)
        except ValueError:
            raise HttpError(400, "Некорректный Content-Length")
        if length < 0:
            return b""
        if length > MAX_UPLOAD_BYTES:
            # Не втягиваем oversized тело в память (защита от DoS): сразу
            # 413 и закрываем соединение — остаток тела не читаем.
            self.close_connection = True
            raise HttpError(413, "Файл слишком большой (максимум 20 МБ)")
        return self.rfile.read(length) if length > 0 else b""

    def _send_json(self, status, obj, extra_headers=None, head=False):
        payload = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, HEAD, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Finder-Token, X-Thread-Token")
        for k, v in (extra_headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if not head:
            self.wfile.write(payload)

    def _handle(self, method, head=False):
        parsed = urllib.parse.urlsplit(self.path)
        path = parsed.path
        query = dict(urllib.parse.parse_qsl(parsed.query, keep_blank_values=True))
        headers = {k.lower(): v for k, v in self.headers.items()}
        headers["client-ip"] = self.client_address[0]
        try:
            if path.startswith("/api/"):
                body = self._read_body() if method in ("POST", "PUT", "DELETE") else b""
                result = dispatch(method, path, query, body, headers)
                self._send_json(200, result, head=head)
            elif path.startswith("/uploads/"):
                self._serve_upload(path, head=head)
            else:
                raise HttpError(404, "Не найдено")
        except HttpError as e:
            self._send_json(e.status, {"error": {"code": e.code or e.status, "message": e.message}}, head=head)
        except Exception as e:  # noqa
            self.log_error(e)
            self._send_json(500, {"error": {"code": 500, "message": "Внутренняя ошибка сервера"}}, head=head)

    def _serve_upload(self, path, head=False):
        name = os.path.basename(path)  # защита от path traversal
        if not name or not re.fullmatch(r"[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)", name):
            raise HttpError(404, "Файл не найден")
        full = os.path.join(UPLOAD_DIR, name)
        if not os.path.exists(full):
            raise HttpError(404, "Файл не найден")
        ext = name.rsplit(".", 1)[-1].lower()
        mime = {"jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png", "webp": "image/webp"}[ext]
        size = os.path.getsize(full)
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(size))
        self.send_header("Cache-Control", "public, max-age=604800")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        if head:
            return
        with open(full, "rb") as f:
            while True:
                chunk = f.read(65536)
                if not chunk:
                    break
                self.wfile.write(chunk)

    def do_GET(self):
        self._handle("GET")

    def do_HEAD(self):
        self._handle("GET", head=True)

    def do_POST(self):
        self._handle("POST")

    def do_PUT(self):
        self._handle("PUT")

    def do_DELETE(self):
        self._handle("DELETE")

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Finder-Token, X-Thread-Token")
        self.send_header("Access-Control-Max-Age", "86400")
        self.end_headers()

    def log_message(self, fmt, *args):
        # тихий лог: только ошибки в stderr, ничего в stdout
        pass

    def log_error(self, exc):
        import traceback
        traceback.print_exception(type(exc), exc, exc.__traceback__)


def main():
    init_db()
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    server.daemon_threads = True
    print("Бюро находок: http://127.0.0.1:%d (данные: %s)" % (PORT, DATA_DIR))
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.shutdown()


if __name__ == "__main__":
    main()