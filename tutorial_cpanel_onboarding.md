# 🚀 Panduan Lengkap Instalasi MediaFlow Pro (cPanel & Supabase)

Selamat datang di panduan instalasi MediaFlow Pro! Dokumen ini akan membimbing Anda langkah demi langkah untuk menginstal aplikasi di *hosting* cPanel Anda, menghubungkannya ke Supabase, dan menyelesaikan pengaturan melalui *Onboarding Wizard*.

---

## Tahap 1: Persiapan Database Supabase

Sebelum mengunggah aplikasi ke cPanel, Anda perlu menyiapkan *backend* (database) menggunakan Supabase.

1. **Buat Akun dan Proyek:**
   - Kunjungi [Supabase.com](https://supabase.com) dan buat akun/login.
   - Klik **"New Project"**, pilih organisasi Anda, beri nama proyek (misal: `mediaflow-app`), dan buat *password* database yang kuat.
   - Tunggu beberapa menit hingga proyek selesai disiapkan.

2. **Dapatkan Kunci API (API Keys):**
   - Setelah proyek siap, buka menu **Settings** (ikon roda gigi) > **API**.
   - Salin dan simpan informasi berikut di Notepad Anda:
     - **Project URL** (contoh: `https://xxxxxx.supabase.co`)
     - **Project API Keys (anon / public)**

3. **Matikan Konfirmasi Email (Opsional namun disarankan untuk awal):**
   - Buka menu **Authentication** > **Providers** > **Email**.
   - Matikan opsi **"Confirm email"** agar pengguna bisa langsung masuk tanpa verifikasi email, lalu klik **Save**.

> [!TIP]
> Biarkan halaman Supabase tetap terbuka, karena kita akan menempelkan kode SQL nanti.

---

## Tahap 2: Instalasi di cPanel

Sekarang kita akan mengunggah *file* aplikasi web MediaFlow Pro ke *hosting* cPanel Anda.

1. **Login ke cPanel:** Masuk ke akun cPanel Anda (biasanya `namadomain.com/cpanel`).
2. **Buka File Manager:** Cari dan klik menu **File Manager**.
3. **Pilih Direktori:** 
   - Jika Anda menggunakan domain utama, buka folder `public_html`.
   - Jika menggunakan subdomain, buka folder direktori subdomain tersebut.
4. **Unggah File Aplikasi:**
   - Pastikan Anda sudah memiliki *file* aplikasi yang sudah di-*build* (biasanya berbentuk file `.zip` dari folder `dist`).
   - Klik tombol **Upload** di bagian atas File Manager, dan unggah file `.zip` tersebut.
   - Setelah selesai, kembali ke File Manager, klik kanan pada file `.zip`, dan pilih **Extract**.
5. **Konfigurasi Routing React (.htaccess):**
   - Aplikasi React membutuhkan aturan khusus agar *routing* halaman tidak *error 404* saat di-*refresh*.
   - Buat *file* baru bernama `.htaccess` (pastikan pengaturan "Show Hidden Files" di cPanel menyala).
   - Edit dan masukkan kode berikut ke dalam `.htaccess`:
   ```apache
   <IfModule mod_rewrite.c>
     RewriteEngine On
     RewriteBase /
     RewriteRule ^index\.html$ - [L]
     RewriteCond %{REQUEST_FILENAME} !-f
     RewriteCond %{REQUEST_FILENAME} !-d
     RewriteCond %{REQUEST_FILENAME} !-l
     RewriteRule . /index.html [L]
   </IfModule>
   ```

---

## Tahap 3: Keamanan Server & DNS (Wajib)

Untuk mencapai standar keamanan tingkat *Enterprise* dan menghindari pencurian data, Anda **wajib** melakukan pengaturan keamanan tambahan di cPanel dan manajemen DNS (Cloudflare/Provider Domain) Anda:

1. **Paksa HTTPS:**
   - Di cPanel, cari menu **Domains**.
   - Aktifkan fitur **"Force HTTPS Redirect"** untuk domain aplikasi Anda.
2. **Perbarui Protokol Keamanan (TLS):**
   - Cari menu **SSL/TLS Protocols** di cPanel (atau di Cloudflare).
   - Nonaktifkan protokol lama yang rentan (SSLv2, SSLv3, TLS 1.0, TLS 1.1).
   - Pastikan **HANYA** TLS 1.2 dan TLS 1.3 yang aktif.
3. **Konfigurasi Anti-Spoofing Email (DNS):**
   Buka pengaturan DNS/Zone Editor dan tambahkan *record* berikut agar *hacker* tidak bisa mengirim email palsu mengatasnamakan domain Anda:
   - **SPF Record (TXT):** `@   IN  TXT "v=spf1 -all"` (Jika Anda tidak memakai email di domain ini).
   - **DMARC Record (TXT):** `_dmarc   IN  TXT "v=DMARC1; p=none; rua=mailto:admin@domainanda.com; adkim=s; aspf=s; pct=100"`

---

## Tahap 4: Pengaturan via Onboarding Wizard

Setelah *file* terunggah dan keamanan dasar disetel, aplikasi web Anda kini sudah bisa diakses!

1. Buka *browser* dan kunjungi *website* Anda (misal: `https://domainanda.com`).
2. Anda akan otomatis disambut oleh layar **MediaFlow Pro Onboarding Wizard**.
3. **Step 1: Koneksi Supabase**
   - Masukkan **Supabase URL** dan **Supabase Anon Key** yang sudah Anda catat di Tahap 1.
   - Klik **Connect**.
4. **Step 2: Menjalankan Skema Database (Run SQL)**
   - Wizard akan menampilkan kotak berisi ratusan baris kode SQL.
   - Klik tombol **Copy Full SQL**.
   - Kembali ke *dashboard* Supabase Anda. Di menu sebelah kiri, klik **SQL Editor**.
   - Klik **"New Query"**, lalu *paste* (tempel) semua kode SQL tersebut ke dalam editor.
   - Klik tombol **Run** (di kanan bawah). Tunggu hingga muncul tulisan *Success*.
   - Kembali ke *website* Anda (Wizard) dan klik **SQL Executed**.
5. **Step 3: Buat Akun Admin**
   - Masukkan Nama, Email, dan Password untuk akun Admin (pemilik) pertama.
   - Akun ini akan memiliki kendali penuh atas sistem (Workspace Admin).
6. **Step 4: Konfigurasi Tampilan**
   - Atur warna tema aplikasi, unggah Logo perusahaan, dan atur nama aplikasi Anda.
7. Selesaikan Wizard, dan Anda akan langsung dibawa masuk ke dalam *dashboard* utama aplikasi!

---

## Tahap 4: Mengaktifkan Edge Functions (Fitur Email & Lisensi)

Agar fitur pengiriman email (SMTP), manajemen tiket, dan verifikasi lisensi berjalan lancar, Anda harus melakukan *deploy Edge Functions* dari terminal (Command Prompt/Mac Terminal) di komputer Anda, menggunakan *source code* (kode sumber) aplikasi.

1. **Install Supabase CLI:**
   - Di terminal komputer Anda, instal Supabase CLI:
   ```bash
   npm install -g supabase
   ```
2. **Login ke Supabase:**
   ```bash
   supabase login
   ```
   *(Pilih Access Token dari dashboard Supabase Anda)*
3. **Hubungkan ke Proyek Anda:**
   ```bash
   cd path/ke/folder/source-code-aplikasi
   supabase link --project-ref KODE_PROYEK_ANDA
   ```
   *(Kode proyek dapat dilihat di URL dashboard Supabase Anda: `https://supabase.com/dashboard/project/KODE_PROYEK`)*
4. **Masukkan Keamanan (Secrets):**
   Jalankan perintah berikut satu per satu di terminal, dan sesuaikan isinya:
   ```bash
   # Ganti dengan domain website aplikasi cPanel Anda
   supabase secrets set ALLOWED_ORIGINS="https://domainanda.com"
   
   # Buat password acak yang kuat untuk mengamankan komunikasi webhook tiket
   supabase secrets set CENTRAL_WEBHOOK_SECRET="masukkan-password-acak-anda"
   
   # Keamanan Upload cPanel (Penting!)
   # Kunci rahasia ini melindungi folder storage Anda dari upload file ilegal.
   supabase secrets set CPANEL_UPLOAD_KEY="RAHASIA_APP_MEDIAFLOW_2026"

   # URL Pusat Lisensi
   supabase secrets set LICENSE_SERVER_URL="https://license.mdrsh.web.id"
   supabase secrets set CENTRAL_API_URL="https://management.mdrsh.web.id/functions/v1/receive-ticket"
   ```
5. **Deploy Semua Functions:**
   ```bash
   supabase functions deploy
   ```

> [!IMPORTANT]
> Jika proses *deploy* berhasil, aplikasi web Anda sekarang sudah 100% fungsional, sangat aman, dan siap digunakan oleh pengguna!

🎉 **Selamat! MediaFlow Pro Anda kini sudah *live* dan berjalan sempurna.**
