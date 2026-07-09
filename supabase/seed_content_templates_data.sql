-- 10 Variasi Content Templates
-- Jalankan script ini di SQL Editor Supabase untuk langsung memasukkan 10 template ke dalam database.
-- Script ini akan otomatis mencari workspace dan user pertama di database Anda.

DO $$
DECLARE
    ws_id UUID;
    u_id UUID;
BEGIN
    -- Ambil workspace dan user pertama yang tersedia
    SELECT id INTO ws_id FROM public.workspaces LIMIT 1;
    SELECT id INTO u_id FROM public.profiles LIMIT 1;

    IF ws_id IS NULL OR u_id IS NULL THEN
        RAISE NOTICE 'Workspace atau User tidak ditemukan! Gagal memasukkan template.';
        RETURN;
    END IF;

    -- Memasukkan 10 Template Konten
    INSERT INTO public.content_templates 
    (workspace_id, created_by, name, description, content_type, channel, is_shared, template_data)
    VALUES
    (
        ws_id, u_id, 
        'Instagram Reel - Product Showcase', 
        'Template standar untuk memamerkan fitur produk terbaru melalui video vertikal singkat dengan musik yang sedang tren.', 
        'Reel', 'Instagram', true,
        '{
            "default_priority": "High",
            "default_status": "Idea",
            "default_approval_status": "Draft",
            "default_brief": "Fokus pada 3 fitur utama produk. Gunakan pencahayaan terang dan pastikan logo terlihat di detik pertama.",
            "default_caption_structure": "[Hook Menarik]\n\n[Penjelasan Fitur Utama]\n\n[Call to Action - Cek link di bio!]",
            "default_hashtags": "#ProductLaunch #InovasiBaru",
            "default_checklist": ["Siapkan produk", "Syuting video raw", "Cari musik trending", "Editing (potong & transisi)", "Tambahkan subtitle", "Review final"],
            "required_assets": ["Produk Fisik", "Logo Transparan"],
            "approval_steps": ["Video Editor Review", "Marketing Manager Approval"]
        }'::jsonb
    ),
    (
        ws_id, u_id, 
        'TikTok - Trending Audio Challenge', 
        'Template untuk membuat konten TikTok kasual yang mengikuti tren audio terbaru untuk meningkatkan engagement.', 
        'Short Video', 'TikTok', true,
        '{
            "default_priority": "Medium",
            "default_status": "Idea",
            "default_approval_status": "Draft",
            "default_brief": "Cari audio yang sedang viral minggu ini. Buat konten yang relevan dengan niche kita menggunakan audio tersebut.",
            "default_caption_structure": "[Pertanyaan Relatable] 😂\n\n[Pesan Utama]",
            "default_hashtags": "#Trending #FYP",
            "default_checklist": ["Riset audio TikTok", "Tulis skrip/konsep", "Syuting cepat pakai HP", "Edit di CapCut/TikTok", "Publish"],
            "default_notes": "Konten harus terasa otentik dan tidak terlalu \"korporat\"."
        }'::jsonb
    ),
    (
        ws_id, u_id, 
        'YouTube - Educational Tutorial', 
        'Panduan lengkap dan terstruktur untuk membuat video tutorial YouTube durasi 5-10 menit.', 
        'Long Video', 'YouTube', true,
        '{
            "default_priority": "Medium",
            "default_status": "Idea",
            "default_approval_status": "Draft",
            "default_brief": "Video edukasi mendalam. Pastikan audio jernih. Bagi video ke dalam beberapa bab (chapters) yang jelas.",
            "default_caption_structure": "Di video kali ini kita membahas: [Topik]\n\nTimestamps:\n0:00 Intro\n1:00 Poin 1\n\nJangan lupa subscribe!",
            "default_checklist": ["Riset keyword YouTube", "Tulis naskah lengkap", "Syuting A-Roll (wajah)", "Syuting B-Roll (layar/detail)", "Rekam Voice Over", "Edit Video", "Desain Thumbnail", "Upload & SEO"],
            "required_assets": ["Thumbnail PSD", "Intro Bumper", "Outro Card"],
            "approval_steps": ["Content Review", "SEO Check", "Final Approval"]
        }'::jsonb
    ),
    (
        ws_id, u_id, 
        'LinkedIn - Thought Leadership Article', 
        'Artikel profesional yang menunjukkan keahlian industri untuk di-publish oleh eksekutif atau company page.', 
        'Article', 'LinkedIn', true,
        '{
            "default_priority": "Medium",
            "default_status": "Idea",
            "default_approval_status": "Draft",
            "default_brief": "Bahasa profesional namun mudah dicerna. Gunakan data statistik terbaru untuk mendukung argumen.",
            "default_caption_structure": "[Pernyataan Provokatif / Insight Menarik]\n\n[Ringkasan 3 poin utama artikel]\n\nBaca artikel selengkapnya di bawah ini 👇",
            "default_hashtags": "#ThoughtLeadership #IndustryInsights",
            "default_checklist": ["Kumpulkan data statistik", "Buat outline artikel", "Tulis draf pertama", "Review ejaan & tata bahasa", "Siapkan header image", "Publish"],
            "default_notes": "Tag akun perusahaan atau tokoh penting yang relevan di kolom komentar."
        }'::jsonb
    ),
    (
        ws_id, u_id, 
        'Instagram Carousel - Edukasi', 
        'Template untuk membuat 5-8 slide gambar edukasi yang digeser (carousel) untuk Instagram.', 
        'Carousel', 'Instagram', true,
        '{
            "default_priority": "Medium",
            "default_status": "Idea",
            "default_approval_status": "Draft",
            "default_brief": "Desain harus bersih. Teks jangan terlalu padat per slide (maks 20-30 kata). Slide terakhir wajib ajakan (Save/Share).",
            "default_caption_structure": "Pernahkah kamu mengalami [Masalah]? Geser ke kiri untuk melihat solusinya! ➡️\n\n[Penjelasan Tambahan]",
            "default_hashtags": "#Edukasi #TipsDanTrik",
            "default_checklist": ["Tentukan 5 poin materi", "Copywriting per slide", "Desain visual di Figma/Canva", "Export PNG High-Res", "Review tipografi"],
            "required_assets": ["Brand Guidelines", "Font Perusahaan"]
        }'::jsonb
    ),
    (
        ws_id, u_id, 
        'Press Release - Pengumuman Resmi', 
        'Format standar untuk mendistribusikan berita penting perusahaan ke media massa.', 
        'Press Release', 'Press Release', true,
        '{
            "default_priority": "High",
            "default_status": "Idea",
            "default_approval_status": "Draft",
            "default_brief": "Gunakan format 5W+1H. Paragraf pertama harus memuat informasi paling penting (Inverted Pyramid). Sertakan quote dari CEO.",
            "default_caption_structure": "UNTUK DITERBITKAN SEGERA\n\n[Kota, Tanggal] - [Judul Berita]\n\n[Isi Berita]\n\nKontak Media: [Nama, Email, No HP]",
            "default_checklist": ["Draft awal siaran pers", "Minta quote eksekutif", "Review legal (jika perlu)", "Kumpulkan daftar kontak media", "Kirim via email blast"],
            "approval_steps": ["Legal Review", "PR Director Approval", "CEO Approval"]
        }'::jsonb
    ),
    (
        ws_id, u_id, 
        'Weekly Email Newsletter', 
        'Buletin mingguan yang berisi rangkuman artikel, promosi, dan sapaan personal ke pelanggan.', 
        'Newsletter', 'Newsletter', true,
        '{
            "default_priority": "Low",
            "default_status": "Idea",
            "default_approval_status": "Draft",
            "default_brief": "Nada santai dan bersahabat. Sertakan 1 promo utama dan 2 artikel pendukung.",
            "default_caption_structure": "Subject: [Emoji] [Headline yang bikin penasaran]\n\nHalo {{first_name}},\n\n[Sapaan pembuka]\n\n[Konten Utama]\n\nSalam,\nTim [Brand]",
            "default_checklist": ["Tentukan topik minggu ini", "Pilih artikel/promo", "Tulis copywriting email", "Setup di Email Marketing Tool", "Kirim email test internal", "Jadwalkan pengiriman"]
        }'::jsonb
    ),
    (
        ws_id, u_id, 
        'Event Coverage / Dokumentasi', 
        'Checklist lengkap untuk tim lapangan yang meliput acara offline perusahaan.', 
        'Event Coverage', 'Event Coverage', true,
        '{
            "default_priority": "Urgent",
            "default_status": "Idea",
            "default_approval_status": "Draft",
            "default_brief": "Tangkap momen candid, suasana acara ramai, dan foto VIP. Lakukan update real-time di Instagram Stories.",
            "default_caption_structure": "Keseruan acara [Nama Acara] hari ini! Terima kasih untuk semua yang sudah hadir 🎉",
            "default_hashtags": "#EventAcara #BehindTheScenes",
            "default_checklist": ["Siapkan gear kamera & baterai", "Live tweet/Story saat acara", "Ambil foto suasana umum", "Ambil foto VIP / Pembicara", "Wawancara singkat peserta", "Backup data setelah acara"],
            "required_assets": ["ID Card Pers", "Rundown Acara"],
            "default_notes": "Pastikan baterai kamera penuh dan bawa memory card cadangan!"
        }'::jsonb
    ),
    (
        ws_id, u_id, 
        'Infographic - Data Visual', 
        'Permintaan pembuatan infografis untuk memvisualisasikan data rumit agar mudah dipahami audiens awam.', 
        'Infographic', 'Instagram', true,
        '{
            "default_priority": "Medium",
            "default_status": "Idea",
            "default_approval_status": "Draft",
            "default_brief": "Visualisasikan data survei terbaru. Gunakan icon dan chart yang simpel. Palet warna sesuai brand guidelines.",
            "default_caption_structure": "Tahukah kamu fakta menarik ini? 📊\n\nBerdasarkan data terbaru kami...",
            "default_checklist": ["Ekstrak data penting", "Buat wireframe layout", "Desain elemen grafis", "Masukkan angka/data", "Review akurasi data"],
            "approval_steps": ["Data Analyst Review", "Art Director Approval"]
        }'::jsonb
    ),
    (
        ws_id, u_id, 
        'WhatsApp Channel Broadcast', 
        'Pesan siaran singkat untuk disebarkan melalui Channel atau Grup WhatsApp komunitas.', 
        'Announcement', 'WhatsApp Channel', true,
        '{
            "default_priority": "Medium",
            "default_status": "Idea",
            "default_approval_status": "Draft",
            "default_brief": "Sangat singkat, to the point. Maksimal 3 paragraf. Gunakan bold/italic untuk penekanan dan banyak emoji.",
            "default_caption_structure": "🚨 *PENGUMUMAN PENTING* 🚨\n\nHalo semuanya! 👋\n\n[Pesan Utama]\n\nSegera cek di link ini ya: [Link]",
            "default_checklist": ["Tulis draf pesan text", "Pilih 1 gambar pendukung (opsional)", "Test baca di HP", "Kirim Broadcast"],
            "default_notes": "Jangan spam! Pastikan pesan benar-benar penting."
        }'::jsonb
    );

END $$;
