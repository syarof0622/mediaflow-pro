# prompt perbaikan keamanan mediaflow pro — untuk antigravity (revisi 2)

## peta 3 mekanisme yang harus tetap terpisah dan tidak boleh saling menimpa

Sebelum masuk ke prompt, ini pemetaan arsitektur yang saya konfirmasi dari bundle JS supaya
perbaikan di bawah tidak bertabrakan dengan logika yang sudah ada:

1. **Auth (Supabase)** — login/sesi user biasa. Menghasilkan session/JWT Supabase standar.
   Data keanggotaan workspace ada di tabel `workspace_members` (join ke `workspaces`).
2. **Lisensi (license.mdrsh.web.id)** — server eksternal terpisah, dipanggil langsung dari
   browser (`/api/license/activate`, `/api/license/validate`, `/api/license/upgrade-notices`,
   `/api/license/customers`). Hasil validasi disimpan sebagai kolom `license_status` dan
   `license_plan` pada tabel `workspaces` di Supabase. Dashboard digate oleh komponen React
   yang mengecek `workspace.license_status === "valid"`. **Mekanisme ini tidak disentuh sama
   sekali oleh revisi ini** — kita hanya *membaca* `license_status` yang sudah tersinkron di
   tabel `workspaces`, tidak mengubah cara aktivasi/validasi lisensi bekerja.
3. **Stored File (cPanel storage)** — `upload.php`/`delete.php` di server cPanel, diproteksi
   oleh `CPANEL_UPLOAD_KEY`/`CPANEL_DELETE_URL` yang **manual dimasukkan user saat wizard**
   (atau otomatis kalau sudah terhubung dari project yang sama). Ini secret aplikasi-level,
   bukan token milik user individu, dan sepenuhnya independen dari token Supabase Auth.

**Prinsip revisi ini:** CPANEL key TETAP ADA dan tetap jadi syarat wajib (tidak dihapus/diganti
oleh token Supabase) — kita hanya memindahkan *penyimpanannya* supaya tidak lagi bisa diambil
browser, dan MENAMBAHKAN satu lapis cek baru (kepemilikan workspace via Supabase) di ATAS syarat
CPANEL key yang sudah ada. Jadi upload/delete yang valid nantinya butuh **dua syarat sekaligus**:
CPANEL key yang benar **dan** user Supabase yang terverifikasi adalah anggota workspace tujuan.
Ini murni penambahan (defense-in-depth), bukan penggantian mekanisme yang sudah berjalan.

Ditemukan juga bahwa `GEMINI_API_KEY` **bukan** secret tunggal di `runtime-config.json` seperti
laporan awal — melainkan **per-workspace BYOK** (`gemini_api_key`, disimpan di tabel `workspaces`
Supabase, plus fitur cadangan `gemini_relay_enabled`/`gemini_relay_keys` yang saat ini baru
tersimpan di `localStorage`, belum benar-benar di-relay lewat server). Jadi risikonya beda dari
CPANEL key: ini kunci milik workspace itu sendiri yang terekspos ke browser anggotanya sendiri,
bukan satu kunci global yang bisa diambil siapa pun yang belum login. Tetap sebaiknya diperbaiki,
tapi levelnya diturunkan dari Critical → Medium-High, dan diletakkan di phase terpisah supaya
tidak tercampur dengan perbaikan CPANEL key.

---

## phase 1 — critical: amankan cpanel_upload_key / cpanel_delete_url dari runtime-config.json

```
Konteks: Wizard instalasi (Onboarding Wizard) saat ini men-generate satu file runtime-config.json
yang berisi SUPABASE_URL, SUPABASE_ANON_KEY, LICENSE_SERVER_URL, APP_ID, APP_VERSION,
DISTRIBUTION_MODE, DATABASE_VERSION, VERIFIED_DOMAIN, DAN JUGA CPANEL_UPLOAD_URL,
CPANEL_UPLOAD_KEY, CPANEL_DELETE_URL. File ini di-upload user ke /config/runtime-config.json
dan di-fetch bebas oleh frontend (index bundle: fS = async()=>{... fetch("/config/runtime-config.json")...}).
Tidak ada proteksi .htaccess di folder config/, jadi CPANEL_UPLOAD_KEY bisa diambil siapa pun yang
membuka file itu langsung di browser.

PENTING: Jangan hapus atau ubah cara LICENSE_SERVER_URL, SUPABASE_URL, dan SUPABASE_ANON_KEY
bekerja — field-field ini memang harus tetap publik/di-client karena dipakai Supabase SDK dan
alur lisensi yang sudah berjalan. Yang dipindahkan HANYA field CPANEL_*.

Tugas:
1. Pisahkan wizard config generator (cari komponen React yang men-generate object berisi
   SUPABASE_URL...VERIFIED_DOMAIN...CPANEL_UPLOAD_URL...CPANEL_UPLOAD_KEY...CPANEL_DELETE_URL,
   lalu men-download-nya sebagai runtime-config.json) menjadi DUA output file terpisah pada
   step yang sama di wizard:
   a. runtime-config.json — tetap berisi field publik seperti sekarang (SUPABASE_URL,
      SUPABASE_ANON_KEY, LICENSE_SERVER_URL, APP_ID, APP_VERSION, DISTRIBUTION_MODE,
      DATABASE_VERSION, VERIFIED_DOMAIN) — TANPA field CPANEL_*.
   b. storage-config.php — file PHP (bukan JSON) berisi CPANEL_UPLOAD_KEY dan CPANEL_DELETE_URL,
      formatnya `<?php return ['CPANEL_UPLOAD_KEY' => '...', 'CPANEL_DELETE_URL' => '...'];`,
      didownload dan diinstruksikan wizard agar user upload ke folder config/ juga, tapi karena
      berekstensi .php, kalau diakses langsung lewat URL server akan MENGEKSEKUSI file itu
      (mengembalikan array PHP, bukan echo apa pun) — bukan menyajikan isinya mentah seperti
      .json. Tambahkan juga guard eksplisit di baris pertama file:
      `<?php if (!defined('MFP_INTERNAL')) { http_response_code(403); exit; } return [...];`
2. Update upload.php dan delete.php supaya membaca CPANEL_UPLOAD_KEY/CPANEL_DELETE_URL dari
   `require '../config/storage-config.php'` (dengan `define('MFP_INTERNAL', true);` sebelum
   require), bukan dari konstanta hardcoded "RAHASIA_APP_MEDIAFLOW_2026" seperti sekarang.
3. Update instruksi step wizard yang relevan (kemungkinan di file terkait onboarding/instalasi,
   cari komponen yang menampilkan teks "upload it to your server as /config/runtime-config.json")
   agar juga menampilkan instruksi upload storage-config.php ke folder config/.
4. Update storageService (frontend) SUPAYA TIDAK LAGI membaca CPANEL_UPLOAD_KEY dari
   runtime-config.json / localStorage mfp_setup_config. Header x-api-key dari frontend dihapus
   sepenuhnya — verifikasi key sekarang murni server-side (server tahu key-nya sendiri dari
   storage-config.php, tidak perlu client mengirimkannya).

   PENTING soal ini: karena key tidak lagi dikirim dari client, upload.php/delete.php butuh cara
   lain memvalidasi request datang dari aplikasi yang sah — ini yang akan ditangani di Phase 2
   lewat verifikasi user Supabase. Jangan hapus pengecekan key di server sebelum Phase 2 selesai,
   supaya tidak ada window tanpa proteksi sama sekali di antara dua phase.
5. Tambahkan config/.htaccess dengan "Deny from all" sebagai proteksi tambahan (bukan pengganti
   poin 1) untuk berjaga-jaga kalau ada file config lain (backup, .example, dll) yang tidak
   sengaja ikut ter-upload ke situ.
6. Jangan ubah apa pun terkait LICENSE_SERVER_URL, alur activateLicense/validateLicense, atau
   kolom license_status/license_plan — itu di luar scope phase ini.

Output yang diharapkan: komponen wizard yang direvisi (generate 2 file), storage-config.php
sebagai contoh template, upload.php & delete.php yang membaca key dari file itu, storageService
yang tidak lagi mengirim x-api-key dari client, dan config/.htaccess baru.
```

---

## phase 2 — high: tambahkan verifikasi kepemilikan workspace via supabase (bukan pengganti cpanel key)

```
Konteks: Setelah Phase 1, CPANEL_UPLOAD_KEY sudah tidak lagi dikirim dari client, sehingga
upload.php/delete.php untuk sementara TIDAK punya cara memverifikasi bahwa request datang dari
user yang sah dan berhak atas folder_path/path yang diminta. Kita tidak mau membangun ulang sistem
auth sendiri — cukup manfaatkan sesi Supabase Auth yang SUDAH ADA (user sudah login lewat
Supabase di AuthPage), tanpa menyentuh alur lisensi terpisah di license.mdrsh.web.id.

PENTING soal pemisahan: token Supabase yang diverifikasi di sini HANYA untuk membuktikan "user
ini benar anggota workspace X", bukan untuk menggantikan CPANEL key. CPANEL key tetap dipakai
server untuk internal check lain jika diperlukan (misal server-to-server call dari fitur lain),
tapi untuk endpoint upload/delete yang dipanggil browser, otorisasi sekarang berbasis identitas
Supabase + keanggotaan workspace, BUKAN lagi shared static key yang dikirim balik oleh client.

Tugas:
1. Update frontend (storageService) agar mengirim header Authorization: Bearer <supabase_access_token>
   (ambil dari sesi Supabase yang sedang aktif, sudah tersedia di store/`w.auth.getUser()` seperti
   dipakai di bagian lain aplikasi) saat memanggil upload.php dan delete.php. Sertakan juga
   workspace_id yang relevan di body/form-data request (folder_path yang dikirim sekarang harus
   konsisten dengan workspace_id ini, bukan string bebas).
2. Di upload.php dan delete.php (PHP), tambahkan langkah verifikasi:
   a. Ambil token dari header Authorization.
   b. Panggil Supabase Auth REST API untuk verifikasi token:
      GET {SUPABASE_URL}/auth/v1/user
      Headers: Authorization: Bearer <token>, apikey: <SUPABASE_ANON_KEY>
      (SUPABASE_URL dan SUPABASE_ANON_KEY diambil dari config/runtime-config.json yang sudah ada
      di server, atau baca langsung dari storage-config.php/file config server-side — JANGAN
      hardcode ulang di kode PHP).
      Jika response bukan 200, tolak request dengan 401.
   c. Dari response, ambil user id (`sub`/`id` di payload user Supabase).
   d. Query tabel workspace_members via Supabase REST API (pakai SUPABASE_ANON_KEY + header
      Authorization Bearer token yang sama supaya row-level security ikut berlaku) untuk
      memastikan user_id ini adalah anggota aktif dari workspace_id yang diklaim di request, dan
      folder_path yang diminta memang berada di bawah workspace tersebut (mis. folder_path harus
      diawali `workspace_id/...`). Tolak dengan 403 jika tidak cocok.
   e. (Opsional tapi direkomendasikan, karena datanya sudah ada di query yang sama) Sertakan kolom
      license_status pada select workspace_members->workspaces, dan tolak upload dengan 403 pesan
      "license_required" jika license_status bukan "valid" — ini HANYA membaca kolom yang sudah
      disinkronkan oleh alur lisensi yang ada, TIDAK memanggil ulang license.mdrsh.web.id dan
      TIDAK mengubah logika aktivasi lisensi sama sekali.
   f. Baru setelah semua verifikasi di atas lolos, lanjutkan proses upload/delete file seperti
      logika yang sudah ada sekarang (validasi ekstensi, MIME, dsb — jangan diubah di phase ini).
3. Untuk delete.php, tambahkan juga pengecekan bahwa path yang akan dihapus benar-benar berada di
   bawah workspace_id milik user (bukan hanya prefix "storage/" seperti sekarang).
4. Pastikan semua pesan error tetap generik (401/403) tanpa membocorkan detail internal.
5. Buat skrip pengujian manual (curl) yang membuktikan:
   - Request tanpa token Supabase → 401.
   - Token valid tapi user bukan anggota workspace tujuan → 403.
   - Token valid, anggota workspace, tapi license_status workspace bukan "valid" → 403
     license_required.
   - Token valid, anggota, license valid → sukses seperti biasa.

Output yang diharapkan: upload.php & delete.php final, storageService yang mengirim Bearer token
+ workspace_id, dan skrip pembuktian di atas. Pastikan tidak ada perubahan apa pun pada
ActivateLicensePage, komponen LicenseGate, atau endpoint license.mdrsh.web.id.
```

---

## phase 3 — medium: perbaiki eksposur gemini api key (per-workspace byok)

```
Konteks: gemini_api_key disimpan per-workspace di tabel `workspaces` Supabase, diambil frontend
setelah user login (lewat Supabase query biasa, tunduk pada RLS), lalu dipakai langsung di browser
untuk memanggil generativelanguage.googleapis.com dengan key di query string. Sudah ada stub fitur
"relay" (gemini_relay_enabled, gemini_relay_keys) di SettingsPage tapi saat ini backup key-nya
CUMA disimpan di localStorage, belum benar-benar melewati server mana pun.

Ini beda kasus dari CPANEL key: key ini milik workspace itu sendiri, bukan secret aplikasi global,
jadi eksposurnya "hanya" ke anggota workspace yang sudah sah login — tapi tetap berisiko (kalau
browser/device anggota workspace kena malware atau ada XSS, key production milik pelanggan bisa
dicuri dan dipakai untuk menyedot kuota/biaya API Google mereka).

Tugas:
1. Buat endpoint proxy baru api/ai-proxy.php yang:
   a. Melakukan verifikasi Supabase + keanggotaan workspace persis seperti Phase 2 (reuse
      fungsi/helper verifikasi yang sama, jangan duplikat logika — ekstrak ke file terpisah
      mis. api/_auth-helper.php yang di-require oleh upload.php, delete.php, dan ai-proxy.php).
   b. Setelah user terverifikasi anggota workspace, ambil gemini_api_key milik workspace itu
      dari Supabase SERVER-SIDE (pakai service role key yang HANYA ada di server, tidak pernah
      dikirim ke client) — bukan menerima key dari body request client.
   c. Teruskan request ke generativelanguage.googleapis.com dari server, kembalikan hasilnya ke
      client.
2. Update aiAgentService (source asli, sebelum build) supaya semua pemanggilan
   generativelanguage.googleapis.com diganti menjadi fetch ke api/ai-proxy.php dengan Bearer
   token Supabase, TANPA mengirim gemini_api_key dari client sama sekali.
3. Untuk fitur gemini_relay_keys (backup key) yang sekarang cuma di localStorage: pindahkan
   penyimpanannya ke Supabase (kolom baru, terenkripsi di database jika Supabase project
   mendukung, atau minimal tidak pernah dikirim ke client kecuali untuk keperluan tampil masked
   mis. "sk-...ab12"), dan biarkan ai-proxy.php yang memilih fallback ke backup key di server jika
   key utama gagal/limit — bukan logic pemilihan key di client seperti sekarang.
4. Tambahkan SUPABASE service role key ini sebagai secret server-side baru (mis. di file config
   PHP yang sama seperti storage-config.php pada Phase 1, atau file terpisah service-config.php
   dengan proteksi guard yang sama). JANGAN pernah expose service role key ke frontend.

Output yang diharapkan: api/ai-proxy.php, api/_auth-helper.php (hasil ekstraksi logika verifikasi
dari Phase 2), aiAgentService yang sudah diarahkan ke proxy, dan migrasi gemini_relay_keys dari
localStorage ke Supabase server-side.
```

---

## phase 4 — medium: perkuat validasi upload & proteksi folder storage

```
Konteks: upload.php sudah memvalidasi ekstensi dan MIME asli untuk file gambar (finfo/getimagesize),
tapi file non-gambar (pdf, doc, docx, xls, xlsx, csv, mp4, webm) hanya divalidasi dari ekstensi
nama file. Folder storage/ belum punya .htaccess seperti logs/ dan cache/, dan belum ada rate
limiting. Ini tidak berkaitan dengan Auth/Lisensi/CPANEL key — murni pengerasan validasi file,
aman dikerjakan kapan saja setelah Phase 1 & 2 selesai.

Tugas:
1. Tambahkan validasi magic bytes/signature untuk tipe non-gambar:
   - PDF: cek "%PDF-" di awal file.
   - DOC/DOCX/XLS/XLSX: cek struktur ZIP/OLE valid.
   - MP4/WEBM: cek box/header dasar.
   - CSV: pastikan konten benar-benar teks.
   Gunakan finfo_file(FILEINFO_MIME_TYPE) sebagai lapisan tambahan untuk semua tipe, bukan hanya
   gambar seperti sekarang.
2. Buat storage/.htaccess yang menonaktifkan eksekusi script tapi tetap mengizinkan akses baca
   publik untuk file media:
   php_flag engine off
   RemoveHandler .php .phtml .php3 .php4 .php5 .pht
   AddType text/plain .php .phtml .php3 .php4 .php5 .pht
   Options -ExecCGI
3. Tambahkan rate limiting berbasis workspace_id (dari hasil verifikasi Phase 2, bukan cuma IP)
   di upload.php dan delete.php — mis. maksimal N upload per menit per workspace, simpan counter
   di tabel Supabase kecil atau file cache lokal dengan locking aman. Kembalikan 429 jika terlampaui.
4. Perkuat random nama file: `bin2hex(random_bytes(8)) . '_' . time() . '.' . $file_ext` (tetap
   pertahankan komponen time() untuk kemudahan debug/sorting kalau memang dibutuhkan tim).

Output yang diharapkan: upload.php & delete.php final dengan validasi tambahan, storage/.htaccess
baru, dan mekanisme rate limiting per-workspace.
```

---

## phase 5 — low: pengerasan tambahan (csp, dangerouslysetinnerhtml)

```
Konteks: Header di .htaccess root sudah baik (HSTS, X-Frame-Options, CSP, dll) tapi CSP masih
'unsafe-inline' di script-src dan style-src. Ada 18 pemakaian dangerouslySetInnerHTML di source
React yang perlu dipastikan semuanya lewat DOMPurify. Tidak berkaitan dengan Auth/Lisensi/CPANEL.

Tugas:
1. Audit semua dangerouslySetInnerHTML di source React (bukan file bundle assets/) — pastikan
   semua value melalui DOMPurify.sanitize(...). Buat daftar temuan: file, baris, status, perbaikan.
2. Migrasi bertahap CSP script-src/style-src dari 'unsafe-inline' ke nonce/hash-based, tanpa
   mengubah domain yang sudah di-allow (supabase.co, license.mdrsh.web.id, generativelanguage
   — meski setelah Phase 3 domain generativelanguage.googleapis.com di connect-src browser bisa
   dihapus karena panggilan sudah lewat server, cek dulu tidak ada pemanggilan langsung lain yang
   masih bergantung padanya sebelum menghapus).
3. Verifikasi rute /admin, /installer, /install, /setup, /wizard, /activate-license,
   /access-denied punya pengecekan otentikasi di level komponen React, bukan hanya noindex.
4. Build ulang & cek console browser untuk CSP violation sebelum deploy.

Output yang diharapkan: daftar audit dangerouslySetInnerHTML, header CSP baru, konfirmasi rute
admin/installer terlindungi di level aplikasi.
```

---

### catatan pelaksanaan
- Urutan wajib: **Phase 1 → Phase 2** harus berurutan dan tidak boleh ada jeda deploy panjang di
  antara keduanya (Phase 1 melepas proteksi client-side key, Phase 2 memasang proteksi
  penggantinya berbasis Supabase — kalau berhenti di tengah, endpoint jadi tanpa proteksi sama
  sekali untuk sementara).
- Phase 3 bisa dikerjakan paralel/setelah Phase 2 karena memakai helper verifikasi yang sama.
- Phase 4 dan 5 independen, bisa dikerjakan kapan saja, tidak menyentuh Auth/Lisensi/CPANEL key.
- Di semua phase: JANGAN ubah apa pun terkait `LICENSE_SERVER_URL`, alur
  `activateLicense`/`validateLicense`/`fetchUpgradeNotices`, atau cara kolom
  `license_status`/`license_plan` disinkronkan — mekanisme lisensi ini di luar scope perbaikan
  keamanan storage/AI di atas dan berjalan independen.
