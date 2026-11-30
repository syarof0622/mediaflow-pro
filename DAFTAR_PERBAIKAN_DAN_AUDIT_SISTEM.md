# LAPORAN AUDIT LENGKAP & DAFTAR PERBAIKAN SISTEM: MEDIA FLOW PRO
**Tanggal Audit:** 8 September 2026  
**Target Environment:** Live Database (Supabase) + cPanel Backend API (`https://management.mdrsh.web.id`)  
**Kredensial Pengujian:** `syarof0622@gmail.com` (Owner / Super Admin)  
**Status Tindakan:** **HANYA AUDIT (TIDAK ADA PERUBAHAN KODE SUMBER / DB YANG DIJALANKAN SESUAI PERMINTAAN)**

---

## 1. RINGKASAN EKSEKUTIF

Audit mendalam telah dilakukan terhadap seluruh lapisan aplikasi **Media Flow Pro**:
1. **Frontend:** React 18 + TypeScript + Vite + Tailwind CSS + Zustand stores.
2. **Database & Auth:** Supabase PostgreSQL (46 tabel, ratusan RPC/functions, Row Level Security).
3. **Storage & AI Proxy:** Hybrid architecture via cPanel PHP API (`/api/upload.php`, `/api/ai-proxy.php`, `/api/serve.php`).

### Ringkasan Kondisi Saat Ini:
- **Koneksi Database & Auth Utama:** **BERFUNGSI NORMAL**. Supabase Auth berhasil melakukan otentikasi akun `syarof0622@gmail.com`, membaca workspace aktif (`57641549-5889-45e7-a343-3834a0c5e33b`), serta memuat kampanye, tugas, dan aktivitas.
- **Masalah Paling Kritis (Showstopper):** Endpoint cPanel backend (`management.mdrsh.web.id`) saat ini **terblokir oleh proteksi WAF / Cloudflare Bot Challenge** ("Just a moment..."). Akibatnya, seluruh fitur unggah file (media asset, lampiran chat, avatar) dan proxy AI Gemini menghasilkan respon HTML 403 alih-alih JSON, menyebabkan frontend crash atau gagal simpan.
- **Masalah Inkonsistensi Internal:** Ditemukan dualitas state store (`useAuthStore` vs `useAppStore`), dualitas penamaan entitas (`campaign` vs `project`), serta migrasi database SQL 052 yang belum diterapkan pada database live.

---

## 2. APA YANG TIDAK BEKERJA (BROKEN / MALFUNCTIONING)

### 🔴 2.1. Unggah File cPanel Terblokir WAF / Bot Challenge (Kritis)
* **Lokasi Terkait:** `src/services/storageService.ts`, `src/services/taskService.ts`, `src/services/chatService.ts`, `api/upload.php`.
* **Gejala:** 
  * Unggah lampiran tugas (*Task Attachment*), asset kampanye, dan lampiran obrolan (*Chat attachment*) gagal total.
  * Respon server bukan JSON, melainkan halaman HTML proteksi bot:  
    `<!DOCTYPE html>...<title>Just a moment...</title> Checking if the site connection is secure...`
* **Penyebab Teknis:**
  Server domain `https://management.mdrsh.web.id` menggunakan proteksi bot Cloudflare / LiteSpeed Anti-DDoS yang mencegat request POST otomatis dari JavaScript client (Fetch / XMLHttpRequest). Karena client frontend tidak dapat menyelesaikan JS challenge browser, request dibatalkan dengan kode status HTTP 403/503.

---

### 🔴 2.2. Layanan AI Gemini Proxy Gagal (Kritis)
* **Lokasi Terkait:** `src/services/aiAgentService.ts`, `src/pages/AiAssistantPage.tsx`, `api/ai-proxy.php`.
* **Gejala:**
  * Fitur AI Assistant, Brainstorming AI Generator, dan Smart Planner menghasilkan pesan error saat dijalankan:  
    `SyntaxError: Unexpected token '<', "<!DOCTYPE "... is not valid JSON`.
* **Penyebab Teknis:**
  Frontend memanggil `/api/ai-proxy.php` untuk menjalankan model Google Gemini tanpa membocorkan API key di client. Namun endpoint ini ikut terblokir oleh WAF bot challenge yang sama seperti poin 2.1.

---

### 🔴 2.3. Kolom Database Hilang pada Tabel Live Supabase
* **Lokasi Terkait:** Database Live Supabase, `supabase/migrations/052_workspace_feature_flags.sql`, `supabase/migrations/052_professional_campaign_permalinks.sql`.
* **Gejala:**
  * Pada halaman **Workspace Admin** (`/workspace-admin`), ketika admin mencoba menyimpan konfigurasi fitur (*feature flags*), terjadi error:  
    `PostgresError: column "feature_flags" of relation "workspaces" does not exist`.
  * Navigasi kampanye berbasis slug tidak dapat menyimpan atau mencari kolom `slug` pada tabel `campaigns`.
* **Penyebab Teknis:**
  Migrasi file `052_workspace_feature_flags.sql` (`ALTER TABLE workspaces ADD COLUMN IF NOT EXISTS feature_flags JSONB DEFAULT '{}'::jsonb;`) dan `052_professional_campaign_permalinks.sql` belum dieksekusi di database live Supabase.

---

### 🔴 2.4. Ketiadaan Supabase Storage Bucket (Fallback Storage Rusak)
* **Lokasi Terkait:** `src/services/reportExportService.ts`, `src/services/taskService.ts`.
* **Gejala:**
  * Ekspor laporan media (*Media Reports*) dan unduhan riwayat ekspor gagal jika cPanel storage tidak tersedia atau lambat.
  * Muncul pesan error di console: `Bucket not found: report-exports` atau `Bucket not found: media-assets`.
* **Penyebab Teknis:**
  Pemeriksaan live database menunjukkan jumlah Supabase Storage Bucket adalah **0 (kosong)**. Bucket `report-exports`, `media-assets`, dan `avatars` belum pernah dibuat di dasbor Supabase Storage.

---

### 🔴 2.5. Thumbnail & Preview Gambar Eksternal Rusak (*Broken Image*)
* **Lokasi Terkait:** `src/components/ui/SafeThumbnailImage.tsx`, `src/components/ui/SafeImage.tsx`.
* **Gejala:**
  * Thumbnail gambar pada kartu tugas (*Kanban*) dan galeri media menampilkan ikon placeholder atau loading tak berujung.
* **Penyebab Teknis:**
  URL gambar diarahkan ke `/api/serve.php?path=...`. Selain terhalang WAF bot challenge, elemen `<img>` standar tidak menyertakan header autentikasi Bearer token, sehingga skrip PHP menolak request sebagai unauthorized atau hotlink tidak sah.

---

### 🔴 2.6. Inisialisasi Balapan (*Race Condition*) & ID Mock `'w1'` pada Sidebar & Dashboard
* **Lokasi Terkait:** `src/components/layout/Sidebar.tsx`, `src/pages/DashboardPage.tsx`, `src/pages/AiAssistantPage.tsx`.
* **Gejala:**
  * Saat pertama kali membuka aplikasi setelah login, console browser mencatat error:  
    `Workspace access denied` atau `invalid input syntax for type uuid: "w1"`.
  * Menu sidebar sempat kosong atau berkedip sebelum akhirnya data muncul.
* **Penyebab Teknis:**
  Ketika aplikasi dimuat, `useAuthStore` masih menjalankan `supabase.auth.getSession()` secara asinkron. Komponen langsung membaca `currentWorkspace` dari `useAppStore` yang memiliki nilai bawaan dummy `{ id: 'w1' }`. Request database yang dikirim menggunakan parameter `p_workspace_id = 'w1'` langsung ditolak oleh PostgreSQL RLS function karena `'w1'` bukan UUID yang valid dan bukan workspace member.

---

## 3. APA YANG SALING KONTRADIKSI (CONTRADICTIONS & ARCHITECTURAL CONFLICTS)

### ⚠️ 3.1. Kontradiksi Dual State Management (`useAuthStore` vs `useAppStore`)
* **Masalah:**
  * `useAuthStore` menyimpan: `workspace`, `profile`, `session`, `allWorkspaces`.
  * `useAppStore` menyimpan: `currentWorkspace`, `currentUser`, `tasks`, `projects`.
* **Bentuk Kontradiksi:**
  * Di berbagai halaman terdapat kode fallback:  
    `const activeWorkspace = authWorkspace || currentWorkspace;`  
    `const activeUser = profile || currentUser;`
  * Ketika user berpindah workspace di `Sidebar.tsx`, fungsi `setWorkspace` hanya memperbarui `useAuthStore`. `useAppStore.currentWorkspace` seringkali tertinggal atau tidak sinkron. Ini menyebabkan sebagian tab membaca workspace lama/dummy, sedangkan tab lain membaca workspace baru (*split-brain state*).

---

### ⚠️ 3.2. Kontradiksi Naming Convention: `Campaign` vs `Project`
* **Masalah:**
  * Di Database Supabase: Tabel bernama `campaigns`, relasi foreign key bernama `campaign_id`.
  * Di Tipe Frontend TypeScript: Entitas didefinisikan sebagai `interface Project` (`types/index.ts`).
  * Di Service Layer: `taskService.ts` dan `sectionService.ts` harus menyertakan kode konversi manual:
    ```typescript
    project_id: t.campaign_id,
    campaign_id: payload.project_id
    ```
  * Di Routing: URL menggunakan `/project/:id`, tetapi di Chat menggunakan `newChannelType = 'campaign'`.
* **Dampak:**
  Meningkatkan kompleksitas kognitif, rawan bug typo pada query Supabase (`t.project_id` vs `t.campaign_id`), dan membutuhkan mapping berulang di setiap pemanggilan API.

---

### ⚠️ 3.3. Kontradiksi Arsitektur Storage (Paksaan cPanel vs Supabase Fallback)
* **Masalah:**
  * Pada `taskService.uploadMediaAsset`: Kode melakukan pengecekan kaku:
    ```typescript
    if (!storage.isCpanelStorageConfigured()) throw new Error('cPanel storage is not configured');
    ```
    (Tidak memperbolehkan fallback ke Supabase Storage jika cPanel bermasalah).
  * Pada `taskService.deleteMediaAsset`: Kode justru memiliki fallback ke `supabase.storage.from('media-assets')`.
  * Pada `reportExportService.ts`: Mengutamakan Supabase Storage bucket `report-exports`, tetapi jika gagal membaca cPanel via `listCpanelFiles`.
* **Dampak:**
  Arsitektur penyimpanan tidak konsisten. Aplikasi setengah memaksakan cPanel, namun pada modul lain mengandalkan Supabase Storage yang bahkan bucket-nya belum dibuat.

---

### ⚠️ 3.4. Kontradiksi Demo Mode vs Live Mode
* **Masalah:**
  * Komponen seperti `goalService.ts`, `mediaProgramService.ts`, dan `profileService.ts` memiliki fallback ke `localStorage` atau data mock (`mockUsers`, `mockData`).
  * Pengecekan dilakukan via `if (!isSupabaseConfigured)`.
  * Karena konfigurasi Supabase ada (`isSupabaseConfigured === true`), ketika terjadi network error atau permission error pada akun live, aplikasi **tidak** masuk ke fallback mock, tetapi melempar exception atau menghasilkan array kosong tanpa feedback yang jelas ke pengguna. Sebaliknya, di beberapa tempat lain, data mock tetap di-import dan bercampur dengan data live.

---

### ⚠️ 3.5. Kontradiksi Penyimpanan Kunci AI Gemini
* **Masalah:**
  * Di `SettingsPage.tsx`, pengguna dapat memasukkan API Key Gemini.
  * Sistem menyimpannya ke tabel `user_integration_secrets` dan `user_preferences`.
  * Fungsi RPC `get_my_gemini_status` mengonfirmasi bahwa kunci telah tersimpan (`configured: true, relay_enabled: true, relay_key_count: 5`).
  * Namun eksekusi AI dialihkan ke `/api/ai-proxy.php` yang memerlukan file backend cPanel membaca `SUPABASE_SERVICE_ROLE_KEY`. Karena WAF memblokir proxy, user yang sudah memasukkan API key dengan benar tetap tidak bisa menggunakan AI.

---

## 4. APA YANG PERLU DIPERBAIKI (BUGS, CODE QUALITY, SECURITY)

### 🛠️ 4.1. Penanganan Parsing JSON yang Rentan Crash (*Unhandled HTML Responses*)
* **File:** `src/services/storageService.ts`, `src/services/aiAgentService.ts`.
* **Masalah:**
  Pemanggilan `fetch()` langsung memproses `await response.json()` tanpa memeriksa `response.headers.get('content-type')`. Jika server mengembalikan status 403, 500, atau HTML Cloudflare, JSON parser langsung melempar unhandled error dan membuat UI macet.
* **Perbaikan yang Diperlukan:**
  Bungkus pemrosesan respon dengan validator MIME type dan pesan error yang ramah pengguna.

---

### 🛠️ 4.2. File-File Monolitik Raksasa (*Code Bloat & Maintainability*)
* **Daftar File Kritis:**
  * `src/pages/ChatPage.tsx`: **3.179 baris** dalam 1 file.
  * `src/pages/SettingsPage.tsx`: **2.075 baris** dalam 1 file.
  * `src/pages/BrainstormingBoardPage.tsx`: **2.064 baris** dalam 1 file.
  * `src/pages/DashboardPage.tsx`: **1.148 baris** dalam 1 file.
* **Dampak:**
  * Bundle size besar dan performa render lambat.
  * State re-render terjadi di seluruh halaman saat user hanya mengetik 1 karakter pada input chat atau settings.
* **Perbaikan yang Diperlukan:**
  Pecah menjadi sub-komponen terisolasi (`ChatSidebar`, `ChatMessageList`, `ChatInput`, `SettingsProfileTab`, `SettingsWorkspaceTab`, dll.).

---

### 🛠️ 4.3. Penggunaan API Web Usang (*Deprecated API*)
* **File:** `src/pages/BrainstormingBoardPage.tsx` (baris 80).
* **Masalah:**
  Penggunaan `document.execCommand('insertText', false, text);` yang sudah dinyatakan deprecated oleh standar web modern dan berpotensi tidak berfungsi pada browser versi mendatang.
* **Perbaikan yang Diperlukan:**
  Ganti dengan manipulasi Selection API standar (`Selection.getRangeAt` & `Range.insertNode`).

---

### 🛠️ 4.4. Pembuatan Token Undangan di Sisi Klien (*Client-Side Token Generation*)
* **File:** `src/services/inviteService.ts` (baris 9-14).
* **Masalah:**
  Token tautan undangan dibuat di browser menggunakan `crypto.randomUUID()` lalu di-insert langsung ke tabel `invite_links`.
* **Perbaikan yang Diperlukan:**
  Pembuatan token keamanan sebaiknya dilakukan melalui database function / RPC (seperti `create_invite_link_rpc`) agar keaslian token dan masa berlakunya terverifikasi secara atomik di sisi server.

---

### 🛠️ 4.5. Potensi Kebocoran Keamanan Service Role Key pada cPanel
* **File:** `api/ai-proxy.php`, `api/_auth-helper.php`.
* **Masalah:**
  Backend cPanel memerlukan `SUPABASE_SERVICE_ROLE_KEY` di file `config/storage-config.php`. Service role key adalah kunci master yang dapat mem-bypass seluruh Row Level Security (RLS) Supabase. Jika file konfigurasi PHP ini terekspos karena salah konfigurasi server web, seluruh database dapat diakses pihak luar.
* **Perbaikan yang Diperlukan:**
  Pastikan proteksi direktori cPanel ketat (`deny from all` untuk file `.php` konfigurasi) atau gunakan Supabase Edge Functions yang di-host langsung di Supabase alih-alih PHP cPanel pihak ketiga.

---

## 5. APA YANG PERLU DIOPTIMALKAN (PERFORMANCE & UX)

### ⚡ 5.1. Unifikasi Store Zustand & Penghapusan State Mock
* **Optimasi:**
  * Jadikan `useAuthStore` sebagai **satu-satunya sumber kebenaran (Single Source of Truth)** untuk data sesi: User, Profil, Role, dan Active Workspace.
  * Jadikan `useAppStore` khusus untuk status UI murni: sidebar collapse, active theme, modal open/close, dan drawer state.
  * Hapus inisialisasi dummy `{ id: 'w1' }` pada production build agar tidak memicu query invalid ke Supabase.

---

### ⚡ 5.2. Mekanisme Penyimpanan Ganda dengan Failover Otomatis (*Dual Storage Failover*)
* **Optimasi:**
  * Buat arsitektur penyimpanan tahan-banting: Jika upload ke cPanel gagal (misal kena WAF atau server cPanel down), aplikasi secara otomatis mengalihkan penyimpanan ke Supabase Storage bucket, dan sebaliknya.
  * Buat bucket di Supabase Storage: `media-assets`, `chat-attachments`, `report-exports`, `avatars` dengan policy publik / terautentikasi.

---

### ⚡ 5.3. Konfigurasi WAF / Cloudflare pada Domain cPanel
* **Optimasi:**
  * Pada dashboard Cloudflare / cPanel LiteSpeed Web Server domain `management.mdrsh.web.id`:
    * Buat aturan **WAF Rule Exception**: Jangan aktifkan bot challenge / JS verification untuk path URI yang diawali dengan `/api/` (`/api/upload.php`, `/api/ai-proxy.php`, `/api/serve.php`).
    * Izinkan metode HTTP `POST`, `OPTIONS`, `GET` dengan header `Authorization` dan `apikey`.
    * Aktifkan CORS header `Access-Control-Allow-Origin: *` atau whitelist domain aplikasi Anda.

---

### ⚡ 5.4. Query Caching & Eliminasi Panggilan API Redundan
* **Optimasi:**
  * Saat ini, setiap perpindahan halaman memanggil ulang `profileService.getProfiles()` dan `workspaceService.getWorkspaceMembers()`.
  * Tambahkan caching global dengan TTL (5-10 menit) atau integrasikan TanStack React Query agar navigasi antar halaman terasa instan (*zero network latency*).

---

### ⚡ 5.5. Penerapan Migrasi Tertunda pada Live Supabase
* **Optimasi:**
  Jalankan 2 script migrasi yang belum terpasang di database live:
  1. `supabase/migrations/052_workspace_feature_flags.sql` (menambahkan kolom `feature_flags`).
  2. `supabase/migrations/052_professional_campaign_permalinks.sql` (menambahkan kolom `slug` dan trigger otomatis).

---

## 6. TABEL MATRIKS PRIORITAS PERBAIKAN

| No | Komponen / Fitur | Masalah | Tingkat Dampak | Kategori Solusi |
|---|---|---|:---:|---|
| **1** | **Backend cPanel WAF** | Upload media & AI diblokir Cloudflare/LiteSpeed bot challenge (HTML 403) | **Kritis (P0)** | Konfigurasi Cloudflare / Server cPanel WAF Rule Bypass untuk `/api/*` |
| **2** | **Database Migrations** | Kolom `workspaces.feature_flags` & `campaigns.slug` belum ada di live DB | **Kritis (P0)** | Jalankan SQL migrasi 052 di Supabase SQL Editor |
| **3** | **Supabase Storage** | 0 Bucket di Supabase Storage (Fallback upload & export laporan gagal) | **Tinggi (P1)** | Buat bucket `media-assets`, `report-exports`, `avatars` di Supabase |
| **4** | **State Synchronization** | Dual store (`useAuthStore` vs `useAppStore`) memicu race condition & ID mock `'w1'` | **Tinggi (P1)** | Refactor store: unifikasi active workspace di satu store tunggal |
| **5** | **SafeThumbnailImage** | URL gambar cPanel tidak render / CORS hotlinking block | **Tinggi (P1)** | Perbaiki header token / endpoint serve image |
| **6** | **Dual Naming Convention** | Naming `campaign` di DB vs `project` di frontend membingungkan & butuh mapping manual | **Sedang (P2)** | Standardisasi bertahap ke satu konvensi entitas |
| **7** | **Error Handling Fetch** | Respon HTML error dari server menyebabkan uncaught JSON syntax error | **Sedang (P2)** | Tambahkan validasi respon Content-Type pada service fetcher |
| **8** | **Modularisasi Kode** | File monolitik raksasa (`ChatPage`, `SettingsPage`, `BrainstormingBoardPage` > 2000 baris) | **Sedang (P2)** | Code splitting & modularisasi sub-komponen |
| **9** | **Deprecated Web API** | Penggunaan `document.execCommand` di `BrainstormingBoardPage.tsx` | **Rendah (P3)** | Ganti ke Selection API standar browser modern |
| **10** | **Query Caching** | Panggilan RPC dan daftar profil berulang di setiap route change | **Rendah (P3)** | Implementasi memory TTL cache pada Zustand/React Query |

---

## 7. KESIMPULAN & REKOMENDASI TAHAP BERIKUTNYA

Aplikasi **Media Flow Pro** memiliki fondasi skema database yang sangat kaya (46 tabel lengkap dengan RLS dan RPC), serta fitur fungsional yang siap pakai. Kendala terbesar yang dialami pengguna saat ini berakar pada **hambatan jaringan/keamanan WAF di sisi cPanel** dan **sinkronisasi awal state frontend (Auth vs App Store)**.

Ketika Anda siap untuk melakukan perbaikan, langkah-langkah di atas dapat dieksekusi secara terstruktur mulai dari **Prioritas P0 (WAF & Migrasi DB)**, diikuti **Prioritas P1 (Unifikasi Store & Storage Buckets)**, hingga **Prioritas P2/P3 (Refactoring & Optimasi UI)**.

*(Sesuai instruksi Anda, seluruh file kode sumber dan database saat ini dibiarkan utuh dan belum dimodifikasi).*
