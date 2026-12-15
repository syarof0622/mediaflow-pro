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
| `cron/mediaflow-r2-backup` | `/etc/cron.d/mediaflow-r2-backup` |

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

## Deploying the app (automatic)

`.github/workflows/deploy.yml` deploys `main` after the **CI** workflow passes
on it. It can also be started by hand from the Actions tab (**Deploy to VPS →
Run workflow**).

1. GitHub builds the frontend and collects `api/*.php`, `api/web-tracker.js` and
   `api/.htaccess`.
2. It connects as the unprivileged user `mfpdeploy` (SSH key only, port 22222)
   and uploads the release to `/home/mfpdeploy/incoming/<commit-sha>/`.
3. It runs `sudo /usr/local/sbin/mfp-deploy-apply <commit-sha>`. This is the
   only command `mfpdeploy` may run as root (`/etc/sudoers.d/mfpdeploy`). The
   script lives here as `deploy/vps/mfp-deploy-apply` and:
   - copies the upload to a root-owned temp folder and refuses symlinks
   - lints every PHP file and aborts before changing anything if one fails
   - backs up `api/` and the frontend to `/var/backups/mediaflow/` (keeps 10)
   - installs `api/` files as `www-data:www-data 644`, then the frontend,
     replacing `index.html` last
   - never touches `config/`, `cache/`, `storage/` or nginx, and keeps old
     hashed assets so open sessions keep working
4. The workflow checks that the live site serves the new build.

GitHub settings it uses:

| Kind | Name | Value |
|---|---|---|
| Secret | `VPS_SSH_KEY` | private key of the `mfpdeploy` deploy key |
| Variable (optional) | `VPS_HOST` | defaults to `103.42.245.20` |
| Variable (optional) | `VPS_PORT` | defaults to `22222` |
| Variable (optional) | `VPS_USER` | defaults to `mfpdeploy` |
| Variable (optional) | `VPS_KNOWN_HOSTS` | defaults to the VPS host keys pinned in the workflow |

Without `VPS_SSH_KEY` the job is skipped with a warning.

### Rolling back

On the VPS, as root, pick a folder in `/var/backups/mediaflow/` and run:

```bash
B=/var/backups/mediaflow/<folder>
rm -rf /var/www/media.jtrends.web.id/api && cp -a "$B/api" /var/www/media.jtrends.web.id/api
cp -a "$B/assets/." /var/www/media.jtrends.web.id/assets/
cp -a "$B/index.html" "$B/react-patch.js" "$B/theme.js" /var/www/media.jtrends.web.id/
```

### Updating the apply script

After changing `deploy/vps/mfp-deploy-apply`, install it on the VPS as root:
`install -o root -g root -m 755 mfp-deploy-apply /usr/local/sbin/mfp-deploy-apply`.

## Applying nginx changes

The GitHub deploy only ships the app files. nginx config is applied by hand:

```bash
cp /etc/nginx/sites-available/media.jtrends.web.id /root/nginx-site.bak     # backup
# put deploy/vps/nginx/sites-available/media.jtrends.web.id at that path (scp or paste), then:
nginx -t && systemctl reload nginx
```

Applied on the server on 2026-12-14 (both changes below are live):

- `location = /mcp`: proxies the MCP server (a Supabase Edge Function) to `https://media.jtrends.web.id/mcp`.
  Check: `curl -i -X OPTIONS https://media.jtrends.web.id/mcp` returns `204`. Settings > Integrations shows that
  URL automatically; if the proxy is ever removed it falls back to the direct Supabase URL.
- `/assets/`: the immutable cache header no longer applies to 404 responses, so a briefly missing chunk is
  not cached as "not found".

Note: nginx reads `/etc/nginx/sites-enabled/media.jtrends.web.id`, which is a regular file, not a symlink to
`sites-available`. Edit the enabled file and copy it to `sites-available` afterwards so both stay identical.

## Backup ke Cloudflare R2

`api/r2-backup.php` (CLI saja, 403 dari web) mengekspor semua tabel `public`
ke R2 sebagai `backups/<tanggal>/<full|light>/<tabel>.json.gz` + `manifest.json`.
Harian = **light** (tanpa `social_mentions` dan `social_post_metrics`, bisa
dibangun ulang lewat sync); Minggu = **full**. File lebih tua dari
`R2_BACKUP_RETENTION_DAYS` (default 30) dihapus otomatis.

1. Cloudflare → R2 → buat bucket **privat** → *Manage API tokens* → token
   *Object Read & Write* untuk bucket itu.
2. Tambahkan di `config/storage-config.php` (server saja, jangan di-commit):
   `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`
   (opsional `R2_BACKUP_RETENTION_DAYS`, `R2_BACKUP_PREFIX`).
3. `cp cron/mediaflow-r2-backup /etc/cron.d/ && chmod 644 /etc/cron.d/mediaflow-r2-backup`
4. Tes: `sudo -u www-data php /var/www/media.jtrends.web.id/api/r2-backup.php --test`,
   lalu `... --full` sekali. Log: `cache/social-monitoring/r2-backup.log`.

Tidak termasuk: `auth.users` (akun login) dan file Supabase Storage.
Pulihkan: unduh `.json.gz`, `gunzip`, lalu insert baris JSON ke tabel yang sama.
