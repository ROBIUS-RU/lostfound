# Deployment

Two-node scheme: the public **edge** terminates TLS, the **app host** serves SPA statics and proxies the API to a local backend.

```mermaid
flowchart LR
    U["Browser"] -->|"HTTPS 443"| E["edge<br/>Caddy · Let's Encrypt"]
    E -->|"HTTPS · domain SNI"| A["app host<br/>Caddy · tls internal"]
    A -->|"statics"| S["/srv/lostfound/site"]
    A -->|"/api, /uploads"| B["backend<br/>127.0.0.1:8100"]
    B --> D[("SQLite + uploads<br/>/srv/lostfound")]
```

In the commands below: `<domain>` — public name, `<edge-host>` — public node, `<app-host>` — application node, `<build-host>` — build machine, `<user>` — SSH user. All addresses and certificates are substituted for the concrete site.

## Requirements

| Component | Version / condition |
| :--- | :--- |
| Python | 3.8+ (standard library only) |
| Node.js | 20+ — needed only for building the frontend |
| Caddy | 2.x on edge and on the app host |
| systemd | unit for the backend |
| DNS | `<domain>` points to the edge |
| Ports | edge: 80/443 publicly; app: 443 from edge, 8100 loopback only |

## 1. Frontend build

On `<build-host>`:

```bash
git clone https://github.com/ROBIUS-RU/lostfound.git
cd lostfound/frontend
npm install
npm run build          # result — frontend/dist
```

`npm install` is used because the lock file is not committed to the repository. For reproducible builds add `package-lock.json` and switch to `npm ci`.

## 2. Placement on the app host

```bash
sudo useradd --system --home /srv/lostfound --shell /usr/sbin/nologin lostfound
sudo install -d -o lostfound -g lostfound /srv/lostfound
sudo install -d -o lostfound -g lostfound /srv/lostfound/uploads
sudo install -d -o lostfound -g lostfound /srv/lostfound/site
```

Copy the backend and statics:

```bash
sudo install -o lostfound -g lostfound -m 0644 backend/server.py /srv/lostfound/server.py
rsync -a --delete frontend/dist/ <user>@<app-host>:/srv/lostfound/site/
```

The data directory (`LF_DATA=/srv/lostfound`) contains:

```text
/srv/lostfound/
├── server.py
├── lostfound.db
├── uploads/
└── site/            # built frontend/dist
```

## 3. systemd

The unit is in `deploy/lostfound.service`:

```ini
[Unit]
Description=Campus Lost & Found — university lost & found service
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

Install:

```bash
sudo install -m 0644 deploy/lostfound.service /etc/systemd/system/lostfound.service
sudo systemctl daemon-reload
sudo systemctl enable --now lostfound
sudo systemctl status lostfound --no-pager
```

The backend listens only on `127.0.0.1:8100` — the port is not opened publicly.

## 4. Caddy on the app host

Use `deploy/caddy-app.txt` (it contains placeholders only):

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

Important: `handle` is used, not `handle_path` — the backend expects the full path `/api/...` and `/uploads/...`.

```bash
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

## 5. Caddy on the edge

The public node terminates TLS and issues a Let's Encrypt certificate. Config — `deploy/caddy-edge.txt`:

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

`tls_insecure_skip_verify` is needed because the app host serves an internal certificate. A stricter option is to trust the internal CA explicitly:

```caddyfile
transport http {
	tls_server_name <domain>
	tls_trusted_ca_certs /etc/caddy/root-ca.crt
}
```

For Let's Encrypt issuance, ports 80/443 must be reachable on `<domain>`; DNS is checked before reloading Caddy.

## 6. Verification

```bash
# backend is alive and serves reference lists
curl -fsS https://<domain>/api/meta | head -c 200; echo

# index and SPA route
curl -fsS -o /dev/null -w 'index: %{http_code}\n' https://<domain>/
curl -fsS -o /dev/null -w 'spa:   %{http_code}\n' https://<domain>/find

# photo upload
curl -fsS -X POST https://<domain>/api/upload \
  -H 'Content-Type: image/jpeg' --data-binary @test.jpg; echo

# logs
sudo systemctl status lostfound --no-pager
sudo journalctl -u lostfound -n 50 --no-pager
```

Expected: `200` on all requests, JSON with reference lists in `/api/meta`, and `file`, `url`, `size` in the upload response.

## 7. Update

```bash
# 1. build the frontend on <build-host>
cd frontend && npm install && npm run build

# 2. deploy statics
rsync -a --delete frontend/dist/ <user>@<app-host>:/srv/lostfound/site/

# 3. if the backend changed — replace and restart
scp backend/server.py <user>@<app-host>:/tmp/server.py
ssh <user>@<app-host> 'sudo install -o lostfound -g lostfound -m 0644 /tmp/server.py /srv/lostfound/server.py && sudo systemctl restart lostfound'

# 4. if the Caddyfile changed — validate and reload
ssh <user>@<app-host> 'sudo caddy validate --config /etc/caddy/Caddyfile && sudo systemctl reload caddy'
```

## 8. Rollback

Keep the previous statics and backend:

```bash
# on the app host
sudo mv /srv/lostfound/site /srv/lostfound/site.prev
sudo mv /srv/lostfound/site.new /srv/lostfound/site
sudo systemctl restart lostfound   # if the backend is rolled back
```

If statics are deployed via `rsync --delete`, keep a copy in `/srv/lostfound/releases/<timestamp>/` and switch the `site` symlink — that is more atomic than rolling back over a directory.

## 9. Backups

SQLite must not be copied with `cp` on a live database — use the backup API:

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

Restore verification is a mandatory part of backups:

```bash
sudo systemctl stop lostfound
sudo rm -f /srv/lostfound/lostfound.db-wal /srv/lostfound/lostfound.db-shm
sudo cp /var/backups/lostfound/lostfound.db /srv/lostfound/lostfound.db
sudo tar -C /srv/lostfound -xzf /var/backups/lostfound/uploads-<date>.tar.gz
sudo chown -R lostfound:lostfound /srv/lostfound
sudo systemctl start lostfound
curl -fsS https://<domain>/api/items?page_size=1
```

## 10. Diagnostics

| Symptom | Likely cause | What to check |
| :--- | :--- | :--- |
| `502` on `/api` | backend not running or wrong port | `systemctl status lostfound`, `ss -ltnp \| grep 8100` |
| `404` on `/api/...` | `handle_path` used in Caddy | replace with `handle`, keep the full path |
| `404` on `/find` | no SPA fallback | `try_files {path} /index.html` |
| Certificate error on edge | DNS or ACME unavailable | `dig <domain>`, Caddy logs, ports 80/443 |
| Photo `404` | `LF_DATA` does not match the uploads directory | `Environment=LF_DATA=...`, `lostfound` permissions |
| `413` on upload | photo larger than 20 MB | compress on the client or raise the limit deliberately |

## 11. Security

- The backend listens on loopback; only the TLS reverse proxy is publicly reachable.
- No secrets in the repository: parameters are set via systemd `Environment`.
- Data permissions — `lostfound:lostfound`, backups — `0700`.
- Do not publish `lostfound.db` and `uploads/` to Git: they are in `.gitignore`.
- The server stores user tokens only as SHA-256; a database leak does not yield ready tokens.