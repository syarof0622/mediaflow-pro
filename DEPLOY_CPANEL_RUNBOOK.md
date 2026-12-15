# Runbook: deploy MediaFlow Pro ke cPanel via API

Target saat ini: `media.jtrends.web.id`, docroot `/home/swgndtpz/media.jtrends.web.id`, host cPanel `https://s11642.sgp1.stableserver.net:2083`.

Jangan simpan username/token cPanel di repo. Isi lewat environment variable saat menjalankan perintah, dan cabut token setelah selesai.

```bash
export CP_HOST="https://s11642.sgp1.stableserver.net:2083"
export CP_AUTH="USERNAME:TOKEN"          # jangan di-commit
export CP_DIR="/home/swgndtpz/media.jtrends.web.id"
```

## Aturan utama

- Jangan menimpa `config/storage-config.php` (berisi secret server), `config/runtime-config.json`, atau `storage/` (file user).
- Script `build_final_deploy_owner.sh` / `build_final_deploy_user.sh` menyalin `config/` dan menimpa `storage-config.php` dengan file contoh kosong. Pakai hanya untuk install baru, bukan update server yang sudah berjalan.
- Hapus arsip upload dari docroot setelah ekstrak. Docroot bisa diunduh publik, dan Cloudflare men-cache respons sekitar 4 jam.
- Fitur Instagram sudah dibuang (file PHP dan cron-nya dihapus dari server). Jangan deploy ulang file `instagram*.php`, `cron-worker.php`, `download-private.php`.

## Langkah update

1. Build dan cek kontrak keamanan:

   ```bash
   npm run build
   node scripts/verify_security_contracts.mjs
   ```

2. Susun paket tanpa `config/` dan `storage/`:

   ```bash
   STAGE=$(mktemp -d)
   cp -R dist/. "$STAGE/"
   mkdir -p "$STAGE/api" "$STAGE/cron"
   cp api/*.php api/.htaccess "$STAGE/api/"
   cp cron/.htaccess "$STAGE/cron/"
   find "$STAGE" \( -name "._*" -o -name ".DS_Store" \) -delete
   (cd "$STAGE" && COPYFILE_DISABLE=1 tar -czf /tmp/mediaflow-deploy.tar.gz .)
   ```

3. Upload dan ekstrak (isi folder yang sama ditimpa, file lain tidak disentuh):

   ```bash
   curl -s -H "Authorization: cpanel $CP_AUTH" \
     -F "dir=$CP_DIR" -F "file-1=@/tmp/mediaflow-deploy.tar.gz;filename=mediaflow-deploy-upload.tar.gz" \
     "$CP_HOST/execute/Fileman/upload_files"

   curl -s -H "Authorization: cpanel $CP_AUTH" -G "$CP_HOST/json-api/cpanel" \
     --data-urlencode "cpanel_jsonapi_module=Fileman" --data-urlencode "cpanel_jsonapi_func=fileop" \
     --data-urlencode "cpanel_jsonapi_apiversion=2" --data-urlencode "op=extract" \
     --data-urlencode "sourcefiles=$CP_DIR/mediaflow-deploy-upload.tar.gz" \
     --data-urlencode "destfiles=$CP_DIR" --data-urlencode "doubledecode=0"
   ```

4. Hapus arsip upload dari server:

   ```bash
   curl -s -H "Authorization: cpanel $CP_AUTH" -G "$CP_HOST/json-api/cpanel" \
     --data-urlencode "cpanel_jsonapi_module=Fileman" --data-urlencode "cpanel_jsonapi_func=fileop" \
     --data-urlencode "cpanel_jsonapi_apiversion=2" --data-urlencode "op=unlink" \
     --data-urlencode "sourcefiles=$CP_DIR/mediaflow-deploy-upload.tar.gz" \
     --data-urlencode "destfiles=" --data-urlencode "doubledecode=0"
   ```

5. Verifikasi dari luar:

   | URL | Harus |
   |---|---|
   | `/` | 200 |
   | `/api/upload.php` (POST tanpa login) | 401 JSON `{"error":"Unauthorized"}` |
   | `/api/ai-proxy.php` (POST tanpa login) | 401 JSON |
   | `/config/storage-config.php` | 403 |
   | `/api/_auth-helper.php` | 403 |

## Operasi file lain lewat API

- List folder: `GET $CP_HOST/execute/Fileman/list_files?dir=<path>&include_dot=1&types=file|dir`
- Baca file teks: `GET $CP_HOST/execute/Fileman/get_file_content?dir=<dir>&file=<name>`
- Hapus file: `fileop` dengan `op=unlink` (seperti langkah 4). `Fileman/delete_files` tidak tersedia di server ini.
- Daftar cron: `json-api/cpanel` modul `Cron`, fungsi `listcron`, `apiversion=2`.

## Belum dikerjakan di database

- Jalankan `supabase/migrations/052_workspace_feature_flags.sql` dan `052_professional_campaign_permalinks.sql` di Supabase SQL Editor.
- Buat bucket Supabase Storage `media-assets`, `report-exports`, `avatars` (hanya fallback; jalur utama tetap cPanel).

## Backup berkas storage/ ke Cloudflare R2

`api/r2-storage-sync.php` (CLI saja) menyalin isi `storage/` ke R2 di bawah `files/<path>`. Hanya berkas baru atau berubah yang diunggah, dan sisanya dilanjutkan di jalan berikutnya. Berkas yang dihapus dari hosting tetap ada di R2 selama `R2_FILES_RETENTION_DAYS` (default 30 hari). Skrip memakai `api/_r2-helper.php`, jadi keduanya ikut paket deploy `api/*.php`.

1. Bucket R2 privat dan token Object Read & Write (boleh bucket yang sama dengan backup database).
2. Tambahkan di `config/storage-config.php` di cPanel: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`.
3. Tes dari Terminal cPanel: `php api/r2-storage-sync.php --test`, lalu `php api/r2-storage-sync.php --dry-run`.
4. cPanel → Cron Jobs → tiap 30 menit: `/usr/local/bin/php /home/<akun>/<folder-web>/api/r2-storage-sync.php >> /home/<akun>/<folder-web>/cache/r2-storage-sync.log 2>&1` (sesuaikan path PHP CLI dan folder web).

Pemulihan: salin berkas dari `files/<path>` di R2 kembali ke `storage/<path>`.
