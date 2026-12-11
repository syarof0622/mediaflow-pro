# Production VPS configuration (media.jtrends.web.id)

Exact copies of the server configuration that runs the production install, so
the server can be rebuilt or moved without losing settings. The server runs
**nginx + PHP 8.3-FPM** behind Cloudflare. nginx does not read `.htaccess`
files; those in the repo only matter for Apache/cPanel installs.

| Repo file | Server path |
|---|---|
| `deploy/vps/nginx/sites-available/media.jtrends.web.id` | `/etc/nginx/sites-enabled/media.jtrends.web.id` |
| `deploy/vps/nginx/snippets/media-security-headers.conf` | `/etc/nginx/snippets/media-security-headers.conf` |
| `deploy/vps/nginx/snippets/cloudflare-only.conf` | `/etc/nginx/snippets/cloudflare-only.conf` |
| `deploy/vps/nginx/conf.d/cloudflare-origin-guard.conf` | `/etc/nginx/conf.d/cloudflare-origin-guard.conf` |
| `cron/mediaflow-social-autosync` | `/etc/cron.d/mediaflow-social-autosync` |
| `cron/mediaflow-supabase-keepalive` | `/etc/cron.d/mediaflow-supabase-keepalive` |

App root: `/var/www/media.jtrends.web.id`. Secrets stay only on the server and
are never committed: `config/storage-config.php` and `config/runtime-config.json`.

## Things to know

- **Only these PHP endpoints are reachable from the web** (allow-list in the
  site config): `ai-proxy`, `ai-job`, `brainstorm-share`, `invite-manage`,
  `social-sync`, `meta-oauth`, `web-collect`. Every other `.php` file returns
  403, including `upload.php` and `delete.php`. To enable a new endpoint, add it
  to that `location` regex.
- `client_max_body_size` is 10 MB, so request bodies above that are rejected
  by nginx before PHP sees them.
- The site only answers requests that come through Cloudflare
  (`cloudflare-origin-guard.conf`); direct hits on the origin IP get no reply.
  Let's Encrypt challenges are exempt so certificate renewal keeps working.
- The `ssl_*` and `listen 443` lines are managed by Certbot.

## Applying a change

1. Edit the file here, commit, and push.
2. Copy it to the server path in the table above.
3. For nginx: `nginx -t && systemctl reload nginx`.
   For cron files: `chmod 644 /etc/cron.d/<file>` (cron picks them up automatically).

## Deploying the app

- PHP: copy the changed `api/*.php` files to `/var/www/media.jtrends.web.id/api/`
  with owner `www-data:www-data` and mode `644`, after backing up `api/`.
- Frontend: `npm ci && npm run build`, then copy `dist/` (`assets/`, `fonts/`,
  `react-patch.js`, `theme.js`) and replace `index.html` last. Keep old files in
  `assets/` so open sessions do not break.
