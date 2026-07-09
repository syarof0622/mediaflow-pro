-- =============================================
-- STEP 1: Cek semua profil yang ada di database
-- Jalankan ini dulu untuk melihat daftar user
-- =============================================
SELECT 
  p.id,
  p.email,
  p.full_name,
  p.role,
  p.created_at,
  u.email AS auth_email,
  u.last_sign_in_at,
  u.email_confirmed_at
FROM public.profiles p
LEFT JOIN auth.users u ON u.id = p.id
ORDER BY p.created_at ASC;


-- =============================================
-- STEP 2: Ganti SEMUA password user menjadi "12345678"
-- Jalankan ini setelah melihat daftar user dari Step 1
-- =============================================
UPDATE auth.users
SET 
  encrypted_password = crypt('12345678', gen_salt('bf')),
  updated_at = NOW()
WHERE id IN (
  SELECT id FROM public.profiles
);


-- =============================================
-- STEP 3: Verifikasi — tampilkan semua user yang terpengaruh
-- =============================================
SELECT 
  u.id,
  u.email,
  p.full_name,
  p.role,
  u.last_sign_in_at,
  u.updated_at
FROM auth.users u
JOIN public.profiles p ON p.id = u.id
ORDER BY u.updated_at DESC;
