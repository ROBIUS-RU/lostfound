# Деплой

Схема из двух узлов: публичный **edge** терминирует TLS, **app-хост** отдаёт статику SPA и проксирует API на локальный backend.

```mermaid
flowchart LR
    U["Браузер"] -->|"HTTPS 443"| E["edge<br/>Caddy · Let's Encrypt"]
    E -->|"HTTPS · SNI домена"| A["app-хост<br/>Caddy · tls internal"]
    A -->|"статика"| S["/srv/lostfound/site"]
    A -->|"/api, /uploads"| B["backend<br/>127.0.0.1:8100"]
    B --> D[("SQLite + uploads<br/>/srv/lostfound")]
```

В командах ниже: `<domain>` — публичное имя, `<edge-host>` — публичный узел, `<app-host>` — узел приложения, `<build-host>` — машина сборки, `<user>` — SSH-пользователь. Все адреса и сертификаты подставляются под конкретную площадку.

## Требования

| Компонент | Версия / условие |
| :--- | :--- |
| Python | 3.8+ (только стандартная библиотека) |
| Node.js | 20+ — нужен только для сборки фронтенда |
| Caddy | 2.x на edge и на app-хосте |
| systemd | юнит для backend |
| DNS | `<domain>` указывает на edge |
| Порты | edge: 80/443 снаружи; app: 443 от edge, 8100 только loopback |

## 1. Сборка фронтенда

На `<build-host>`:

```bash
git clone https://github.com/ROBIUS-RU/lostfound.git
cd lostfound/frontend
npm install
npm run build          # результат — frontend/dist
```

`npm install` используется потому, что lock-файл в репозитории не закоммичен. Для воспроизводимых сборок добавьте `package-lock.json` и перейдите на `npm ci`.

## 2. Размещение на app-хосте

```bash
sudo useradd --system --home /srv/lostfound --shell /usr/sbin/nologin lostfound
sudo install -d -o lostfound -g lostfound /srv/lostfound
sudo install -d -o lostfound -g lostfound /srv/lostfound/uploads
sudo install -d -o lostfound -g lostfound /srv/lostfound/site
```

Скопируйте backend и статику:

```bash
sudo install -o lostfound -g lostfound -m 0644 backend/server.py /srv/lostfound/server.py
rsync -a --delete frontend/dist/ <user>@<app-host>:/srv/lostfound/site/
```

Каталог данных (`LF_DATA=/srv/lostfound`) содержит:

```text
/srv/lostfound/
├── server.py
├── lostfound.db
├── uploads/
└── site/            # собранный frontend/dist
```

## 3. systemd

Юнит лежит в `deploy/lostfound.service`:

```ini
[Unit]
Description=Бюро находок — сервис потерянных вещей вуза
After=network.target

[Service]
Type=simple
ExecStart=/usr/bin/python3 /srv/lostfound/server.py
Environment=LF_DATA=/srv/lostfound
Environment=LF_PORT=8100
Restart=on-failure
RestartSec=3
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
```

Установка:

```bash
sudo install -m 0644 deploy/lostfound.service /etc/systemd/system/lostfound.service
sudo systemctl daemon-reload
sudo systemctl enable --now lostfound
sudo systemctl status lostfound --no-pager
```

Backend слушает только `127.0.0.1:8100` — наружу порт не открывается.

## 4. Caddy на app-хосте

Используйте `deploy/caddy-app.txt` (в нём остались только плейсхолдеры):

```caddyfile
<domain> {
	tls internal

	root * /srv/lostfound/site
	encode zstd gzip

	handle /api/* {
		reverse_proxy 127.0.0.1:8100
	}
	handle /uploads/* {
		reverse_proxy 127.0.0.1:8100
	}

	handle {
		try_files {path} /index.html
		file_server
	}
}
```

Важно: используется `handle`, а не `handle_path` — backend ожидает полный путь `/api/...` и `/uploads/...`.

```bash
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

## 5. Caddy на edge

Публичный узел терминирует TLS и выпускает сертификат Let's Encrypt. Конфиг — `deploy/caddy-edge.txt`:

```caddyfile
<domain> {
	reverse_proxy https://<app-host> {
		header_up Host {host}
		transport http {
			tls_server_name <domain>
			tls_insecure_skip_verify
		}
	}
}
```

`tls_insecure_skip_verify` нужен потому, что app-хост отдаёт internal-сертификат. Более строгий вариант — доверять внутреннему CA явно:

```caddyfile
transport http {
	tls_server_name <domain>
	tls_trusted_ca_certs /etc/caddy/root-ca.crt
}
```

Для выпуска Let's Encrypt должны быть доступны 80/443 на `<domain>`; DNS проверяется до перезагрузки Caddy.

## 6. Проверка

```bash
# backend жив и отдаёт справочники
curl -fsS https://<domain>/api/meta | head -c 200; echo

# главная и SPA-маршрут
curl -fsS -o /dev/null -w 'index: %{http_code}\n' https://<domain>/
curl -fsS -o /dev/null -w 'spa:   %{http_code}\n' https://<domain>/find

# загрузка фото
curl -fsS -X POST https://<domain>/api/upload \
  -H 'Content-Type: image/jpeg' --data-binary @test.jpg; echo

# журналы
sudo systemctl status lostfound --no-pager
sudo journalctl -u lostfound -n 50 --no-pager
```

Ожидаемо: `200` на всех запросах, в `/api/meta` — JSON со справочниками, в ответе загрузки — `file`, `url`, `size`.

## 7. Обновление

```bash
# 1. собрать фронтенд на <build-host>
cd frontend && npm install && npm run build

# 2. выложить статику
rsync -a --delete frontend/dist/ <user>@<app-host>:/srv/lostfound/site/

# 3. если менялся backend — заменить и перезапустить
scp backend/server.py <user>@<app-host>:/tmp/server.py
ssh <user>@<app-host> 'sudo install -o lostfound -g lostfound -m 0644 /tmp/server.py /srv/lostfound/server.py && sudo systemctl restart lostfound'

# 4. если менялся Caddyfile — проверить и перезагрузить
ssh <user>@<app-host> 'sudo caddy validate --config /etc/caddy/Caddyfile && sudo systemctl reload caddy'
```

## 8. Откат

Держите предыдущую статику и backend:

```bash
# на app-хосте
sudo mv /srv/lostfound/site /srv/lostfound/site.prev
sudo mv /srv/lostfound/site.new /srv/lostfound/site
sudo systemctl restart lostfound   # если откатывается backend
```

Если статика выложена через `rsync --delete`, храните её копию в `/srv/lostfound/releases/<timestamp>/` и переключайте симлинк `site` — это атомарнее, чем откат поверх каталога.

## 9. Резервные копии

SQLite нельзя копировать `cp` на живой базе — используйте backup API:

```bash
sudo install -d -m 0700 /var/backups/lostfound
sudo python3 - <<'PY'
import sqlite3
src = sqlite3.connect("/srv/lostfound/lostfound.db")
dst = sqlite3.connect("/var/backups/lostfound/lostfound.db")
src.backup(dst)
dst.close(); src.close()
PY
sudo tar -C /srv/lostfound -czf /var/backups/lostfound/uploads-$(date +%F).tar.gz uploads
```

Проверка восстановления — обязательная часть бэкапа:

```bash
sudo systemctl stop lostfound
sudo rm -f /srv/lostfound/lostfound.db-wal /srv/lostfound/lostfound.db-shm
sudo cp /var/backups/lostfound/lostfound.db /srv/lostfound/lostfound.db
sudo tar -C /srv/lostfound -xzf /var/backups/lostfound/uploads-<date>.tar.gz
sudo chown -R lostfound:lostfound /srv/lostfound
sudo systemctl start lostfound
curl -fsS https://<domain>/api/items?page_size=1
```

## 10. Диагностика

| Симптом | Вероятная причина | Что проверить |
| :--- | :--- | :--- |
| `502` на `/api` | backend не запущен или не тот порт | `systemctl status lostfound`, `ss -ltnp \| grep 8100` |
| `404` на `/api/...` | в Caddy использован `handle_path` | заменить на `handle`, сохранить полный путь |
| `404` при переходе на `/find` | нет SPA-fallback | `try_files {path} /index.html` |
| Ошибка сертификата на edge | DNS или ACME недоступен | `dig <domain>`, логи Caddy, порты 80/443 |
| Фото `404` | `LF_DATA` не совпадает с каталогом uploads | `Environment=LF_DATA=...`, права `lostfound` |
| `413` при загрузке | фото больше 20 МБ | сжать на клиенте или поднять лимит осознанно |

## 11. Безопасность

- Backend слушает loopback; снаружи доступен только reverse proxy с TLS.
- Секретов в репозитории нет: параметры задаются через systemd `Environment`.
- Права на данные — `lostfound:lostfound`, бэкапы — `0700`.
- Не публикуйте `lostfound.db` и `uploads/` в Git: они в `.gitignore`.
- Токены пользователей сервер хранит только в виде SHA-256; утечка БД не даёт готовых токенов.
